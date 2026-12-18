import * as THREE from 'three';
import { SCREEN_CONFIG } from '../../config/hangoutSpaceConfig.js';

export class ScreenDisplayManager {
  constructor(_isLowPower = false, _isMobile = false) {
    this.width = 512;
    this.height = 288;

    this.canvas = document.createElement('canvas');
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.ctx = this.canvas.getContext('2d');

    this.idleTexture = new THREE.CanvasTexture(this.canvas);
    this.idleTexture.flipY = false;
    this.idleTexture.colorSpace = THREE.SRGBColorSpace;
    this.idleTexture.minFilter = THREE.LinearFilter;
    this.idleTexture.magFilter = THREE.LinearFilter;
    this.idleTexture.generateMipmaps = false;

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

    // Direct GPU VideoTexture — zero per-frame 2D canvas readback/upload overhead
    this.videoTexture = new THREE.VideoTexture(this.videoEl);
    this.videoTexture.flipY = false;
    this.videoTexture.colorSpace = THREE.SRGBColorSpace;
    this.videoTexture.minFilter = THREE.LinearFilter;
    this.videoTexture.magFilter = THREE.LinearFilter;
    this.videoTexture.anisotropy = 4;
    this.videoTexture.generateMipmaps = false;

    this.material = new THREE.MeshBasicMaterial({
      map: this.idleTexture,
      toneMapped: false,
    });

    const grad = this.ctx.createLinearGradient(0, 0, this.width, this.height);
    grad.addColorStop(0, '#191430');
    grad.addColorStop(0.55, '#35224c');
    grad.addColorStop(1, '#c86446');
    this._idleGrad = grad;

    const sunGrad = this.ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.44,
      15,
      this.width * 0.5,
      this.height * 0.44,
      this.width * 0.34
    );
    sunGrad.addColorStop(0, 'rgba(255, 209, 102, 0.34)');
    sunGrad.addColorStop(0.5, 'rgba(242, 140, 82, 0.14)');
    sunGrad.addColorStop(1, 'rgba(242, 140, 82, 0)');
    this._idleSunGrad = sunGrad;
    this._screenSphere = null;

    this.activeStream = null;
    this.presenterName = '';
    this.lastIdleDraw = 0;
    this._idleIntervalMs = this.width <= 768 ? 450 : 250;
    this._lastVideoW = 0;
    this._lastVideoH = 0;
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

  attachToEnvironment(envRoot) {
    let found = null;
    envRoot.traverse((obj) => {
      if (
        obj.isMesh &&
        (obj.name === SCREEN_CONFIG.meshName || obj.name.startsWith(SCREEN_CONFIG.meshName))
      ) {
        found = obj;
      }
    });

    if (found) {
      // Center geometry around origin so aspect-ratio scaling centers cleanly on the bezel
      if (found.geometry) {
        found.geometry.computeBoundingBox();
        if (found.geometry.boundingBox) {
          const center = new THREE.Vector3();
          found.geometry.boundingBox.getCenter(center);
          if (center.lengthSq() > 1e-6) {
            found.geometry.translate(-center.x, -center.y, -center.z);
            found.position.add(center);
            found.updateMatrix();
            found.geometry.computeBoundingBox();
            found.geometry.computeBoundingSphere();
          }
        }
      }
      this.screenMesh = found;
      if (Array.isArray(found.material)) {
        for (const m of found.material) m?.dispose?.();
      } else {
        found.material?.dispose?.();
      }
      found.material = this.material;
      found.updateMatrixWorld(true);
      found.geometry?.computeBoundingSphere?.();
      if (found.geometry?.boundingSphere) {
        this._screenSphere = found.geometry.boundingSphere.clone();
        this._screenSphere.applyMatrix4(found.matrixWorld);
      }
    }
  }

  setLowPower() {
    // Direct GPU VideoTexture requires no CPU canvas downscaling
  }

  _applyVideoAspect(vw, vh) {
    if (!this.screenMesh || vw <= 0 || vh <= 0) return;
    this._lastVideoW = vw;
    this._lastVideoH = vh;
    const targetAspect = SCREEN_CONFIG.width / SCREEN_CONFIG.height;
    const videoAspect = vw / vh;
    let sx = 1;
    let sy = 1;
    if (videoAspect > targetAspect) {
      sy = targetAspect / videoAspect;
    } else if (videoAspect < targetAspect) {
      sx = videoAspect / targetAspect;
    }
    this.screenMesh.scale.set(sx, sy, 1);
  }

  _resetScreenAspect() {
    this._lastVideoW = 0;
    this._lastVideoH = 0;
    if (this.screenMesh) {
      this.screenMesh.scale.set(1, 1, 1);
    }
  }

  _drawConnectingScreen() {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.fillStyle = '#0c0a12';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255, 224, 188, 0.85)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 20px Inter, sans-serif';
    ctx.fillText(
      this.presenterName ? `Loading ${this.presenterName}'s screen...` : 'Loading shared screen...',
      w / 2,
      h / 2
    );
    this.idleTexture.needsUpdate = true;
  }

  setStream(stream, presenterName = '') {
    this.presenterName = presenterName || '';

    if (!stream) {
      this._unbindStreamListener();
      this.activeStream = null;
      this.videoEl.srcObject = null;
      this._resetScreenAspect();
      if (this.material.map !== this.idleTexture) {
        this.material.map = this.idleTexture;
        this.material.needsUpdate = true;
      }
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
    this._resetScreenAspect();
    if (this.material.map !== this.idleTexture) {
      this.material.map = this.idleTexture;
      this.material.needsUpdate = true;
    }
    this._drawConnectingScreen();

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

    ctx.fillStyle = this._idleGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle glowing sun halo
    ctx.fillStyle = this._idleSunGrad;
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

    this.idleTexture.needsUpdate = true;
  }

  update(nowMs, frustum = null) {
    if (this.activeStream) {
      if (this.videoEl.readyState >= 2 && this.videoEl.videoWidth > 0) {
        if (this.material.map !== this.videoTexture) {
          this.material.map = this.videoTexture;
          this.material.needsUpdate = true;
        }
        if (
          this.videoEl.videoWidth !== this._lastVideoW ||
          this.videoEl.videoHeight !== this._lastVideoH
        ) {
          this._applyVideoAspect(this.videoEl.videoWidth, this.videoEl.videoHeight);
        }
      }
      return;
    }

    if (frustum && this._screenSphere && !frustum.intersectsSphere(this._screenSphere)) {
      return;
    }
    if (nowMs - this.lastIdleDraw > this._idleIntervalMs) {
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
    this.idleTexture.dispose();
    this.videoTexture.dispose();
    this.material.dispose();
  }
}
