import * as THREE from 'three';
import { SCREEN_CONFIG } from '../../config/hangoutSpaceConfig.js';

export class ScreenDisplayManager {
  constructor(isLowPower = false, isMobile = false) {
    this.isLowPower = Boolean(isLowPower);
    this.isMobile = Boolean(isMobile);
    this.idleWidth = 512;
    this.idleHeight = 288;
    this.width = this.idleWidth;
    this.height = this.idleHeight;

    this.canvas = document.createElement('canvas');
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.ctx = this.canvas.getContext('2d');

    this.texture = this._createCanvasTexture();

    this.material = new THREE.MeshBasicMaterial({
      map: this.texture,
      toneMapped: false,
    });

    this.screenMesh = null;
    this.videoEl = document.createElement('video');
    this.videoEl.muted = true;
    this.videoEl.playsInline = true;
    this.videoEl.autoplay = true;
    this.videoEl.setAttribute('playsinline', '');
    this.videoEl.setAttribute('webkit-playsinline', '');
    this.videoEl.style.cssText =
      'position:fixed;width:1px;height:1px;opacity:0.001;pointer-events:none;left:-9999px;top:-9999px;';
    if (typeof document !== 'undefined' && document.body) {
      document.body.appendChild(this.videoEl);
    }
    this.videoEl.onloadedmetadata = () => {
      if (this.activeStream && this.videoEl.paused) {
        this.videoEl.play().catch(() => {});
      }
    };

    this.activeStream = null;
    this.presenterName = '';
    this.lastIdleDraw = 0;
    this.lastVideoDraw = 0;
    this._boundStream = null;
    this._onStreamAddTrack = null;
    this._unlockHandler = null;
    this._bindUnlockListeners();

    this._drawIdleScreen(0);
  }

  _bindUnlockListeners() {
    if (typeof window === 'undefined' || this._unlockHandler) return;
    this._unlockHandler = () => {
      if (this.activeStream && this.videoEl.paused) {
        this.videoEl.play().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', this._unlockHandler, { passive: true });
    window.addEventListener('touchstart', this._unlockHandler, { passive: true });
    window.addEventListener('keydown', this._unlockHandler, { passive: true });
  }

  _unbindUnlockListeners() {
    if (typeof window === 'undefined' || !this._unlockHandler) return;
    window.removeEventListener('pointerdown', this._unlockHandler);
    window.removeEventListener('touchstart', this._unlockHandler);
    window.removeEventListener('keydown', this._unlockHandler);
    this._unlockHandler = null;
  }

  _unbindStreamListener() {
    if (this._boundStream && this._onStreamAddTrack) {
      try {
        this._boundStream.removeEventListener('addtrack', this._onStreamAddTrack);
      } catch {
        // Ignore cleanup errors
      }
    }
    this._boundStream = null;
    this._onStreamAddTrack = null;
  }

  _createCanvasTexture() {
    const tex = new THREE.CanvasTexture(this.canvas);
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return tex;
  }

  attachToEnvironment(envRoot) {
    let found = null;
    envRoot.traverse((obj) => {
      if (obj.isMesh && (obj.name === SCREEN_CONFIG.meshName || obj.name.startsWith(SCREEN_CONFIG.meshName))) {
        found = obj;
      }
    });

    if (found) {
      this.screenMesh = found;
      found.material = this.material;
    }
  }

  _getActiveVideoProfile() {
    if (this.isMobile) {
      return this.isLowPower
        ? { width: 768, height: 432, intervalMs: 50 }
        : { width: 960, height: 540, intervalMs: 41 };
    }
    return this.isLowPower
      ? { width: 960, height: 540, intervalMs: 41 }
      : { width: 1280, height: 720, intervalMs: 32 };
  }

  setLowPower(lowPower) {
    this.isLowPower = Boolean(lowPower);
    if (this.activeStream) {
      const { width, height } = this._getActiveVideoProfile();
      this._resizeCanvas(width, height);
    }
  }

  _resizeCanvas(w, h) {
    if (this.width === w && this.height === h) return;
    this.width = w;
    this.height = h;
    this.canvas.width = w;
    this.canvas.height = h;

    // WebGL2 allocates CanvasTexture with immutable gl.texStorage2D, so changing canvas
    // dimensions requires replacing the CanvasTexture rather than setting needsUpdate alone.
    const oldTexture = this.texture;
    this.texture = this._createCanvasTexture();
    if (this.material) {
      this.material.map = this.texture;
      this.material.needsUpdate = true;
    }
    oldTexture?.dispose();
  }

  setStream(stream, presenterName = '') {
    this.presenterName = presenterName || '';

    if (!stream) {
      this._unbindStreamListener();
      this.activeStream = null;
      this.videoEl.srcObject = null;
      this._resizeCanvas(this.idleWidth, this.idleHeight);
      this._drawIdleScreen(performance.now() * 0.001);
      return;
    }

    if (this.activeStream === stream) {
      const hasVideo =
        typeof stream.getVideoTracks === 'function' && stream.getVideoTracks().length > 0;
      if (this.videoEl.videoWidth === 0 && hasVideo) {
        this.videoEl.srcObject = stream;
      }
      if (this.videoEl.paused) {
        this.videoEl.play().catch(() => {});
      }
      return;
    }

    this._unbindStreamListener();

    const { width, height } = this._getActiveVideoProfile();
    this._resizeCanvas(width, height);
    if (this.ctx) {
      this.ctx.fillStyle = '#0c0a12';
      this.ctx.fillRect(0, 0, this.width, this.height);
      this.texture.needsUpdate = true;
    }

    this.activeStream = stream;
    if (typeof stream.addEventListener === 'function') {
      const onAddTrack = (ev) => {
        if (this.activeStream !== stream) return;
        if (this.videoEl.videoWidth === 0 || ev?.track?.kind === 'video') {
          this.videoEl.srcObject = stream;
          this.videoEl.play().catch(() => {});
        }
      };
      this._boundStream = stream;
      this._onStreamAddTrack = onAddTrack;
      stream.addEventListener('addtrack', onAddTrack);
    }

    this.videoEl.srcObject = stream;
    this.videoEl.play().catch(() => {});
  }

  _drawIdleScreen(elapsed) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#191430');
    grad.addColorStop(0.55, '#35224c');
    grad.addColorStop(1, '#c86446');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle glowing sun halo
    const sunGrad = ctx.createRadialGradient(w * 0.5, h * 0.44, 15, w * 0.5, h * 0.44, w * 0.34);
    sunGrad.addColorStop(0, 'rgba(255, 209, 102, 0.34)');
    sunGrad.addColorStop(0.5, 'rgba(242, 140, 82, 0.14)');
    sunGrad.addColorStop(1, 'rgba(242, 140, 82, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle animated wave horizon
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 24) {
      const y = h * 0.72 + Math.sin(x * 0.008 + elapsed * 1.1) * 16;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = 'rgba(20, 15, 32, 0.45)';
    ctx.fill();

    // Title
    ctx.fillStyle = '#fdf8f2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(w * 0.056)}px Outfit, Inter, sans-serif`;
    ctx.fillText('PIXACITY HANGOUT', w / 2, h * 0.42);

    ctx.fillStyle = 'rgba(255, 224, 188, 0.85)';
    ctx.font = `600 ${Math.round(w * 0.023)}px Inter, sans-serif`;
    ctx.fillText('Sit on the couch or share your screen to present together', w / 2, h * 0.54);

    this.texture.needsUpdate = true;
  }

  update(nowMs) {
    if (this.activeStream && this.videoEl.readyState >= 2 && this.videoEl.videoWidth > 0) {
      const { intervalMs } = this._getActiveVideoProfile();
      if (nowMs - this.lastVideoDraw < intervalMs) return;
      this.lastVideoDraw = nowMs;

      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      const vw = this.videoEl.videoWidth;
      const vh = this.videoEl.videoHeight;

      ctx.fillStyle = '#0c0a12';
      ctx.fillRect(0, 0, w, h);

      // Preserve exact aspect ratio (letterbox / pillarbox)
      const scale = Math.min(w / vw, h / vh);
      const drawW = vw * scale;
      const drawH = vh * scale;
      const dx = (w - drawW) * 0.5;
      const dy = (h - drawH) * 0.5;

      ctx.drawImage(this.videoEl, dx, dy, drawW, drawH);
      this.texture.needsUpdate = true;
      return;
    }

    if (nowMs - this.lastIdleDraw > 250) {
      this.lastIdleDraw = nowMs;
      this._drawIdleScreen(nowMs * 0.001);
    }
  }

  dispose() {
    this._unbindStreamListener();
    this._unbindUnlockListeners();
    this.activeStream = null;
    this.videoEl.onloadedmetadata = null;
    this.videoEl.srcObject = null;
    if (this.videoEl.parentNode) {
      this.videoEl.parentNode.removeChild(this.videoEl);
    }
    this.texture.dispose();
    this.material.dispose();
  }
}
