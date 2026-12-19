/**
 * Lightweight Audio Visualizer Engine (Web Audio API & HTML5 Canvas)
 * Optimized: 30fps cap, zero shadowBlur, cached gradients, reduced FFT/particle count
 */
class AudioVisualizer {
  constructor(canvasElement, audioElement) {
    this.canvas = canvasElement;
    this.ctx = canvasElement ? canvasElement.getContext('2d') : null;
    this.audio = audioElement;
    this.audioCtx = null;
    this.analyser = null;
    this.source = null;
    this.dataArray = null;
    this.animationId = null;
    this.lastFrameTime = 0;
    this.frameInterval = 1000 / 30; // 30fps cap for low CPU/GPU usage
    this.theme = 'bars'; // 'bars' | 'wave' | 'particles' | 'ambient'
    this.colorTheme = 'cyan';
    this.particles = [];
    this.cachedGradient = null;
    this.cachedGradKey = '';
    this.isInitialized = false;

    this.initParticles();
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }

  resize() {
    if (!this.canvas) return;
    const w = this.canvas.parentElement ? this.canvas.parentElement.clientWidth : window.innerWidth;
    const h = this.canvas.parentElement ? this.canvas.parentElement.clientHeight : window.innerHeight;
    if (w > 0 && h > 0 && (this.canvas.width !== w || this.canvas.height !== h)) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.cachedGradient = null;
      this.cachedGradKey = '';
    }
  }

  initAudioContext() {
    if (this.isInitialized && this.analyser) return;
    if (!this.audio) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!this.audioCtx) {
        this.audioCtx = new AudioContextClass();
      }
      if (!this.analyser) {
        this.analyser = this.audioCtx.createAnalyser();
        this.analyser.fftSize = 128; // 64 bins (half the cost of 256)
        this.analyser.smoothingTimeConstant = 0.78;
      }

      if (!this.source) {
        this.source = this.audioCtx.createMediaElementSource(this.audio);
        this.source.connect(this.analyser);
        this.analyser.connect(this.audioCtx.destination);
      }

      this.dataArray = new Uint8Array(this.analyser.frequencyBinCount);
      this.isInitialized = true;
    } catch (err) {
      console.warn('[Visualizer] Web Audio API initialization notice:', err);
    }
  }

  initParticles() {
    this.particles = [];
    const count = 32;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: Math.random(),
        y: Math.random(),
        radius: Math.random() * 2.5 + 1.2,
        vx: (Math.random() - 0.5) * 0.0012,
        vy: (Math.random() - 0.5) * 0.0012,
        alpha: Math.random() * 0.55 + 0.35,
        colorIndex: i % 3
      });
    }
  }

  setTheme(theme) {
    this.theme = theme;
  }

  setColorTheme(color) {
    if (this.colorTheme !== color) {
      this.colorTheme = color;
      this.cachedGradient = null;
      this.cachedGradKey = '';
    }
  }

  start() {
    this.resize();
    this.initAudioContext();
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    if (!this.animationId) {
      this.lastFrameTime = 0;
      this.render(0);
    }
  }

  renderOnce() {
    this.resize();
    if (!this.canvas || !this.ctx || this.canvas.width === 0 || this.canvas.height === 0) return;
    this.drawFrame(performance.now() * 0.002);
  }

  stop() {
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
  }

  getColorStops() {
    switch (this.colorTheme) {
      case 'purple':
        return ['#a855f7', '#ec4899', '#6366f1'];
      case 'emerald':
        return ['#10b981', '#06b6d4', '#3b82f6'];
      case 'sunset':
        return ['#f59e0b', '#ef4444', '#ec4899'];
      case 'cyan':
      default:
        return ['#06b6d4', '#3b82f6', '#8b5cf6'];
    }
  }

  getBarGradient(w, h, colors) {
    const key = `${w}x${h}:${this.colorTheme}`;
    if (!this.cachedGradient || this.cachedGradKey !== key) {
      const grad = this.ctx.createLinearGradient(0, h, 0, h * 0.3);
      grad.addColorStop(0, colors[0]);
      grad.addColorStop(0.5, colors[1]);
      grad.addColorStop(1, colors[2]);
      this.cachedGradient = grad;
      this.cachedGradKey = key;
    }
    return this.cachedGradient;
  }

  render(now) {
    this.animationId = requestAnimationFrame((ts) => this.render(ts));
    if (document.hidden || !this.canvas || !this.ctx) return;
    if (this.canvas.width === 0 || this.canvas.height === 0) return;

    if (now - this.lastFrameTime < this.frameInterval) return;
    this.lastFrameTime = now;

    this.drawFrame(now * 0.002);
  }

  drawFrame(time) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    this.ctx.clearRect(0, 0, w, h);

    let hasAudioData = false;
    let avgFreq = 0;
    if (this.analyser && this.dataArray && this.audio && !this.audio.paused) {
      this.analyser.getByteFrequencyData(this.dataArray);
      let sum = 0;
      for (let i = 0; i < this.dataArray.length; i++) {
        sum += this.dataArray[i];
      }
      avgFreq = sum / this.dataArray.length;
      hasAudioData = avgFreq > 0;
    }

    switch (this.theme) {
      case 'bars':
        this.renderBars(w, h, hasAudioData, avgFreq, time);
        break;
      case 'wave':
        this.renderWave(w, h, hasAudioData, avgFreq, time);
        break;
      case 'particles':
        this.renderParticles(w, h, hasAudioData, avgFreq);
        break;
      case 'ambient':
      default:
        this.renderAmbient(w, h, hasAudioData, avgFreq, time);
        break;
    }
  }

  renderBars(w, h, hasAudio, avgFreq, time) {
    const ctx = this.ctx;
    const barCount = 32;
    const step = w / barCount;
    const barWidth = step * 0.65;
    const gap = step * 0.35;
    const colors = this.getColorStops();
    const gradient = this.getBarGradient(w, h, colors);

    ctx.fillStyle = gradient;
    for (let i = 0; i < barCount; i++) {
      let val;
      if (hasAudio && this.dataArray) {
        const binIndex = Math.floor((i / barCount) * (this.dataArray.length * 0.75));
        val = this.dataArray[binIndex] / 255;
      } else {
        val = (Math.sin(time + i * 0.25) * 0.5 + 0.5) * 0.14 + 0.06;
      }

      const barHeight = Math.max(6, val * h * 0.55);
      const x = i * step + gap * 0.5;
      const y = h - barHeight - 16;
      ctx.fillRect(x, y, barWidth, barHeight);
    }

    // Top highlight caps in a single style pass
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (let i = 0; i < barCount; i++) {
      let val;
      if (hasAudio && this.dataArray) {
        const binIndex = Math.floor((i / barCount) * (this.dataArray.length * 0.75));
        val = this.dataArray[binIndex] / 255;
      } else {
        val = (Math.sin(time + i * 0.25) * 0.5 + 0.5) * 0.14 + 0.06;
      }
      const barHeight = Math.max(6, val * h * 0.55);
      const x = i * step + gap * 0.5;
      const y = h - barHeight - 16;
      ctx.fillRect(x, y, barWidth, 3);
    }
  }

  renderWave(w, h, hasAudio, avgFreq, time) {
    const ctx = this.ctx;
    const colors = this.getColorStops();
    const midY = h * 0.6;
    const points = 36;

    for (let layer = 0; layer < 2; layer++) {
      ctx.beginPath();
      const amp = (hasAudio ? (avgFreq / 255) * 110 : 22) * (1 + layer * 0.35);
      for (let i = 0; i <= points; i++) {
        const x = (i / points) * w;
        const y = midY + Math.sin(i * 0.2 + time * (1 + layer * 0.45)) * amp * Math.sin((i / points) * Math.PI);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = colors[layer % colors.length];
      ctx.lineWidth = 3 + layer * 1.5;
      ctx.globalAlpha = 0.55 + layer * 0.3;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  renderParticles(w, h, hasAudio, avgFreq) {
    const ctx = this.ctx;
    const colors = this.getColorStops();
    const boost = hasAudio ? (avgFreq / 255) * 2.0 : 0.4;

    for (let idx = 0; idx < this.particles.length; idx++) {
      const p = this.particles[idx];
      p.x += p.vx * (1 + boost);
      p.y += p.vy * (1 + boost);

      if (p.x < 0) p.x = 1;
      if (p.x > 1) p.x = 0;
      if (p.y < 0) p.y = 1;
      if (p.y > 1) p.y = 0;

      const extra = (hasAudio && this.dataArray) ? (this.dataArray[idx % this.dataArray.length] / 255) * 1.2 : 0;
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, p.radius * (1 + extra), 0, Math.PI * 2);
      ctx.fillStyle = colors[p.colorIndex];
      ctx.globalAlpha = p.alpha;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  renderAmbient(w, h, hasAudio, avgFreq, time) {
    const ctx = this.ctx;
    const colors = this.getColorStops();
    const centerX = w / 2;
    const centerY = h / 2;
    const baseRadius = Math.min(w, h) * 0.22;
    const pulse = hasAudio ? (avgFreq / 255) * 40 : Math.sin(time) * 12;
    const outerR = baseRadius + pulse + 60;

    const radGrad = ctx.createRadialGradient(centerX, centerY, baseRadius * 0.2, centerX, centerY, outerR);
    radGrad.addColorStop(0, colors[0]);
    radGrad.addColorStop(0.5, colors[1]);
    radGrad.addColorStop(1, 'transparent');

    ctx.fillStyle = radGrad;
    ctx.beginPath();
    ctx.arc(centerX, centerY, outerR, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(centerX, centerY, baseRadius + pulse * 0.45, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

window.AudioVisualizer = AudioVisualizer;
