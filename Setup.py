# -*- coding: utf-8 -*-
"""
Church Media Master - Official Windows Installer & Uninstaller
Registers to Windows Installed Apps (Settings > Apps > Installed Apps / Control Panel)
"""

import os
import sys
import zipfile
import subprocess
import threading
import time
import shutil
import winreg
import webview

APP_NAME = "Church Media Master"
APP_DISPLAY_NAME = "Church Media Master Pro"
APP_EXE = "ChurchPlayer.exe"
APP_VERSION = "3.0.3"
REG_UNINSTALL_KEY = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\ChurchMediaMaster"
DEFAULT_INSTALL_DIR = os.path.join(os.environ.get("LOCALAPPDATA", os.path.expanduser("~")), "Programs", "ChurchPlayer")

def get_resource_path(relative_path):
    if hasattr(sys, '_MEIPASS'):
        return os.path.join(sys._MEIPASS, relative_path)
    base_dir = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.getcwd()
    return os.path.join(base_dir, relative_path)

def get_real_desktop_path():
    try:
        res = subprocess.run(['powershell', '-NoProfile', '-Command', '[Environment]::GetFolderPath("Desktop")'], capture_output=True, text=True, encoding='utf-8', errors='replace')
        p = res.stdout.strip()
        if p and os.path.exists(p):
            return p
    except Exception:
        pass
    user = os.environ.get('USERPROFILE', '')
    for candidate in [os.path.join(user, '바탕 화면'), os.path.join(user, 'OneDrive', '바탕 화면'), os.path.join(user, 'OneDrive', 'Desktop'), os.path.join(user, 'Desktop')]:
        if os.path.exists(candidate):
            return candidate
    return os.path.join(user, 'Desktop')

def get_real_startmenu_path():
    try:
        res = subprocess.run(['powershell', '-NoProfile', '-Command', '[Environment]::GetFolderPath("Programs")'], capture_output=True, text=True, encoding='utf-8', errors='replace')
        p = res.stdout.strip()
        if p and os.path.exists(p):
            return p
    except Exception:
        pass
    return os.path.join(os.environ.get('APPDATA', ''), 'Microsoft', 'Windows', 'Start Menu', 'Programs')

def _ps_escape(value):
    return str(value).replace("'", "''")

def create_shortcut(target_path, shortcut_path, icon_path, working_dir):
    ps_script = (
        "$ws = New-Object -ComObject WScript.Shell; "
        f"$s = $ws.CreateShortcut('{_ps_escape(shortcut_path)}'); "
        f"$s.TargetPath = '{_ps_escape(target_path)}'; "
        f"$s.WorkingDirectory = '{_ps_escape(working_dir)}'; "
        f"$s.IconLocation = '{_ps_escape(icon_path)},0'; "
        "$s.Save()"
    )
    try:
        subprocess.run(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_script],
            check=False,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL
        )
    except Exception as e:
        print("Shortcut creation error:", e)

def register_windows_app(install_dir, exe_path, icon_path):
    """Registers app in Windows Settings > Installed Apps & Control Panel."""
    try:
        uninstall_cmd = f'"{os.path.join(install_dir, "uninstall.bat")}"'
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, REG_UNINSTALL_KEY) as key:
            winreg.SetValueEx(key, 'DisplayName', 0, winreg.REG_SZ, APP_DISPLAY_NAME)
            winreg.SetValueEx(key, 'DisplayVersion', 0, winreg.REG_SZ, APP_VERSION)
            winreg.SetValueEx(key, 'Publisher', 0, winreg.REG_SZ, 'Church Media')
            winreg.SetValueEx(key, 'InstallLocation', 0, winreg.REG_SZ, install_dir)
            winreg.SetValueEx(key, 'DisplayIcon', 0, winreg.REG_SZ, icon_path)
            winreg.SetValueEx(key, 'UninstallString', 0, winreg.REG_SZ, uninstall_cmd)
            winreg.SetValueEx(key, 'EstimatedSize', 0, winreg.REG_DWORD, 36000)
            winreg.SetValueEx(key, 'NoModify', 0, winreg.REG_DWORD, 1)
            winreg.SetValueEx(key, 'NoRepair', 0, winreg.REG_DWORD, 1)
    except Exception as e:
        print("Registry registration error:", e)

def unregister_windows_app():
    """Removes app from Windows Installed Apps registry."""
    try:
        winreg.DeleteKey(winreg.HKEY_CURRENT_USER, REG_UNINSTALL_KEY)
    except Exception:
        pass

def create_uninstaller_script(install_dir):
    """Generates the official uninstall.bat inside install directory."""
    desktop = get_real_desktop_path()
    start_menu = get_real_startmenu_path()
    safe_dir = _ps_escape(install_dir)
    safe_reg = _ps_escape(REG_UNINSTALL_KEY)

    script = f"""@echo off
chcp 65001 > nul
title Church Media Master 삭제
echo ========================================================
echo   Church Media Master를 컴퓨터에서 삭제하는 중입니다...
echo ========================================================
timeout /t 1 /nobreak > nul

taskkill /F /IM {APP_EXE} > nul 2>&1

del /f /q "{os.path.join(desktop, f'{APP_NAME}.lnk')}" > nul 2>&1
del /f /q "{os.path.join(start_menu, f'{APP_NAME}.lnk')}" > nul 2>&1

powershell -NoProfile -Command "Remove-Item -Path 'HKCU:\\{safe_reg}' -Recurse -Force -ErrorAction SilentlyContinue"

cd /d "%TEMP%"
powershell -NoProfile -Command "Start-Sleep -Seconds 1; Remove-Item -LiteralPath '{safe_dir}' -Recurse -Force -ErrorAction SilentlyContinue"

echo.
echo 삭제가 완료되었습니다.
timeout /t 2 /nobreak > nul
exit
"""
    uninst_path = os.path.join(install_dir, "uninstall.bat")
    with open(uninst_path, "w", encoding="utf-8", newline="\r\n") as f:
        f.write(script)

class InstallerAPI:
    def __init__(self):
        self._window = None

    def get_default_dir(self):
        return DEFAULT_INSTALL_DIR

    def check_installed(self, target_dir):
        check_dir = target_dir or DEFAULT_INSTALL_DIR
        exe = os.path.join(check_dir, APP_EXE)
        return os.path.exists(exe)

    def choose_folder(self):
        if not self._window:
            return ""
        result = self._window.create_file_dialog(webview.FOLDER_DIALOG)
        if result and len(result) > 0:
            folder = result[0]
            if not folder.endswith("ChurchPlayer"):
                folder = os.path.join(folder, "ChurchPlayer")
            return folder
        return ""

    def close(self):
        if self._window:
            self._window.destroy()

    def start_install(self, options):
        def worker():
            try:
                target_dir = options.get('install_dir') or DEFAULT_INSTALL_DIR
                create_desktop = options.get('create_desktop', True)
                create_startmenu = options.get('create_startmenu', True)
                run_after = options.get('run_after', True)

                # Terminate running app
                subprocess.run(["taskkill", "/F", "/IM", APP_EXE], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                time.sleep(0.3)

                os.makedirs(target_dir, exist_ok=True)
                zip_src = get_resource_path("ChurchPlayer_v3.0.3.zip")
                if not os.path.exists(zip_src):
                    zip_src = get_resource_path("ChurchPlayer_v3.0.2.zip")
                if not os.path.exists(zip_src):
                    zip_src = get_resource_path("ChurchPlayer_v3.0.1.zip")
                if not os.path.exists(zip_src):
                    zip_src = get_resource_path("ChurchPlayer_v3.0.0.zip")
                if not os.path.exists(zip_src):
                    zip_src = get_resource_path("ChurchPlayer_v2.3.0.zip")
                if not os.path.exists(zip_src):
                    zip_src = get_resource_path("ChurchPlayer_v2.2.4.zip")
                if not os.path.exists(zip_src):
                    zip_src = get_resource_path("ChurchPlayer_v2.2.3.zip")
                if not os.path.exists(zip_src):
                    zip_src = get_resource_path("ChurchPlayer_v2.2.2.zip")
                if not os.path.exists(zip_src):
                    zip_src = get_resource_path("ChurchPlayer_v2.2.1.zip")
                if not os.path.exists(zip_src):
                    zip_src = get_resource_path("ChurchPlayer_v2.2.0.zip")
                if not os.path.exists(zip_src):
                    zip_src = get_resource_path("ChurchPlayer_v2.1.0.zip")
                if not os.path.exists(zip_src):
                    zip_src = get_resource_path("ChurchPlayer_v2.0.0.zip")

                self._window.evaluate_js("updateProgress(10, '프로그램 파일 압축 해제 중...')")
                time.sleep(0.2)

                with zipfile.ZipFile(zip_src, "r") as z:
                    file_list = z.infolist()
                    total = len(file_list)
                    for idx, finfo in enumerate(file_list):
                        z.extract(finfo, target_dir)
                        if idx % 10 == 0 or idx == total - 1:
                            pct = 10 + int((idx / total) * 65)
                            self._window.evaluate_js(f"updateProgress({pct}, '파일 복사 중 ({idx + 1}/{total})...')")

                self._window.evaluate_js("updateProgress(80, '바탕화면 및 시작 메뉴 바로가기 등록 중...')")
                exe_path = os.path.join(target_dir, APP_EXE)
                icon_path = os.path.join(target_dir, "app_icon.ico")
                if not os.path.exists(icon_path):
                    icon_path = exe_path

                if create_desktop:
                    desktop = get_real_desktop_path()
                    sc_path = os.path.join(desktop, f"{APP_NAME}.lnk")
                    create_shortcut(exe_path, sc_path, icon_path, target_dir)

                if create_startmenu:
                    start_menu = get_real_startmenu_path()
                    os.makedirs(start_menu, exist_ok=True)
                    sc_path = os.path.join(start_menu, f"{APP_NAME}.lnk")
                    create_shortcut(exe_path, sc_path, icon_path, target_dir)

                self._window.evaluate_js("updateProgress(90, 'Windows 정식 설치 프로그램 등록 중...')")
                create_uninstaller_script(target_dir)
                register_windows_app(target_dir, exe_path, icon_path)

                self._window.evaluate_js("updateProgress(100, '🎉 윈도우 정식 앱 설치가 완료되었습니다!')")
                time.sleep(1.2)

                if run_after:
                    subprocess.Popen([exe_path], cwd=target_dir)

                self._window.destroy()
            except Exception as e:
                self._window.evaluate_js(f"updateProgress(0, '오류 발생: {str(e)}')")

        threading.Thread(target=worker, daemon=True).start()

    def start_uninstall(self, target_dir):
        def worker():
            try:
                dest_dir = target_dir or DEFAULT_INSTALL_DIR
                self._window.evaluate_js("updateProgress(20, '실행 중인 프로세스 종료 중...')")
                subprocess.run(["taskkill", "/F", "/IM", APP_EXE], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                time.sleep(0.5)

                self._window.evaluate_js("updateProgress(50, '바로가기 및 윈도우 앱 등록 정보 제거 중...')")
                desktop = get_real_desktop_path()
                sc_desktop = os.path.join(desktop, f"{APP_NAME}.lnk")
                if os.path.exists(sc_desktop):
                    try: os.remove(sc_desktop)
                    except Exception: pass

                start_menu = get_real_startmenu_path()
                sc_start = os.path.join(start_menu, f"{APP_NAME}.lnk")
                if os.path.exists(sc_start):
                    try: os.remove(sc_start)
                    except Exception: pass

                unregister_windows_app()

                self._window.evaluate_js("updateProgress(75, '프로그램 파일 삭제 중...')")
                if os.path.exists(dest_dir):
                    shutil.rmtree(dest_dir, ignore_errors=True)

                self._window.evaluate_js("updateProgress(100, '🗑️ 프로그램이 완전히 삭제되었습니다.')")
                time.sleep(1.5)
                self._window.destroy()
            except Exception as e:
                self._window.evaluate_js(f"updateProgress(0, '삭제 중 오류 발생: {str(e)}')")

        threading.Thread(target=worker, daemon=True).start()

def main():
    # If run with /uninstall argument
    if len(sys.argv) > 1 and sys.argv[1].lower() in ['/uninstall', '-uninstall', '/u']:
        subprocess.run(["taskkill", "/F", "/IM", APP_EXE], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for sc_dir in (get_real_desktop_path(), get_real_startmenu_path()):
            sc_path = os.path.join(sc_dir, f"{APP_NAME}.lnk")
            if os.path.exists(sc_path):
                try:
                    os.remove(sc_path)
                except Exception:
                    pass
        unregister_windows_app()
        if os.path.exists(DEFAULT_INSTALL_DIR):
            shutil.rmtree(DEFAULT_INSTALL_DIR, ignore_errors=True)
        return

    html_path = get_resource_path("installer.html")
    html_url = f"file:///{html_path.replace(os.sep, '/')}"

    api = InstallerAPI()
    win = webview.create_window(
        title="Church Media Master 설치 및 관리 마법사",
        url=html_url,
        js_api=api,
        width=550,
        height=470,
        resizable=False,
        background_color="#0c0c0e"
    )
    api._window = win
    webview.start(debug=False)

if __name__ == '__main__':
    main()
