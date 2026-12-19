/**
 * Live Display Screen Sync Receiver (Showtime-Hardened v3.0.1)
 * Clean media teardown, metadata-safe seek, blackout & logo layering
 */
document.addEventListener('DOMContentLoaded', () => {
  const sync = new MediaSync(true);

  const liveVideo = document.getElementById('liveVideo');
  const liveAudio = document.getElementById('liveAudio');
  const liveCanvas = document.getElementById('liveVisualizerCanvas');
  const liveStandby = document.getElementById('liveStandbyScreen');
  const liveBlackout = document.getElementById('liveBlackoutOverlay');

  const visualizer = new AudioVisualizer(liveCanvas, liveAudio);

  let currentSrc = '';
  let currentType = 'video';
  let pendingSeekTime = null;

  function stopMedia(el) {
    try {
      el.pause();
    } catch (e) {}
    el.removeAttribute('src');
    el.load();
  }

  function applySafeVolume(el, vol) {
    el.muted = false;
    if (typeof vol === 'number' && Number.isFinite(vol)) {
      el.volume = Math.max(0, Math.min(1, vol));
    }
  }

  function applyPendingSeek(el) {
    if (pendingSeekTime === null || !Number.isFinite(pendingSeekTime)) return;
    if (el.readyState >= 1) {
      try {
        el.currentTime = Math.max(0, pendingSeekTime);
      } catch (e) {}
      pendingSeekTime = null;
    }
  }

  liveVideo.addEventListener('loadedmetadata', () => applyPendingSeek(liveVideo));
  liveAudio.addEventListener('loadedmetadata', () => applyPendingSeek(liveAudio));

  sync.subscribe((type, state) => {
    if (type !== 'STATE_UPDATE') return;

    // 1. Emergency Blackout (always highest z-index)
    liveBlackout.classList.toggle('hidden', !state.isBlackout);

    // 2. Empty media -> clean standby
    if (!state.mediaSrc) {
      currentSrc = '';
      pendingSeekTime = null;
      liveStandby.classList.remove('hidden');
      liveVideo.classList.add('hidden');
      liveCanvas.classList.add('hidden');
      stopMedia(liveVideo);
      stopMedia(liveAudio);
      visualizer.stop();
      return;
    }

    // 3. Logo / Standby overlay (pause media cleanly without wiping src)
    if (state.isLogo) {
      liveStandby.classList.remove('hidden');
      liveVideo.classList.add('hidden');
      liveCanvas.classList.add('hidden');
      liveVideo.pause();
      liveAudio.pause();
      visualizer.stop();
      return;
    }
    liveStandby.classList.add('hidden');

    // 4. Media switch
    const nextType = state.mediaType === 'audio' ? 'audio' : 'video';
    if (currentSrc !== state.mediaSrc || currentType !== nextType) {
      currentSrc = state.mediaSrc;
      currentType = nextType;
      pendingSeekTime = Number.isFinite(state.currentTime) && state.currentTime > 0.2 ? state.currentTime : null;

      if (currentType === 'video') {
        stopMedia(liveAudio);
        visualizer.stop();
        liveCanvas.classList.add('hidden');
        liveVideo.src = currentSrc;
        liveVideo.classList.remove('hidden');
      } else {
        stopMedia(liveVideo);
        liveVideo.classList.add('hidden');
        liveAudio.src = currentSrc;
        liveCanvas.classList.remove('hidden');
        visualizer.start();
      }
    }

    // 5. Visualizer theme
    if (state.visualizerTheme) {
      visualizer.setTheme(state.visualizerTheme);
    }

    // 6. Primary Audio Output
    const targetEl = currentType === 'video' ? liveVideo : liveAudio;
    applySafeVolume(targetEl, state.volume);

    // 7. Time Sync (threshold 0.25s to avoid micro-stutters)
    if (Number.isFinite(state.currentTime)) {
      if (targetEl.readyState >= 1) {
        if (Math.abs(targetEl.currentTime - state.currentTime) > 0.25) {
          try {
            targetEl.currentTime = Math.max(0, state.currentTime);
          } catch (e) {}
        }
      } else {
        pendingSeekTime = state.currentTime;
      }
    }

    // 8. Play / Pause
    if (state.isPlaying) {
      if (targetEl.paused) {
        targetEl.play().catch((err) => console.warn('[Live] Play notice:', err));
      }
    } else {
      if (!targetEl.paused) {
        targetEl.pause();
      }
    }
  });
});
