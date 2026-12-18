/**
 * Lightweight procedural Web Audio game-show SFX engine for Obstacle Rush.
 */
export class ObstacleSoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.volume = 0.8;
    this.muted = false;
    this.disposed = false;
  }

  init() {
    if (this.disposed) return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(this.ctx.destination);

    const len = Math.floor(this.ctx.sampleRate * 0.6);
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1.5, Number(v) || 0));
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  pause() {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  resume() {
    if (this.ctx && (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted')) {
      this.ctx.resume().catch(() => {});
    }
  }

  _osc(type, f0, f1, dur, gainVal = 0.25, delay = 0) {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, gainVal), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _noise(dur, filterFreq, gainVal = 0.2, delay = 0) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(filterFreq, t);
    f.Q.value = 1.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, gainVal), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  playCountdownBeep(isGo = false) {
    this.init();
    if (isGo) {
      this._osc('triangle', 523.25, 523.25, 0.26, 0.34, 0.0);
      this._osc('triangle', 659.25, 659.25, 0.26, 0.30, 0.05);
      this._osc('triangle', 783.99, 1046.5, 0.36, 0.34, 0.10);
    } else {
      this._osc('sine', 440, 420, 0.16, 0.28);
    }
  }

  playJump() {
    this.init();
    this._osc('sine', 240, 560, 0.14, 0.22);
  }

  playLand(intensity = 0.6) {
    this.init();
    const g = Math.min(0.32, 0.1 + intensity * 0.2);
    this._osc('triangle', 135, 58, 0.10, g);
    this._noise(0.08, 420, g * 0.7);
  }

  playFootstep(running = false) {
    this.init();
    const jitter = 0.92 + Math.random() * 0.16;
    const g = running ? 0.085 : 0.055;
    this._noise(0.04, (running ? 760 : 620) * jitter, g);
    this._osc('triangle', 128 * jitter, 68 * jitter, 0.042, g * 0.75);
  }

  playPushWhoosh() {
    this.init();
    this._noise(0.14, 1450, 0.22);
    this._osc('sine', 280, 140, 0.11, 0.16);
  }

  playPushHit() {
    this.init();
    // Comic slap + cartoony boing
    this._noise(0.09, 2200, 0.34);
    this._osc('triangle', 220, 480, 0.14, 0.32);
    this._osc('sine', 160, 75, 0.16, 0.28, 0.03);
  }

  playHazardBonk() {
    this.init();
    this._osc('sawtooth', 190, 72, 0.22, 0.28);
    this._osc('sine', 420, 190, 0.18, 0.26, 0.02);
    this._noise(0.12, 900, 0.26);
  }

  playBouncyBoing() {
    this.init();
    this._osc('sine', 260, 720, 0.22, 0.28);
    this._osc('triangle', 380, 590, 0.16, 0.16, 0.03);
  }

  playGetupPop() {
    this.init();
    this._osc('sine', 310, 620, 0.13, 0.18);
  }

  playStoneWarn() {
    this.init();
    this._osc('square', 220, 165, 0.09, 0.12);
    this._noise(0.08, 600, 0.15);
  }

  playStoneDrop() {
    this.init();
    this._osc('triangle', 240, 75, 0.22, 0.20);
  }

  playCheckpoint() {
    this.init();
    this._osc('triangle', 523.25, 523.25, 0.14, 0.24, 0.0);
    this._osc('triangle', 659.25, 659.25, 0.14, 0.24, 0.08);
    this._osc('triangle', 783.99, 783.99, 0.24, 0.26, 0.16);
  }

  playVoidFall() {
    this.init();
    this._osc('sine', 580, 140, 0.42, 0.22);
  }

  playRespawnPop() {
    this.init();
    this._osc('sine', 340, 760, 0.18, 0.24);
  }

  playFinishFanfare(isWinner = true) {
    this.init();
    const notes = isWinner ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25, 880];
    notes.forEach((f, idx) => {
      this._osc('triangle', f, f, 0.34, 0.28, idx * 0.1);
    });
  }

  dispose() {
    this.disposed = true;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.master = null;
    this.noiseBuffer = null;
  }
}
