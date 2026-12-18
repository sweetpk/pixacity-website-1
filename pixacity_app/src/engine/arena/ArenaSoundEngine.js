const ARENA_SOUND_URLS = {
  rifle_shot: './sounds/arena/rifle_shot.mp3',
  rifle_reload: './sounds/arena/rifle_reload.mp3',
  grenade_explosion: './sounds/arena/grenade_explosion.mp3',
};

const _cachedRawAudio = new Map();

/**
 * Hybrid Web Audio sound engine for Arena Shooter:
 * Uses recorded rifle/grenade clips + lightweight procedural SFX.
 */
export class ArenaSoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.volume = 0.72;
    this.muted = false;
    this.noiseBuffer = null;
    this.rawAudio = {};
    this.buffers = {};
    this.decoding = new Set();
    this.decodeFailed = new Set();
    this._allDecoded = false;
    this.activeReloadSource = null;
    this.disposed = false;
  }

  async preload() {
    const entries = Object.entries(ARENA_SOUND_URLS);
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          if (_cachedRawAudio.has(key)) {
            this.rawAudio[key] = _cachedRawAudio.get(key);
            return;
          }
          const res = await fetch(url);
          if (!res.ok) return;
          const buf = await res.arrayBuffer();
          _cachedRawAudio.set(key, buf);
          this.rawAudio[key] = buf;
        } catch {
          // Fallback to procedural SFX if fetch fails
        }
      })
    );
  }

  _decodePending() {
    if (!this.ctx || this.disposed || this._allDecoded) return;
    let remaining = 0;
    for (const key in this.rawAudio) {
      if (this.buffers[key] || this.decodeFailed.has(key)) continue;
      remaining += 1;
      if (this.decoding.has(key)) continue;
      const ab = this.rawAudio[key];
      this.decoding.add(key);
      this.ctx
        .decodeAudioData(ab.slice(0))
        .then((decoded) => {
          if (!this.disposed) this.buffers[key] = decoded;
        })
        .catch(() => {
          this.decodeFailed.add(key);
        })
        .finally(() => this.decoding.delete(key));
    }
    if (remaining === 0 && Object.keys(this.rawAudio).length > 0) {
      this._allDecoded = true;
    }
  }

  setPaused(paused) {
    if (!this.ctx || this.disposed) return;
    if (paused) {
      if (this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    } else if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
      this.ctx.resume().catch(() => {});
    }
  }

  init() {
    if (this.disposed) return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
        this.ctx.resume().catch(() => {});
      }
      if (!this._allDecoded) this._decodePending();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(this.ctx.destination);

    const len = Math.floor(this.ctx.sampleRate * 1.2);
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this._decodePending();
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

  _jitter(base, amt = 0.05) {
    return base * (1 + (Math.random() * 2 - 1) * amt);
  }

  _playSample(key, gainVal = 0.72, rateJitter = 0.04, trackReload = false) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.buffers[key] || this.muted) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[key];
    src.playbackRate.value = trackReload ? 1.0 : this._jitter(1.0, rateJitter);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, gainVal), this.ctx.currentTime);
    src.connect(g);
    g.connect(this.master);

    if (trackReload) {
      this.stopReload();
      this.activeReloadSource = src;
      src.onended = () => {
        if (this.activeReloadSource === src) this.activeReloadSource = null;
      };
    }

    src.start(this.ctx.currentTime);
    return true;
  }

  stopReload() {
    if (this.activeReloadSource) {
      try {
        this.activeReloadSource.stop();
      } catch {
        // Ignore if already stopped
      }
      this.activeReloadSource = null;
    }
  }

  _noise(duration, filterType, freq, q = 1, gainVal = 0.5, delay = 0) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = q;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  _osc(type, fStart, fEnd, duration, gainVal = 0.4, delay = 0) {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(fStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t + duration);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);

    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  playRifle(distGain = 1.0) {
    this.init();
    if (!this.ctx) return;
    const atten = Math.pow(Math.max(0, distGain), 1.35);
    if (atten < 0.025) return;
    if (this._playSample('rifle_shot', 0.62 * atten, 0.045)) return;
    const g = 0.52 * atten;
    const p = this._jitter(1, 0.055);
    this._osc('sawtooth', 210 * p, 48 * p, 0.09, g * 0.65);
    this._noise(0.07, 'bandpass', 1900 * p, 0.8, g * 0.9);
    this._noise(0.16, 'lowpass', 750 * p, 0.7, g * 0.6);
  }

  playReload(distGain = 1.0, trackActive = true) {
    this.init();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const g = 0.68 * Math.max(0, distGain);
    if (g < 0.03) return;
    if (this._playSample('rifle_reload', g, 0, trackActive)) return;
    this._noise(0.04, 'bandpass', 2400, 3.0, 0.28 * distGain, 0.05);
    this._noise(0.05, 'bandpass', 1900, 2.5, 0.34 * distGain, 0.65);
    this._noise(0.04, 'bandpass', 3100, 3.0, 0.30 * distGain, 0.95);
  }

  playGrenadePin(distGain = 1.0) {
    this.init();
    if (!this.ctx) return;
    const g = 0.42 * distGain;
    if (g < 0.02) return;
    this._osc('sine', 2400, 3100, 0.035, g * 0.5);
    this._noise(0.06, 'bandpass', 3200, 2.4, g * 0.7, 0.03);
    this._noise(0.08, 'bandpass', 1400, 1.2, g * 0.5, 0.08);
  }

  playExplosion(distGain = 1.0) {
    this.init();
    if (!this.ctx) return;
    const atten = Math.pow(Math.max(0, distGain), 1.15);
    if (atten < 0.02) return;
    if (this._playSample('grenade_explosion', 0.86 * atten, 0.04)) return;
    const g = 0.92 * atten;
    const p = this._jitter(1, 0.05);
    this._osc('sine', 115 * p, 24 * p, 0.48, g);
    this._osc('triangle', 85 * p, 20 * p, 0.52, g * 0.75);
    this._noise(0.45, 'lowpass', 950 * p, 0.5, g);
  }

  playKnifeSlash(distGain = 1.0) {
    this.init();
    if (!this.ctx) return;
    const g = 0.45 * distGain;
    if (g < 0.02) return;
    const p = this._jitter(1, 0.06);
    this._noise(0.11, 'bandpass', 2400 * p, 1.8, g);
    this._osc('sine', 520 * p, 160 * p, 0.08, g * 0.3);
  }

  playKnifeHit() {
    this.init();
    if (!this.ctx) return;
    this._osc('sawtooth', 260, 55, 0.11, 0.52);
    this._noise(0.09, 'bandpass', 1100, 1.2, 0.55);
  }

  playHitmarker(headshot = false, kill = false) {
    this.init();
    if (!this.ctx) return;
    const p = this._jitter(1, 0.04);
    if (headshot) {
      this._osc('triangle', 1450 * p, 920 * p, 0.07, 0.44);
      this._noise(0.04, 'highpass', 3200, 1.0, 0.36);
    } else {
      this._osc('sine', 780 * p, 520 * p, 0.045, 0.28);
    }
    if (kill) {
      this._osc('sine', 980, 1320, 0.09, 0.25, 0.03);
    }
  }

  playGore(distGain = 1.0) {
    this.init();
    if (!this.ctx) return;
    const g = 0.68 * distGain;
    if (g < 0.03) return;
    this._noise(0.055, 'highpass', 2400, 1.4, g * 0.8);
    this._noise(0.20, 'bandpass', 620, 1.6, g * 0.9);
    this._osc('sawtooth', 145, 38, 0.15, g * 0.55);
  }

  playKillStreak(streak = 2) {
    this.init();
    if (!this.ctx) return;
    const base = 520 + Math.min(streak, 5) * 90;
    this._osc('triangle', base, base * 1.25, 0.12, 0.25);
    this._osc('sine', base * 1.5, base * 1.8, 0.18, 0.22, 0.07);
  }

  playImpact(distGain = 1.0) {
    this.init();
    if (!this.ctx) return;
    const g = 0.24 * distGain;
    if (g < 0.02) return;
    this._noise(0.04, 'bandpass', 1600, 1.0, g);
  }

  playSwitch() {
    this.init();
    if (!this.ctx) return;
    this._noise(0.03, 'bandpass', 2600, 2.5, 0.22);
  }

  playFootstep(vol = 1.0) {
    this.init();
    if (!this.ctx) return;
    const g = 0.14 * vol;
    this._noise(0.04, 'lowpass', 420, 1.0, g);
    this._osc('sine', 95, 50, 0.04, g * 0.55);
  }

  playHurt() {
    this.init();
    if (!this.ctx) return;
    this._osc('sawtooth', 140, 62, 0.11, 0.32);
    this._noise(0.08, 'lowpass', 580, 1.0, 0.28);
  }

  playPickup() {
    this.init();
    if (!this.ctx) return;
    this._osc('sine', 620, 920, 0.08, 0.24);
    this._osc('sine', 920, 1240, 0.11, 0.24, 0.06);
  }

  dispose() {
    this.disposed = true;
    this.stopReload();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.buffers = {};
    this.rawAudio = {};
  }
}
