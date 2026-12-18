import * as THREE from 'three';

const CONFETTI_COLORS = [0xff5c7a, 0xffd23f, 0x2ed4bf, 0x38a8f5, 0x9b6dff, 0xff8a3d];

/**
 * Pooled zero-allocation VFX system for Obstacle Rush:
 * dust puffs, comic push rings + stars, checkpoint bursts, and podium confetti.
 */
export class ObstacleVfxSystem {
  constructor(scene, isMobile = false) {
    this.scene = scene;
    this.isMobile = Boolean(isMobile);

    this.group = new THREE.Group();
    this.group.name = 'ObstacleVfxGroup';
    this.scene.add(this.group);

    this.puffs = [];
    this.rings = [];
    this.confetti = [];
    this.confettiMesh = null;
    this.confettiActive = false;
    this._confettiDummy = new THREE.Object3D();

    this._initPools();
  }

  _initPools() {
    this._puffGeo = new THREE.IcosahedronGeometry(0.18, 0);
    this._puffMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78 });

    const puffCount = this.isMobile ? 14 : 22;
    for (let i = 0; i < puffCount; i += 1) {
      const m = new THREE.Mesh(this._puffGeo, this._puffMat.clone());
      m.visible = false;
      this.group.add(m);
      this.puffs.push({ mesh: m, life: 0, maxLife: 0.4, vx: 0, vy: 0, vz: 0, scale0: 1 });
    }

    this._ringGeo = new THREE.RingGeometry(0.28, 0.44, 14);
    this._ringGeo.rotateX(-Math.PI * 0.5);
    this._ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd23f,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });

    const ringCount = this.isMobile ? 6 : 10;
    for (let i = 0; i < ringCount; i += 1) {
      const m = new THREE.Mesh(this._ringGeo, this._ringMat.clone());
      m.visible = false;
      this.group.add(m);
      this.rings.push({ mesh: m, life: 0, maxLife: 0.35, grow: 5.5, vertical: false });
    }

    // Instanced confetti over Finish Plaza & Podium
    const confCount = this.isMobile ? 75 : 130;
    this._confGeo = new THREE.PlaneGeometry(0.16, 0.10);
    this._confMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    this.confettiMesh = new THREE.InstancedMesh(this._confGeo, this._confMat, confCount);
    this.confettiMesh.frustumCulled = false;
    this.confettiMesh.visible = false;

    const col = new THREE.Color();
    for (let i = 0; i < confCount; i += 1) {
      col.setHex(CONFETTI_COLORS[i % CONFETTI_COLORS.length]);
      this.confettiMesh.setColorAt(i, col);
      this.confetti.push({
        x: (Math.random() - 0.5) * 14,
        y: 5.5 + Math.random() * 6.5,
        z: -158.0 + (Math.random() - 0.5) * 11,
        vy: -(1.4 + Math.random() * 1.4),
        rx: Math.random() * Math.PI * 2,
        ry: Math.random() * Math.PI * 2,
        vrx: (Math.random() - 0.5) * 6,
        vry: (Math.random() - 0.5) * 6,
        sway: Math.random() * Math.PI * 2,
      });
    }
    if (this.confettiMesh.instanceColor) this.confettiMesh.instanceColor.needsUpdate = true;
    this.group.add(this.confettiMesh);
  }

  spawnDust(x, y, z, count = 4, colorHex = 0xf8fafc, scale = 1.0) {
    let spawned = 0;
    for (let i = 0; i < this.puffs.length && spawned < count; i += 1) {
      const p = this.puffs[i];
      if (p.life > 0) continue;
      p.life = 0.36 + Math.random() * 0.14;
      p.maxLife = p.life;
      p.scale0 = scale * (0.7 + Math.random() * 0.45);
      p.vx = (Math.random() - 0.5) * 2.4;
      p.vy = 0.6 + Math.random() * 1.4;
      p.vz = (Math.random() - 0.5) * 2.4;
      p.mesh.position.set(x + (Math.random() - 0.5) * 0.25, y + 0.08, z + (Math.random() - 0.5) * 0.25);
      p.mesh.material.color.setHex(colorHex);
      p.mesh.material.opacity = 0.85;
      p.mesh.scale.setScalar(p.scale0);
      p.mesh.visible = true;
      spawned += 1;
    }
  }

  spawnImpactBurst(x, y, z, colorHex = 0xffd23f, maxScale = 3.2) {
    for (let i = 0; i < this.rings.length; i += 1) {
      const r = this.rings[i];
      if (r.life > 0) continue;
      r.life = 0.32;
      r.maxLife = 0.32;
      r.grow = maxScale / 0.32;
      r.mesh.position.set(x, y, z);
      r.mesh.rotation.set(0, Math.random() * Math.PI, 0);
      r.mesh.scale.setScalar(0.5);
      r.mesh.material.color.setHex(colorHex);
      r.mesh.material.opacity = 0.92;
      r.mesh.visible = true;
      break;
    }
    this.spawnDust(x, y, z, 5, colorHex, 1.15);
  }

  spawnCheckpointBurst(x, y, z) {
    this.spawnImpactBurst(x, y + 0.15, z, 0x2ee880, 5.5);
  }

  startConfetti() {
    this.confettiActive = true;
    if (this.confettiMesh) this.confettiMesh.visible = true;
  }

  stopConfetti() {
    this.confettiActive = false;
    if (this.confettiMesh) this.confettiMesh.visible = false;
  }

  update(dt) {
    for (let i = 0; i < this.puffs.length; i += 1) {
      const p = this.puffs[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      const t = 1 - p.life / p.maxLife;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy -= 1.8 * dt;
      p.mesh.scale.setScalar(p.scale0 * (1 + t * 0.9));
      p.mesh.material.opacity = 0.85 * (1 - t);
    }

    for (let i = 0; i < this.rings.length; i += 1) {
      const r = this.rings[i];
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.mesh.visible = false;
        continue;
      }
      const t = 1 - r.life / r.maxLife;
      r.mesh.scale.setScalar(0.5 + r.grow * t * r.maxLife);
      r.mesh.material.opacity = 0.92 * (1 - t);
    }

    if (this.confettiActive && this.confettiMesh) {
      const dummy = this._confettiDummy;
      for (let i = 0; i < this.confetti.length; i += 1) {
        const c = this.confetti[i];
        c.y += c.vy * dt;
        c.sway += dt * 3.2;
        c.rx += c.vrx * dt;
        c.ry += c.vry * dt;
        if (c.y < 3.45) {
          c.y = 10.5 + Math.random() * 2.5;
          c.x = (Math.random() - 0.5) * 14;
          c.z = -158.0 + (Math.random() - 0.5) * 11;
        }
        dummy.position.set(c.x + Math.sin(c.sway) * 0.35, c.y, c.z + Math.cos(c.sway) * 0.25);
        dummy.rotation.set(c.rx, c.ry, 0);
        dummy.updateMatrix();
        this.confettiMesh.setMatrixAt(i, dummy.matrix);
      }
      this.confettiMesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    this._puffGeo?.dispose();
    this._puffMat?.dispose();
    this._ringGeo?.dispose();
    this._ringMat?.dispose();
    this._confGeo?.dispose();
    this._confMat?.dispose();
    for (let i = 0; i < this.puffs.length; i += 1) {
      this.puffs[i].mesh.material?.dispose();
    }
    for (let i = 0; i < this.rings.length; i += 1) {
      this.rings[i].mesh.material?.dispose();
    }
    if (this.group) this.scene.remove(this.group);
  }
}
