/**
 * Classy, warm, subtle procedural Web Audio UI, world & mini-game SFX engine
 * for Pixacity (zero external audio asset fetches; syncs with master speaker controls).
 */
export class AppSoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.volume = 0.72;
    this.muted = false;
    this.disposed = false;
    this._delegatedBound = false;
    this._lastClickAt = 0;
    this._lastClackAt = 0;
    this._lastWallAt = 0;
    this._onUserUnlock = null;
    this._onDelegatedButton = null;
  }

  _bindGlobalHooks() {
    if (typeof window === 'undefined' || typeof document === 'undefined' || this._delegatedBound) {
      return;
    }
    this._delegatedBound = true;

    this._onUserUnlock = () => {
      if (this.ctx && (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted')) {
        this.ctx.resume().catch(() => {});
      }
    };

    // Subtle matte tactile click on general UI buttons (excludes 3D combat/rush HUDs)
    this._onDelegatedButton = (e) => {
      const btn = e.target?.closest?.('button:not(:disabled):not([data-no-sfx])');
      if (!btn) return;
      if (btn.closest?.('.arena-hud, .rush-hud')) return;
      this.playClick();
    };

    window.addEventListener('pointerdown', this._onUserUnlock, { passive: true });
    window.addEventListener('keydown', this._onUserUnlock, { passive: true });
    document.addEventListener('pointerdown', this._onDelegatedButton, { passive: true, capture: true });
  }

  init() {
    if (this.disposed || typeof window === 'undefined') return null;
    this._bindGlobalHooks();

    if (this.ctx) {
      if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume * 0.55;
    this.master.connect(this.ctx.destination);

    // Pre-bake 0.5s soft white noise buffer
    const len = Math.floor(this.ctx.sampleRate * 0.5);
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }

    if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  attachGlobalUIHooks() {
    this._bindGlobalHooks();
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, Number(vol) || 0));
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(
        this.muted ? 0 : this.volume * 0.55,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(
        this.muted ? 0 : this.volume * 0.55,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  _canPlay() {
    if (this.disposed || this.muted || this.volume <= 0.01) return false;
    const ctx = this.init();
    return Boolean(ctx && ctx.state === 'running');
  }

  _tone(type, f0, f1, dur, gainVal = 0.14, delay = 0, attack = 0.004) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, f0), t);
    if (f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    }

    const g = this.ctx.createGain();
    const peak = Math.max(0.001, gainVal);
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.min(attack, dur * 0.4));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);

    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.015);
  }

  _filteredNoise(dur, filterType, freq, q, gainVal = 0.08, delay = 0) {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.setValueAtTime(q, t);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, gainVal), t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.015);
  }

  // ---- Classy App & UI Feedback ----
  playClick() {
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    if (now - this._lastClickAt < 45) return;
    this._lastClickAt = now;
    this._tone('sine', 640, 420, 0.026, 0.065, 0, 0.002);
  }

  playToggle(on = true) {
    if (on) {
      this._tone('sine', 520, 680, 0.055, 0.08, 0, 0.003);
      this._tone('triangle', 780, 780, 0.065, 0.055, 0.03, 0.003);
    } else {
      this._tone('sine', 580, 420, 0.06, 0.075, 0, 0.003);
    }
  }

  playModalOpen() {
    this._tone('sine', 440, 440, 0.14, 0.065, 0.0, 0.008);
    this._tone('triangle', 659.25, 659.25, 0.18, 0.055, 0.035, 0.008);
  }

  playModalClose() {
    this._tone('sine', 523.25, 392.0, 0.11, 0.055, 0, 0.004);
  }

  playToast(kind = 'info') {
    if (kind === 'success') {
      this._tone('sine', 587.33, 587.33, 0.16, 0.075, 0, 0.005);
      this._tone('triangle', 880, 880, 0.22, 0.065, 0.065, 0.006);
    } else if (kind === 'warning') {
      this._tone('triangle', 392, 349.23, 0.12, 0.07, 0, 0.004);
      this._tone('triangle', 349.23, 311.13, 0.14, 0.06, 0.085, 0.004);
    } else {
      this._tone('sine', 659.25, 659.25, 0.15, 0.055, 0, 0.005);
    }
  }

  playRoomJoin() {
    this._tone('sine', 523.25, 523.25, 0.18, 0.075, 0.0, 0.008);
    this._tone('sine', 659.25, 659.25, 0.18, 0.075, 0.06, 0.008);
    this._tone('triangle', 783.99, 783.99, 0.28, 0.08, 0.12, 0.008);
  }

  playRoomLeave() {
    this._tone('sine', 659.25, 523.25, 0.14, 0.065, 0.0, 0.005);
    this._tone('sine', 440, 349.23, 0.20, 0.06, 0.07, 0.005);
  }

  playScreenShare(started = true) {
    if (started) {
      this._tone('sine', 493.88, 739.99, 0.18, 0.08, 0, 0.006);
      this._tone('triangle', 987.77, 987.77, 0.22, 0.055, 0.06, 0.008);
    } else {
      this._tone('sine', 659.25, 440, 0.14, 0.06, 0, 0.005);
    }
  }

  // ---- Hangout 3D World Locomotion & Seating ----
  playFootstep(running = false) {
    const pitchJitter = 0.92 + Math.random() * 0.16;
    const freq = (running ? 460 : 390) * pitchJitter;
    const gain = running ? 0.065 : 0.044;
    this._filteredNoise(0.036, 'lowpass', freq, 0.9, gain);
    this._tone('sine', 110 * pitchJitter, 58 * pitchJitter, 0.038, gain * 0.85, 0, 0.002);
  }

  playJump() {
    this._tone('sine', 210, 360, 0.11, 0.075, 0, 0.005);
    this._filteredNoise(0.07, 'bandpass', 720, 1.1, 0.035);
  }

  playLand() {
    this._tone('sine', 120, 56, 0.075, 0.085, 0, 0.003);
    this._filteredNoise(0.055, 'lowpass', 360, 0.8, 0.055);
  }

  playSit(sitting = true) {
    if (sitting) {
      this._filteredNoise(0.09, 'lowpass', 320, 0.8, 0.065);
      this._tone('sine', 180, 125, 0.09, 0.06, 0, 0.006);
    } else {
      this._tone('sine', 190, 290, 0.085, 0.055, 0, 0.005);
    }
  }

  // ---- Mini-Games SFX ----
  playDiceRoll() {
    this._filteredNoise(0.03, 'bandpass', 1500, 1.6, 0.07, 0);
    this._filteredNoise(0.03, 'bandpass', 1850, 1.6, 0.07, 0.075);
    this._filteredNoise(0.03, 'bandpass', 1650, 1.6, 0.075, 0.15);
  }

  playPawnHop(stepIdx = 0) {
    const f = 520 + (stepIdx % 5) * 42;
    this._tone('triangle', f, f * 1.16, 0.055, 0.08, 0, 0.003);
  }

  playLadderUp() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this._tone('triangle', f, f, 0.14, 0.085, i * 0.065, 0.004);
    });
  }

  playSnakeDown() {
    this._tone('sine', 560, 190, 0.36, 0.09, 0, 0.006);
    this._filteredNoise(0.22, 'bandpass', 2200, 2.2, 0.04, 0.03);
  }

  playGameWin() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this._tone('triangle', f, f, 0.28, 0.095, i * 0.085, 0.006);
    });
  }

  playCarromStrike(power = 0.6) {
    const p = Math.max(0.2, Math.min(1, power));
    this._tone('triangle', 260 + p * 120, 110, 0.065, 0.08 + p * 0.08, 0, 0.002);
    this._filteredNoise(0.045, 'bandpass', 1400, 1.4, 0.05 + p * 0.05);
  }

  playCarromClack(intensity = 0.5) {
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    if (now - this._lastClackAt < 55) return;
    this._lastClackAt = now;
    const g = Math.max(0.03, Math.min(0.14, 0.03 + intensity * 0.1));
    const jitter = 0.9 + Math.random() * 0.2;
    this._tone('triangle', 980 * jitter, 420 * jitter, 0.038, g, 0, 0.001);
  }

  playCarromPocket() {
    this._tone('sine', 420, 260, 0.09, 0.09, 0, 0.003);
    this._tone('triangle', 680, 960, 0.14, 0.085, 0.05, 0.004);
  }

  playCarromFoul() {
    this._tone('triangle', 290, 185, 0.18, 0.085, 0, 0.004);
  }

  playArcadeLaser() {
    this._tone('sine', 860, 320, 0.065, 0.065, 0, 0.002);
  }

  playArcadePop() {
    this._tone('triangle', 340, 620, 0.075, 0.085, 0, 0.002);
    this._filteredNoise(0.045, 'bandpass', 1400, 1.2, 0.045);
  }

  playArcadeHit() {
    this._tone('triangle', 220, 95, 0.15, 0.1, 0, 0.003);
    this._filteredNoise(0.1, 'lowpass', 650, 0.9, 0.06);
  }

  playPaddleBounce() {
    this._tone('sine', 440, 560, 0.05, 0.075, 0, 0.002);
  }

  playBrickBreak(combo = 0) {
    const f = Math.min(1040, 520 + combo * 36);
    this._tone('triangle', f, f * 1.18, 0.065, 0.08, 0, 0.002);
  }

  playWallTick() {
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    if (now - this._lastWallAt < 40) return;
    this._lastWallAt = now;
    this._tone('sine', 330, 290, 0.032, 0.045, 0, 0.002);
  }

  playLevelUp() {
    this._tone('sine', 523.25, 659.25, 0.12, 0.085, 0, 0.004);
    this._tone('triangle', 783.99, 1046.5, 0.22, 0.09, 0.08, 0.004);
  }

  playGameOver() {
    this._tone('sine', 440, 349.23, 0.14, 0.08, 0, 0.005);
    this._tone('sine', 329.63, 220, 0.26, 0.085, 0.11, 0.005);
  }

  dispose() {
    this.disposed = true;
    if (typeof window !== 'undefined' && this._onUserUnlock) {
      window.removeEventListener('pointerdown', this._onUserUnlock);
      window.removeEventListener('keydown', this._onUserUnlock);
    }
    if (typeof document !== 'undefined' && this._onDelegatedButton) {
      document.removeEventListener('pointerdown', this._onDelegatedButton, { capture: true });
    }
    this._delegatedBound = false;
    this._onUserUnlock = null;
    this._onDelegatedButton = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.master = null;
    this.noiseBuffer = null;
  }
}

export const appSound = new AppSoundEngine();
