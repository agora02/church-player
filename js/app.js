/**
 * Church Media Master v3.0.0 — Broadcast Desk Controller
 * Clean single-state architecture: PVW | CUT | PGM + Cue Table + Tabbed Settings
 */
document.addEventListener('DOMContentLoaded', () => {
  const sync = new MediaSync(false);
  const displayManager = new DisplayManager();
  displayManager.init();

  // DOM refs
  const pgmPane = document.getElementById('pgmPane');
  const pgmVideo = document.getElementById('pgmVideo');
  const pgmAudio = document.getElementById('pgmAudio');
  const pgmCanvas = document.getElementById('pgmVisualizerCanvas');
  const pgmStandby = document.getElementById('pgmStandbyPlaceholder');
  const pgmBlackout = document.getElementById('pgmBlackoutOverlay');
  const pgmTitle = document.getElementById('pgmTitle');
  const pgmTimeBadge = document.getElementById('pgmTimeBadge');

  const pvwVideo = document.getElementById('pvwVideo');
  const pvwAudio = document.getElementById('pvwAudio');
  const pvwCanvas = document.getElementById('pvwVisualizerCanvas');
  const pvwStandby = document.getElementById('pvwStandbyPlaceholder');
  const pvwTitle = document.getElementById('pvwTitle');

  const statusChip = document.getElementById('statusChip');
  const statusLabel = document.getElementById('statusLabel');
  const liveDot = document.getElementById('liveDot');
  const topNowPlayingText = document.getElementById('topNowPlayingText');
  const selScreenChoice = document.getElementById('selScreenChoice');
  const btnOpenLive = document.getElementById('btnOpenLive');
  const btnLiveText = document.getElementById('btnLiveText');

  const btnWinMinimize = document.getElementById('btnWinMinimize');
  const btnWinMaximize = document.getElementById('btnWinMaximize');
  const btnWinClose = document.getElementById('btnWinClose');

  const btnCut = document.getElementById('btnCut');
  const btnPrevCue = document.getElementById('btnPrevCue');
  const btnRewind10 = document.getElementById('btnRewind10');
  const btnPlayPause = document.getElementById('btnPlayPause');
  const playIcon = document.getElementById('playIcon');
  const btnForward10 = document.getElementById('btnForward10');
  const btnNextCue = document.getElementById('btnNextCue');
  const seekSlider = document.getElementById('seekSlider');
  const lblCurrentTime = document.getElementById('lblCurrentTime');
  const lblTotalTime = document.getElementById('lblTotalTime');
  const volSlider = document.getElementById('volSlider');
  const lblVolPercent = document.getElementById('lblVolPercent');

  const btnDucking = document.getElementById('btnDucking');
  const btnLogoScreen = document.getElementById('btnLogoScreen');
  const btnBlackout = document.getElementById('btnBlackout');

  const dropZone = document.getElementById('dropZone');
  const tabBtnQueue = document.getElementById('tabBtnQueue');
  const tabBtnSettings = document.getElementById('tabBtnSettings');
  const tabQueue = document.getElementById('tabQueue');
  const tabSettings = document.getElementById('tabSettings');
  const cueCount = document.getElementById('cueCount');
  const cueList = document.getElementById('cueList');
  const btnAddFiles = document.getElementById('btnAddFiles');
  const btnClearCue = document.getElementById('btnClearCue');
  const mediaFileInput = document.getElementById('mediaFileInput');

  const chkAutoNext = document.getElementById('chkAutoNext');
  const chkLoopCurrent = document.getElementById('chkLoopCurrent');
  const btnModeVideo = document.getElementById('btnModeVideo');
  const btnModeMusic = document.getElementById('btnModeMusic');
  const selVisTheme = document.getElementById('selVisTheme');
  const txtTrackTitle = document.getElementById('txtTrackTitle');
  const btnApplyTitle = document.getElementById('btnApplyTitle');

  const btnCheckUpdate = document.getElementById('btnCheckUpdate');
  const updateModal = document.getElementById('updateModal');
  const updateTitle = document.getElementById('updateTitle');
  const updateVersionText = document.getElementById('updateVersionText');
  const updateNotes = document.getElementById('updateNotes');
  const updateProgressArea = document.getElementById('updateProgressArea');
  const updateModalActions = document.getElementById('updateModalActions');
  const btnStartUpdate = document.getElementById('btnStartUpdate');
  const btnCloseUpdateModal = document.getElementById('btnCloseUpdateModal');

  // Lightweight visualizers (30fps cap, no shadowBlur)
  const pvwVis = new AudioVisualizer(pvwCanvas, pvwAudio);
  const pgmVis = new AudioVisualizer(pgmCanvas, pgmAudio);

  // Single state object
  const state = {
    version: '3.0.2',
    playlist: [],
    pvwIndex: -1,
    pgmIndex: -1,
    mode: 'video',
    isSeeking: false,
    isDucked: false,
    isLogo: false,
    isBlackout: false,
    isLiveConnected: false,
    pendingDownloadUrl: null,
    dragIndex: -1
  };

  // Helpers
  function api() {
    return window.pywebview && window.pywebview.api ? window.pywebview.api : null;
  }

  function toMediaUrl(rawPath) {
    if (!rawPath) return '';
    if (/^(blob:|file:|https?:)/i.test(rawPath)) return rawPath;
    let norm = rawPath.replace(/\\/g, '/');
    if (!norm.startsWith('/')) norm = '/' + norm;
    return 'file://' + encodeURI(norm).replace(/#/g, '%23').replace(/\?/g, '%3F');
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function getActiveEl() {
    return state.mode === 'video' ? pgmVideo : pgmAudio;
  }

  function getFinalVolume() {
    const base = volSlider.value / 100;
    return state.isDucked ? base * 0.2 : base;
  }

  function updateAudioRouting() {
    if (state.isLiveConnected) {
      pgmVideo.muted = true;
      pgmAudio.muted = true;
      pgmVis.stop();
    } else {
      pgmVideo.muted = false;
      pgmAudio.muted = false;
      if (state.mode === 'audio' && state.pgmIndex >= 0) {
        pgmVis.start();
      }
    }
  }

  function setPlayIcon(playing) {
    playIcon.innerHTML = playing
      ? '<rect width="4" height="16" x="6" y="4"/><rect width="4" height="16" x="14" y="4"/>'
      : '<polygon points="5 3 19 12 5 21 5 3"/>';
  }

  function setLiveUI(connected) {
    state.isLiveConnected = Boolean(connected);
    updateAudioRouting();
    statusChip.classList.toggle('live', state.isLiveConnected);
    liveDot.classList.toggle('live', state.isLiveConnected);
    pgmPane.classList.toggle('on-air', state.isLiveConnected);
    statusLabel.textContent = state.isLiveConnected ? 'ON AIR' : 'STANDBY';
    btnOpenLive.classList.toggle('active', state.isLiveConnected);
    btnLiveText.textContent = state.isLiveConnected ? '송출 중' : '송출 시작';
  }

  function setActiveTab(tab) {
    const isQueue = tab === 'queue';
    tabBtnQueue.classList.toggle('active', isQueue);
    tabBtnSettings.classList.toggle('active', !isQueue);
    tabQueue.classList.toggle('hidden', !isQueue);
    tabSettings.classList.toggle('hidden', isQueue);
  }

  // Window controls
  if (btnWinMinimize) btnWinMinimize.onclick = () => api()?.minimize_window?.();
  if (btnWinMaximize) btnWinMaximize.onclick = () => api()?.maximize_window?.();
  if (btnWinClose) btnWinClose.onclick = () => api()?.close_window?.();

  // Tabs
  tabBtnQueue.onclick = () => setActiveTab('queue');
  tabBtnSettings.onclick = () => setActiveTab('settings');

  // Version & updates
  async function loadAppVersion() {
    const a = api();
    if (!a || !a.get_version) return;
    try {
      const v = await a.get_version();
      if (v) {
        state.version = v;
        btnCheckUpdate.textContent = `v${v}`;
      }
    } catch (e) {}
  }

  async function checkUpdate(manual = false) {
    const a = api();
    if (!a || !a.check_for_updates) return;
    try {
      const info = await a.check_for_updates();
      if (info && info.has_update) {
        state.pendingDownloadUrl = info.download_url;
        updateTitle.textContent = '새 버전이 출시되었습니다';
        updateVersionText.textContent = `${info.latest_version} (현재 v${info.current_version})`;
        updateNotes.textContent = info.release_notes || '신규 기능 및 안정성 개선이 포함되어 있습니다.';
        updateModal.classList.remove('hidden');
      } else if (manual) {
        alert(`현재 최신 버전(v${info ? info.current_version : state.version})입니다.`);
      }
    } catch (e) {
      if (manual) alert('업데이트 서버에 연결할 수 없습니다.');
    }
  }

  btnCheckUpdate.onclick = () => checkUpdate(true);
  btnCloseUpdateModal.onclick = () => updateModal.classList.add('hidden');
  btnStartUpdate.onclick = async () => {
    if (!state.pendingDownloadUrl) return;
    updateProgressArea.classList.remove('hidden');
    updateModalActions.classList.add('hidden');
    await api()?.download_and_install_update?.(state.pendingDownloadUrl);
  };

  // Monitor list
  async function loadScreensList() {
    const a = api();
    if (!a || !a.get_screens) return;
    try {
      const screens = await a.get_screens();
      if (!screens || screens.length === 0) return;
      const prev = selScreenChoice.value;
      selScreenChoice.innerHTML = '';
      screens.forEach((s) => {
        const opt = document.createElement('option');
        opt.value = s.index;
        opt.textContent = s.name;
        selScreenChoice.appendChild(opt);
      });
      if (screens.some((s) => String(s.index) === prev)) {
        selScreenChoice.value = prev;
      } else if (screens.length > 1) {
        selScreenChoice.value = '1';
      }
    } catch (e) {}
  }

  window.addEventListener('pywebviewready', () => {
    loadAppVersion();
    loadScreensList();
  });
  setTimeout(() => {
    loadAppVersion();
    loadScreensList();
  }, 350);
  selScreenChoice.onmousedown = loadScreensList;
  selScreenChoice.onfocus = loadScreensList;

  // PVW / PGM Actions
  function loadToPvw(index) {
    if (index < 0 || index >= state.playlist.length) return;
    state.pvwIndex = index;
    const item = state.playlist[index];
    pvwTitle.textContent = item.title;

    if (item.type === 'video') {
      pvwVideo.src = item.url;
      pvwVideo.classList.remove('hidden');
      pvwAudio.src = '';
      pvwCanvas.classList.add('hidden');
      pvwStandby.classList.add('hidden');
      pvwVis.stop();
    } else {
      pvwAudio.src = item.url;
      pvwVideo.src = '';
      pvwVideo.classList.add('hidden');
      pvwCanvas.classList.remove('hidden');
      pvwStandby.classList.add('hidden');
      pvwVis.stop();
      pvwVis.renderOnce();
    }
    renderCueTable();
  }

  function clearPvw() {
    state.pvwIndex = -1;
    pvwVideo.pause();
    pvwAudio.pause();
    pvwVideo.src = '';
    pvwAudio.src = '';
    pvwVideo.classList.add('hidden');
    pvwCanvas.classList.add('hidden');
    pvwStandby.classList.remove('hidden');
    pvwVis.stop();
    pvwTitle.textContent = '선택된 미디어 없음';
  }

  function clearPgm() {
    state.pgmIndex = -1;
    pgmVideo.pause();
    pgmAudio.pause();
    pgmVideo.src = '';
    pgmAudio.src = '';
    pgmVideo.classList.add('hidden');
    pgmCanvas.classList.add('hidden');
    pgmStandby.classList.remove('hidden');
    pgmVis.stop();
    setPlayIcon(false);
    seekSlider.value = 0;
    seekSlider.style.setProperty('--progress', '0%');
    lblCurrentTime.textContent = '00:00';
    lblTotalTime.textContent = '00:00';
    pgmTimeBadge.textContent = '00:00 / 00:00';
    pgmTitle.textContent = '송출 대기 중';
    topNowPlayingText.textContent = '대기 중';
    sync.updateState({ isPlaying: false, mediaSrc: '', mediaName: '', currentTime: 0 });
  }

  function cutToPgm(index = state.pvwIndex, autoPlay = true) {
    if (index < 0 || index >= state.playlist.length) return;
    state.pgmIndex = index;
    const item = state.playlist[index];
    state.mode = item.type;

    btnModeVideo.classList.toggle('active', state.mode === 'video');
    btnModeMusic.classList.toggle('active', state.mode === 'audio');

    if (state.mode === 'video') {
      pgmVideo.src = item.url;
      pgmVideo.classList.remove('hidden');
      pgmAudio.src = '';
      pgmCanvas.classList.add('hidden');
      pgmStandby.classList.add('hidden');
      pgmVis.stop();
    } else {
      pgmAudio.src = item.url;
      pgmVideo.src = '';
      pgmVideo.classList.add('hidden');
      pgmCanvas.classList.remove('hidden');
      pgmStandby.classList.add('hidden');
      if (state.isLiveConnected) {
        pgmVis.stop();
        pgmVis.renderOnce();
      } else {
        pgmVis.start();
      }
    }

    pgmTitle.textContent = item.title;
    topNowPlayingText.textContent = item.title;
    txtTrackTitle.value = item.title;

    state.isLogo = false;
    state.isBlackout = false;
    btnLogoScreen.classList.remove('active');
    btnBlackout.classList.remove('active');
    pgmBlackout.classList.add('hidden');

    const el = getActiveEl();
    const vol = getFinalVolume();
    el.volume = vol;
    updateAudioRouting();

    if (autoPlay) {
      el.play().then(() => setPlayIcon(true)).catch(() => {});
    }

    sync.updateState({
      isPlaying: autoPlay,
      mediaSrc: item.url,
      mediaName: item.title,
      mediaType: state.mode,
      currentTime: 0,
      volume: vol,
      isBlackout: false,
      isLogo: false
    });

    renderCueTable();
  }

  function togglePlay() {
    const el = getActiveEl();
    if (!el.src) {
      if (state.pvwIndex >= 0) cutToPgm(state.pvwIndex, true);
      else if (state.playlist.length > 0) cutToPgm(0, true);
      return;
    }
    if (el.paused) {
      el.play().catch(() => {});
      setPlayIcon(true);
      sync.updateState({ isPlaying: true, currentTime: el.currentTime || 0 });
    } else {
      el.pause();
      setPlayIcon(false);
      sync.updateState({ isPlaying: false, currentTime: el.currentTime || 0 });
    }
  }

  // Time listeners
  function attachTimeListeners(el) {
    el.ontimeupdate = () => {
      if (state.isSeeking) return;
      const cur = formatTime(el.currentTime);
      const tot = formatTime(el.duration);
      lblCurrentTime.textContent = cur;
      lblTotalTime.textContent = tot;
      pgmTimeBadge.textContent = `${cur} / ${tot}`;
      if (el.duration > 0) {
        const pct = (el.currentTime / el.duration) * 100;
        seekSlider.value = pct;
        seekSlider.style.setProperty('--progress', `${pct}%`);
      }
    };
    el.onended = () => {
      if (chkLoopCurrent.checked) {
        el.currentTime = 0;
        el.play().catch(() => {});
        sync.updateState({ currentTime: 0, isPlaying: true });
      } else if (chkAutoNext.checked && state.pgmIndex < state.playlist.length - 1) {
        cutToPgm(state.pgmIndex + 1, true);
      } else {
        setPlayIcon(false);
        sync.updateState({ isPlaying: false });
      }
    };
  }
  attachTimeListeners(pgmVideo);
  attachTimeListeners(pgmAudio);

  // Controls
  btnPlayPause.onclick = togglePlay;
  btnCut.onclick = () => {
    if (state.playlist.length === 0) return;
    cutToPgm(state.pvwIndex >= 0 ? state.pvwIndex : 0, true);
  };

  seekSlider.oninput = () => {
    state.isSeeking = true;
    seekSlider.style.setProperty('--progress', `${seekSlider.value}%`);
    const el = getActiveEl();
    if (el.duration > 0) {
      lblCurrentTime.textContent = formatTime((seekSlider.value / 100) * el.duration);
    }
  };
  seekSlider.onchange = () => {
    const el = getActiveEl();
    if (el.duration > 0) {
      const target = (seekSlider.value / 100) * el.duration;
      el.currentTime = target;
      sync.updateState({ currentTime: target });
    }
    seekSlider.style.setProperty('--progress', `${seekSlider.value}%`);
    state.isSeeking = false;
  };

  function seekBy(delta) {
    const el = getActiveEl();
    if (!el.src) return;
    el.currentTime = Math.max(0, Math.min(el.duration || 0, el.currentTime + delta));
    sync.updateState({ currentTime: el.currentTime });
    if (el.duration > 0) {
      const pct = (el.currentTime / el.duration) * 100;
      seekSlider.value = pct;
      seekSlider.style.setProperty('--progress', `${pct}%`);
    }
  }
  btnRewind10.onclick = () => seekBy(-10);
  btnForward10.onclick = () => seekBy(10);
  btnPrevCue.onclick = () => { if (state.pgmIndex > 0) cutToPgm(state.pgmIndex - 1, true); };
  btnNextCue.onclick = () => { if (state.pgmIndex < state.playlist.length - 1) cutToPgm(state.pgmIndex + 1, true); };

  // Volume
  volSlider.oninput = () => {
    lblVolPercent.textContent = `${volSlider.value}%`;
    volSlider.style.setProperty('--vol-progress', `${volSlider.value}%`);
    const v = getFinalVolume();
    pgmVideo.volume = v;
    pgmAudio.volume = v;
    sync.updateState({ volume: v });
  };
  volSlider.oninput();

  // Emergency switches
  btnDucking.onclick = () => {
    state.isDucked = !state.isDucked;
    btnDucking.classList.toggle('active', state.isDucked);
    volSlider.oninput();
  };
  btnLogoScreen.onclick = () => {
    state.isLogo = !state.isLogo;
    btnLogoScreen.classList.toggle('active', state.isLogo);
    if (state.isLogo) {
      pgmStandby.classList.remove('hidden');
    } else if (state.pgmIndex >= 0) {
      pgmStandby.classList.add('hidden');
    }
    const el = getActiveEl();
    sync.updateState({
      isLogo: state.isLogo,
      currentTime: Number.isFinite(el.currentTime) ? el.currentTime : 0
    });
  };
  btnBlackout.onclick = () => {
    state.isBlackout = !state.isBlackout;
    btnBlackout.classList.toggle('active', state.isBlackout);
    pgmBlackout.classList.toggle('hidden', !state.isBlackout);
    sync.updateState({ isBlackout: state.isBlackout });
  };

  // Mode & Visualizer settings
  btnModeVideo.onclick = () => {
    state.mode = 'video';
    btnModeVideo.classList.add('active');
    btnModeMusic.classList.remove('active');
    if (state.pgmIndex >= 0) sync.updateState({ mediaType: 'video' });
  };
  btnModeMusic.onclick = () => {
    state.mode = 'audio';
    btnModeMusic.classList.add('active');
    btnModeVideo.classList.remove('active');
    if (state.pgmIndex >= 0) sync.updateState({ mediaType: 'audio' });
  };
  selVisTheme.onchange = () => {
    pvwVis.setTheme(selVisTheme.value);
    pgmVis.setTheme(selVisTheme.value);
    if (!pvwCanvas.classList.contains('hidden')) pvwVis.renderOnce();
    if (!pgmCanvas.classList.contains('hidden') && state.isLiveConnected) pgmVis.renderOnce();
    sync.updateState({ visualizerTheme: selVisTheme.value });
  };
  btnApplyTitle.onclick = () => {
    sync.updateState({ mediaName: txtTrackTitle.value });
  };

  // File adding
  btnAddFiles.onclick = () => {
    const a = api();
    if (a && a.open_file_dialog) {
      a.open_file_dialog().then((files) => { if (files) addFiles(files); });
    } else {
      mediaFileInput.click();
    }
  };
  mediaFileInput.onchange = (e) => {
    addFiles(Array.from(e.target.files));
    mediaFileInput.value = '';
  };

  function addFiles(files) {
    if (!files || files.length === 0) return;
    const audioExts = ['.mp3', '.wav', '.flac', '.aac', '.m4a', '.ogg', '.wma', '.mid', '.midi'];
    for (const f of files) {
      const rawPath = typeof f === 'string' ? f : (f.path || f.name);
      const name = rawPath.split(/[\\/]/).pop();
      const dot = name.lastIndexOf('.');
      const ext = dot !== -1 ? name.slice(dot).toLowerCase() : '';
      const isAudio = audioExts.includes(ext);
      const title = dot !== -1 ? name.slice(0, dot) : name;
      const url = typeof f === 'string' ? toMediaUrl(f) : URL.createObjectURL(f);
      state.playlist.push({ name, title, type: isAudio ? 'audio' : 'video', url });
    }
    setActiveTab('queue');
    renderCueTable();
    if (state.pvwIndex === -1 && state.playlist.length > 0) {
      loadToPvw(0);
    }
  }

  function removeItem(idx) {
    const removed = state.playlist.splice(idx, 1)[0];
    if (removed && removed.url && removed.url.startsWith('blob:')) {
      URL.revokeObjectURL(removed.url);
    }
    if (idx < state.pvwIndex) state.pvwIndex -= 1;
    else if (idx === state.pvwIndex) clearPvw();

    if (idx < state.pgmIndex) state.pgmIndex -= 1;
    else if (idx === state.pgmIndex) clearPgm();

    renderCueTable();
  }

  function renderCueTable() {
    cueCount.textContent = String(state.playlist.length);
    if (state.playlist.length === 0) {
      cueList.innerHTML = '<div class="empty-row">등록된 미디어가 없습니다. 파일을 여기로 드래그하거나 [+ 파일 추가]를 누르세요.</div>';
      return;
    }

    cueList.innerHTML = '';
    state.playlist.forEach((item, idx) => {
      const row = document.createElement('div');
      const isPgm = idx === state.pgmIndex;
      const isPvw = idx === state.pvwIndex;
      row.className = 'cue-row' + (isPgm ? ' pgm-active' : isPvw ? ' pvw-active' : '');
      row.draggable = true;

      const colIdx = document.createElement('span');
      colIdx.className = 'col-idx';
      colIdx.textContent = String(idx + 1).padStart(2, '0');

      const colType = document.createElement('span');
      colType.className = 'col-type';
      const badge = document.createElement('span');
      badge.className = `cue-badge ${item.type}`;
      badge.textContent = item.type === 'video' ? 'VID' : 'AUD';
      colType.appendChild(badge);

      const colName = document.createElement('span');
      colName.className = 'col-name';
      colName.textContent = item.title;

      const colState = document.createElement('span');
      colState.className = 'col-state ' + (isPgm ? 'state-pgm' : isPvw ? 'state-pvw' : 'state-idle');
      colState.textContent = isPgm ? 'ON AIR' : isPvw ? 'READY' : '-';

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-row-del';
      delBtn.title = '삭제';
      delBtn.textContent = '✕';

      row.appendChild(colIdx);
      row.appendChild(colType);
      row.appendChild(colName);
      row.appendChild(colState);
      row.appendChild(delBtn);

      row.onclick = (e) => {
        if (e.target === delBtn) {
          removeItem(idx);
          return;
        }
        loadToPvw(idx);
      };
      row.ondblclick = () => cutToPgm(idx, true);

      // Drag reorder within table
      row.ondragstart = (e) => {
        state.dragIndex = idx;
        row.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
      };
      row.ondragend = () => {
        state.dragIndex = -1;
        row.classList.remove('dragging');
      };
      row.ondragover = (e) => {
        if (state.dragIndex >= 0 && state.dragIndex !== idx) {
          e.preventDefault();
        }
      };
      row.ondrop = (e) => {
        if (state.dragIndex < 0 || state.dragIndex === idx) return;
        e.preventDefault();
        e.stopPropagation();
        const moved = state.playlist.splice(state.dragIndex, 1)[0];
        state.playlist.splice(idx, 0, moved);
        const remap = (cur) => {
          if (cur === state.dragIndex) return idx;
          if (state.dragIndex < cur && cur <= idx) return cur - 1;
          if (idx <= cur && cur < state.dragIndex) return cur + 1;
          return cur;
        };
        state.pvwIndex = remap(state.pvwIndex);
        state.pgmIndex = remap(state.pgmIndex);
        state.dragIndex = -1;
        renderCueTable();
      };

      cueList.appendChild(row);
    });
  }

  btnClearCue.onclick = () => {
    state.playlist.forEach((item) => {
      if (item.url && item.url.startsWith('blob:')) URL.revokeObjectURL(item.url);
    });
    state.playlist = [];
    clearPvw();
    clearPgm();
    renderCueTable();
  };

  // File drag & drop onto window
  window.addEventListener('dragover', (e) => {
    if (state.dragIndex >= 0) return;
    e.preventDefault();
    dropZone.classList.add('drag-over');
  });
  window.addEventListener('dragleave', (e) => {
    if (e.clientX <= 0 || e.clientY <= 0) dropZone.classList.remove('drag-over');
  });
  window.addEventListener('drop', (e) => {
    dropZone.classList.remove('drag-over');
    if (state.dragIndex >= 0) return;
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addFiles(Array.from(e.dataTransfer.files));
    }
  });

  // Live window toggle
  btnOpenLive.onclick = async () => {
    const idx = parseInt(selScreenChoice.value, 10) || 0;
    const a = api();
    if (a && a.toggle_live_window) {
      const opened = await a.toggle_live_window(idx);
      setLiveUI(opened);
    } else {
      await displayManager.openLiveWindow();
    }
  };

  sync.subscribe((type, data) => {
    if (type === 'LIVE_STATUS_CHANGE') {
      setLiveUI(data.connected);
    } else if (type === 'REQUEST_STATE') {
      // Refresh live playback time before sync replies to newly opened live window
      const el = getActiveEl();
      sync.lastState = {
        ...sync.lastState,
        currentTime: Number.isFinite(el.currentTime) ? el.currentTime : 0,
        isPlaying: Boolean(el.src && !el.paused),
        volume: getFinalVolume(),
        isLogo: state.isLogo,
        isBlackout: state.isBlackout
      };
    }
  });

  // Keyboard-first booth shortcuts
  window.addEventListener('keydown', (e) => {
    const tag = e.target.tagName;
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag) || e.target.isContentEditable) return;

    if (e.code === 'Space') {
      e.preventDefault();
      togglePlay();
    } else if (e.code === 'Enter') {
      e.preventDefault();
      btnCut.click();
    } else if (e.code === 'ArrowDown') {
      e.preventDefault();
      if (state.playlist.length > 0) {
        loadToPvw(Math.min(state.playlist.length - 1, state.pvwIndex + 1));
      }
    } else if (e.code === 'ArrowUp') {
      e.preventDefault();
      if (state.playlist.length > 0) {
        loadToPvw(Math.max(0, state.pvwIndex - 1));
      }
    } else if (e.code === 'KeyB') {
      btnBlackout.click();
    } else if (e.code === 'KeyL') {
      btnLogoScreen.click();
    } else if (e.code === 'KeyD') {
      btnDucking.click();
    } else if (e.code === 'KeyN') {
      btnNextCue.click();
    } else if (e.code === 'KeyP') {
      btnPrevCue.click();
    } else if (e.code === 'ArrowLeft') {
      btnRewind10.click();
    } else if (e.code === 'ArrowRight') {
      btnForward10.click();
    }
  });
});
