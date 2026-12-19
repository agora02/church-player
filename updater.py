# -*- coding: utf-8 -*-
"""
Auto-Update Engine for Church Media Master
Fetches latest release info from GitHub and performs seamless background update.
"""

import os
import sys
import json
import urllib.request
import tempfile
import subprocess
import zipfile
import shutil

CURRENT_VERSION = "3.0.2"
GITHUB_REPO_API = "https://api.github.com/repos/agora02/church-player/releases/latest"

def parse_ver(v_str):
    try:
        clean = v_str.lstrip('v').strip()
        return tuple(map(int, clean.split('.')))
    except Exception:
        return (0, 0, 0)

def get_current_version():
    return CURRENT_VERSION

def check_update_sync(api_url=GITHUB_REPO_API):
    """Checks GitHub releases API for newer version."""
    try:
        req = urllib.request.Request(
            api_url,
            headers={'User-Agent': 'ChurchMediaMaster-Updater'}
        )
        with urllib.request.urlopen(req, timeout=5) as response:
            if response.status != 200:
                return {'has_update': False, 'current_version': CURRENT_VERSION}
            
            data = json.loads(response.read().decode('utf-8'))
            latest_tag = data.get('tag_name', '').lstrip('v')
            release_notes = data.get('body', '신규 기능 및 성능 개선이 포함되어 있습니다.')
            
            download_url = None
            for asset in data.get('assets', []):
                if asset.get('name', '').endswith('.zip'):
                    download_url = asset.get('browser_download_url')
                    break

            if not download_url:
                for asset in data.get('assets', []):
                    if asset.get('name', '').endswith('.exe'):
                        download_url = asset.get('browser_download_url')
                        break

            if parse_ver(latest_tag) > parse_ver(CURRENT_VERSION):
                return {
                    'has_update': True,
                    'current_version': CURRENT_VERSION,
                    'latest_version': f"v{latest_tag}",
                    'release_notes': release_notes,
                    'download_url': download_url or data.get('html_url')
                }
    except Exception as e:
        print("Update check error:", e)

    return {
        'has_update': False,
        'current_version': CURRENT_VERSION,
        'latest_version': f"v{CURRENT_VERSION}",
        'message': '최신 버전을 사용하고 있습니다.'
    }

def _ps_escape(value):
    return str(value).replace("'", "''")

def apply_update_script(zip_path, target_dir):
    """Cleanly terminates existing process, replaces application and starts the new version."""
    safe_zip = _ps_escape(zip_path)
    safe_target = _ps_escape(target_dir)
    bat_content = f"""@echo off
chcp 65001 > nul
title Church Media Master Update
echo ==========================================
echo Church Media Master 최신 버전으로 교체 중...
echo ==========================================
taskkill /F /IM ChurchPlayer.exe > nul 2>&1
timeout /t 1 /nobreak > nul

powershell -NoProfile -Command "Expand-Archive -LiteralPath '{safe_zip}' -DestinationPath '{safe_target}' -Force"
del /f /q "{zip_path}" > nul 2>&1

start "" "{os.path.join(target_dir, 'ChurchPlayer.exe')}"
del "%~f0"
exit
"""
    temp_bat = os.path.join(tempfile.gettempdir(), 'church_player_updater.bat')
    with open(temp_bat, 'w', encoding='utf-8', newline='\r\n') as f:
        f.write(bat_content)
    
    subprocess.Popen(['cmd.exe', '/c', temp_bat], shell=False)
    # Immediately terminate the current process so old window closes instantly
    os._exit(0)
