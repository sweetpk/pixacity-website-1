import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _tracerColor = new THREE.Color();
const MAX_TRACERS = 32;
const _cachedWeaponGlbBuffers = new Map();
const WEAPON_GLB_URLS = {
  knife: './models/weapons/knife.glb',
  rifle: './models/weapons/rifle.glb',
  grenade: './models/weapons/grenade.glb',
};

function getPbrBucketKey(mat) {
  if (!mat) return 'default';
  const e = mat.emissive ? mat.emissive.getHexString() : '000000';
  const ei = Math.round((mat.emissiveIntensity ?? 1.0) * 10);
  const r = Math.round((mat.roughness ?? 0.5) * 4) / 4;
  const m = Math.round((mat.metalness ?? 0.35) * 4) / 4;
  return `${e}_${ei}_${r}_${m}`;
}

/**
 * Loads knife.glb, rifle.glb, and grenade.glb in default PBR shading,
 * merges static sub-meshes per weapon, drives 1P viewmodels & 3P hand attachments,
 * and manages zero-allocation pooled tracers, sparks, shells, grenades, and explosions.
 */
export class ArenaWeaponSystem {
  constructor(scene, camera, quality = 'high', isMobile = false) {
    this.scene = scene;
    this.camera = camera;
    this.quality = quality;
    this.isMobile = Boolean(isMobile);

    this.templates = {};
    this.shells = [];
    this.sparks = [];
    this.grenades = [];

    this.vmRoot = new THREE.Group();
    this.camera.add(this.vmRoot);

    this.vmWeapons = {};
    this.vmMuzzleObj = {};
    this.vmMuzzlePos = {};
    this.muzzleFlashMesh = null;
    this.muzzleLight = null;
    this.flashTimer = 0;
    this.tpsMuzzleFlash = null;
    this.tpsMuzzleLight = null;
    this.tpsFlashTimer = 0;

    this.bobPhase = 0;
    this.recoilZ = 0;
    this.recoilPitch = 0;
    this.slashAnim = 0;
    this.slashLeftHanded = false;
    this.throwAnim = 0;
    this.fireHoldTimer = 0;
    this.sprintTilt = 0;
    this.switchDrop = 0;
    this.adsAlpha = 0;
    this.swayX = 0;
    this.swayY = 0;

    // Shared instanced sparks (1 draw call)
    this.sparkGeo = new THREE.BoxGeometry(0.032, 0.032, 0.032);
    this.sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    this.sparkInstMesh = new THREE.InstancedMesh(this.sparkGeo, this.sparkMat, 96);
    this.sparkInstMesh.frustumCulled = false;
    this.sparkInstMesh.matrixAutoUpdate = false;
    this.sparkInstMesh.updateMatrix();
    this.sparkInstMesh.count = 0;
    this.scene.add(this.sparkInstMesh);

    this.blastGeo = new THREE.IcosahedronGeometry(1, 2);
    this.ringGeo = new THREE.RingGeometry(0.82, 1.0, 24);
    this.ringGeo.rotateX(-Math.PI / 2);

    this.shellGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.038, 6);
    this.brassMat = new THREE.MeshBasicMaterial({ color: 0xe6b83c });
    this.brassShellInst = new THREE.InstancedMesh(this.shellGeo, this.brassMat, 36);
    this.brassShellInst.frustumCulled = false;
    this.brassShellInst.matrixAutoUpdate = false;
    this.brassShellInst.updateMatrix();
    this.brassShellInst.count = 0;
    this.scene.add(this.brassShellInst);

    this.tracers = [];
    this._shellCursor = 0;
    this._tracerCursor = 0;
    this._sparkCursor = 0;
    this._vmList = [];
    this._lastVmId = null;
    this._lastVmVisible = null;
    this._flashGeo = null;
    this._flashMat = null;
    this._tracerPositions = new Float32Array(MAX_TRACERS * 6);
    this._tracerColors = new Float32Array(MAX_TRACERS * 6);
    const tracerGeo = new THREE.BufferGeometry();
    this._tracerPosAttr = new THREE.BufferAttribute(this._tracerPositions, 3);
    this._tracerColAttr = new THREE.BufferAttribute(this._tracerColors, 3);
    tracerGeo.setAttribute('position', this._tracerPosAttr);
    tracerGeo.setAttribute('color', this._tracerColAttr);
    tracerGeo.setDrawRange(0, 0);
    this.tracerMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.tracerLines = new THREE.LineSegments(tracerGeo, this.tracerMat);
    this.tracerLines.frustumCulled = false;
    this.tracerLines.matrixAutoUpdate = false;
    this.tracerLines.updateMatrix();
    this.scene.add(this.tracerLines);
    this._hadTracers = false;

    this.blastPool = [];
    for (let i = 0; i < 6; i += 1) {
      const fireballMat = new THREE.MeshBasicMaterial({
        color: 0xffb32c,
        transparent: true,
        opacity: 0.95,
      });
      const fireball = new THREE.Mesh(this.blastGeo, fireballMat);
      fireball.visible = false;
      fireball.frustumCulled = false;

      const waveMat = new THREE.MeshBasicMaterial({
        color: 0xff4b24,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const wave = new THREE.Mesh(this.ringGeo, waveMat);
      wave.visible = false;
      wave.frustumCulled = false;

      this.scene.add(fireball, wave);
      this.blastPool.push({ fireball, fireballMat, wave, waveMat, age: 0, ttl: 0.42, active: false });
    }

    this._dummy = new THREE.Object3D();
    this._vmHipPos = new THREE.Vector3();
    this._vmAdsPos = new THREE.Vector3();
    this._tmpMuzzle = new THREE.Vector3();
    this._tmpRight = new THREE.Vector3();
    this._tmpUp = new THREE.Vector3();
    this._tmpLocalPort = new THREE.Vector3();
    this._tmpSparkPos = new THREE.Vector3();
    this._tmpSparkNorm = new THREE.Vector3();
  }

  _mergeWeaponTemplate(id, rawTpl) {
    rawTpl.updateMatrixWorld(true);
    const buckets = new Map();
    const oldMeshes = [];
    let muzzleWorldPos = null;

    const muzzleObj = rawTpl.getObjectByName('MuzzlePoint');
    if (muzzleObj) {
      muzzleWorldPos = new THREE.Vector3();
      muzzleObj.getWorldPosition(muzzleWorldPos);
    }

    rawTpl.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      oldMeshes.push(o);
      const m = o.matrixWorld.clone();
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      const sig = getPbrBucketKey(mat);
      let bucket = buckets.get(sig);
      if (!bucket) {
        bucket = {
          origMat: mat,
          roughness: Math.round((mat?.roughness ?? 0.5) * 4) / 4,
          metalness: Math.round((mat?.metalness ?? 0.35) * 4) / 4,
          parts: [],
        };
        buckets.set(sig, bucket);
      }
      const bakeColor = mat?.color ? mat.color.clone() : new THREE.Color(0x666666);
      bucket.parts.push({ geo: o.geometry, matrix: m, bakeColor });
    });

    const mergedGroup = new THREE.Group();
    mergedGroup.name = rawTpl.name || id;
    for (const bucket of buckets.values()) {
      const prepared = [];
      let anyIdx = false;
      let anyNonIdx = false;
      for (const p of bucket.parts) {
        if (p.geo.index) anyIdx = true;
        else anyNonIdx = true;
      }
      const toNonIdx = anyIdx && anyNonIdx;
      for (const p of bucket.parts) {
        const g = toNonIdx && p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
        for (const attr of Object.keys(g.attributes)) {
          if (attr !== 'position' && attr !== 'normal') g.deleteAttribute(attr);
        }
        if (!g.attributes.normal) g.computeVertexNormals();
        g.applyMatrix4(p.matrix);

        const vCount = g.attributes.position.count;
        const cols = new Float32Array(vCount * 3);
        const r = p.bakeColor.r;
        const gr = p.bakeColor.g;
        const b = p.bakeColor.b;
        for (let i = 0; i < vCount; i += 1) {
          cols[i * 3] = r;
          cols[i * 3 + 1] = gr;
          cols[i * 3 + 2] = b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        prepared.push(g);
      }
      const geo = prepared.length === 1 ? prepared[0] : mergeGeometries(prepared, false);
      if (prepared.length > 1) {
        for (const g of prepared) g.dispose();
      }
      if (!geo) continue;

      const orig = bucket.origMat;
      const pbrMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        emissive: orig?.emissive ? orig.emissive.clone() : new THREE.Color(0x000000),
        emissiveIntensity: orig?.emissiveIntensity ?? 1.0,
        roughness: bucket.roughness,
        metalness: bucket.metalness,
      });
      const mesh = new THREE.Mesh(geo, pbrMat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mergedGroup.add(mesh);
    }

    if (muzzleWorldPos) {
      const mp = new THREE.Object3D();
      mp.name = 'MuzzlePoint';
      mp.position.copy(muzzleWorldPos);
      mergedGroup.add(mp);
    }

    for (const o of oldMeshes) {
      o.geometry?.dispose?.();
      if (Array.isArray(o.material)) o.material.forEach((mt) => mt?.dispose?.());
      else o.material?.dispose?.();
    }
    return mergedGroup;
  }

  async load() {
    const loader = new GLTFLoader();
    const parseWeapon = async (id, url) => {
      let buf = _cachedWeaponGlbBuffers.get(id);
      if (!buf) {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Failed to fetch ${url} (${res.status})`);
        buf = await res.arrayBuffer();
        _cachedWeaponGlbBuffers.set(id, buf);
      }
      return loader.parseAsync(buf, './models/weapons/');
    };

    const [knife, rifle, grenade] = await Promise.all([
      parseWeapon('knife', WEAPON_GLB_URLS.knife),
      parseWeapon('rifle', WEAPON_GLB_URLS.rifle),
      parseWeapon('grenade', WEAPON_GLB_URLS.grenade),
    ]);

    const rawTemplates = {
      knife: knife.scene,
      rifle: rifle.scene,
      grenade: grenade.scene,
    };

    this._vmList = [];
    for (const [id, rawTpl] of Object.entries(rawTemplates)) {
      const merged = this._mergeWeaponTemplate(id, rawTpl);
      this.templates[id] = merged;

      const vm = merged.clone(true);
      vm.visible = false;
      this.vmRoot.add(vm);
      this.vmWeapons[id] = vm;
      this._vmList.push({ id, vm });
      const muzzle = vm.getObjectByName('MuzzlePoint') || null;
      this.vmMuzzleObj[id] = muzzle;
      this.vmMuzzlePos[id] = muzzle ? muzzle.position.clone() : null;
    }

    const flashGeo = new THREE.PlaneGeometry(0.18, 0.18);
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffd269,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this._flashGeo = flashGeo;
    this._flashMat = flashMat;
    const flashGroup = new THREE.Group();
    const p1 = new THREE.Mesh(flashGeo, flashMat);
    const p2 = new THREE.Mesh(flashGeo, flashMat);
    p2.rotation.z = Math.PI / 4;
    flashGroup.add(p1, p2);
    flashGroup.visible = false;
    this.vmRoot.add(flashGroup);
    this.muzzleFlashMesh = flashGroup;

    const useDynamicMuzzleLights = this.quality === 'high' && !this.isMobile;
    if (useDynamicMuzzleLights) {
      this.muzzleLight = new THREE.PointLight(0xffb84d, 0, 7.0);
      this.vmRoot.add(this.muzzleLight);
    }

    this.tpsMuzzleFlash = flashGroup.clone();
    this.tpsMuzzleFlash.visible = false;
    this.scene.add(this.tpsMuzzleFlash);
    if (useDynamicMuzzleLights) {
      this.tpsMuzzleLight = new THREE.PointLight(0xffb84d, 0, 7.5);
      this.scene.add(this.tpsMuzzleLight);
    }

    const arcGeo = new THREE.RingGeometry(0.18, 0.28, 20, 1, -0.5, Math.PI * 0.9);
    this.slashArcMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.slashArcMesh = new THREE.Mesh(arcGeo, this.slashArcMat);
    this.slashArcMesh.position.set(0.02, -0.05, -0.55);
    this.slashArcMesh.visible = false;
    this.vmRoot.add(this.slashArcMesh);
  }

  createThirdPersonModel(weaponId) {
    const tpl = this.templates[weaponId];
    if (!tpl) return new THREE.Group();
    const clone = tpl.clone(true);
    if (this.quality === 'high') {
      clone.traverse((o) => {
        if (o.isMesh) o.castShadow = true;
      });
    }
    return clone;
  }

  attachToCharacterHand(charInst, weaponId, hand = 'right') {
    charInst._cachedMuzzlePoint = null;
    if (charInst.weaponMount) {
      while (charInst.weaponMount.children.length > 0) {
        charInst.weaponMount.remove(charInst.weaponMount.children[0]);
      }
    }
    if (charInst.leftWeaponMount) {
      while (charInst.leftWeaponMount.children.length > 0) {
        charInst.leftWeaponMount.remove(charInst.leftWeaponMount.children[0]);
      }
    }
    if (!weaponId) return;

    const useLeft = hand === 'left';
    const mount = useLeft ? charInst.leftWeaponMount : charInst.weaponMount;
    if (!mount) return;

    const mesh = this.createThirdPersonModel(weaponId);
    const ws = (useLeft ? charInst.leftHandWorldScale : charInst.handWorldScale) || new THREE.Vector3(1, 1, 1);
    const invS = ws.x > 1e-5 ? 1.0 / ws.x : 1.0;
    mesh.scale.setScalar(invS);
    mount.add(mesh);
    if (!useLeft) {
      charInst._cachedMuzzlePoint = mesh.getObjectByName('MuzzlePoint') || null;
    }
  }

  setActiveViewmodel(weaponId, visible = true) {
    const vis = Boolean(visible);
    if (this._lastVmId === weaponId && this._lastVmVisible === vis) return;
    this._lastVmId = weaponId;
    this._lastVmVisible = vis;
    const list = this._vmList;
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      item.vm.visible = vis && item.id === weaponId;
    }
    if (!vis) {
      this.flashTimer = 0;
      if (this.muzzleFlashMesh) this.muzzleFlashMesh.visible = false;
      if (this.muzzleLight) this.muzzleLight.intensity = 0;
      if (this.slashArcMesh) this.slashArcMesh.visible = false;
    }
  }

  addSway(dx, dy) {
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00018, -0.028, 0.028);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00018, -0.025, 0.025);
  }

  triggerFireFX(weaponId, thirdPersonChar = null, leftHanded = false) {
    this.fireHoldTimer = 0.36;
    if (weaponId === 'knife') {
      this.slashAnim = 1.0;
      if (!thirdPersonChar && this.slashArcMesh) {
        this.slashLeftHanded = !!leftHanded;
        this.slashArcMesh.visible = true;
        this.slashArcMesh.position.x = leftHanded ? -0.02 : 0.02;
        this.slashArcMesh.rotation.set(0.35, leftHanded ? 0.25 : -0.25, leftHanded ? 0.45 : -0.45);
        this.slashArcMesh.scale.set(leftHanded ? -0.85 : 0.85, 0.85, 1);
        this.slashArcMat.opacity = 0.85;
      }
      return;
    }
    if (weaponId === 'grenade') {
      this.throwAnim = 1.0;
      return;
    }
    const adsScale = 1 - this.adsAlpha * 0.30;
    this.recoilZ = 0.048 * adsScale;
    this.recoilPitch = 0.055 * adsScale;

    if (thirdPersonChar) {
      const tpsGun = thirdPersonChar.weaponMount?.children?.[0];
      if (tpsGun) {
        thirdPersonChar.root.updateMatrixWorld(true);
        this._spawnShellCasing(tpsGun, thirdPersonChar.root.quaternion, true);
      }
      return;
    }

    this.flashTimer = 0.048;
    const vm = this.vmWeapons[weaponId];
    if (vm && this.muzzleFlashMesh) {
      const cachedMuzzle = this.vmMuzzlePos[weaponId];
      if (cachedMuzzle) this._tmpMuzzle.copy(cachedMuzzle);
      else this._tmpMuzzle.set(0, 0.05, -0.66);
      this.muzzleFlashMesh.position.copy(vm.position).add(this._tmpMuzzle);
      this.muzzleFlashMesh.rotation.z = Math.random() * Math.PI;
      this.muzzleFlashMesh.scale.setScalar(0.95);
      this.muzzleFlashMesh.visible = true;
      if (this.muzzleLight) {
        this.muzzleLight.position.copy(this.muzzleFlashMesh.position);
        this.muzzleLight.intensity = 5;
      }
      this._spawnShellCasing(vm, this.camera.quaternion, false);
    }
  }

  _spawnShellCasing(gunObj, basisQuat, isThirdPerson = false) {
    const scale = isThirdPerson ? 1.2 : 1.0;
    this._tmpLocalPort.set(
      isThirdPerson ? 0.03 : 0.04,
      isThirdPerson ? 0.05 : 0.04,
      isThirdPerson ? -0.08 : -0.07
    );
    gunObj.localToWorld(this._tmpLocalPort);

    this._tmpRight.set(1, 0, 0).applyQuaternion(basisQuat);
    this._tmpUp.set(0, 1, 0).applyQuaternion(basisQuat);
    const rSpeed = 1.8 + Math.random() * 0.9;
    const uSpeed = 1.5 + Math.random() * 0.7;

    if (this.shells.length < 36) {
      this.shells.push({
        x: this._tmpLocalPort.x,
        y: this._tmpLocalPort.y,
        z: this._tmpLocalPort.z,
        rx: Math.random() * 3,
        ry: Math.random() * 3,
        rz: Math.random() * 3,
        scale,
        vx: this._tmpRight.x * rSpeed + this._tmpUp.x * uSpeed,
        vy: this._tmpRight.y * rSpeed + this._tmpUp.y * uSpeed,
        vz: this._tmpRight.z * rSpeed + this._tmpUp.z * uSpeed,
        ax: 14,
        ay: 18,
        az: 12,
        age: 0,
        ttl: 1.6,
      });
    } else {
      const sh = this.shells[this._shellCursor % this.shells.length];
      this._shellCursor += 1;
      sh.x = this._tmpLocalPort.x;
      sh.y = this._tmpLocalPort.y;
      sh.z = this._tmpLocalPort.z;
      sh.rx = Math.random() * 3;
      sh.ry = Math.random() * 3;
      sh.rz = Math.random() * 3;
      sh.scale = scale;
      sh.vx = this._tmpRight.x * rSpeed + this._tmpUp.x * uSpeed;
      sh.vy = this._tmpRight.y * rSpeed + this._tmpUp.y * uSpeed;
      sh.vz = this._tmpRight.z * rSpeed + this._tmpUp.z * uSpeed;
      sh.age = 0;
    }
  }

  triggerSwitch() {
    this.switchDrop = 0.22;
  }

  triggerThirdPersonFlash(pos, dir) {
    if (!this.tpsMuzzleFlash) return;
    this.tpsFlashTimer = 0.052;
    this.tpsMuzzleFlash.position.copy(pos);
    this.tpsMuzzleFlash.lookAt(pos.x + dir.x, pos.y + dir.y, pos.z + dir.z);
    this.tpsMuzzleFlash.rotateZ(Math.random() * Math.PI);
    this.tpsMuzzleFlash.scale.setScalar(1.05);
    this.tpsMuzzleFlash.visible = true;
    if (this.tpsMuzzleLight) {
      this.tpsMuzzleLight.position.copy(pos);
      this.tpsMuzzleLight.intensity = 5.5;
    }
  }

  updateViewmodel(dt, weaponId, moveSpeed, grounded, isSprinting, isADS, isReloading, reloadProg, leftHanded = false) {
    this.swayX = THREE.MathUtils.lerp(this.swayX, 0, Math.min(1, dt * 12));
    this.swayY = THREE.MathUtils.lerp(this.swayY, 0, Math.min(1, dt * 12));
    this.recoilZ = THREE.MathUtils.lerp(this.recoilZ, 0, Math.min(1, dt * 16));
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, Math.min(1, dt * 14));
    this.switchDrop = THREE.MathUtils.lerp(this.switchDrop, 0, Math.min(1, dt * 11));
    this.slashAnim = Math.max(0, this.slashAnim - dt * 4.2);
    this.throwAnim = Math.max(0, this.throwAnim - dt * 2.8);
    this.fireHoldTimer = Math.max(0, this.fireHoldTimer - dt);

    const targetAds =
      isADS && weaponId !== 'knife' && weaponId !== 'grenade' && !isReloading && !isSprinting ? 1 : 0;
    this.adsAlpha = THREE.MathUtils.lerp(this.adsAlpha, targetAds, Math.min(1, dt * 14));

    const wantSprintCarry =
      isSprinting &&
      this.adsAlpha < 0.1 &&
      this.fireHoldTimer <= 0 &&
      !isReloading &&
      this.slashAnim <= 0 &&
      this.throwAnim <= 0;
    const tiltSpeed = wantSprintCarry ? 10 : 28;
    this.sprintTilt = THREE.MathUtils.lerp(this.sprintTilt, wantSprintCarry ? 1 : 0, Math.min(1, dt * tiltSpeed));

    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        if (this.muzzleFlashMesh) this.muzzleFlashMesh.visible = false;
        if (this.muzzleLight) this.muzzleLight.intensity = 0;
      }
    }

    const vm = this.vmWeapons[weaponId];
    if (!vm) return;

    const bobAmp = grounded && moveSpeed > 0.3 ? Math.min(1, moveSpeed / 6.5) * (1 - this.adsAlpha * 0.72) : 0;
    if (bobAmp > 0.02) this.bobPhase += dt * (isSprinting ? 13 : 9.2);
    else this.bobPhase += dt * 1.6;

    const bobX =
      Math.cos(this.bobPhase * 0.5) * 0.011 * bobAmp +
      Math.sin(this.bobPhase * 0.5) * 0.0018 * (1 - this.adsAlpha * 0.8);
    const bobY =
      Math.abs(Math.sin(this.bobPhase)) * 0.012 * bobAmp +
      Math.sin(this.bobPhase) * (0.0022 * (1 - this.adsAlpha * 0.8));

    const isLeftKnife = !!leftHanded && weaponId === 'knife';
    const sideSign = isLeftKnife ? -1 : 1;

    const hipPos = this._vmHipPos;
    const adsPos = this._vmAdsPos;
    if (weaponId === 'knife') {
      hipPos.set(0.24 * sideSign, -0.22, -0.34);
      adsPos.copy(hipPos);
    } else if (weaponId === 'grenade') {
      hipPos.set(0.22, -0.20, -0.34);
      adsPos.copy(hipPos);
    } else {
      hipPos.set(0.21, -0.20, -0.29);
      adsPos.set(0.0, -0.109, -0.21);
    }

    const pos = hipPos.lerp(adsPos, this.adsAlpha);
    pos.x += bobX + this.swayX * (1 - this.adsAlpha * 0.6);
    pos.y += bobY + this.swayY * (1 - this.adsAlpha * 0.6) - this.switchDrop;
    pos.z += this.recoilZ;

    vm.position.copy(pos);
    vm.rotation.set(this.recoilPitch, 0, 0);

    if (weaponId === 'knife') {
      vm.rotation.set(0.32, -0.35 * sideSign, 0.25 * sideSign);
      if (this.slashAnim > 0) {
        const p = 1 - this.slashAnim;
        const swing = Math.sin(p * Math.PI);
        vm.position.x -= (swing * 0.34 - (p < 0.2 ? 0.06 : 0)) * sideSign;
        vm.position.y -= swing * 0.08;
        vm.position.z -= swing * 0.22;
        vm.rotation.z += swing * 1.65 * sideSign;
        vm.rotation.y += swing * 1.15 * sideSign;
        vm.rotation.x -= swing * 0.85;

        if (this.slashArcMesh) {
          const arcSign = this.slashLeftHanded ? -1 : 1;
          const arcScale = 0.85 + p * 0.45;
          this.slashArcMesh.rotation.z = (-0.8 + p * 2.2) * arcSign;
          this.slashArcMesh.scale.set(arcSign * arcScale, arcScale, 1);
          this.slashArcMat.opacity = Math.max(0, (1 - p) * 0.85);
        }
      } else if (this.slashArcMesh) {
        this.slashArcMesh.visible = false;
      }
    } else if (weaponId === 'grenade') {
      vm.rotation.set(0.15, -0.3, 0.1);
      if (this.throwAnim > 0) {
        const p = 1 - this.throwAnim;
        const fwd = Math.sin(p * Math.PI);
        vm.position.z -= fwd * 0.28;
        vm.position.y -= fwd * 0.14;
        vm.rotation.x -= fwd * 1.25;
      }
    } else if (isReloading) {
      const dip = Math.sin(reloadProg * Math.PI);
      vm.position.y -= dip * 0.14;
      vm.rotation.x -= dip * 0.52;
      vm.rotation.z += dip * 0.35;
    }

    if (this.sprintTilt > 0.005) {
      vm.rotation.y += 0.42 * this.sprintTilt * sideSign;
      vm.rotation.x -= 0.18 * this.sprintTilt;
      vm.position.x += 0.03 * this.sprintTilt * sideSign;
    }
  }

  getMuzzleWorldPos(weaponId, fallbackPos, fallbackDir, out = new THREE.Vector3()) {
    const vm = this.vmWeapons[weaponId];
    if (vm && vm.visible) {
      const muzzle = this.vmMuzzleObj[weaponId];
      if (muzzle) {
        muzzle.getWorldPosition(out);
        return out;
      }
    }
    return out.copy(fallbackPos).addScaledVector(fallbackDir, 0.65).setY(out.y - 0.12);
  }

  spawnTracer(start, end, color = 0xffd54f) {
    _tracerColor.setHex(color);
    if (this.tracers.length < MAX_TRACERS) {
      this.tracers.push({
        sx: start.x,
        sy: start.y,
        sz: start.z,
        ex: end.x,
        ey: end.y,
        ez: end.z,
        r: _tracerColor.r,
        g: _tracerColor.g,
        b: _tracerColor.b,
        age: 0,
        ttl: 0.085,
      });
    } else {
      const t = this.tracers[this._tracerCursor % this.tracers.length];
      this._tracerCursor += 1;
      t.sx = start.x; t.sy = start.y; t.sz = start.z;
      t.ex = end.x; t.ey = end.y; t.ez = end.z;
      t.r = _tracerColor.r; t.g = _tracerColor.g; t.b = _tracerColor.b;
      t.age = 0;
    }
  }

  spawnImpactSparks(pos, normal, count = 6) {
    for (let i = 0; i < count; i += 1) {
      const speed = 2.2 + Math.random() * 3.5;
      const vx = normal.x * speed + (Math.random() - 0.5) * 4;
      const vy = normal.y * speed + Math.random() * 3.2;
      const vz = normal.z * speed + (Math.random() - 0.5) * 4;
      const ttl = 0.25 + Math.random() * 0.18;
      if (this.sparks.length < 96) {
        this.sparks.push({ x: pos.x, y: pos.y, z: pos.z, vx, vy, vz, age: 0, ttl });
      } else {
        const sp = this.sparks[this._sparkCursor % this.sparks.length];
        this._sparkCursor += 1;
        sp.x = pos.x; sp.y = pos.y; sp.z = pos.z;
        sp.vx = vx; sp.vy = vy; sp.vz = vz;
        sp.age = 0; sp.ttl = ttl;
      }
    }
  }

  spawnGrenade(origin, dir, thrower, inheritVel = new THREE.Vector3(), gid = null) {
    const mesh = this.createThirdPersonModel('grenade');
    mesh.scale.setScalar(1.35);
    mesh.position.copy(origin);
    this.scene.add(mesh);

    const vel = dir
      .clone()
      .multiplyScalar(17.2)
      .add(new THREE.Vector3(0, 3.1, 0))
      .addScaledVector(inheritVel, 0.35);

    this.grenades.push({
      gid,
      mesh,
      pos: origin.clone(),
      vel,
      angVel: new THREE.Vector3(10, 7, 13),
      thrower,
      fuse: 1.65,
      bounceCooldown: 0,
    });
  }

  removeGrenadeById(gid) {
    if (gid == null) return false;
    const idx = this.grenades.findIndex((g) => g.gid === gid);
    if (idx === -1) return false;
    const [g] = this.grenades.splice(idx, 1);
    this.scene.remove(g.mesh);
    return true;
  }

  spawnExplosion(pos) {
    let slot = null;
    let oldest = this.blastPool[0];
    for (let i = 0; i < this.blastPool.length; i += 1) {
      const b = this.blastPool[i];
      if (!b.active) {
        slot = b;
        break;
      }
      if (b.age > oldest.age) oldest = b;
    }
    if (!slot) slot = oldest;

    slot.fireball.position.copy(pos);
    slot.fireball.scale.setScalar(0.5);
    slot.fireballMat.color.setHex(0xffb32c);
    slot.fireballMat.opacity = 0.95;
    slot.fireball.visible = true;

    slot.wave.position.set(pos.x, Math.max(0.05, pos.y), pos.z);
    slot.wave.scale.setScalar(0.6);
    slot.waveMat.opacity = 0.72;
    slot.wave.visible = true;

    slot.age = 0;
    slot.ttl = 0.42;
    slot.active = true;

    this._tmpSparkPos.set(pos.x, pos.y + 0.25, pos.z);
    this._tmpSparkNorm.set(0, 1, 0);
    this.spawnImpactSparks(this._tmpSparkPos, this._tmpSparkNorm, 20);
  }

  clearProjectiles() {
    this.tracers.length = 0;
    this._hadTracers = false;
    this.tracerLines.geometry.setDrawRange(0, 0);
    this.sparks.length = 0;
    this.sparkInstMesh.count = 0;
    this.sparkInstMesh.instanceMatrix.needsUpdate = true;
    this.shells.length = 0;
    this.brassShellInst.count = 0;
    this.brassShellInst.instanceMatrix.needsUpdate = true;
    for (const g of this.grenades) this.scene.remove(g.mesh);
    this.grenades.length = 0;
    for (let i = 0; i < this.blastPool.length; i += 1) {
      const b = this.blastPool[i];
      b.active = false;
      b.fireball.visible = false;
      b.wave.visible = false;
    }
    this.flashTimer = 0;
    if (this.muzzleFlashMesh) this.muzzleFlashMesh.visible = false;
    if (this.muzzleLight) this.muzzleLight.intensity = 0;
    if (this.slashArcMesh) this.slashArcMesh.visible = false;
    this.tpsFlashTimer = 0;
    if (this.tpsMuzzleFlash) this.tpsMuzzleFlash.visible = false;
    if (this.tpsMuzzleLight) this.tpsMuzzleLight.intensity = 0;
  }

  updateFX(dt, arena = null, onDetonate = null, onBounce = null) {
    if (this.tpsFlashTimer > 0) {
      this.tpsFlashTimer -= dt;
      if (this.tpsFlashTimer <= 0) {
        if (this.tpsMuzzleFlash) this.tpsMuzzleFlash.visible = false;
        if (this.tpsMuzzleLight) this.tpsMuzzleLight.intensity = 0;
      }
    }

    const posArr = this._tracerPositions;
    const colArr = this._tracerColors;
    let tracerIdx = 0;
    for (let i = this.tracers.length - 1; i >= 0; i -= 1) {
      const t = this.tracers[i];
      t.age += dt;
      if (t.age >= t.ttl) {
        const last = this.tracers.length - 1;
        if (i !== last) this.tracers[i] = this.tracers[last];
        this.tracers.pop();
        continue;
      }
      const fade = 1.0 - t.age / t.ttl;
      const off = tracerIdx * 6;
      posArr[off] = t.sx;
      posArr[off + 1] = t.sy;
      posArr[off + 2] = t.sz;
      posArr[off + 3] = t.ex;
      posArr[off + 4] = t.ey;
      posArr[off + 5] = t.ez;

      const rr = t.r * fade;
      const gg = t.g * fade;
      const bb = t.b * fade;
      colArr[off] = rr * 0.65;
      colArr[off + 1] = gg * 0.65;
      colArr[off + 2] = bb * 0.65;
      colArr[off + 3] = rr;
      colArr[off + 4] = gg;
      colArr[off + 5] = bb;
      tracerIdx += 1;
    }
    if (tracerIdx > 0 || this._hadTracers) {
      this.tracerLines.geometry.setDrawRange(0, tracerIdx * 2);
      if (tracerIdx > 0) {
        this._tracerPosAttr.clearUpdateRanges?.();
        this._tracerPosAttr.addUpdateRange?.(0, tracerIdx * 6);
        this._tracerPosAttr.needsUpdate = true;
        this._tracerColAttr.clearUpdateRanges?.();
        this._tracerColAttr.addUpdateRange?.(0, tracerIdx * 6);
        this._tracerColAttr.needsUpdate = true;
      }
      this._hadTracers = tracerIdx > 0;
    }

    const dummy = this._dummy;
    dummy.rotation.set(0, 0, 0);
    const hadSparks = this.sparkInstMesh.count > 0;
    for (let i = this.sparks.length - 1; i >= 0; i -= 1) {
      const s = this.sparks[i];
      s.age += dt;
      if (s.age >= s.ttl) {
        const last = this.sparks.length - 1;
        if (i !== last) this.sparks[i] = this.sparks[last];
        this.sparks.pop();
      } else {
        s.vy -= 15 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        dummy.position.set(s.x, s.y, s.z);
        dummy.scale.setScalar(1 - s.age / s.ttl);
        dummy.updateMatrix();
        this.sparkInstMesh.setMatrixAt(i, dummy.matrix);
      }
    }
    this.sparkInstMesh.count = this.sparks.length;
    if (this.sparks.length > 0 || hadSparks) {
      this.sparkInstMesh.instanceMatrix.needsUpdate = true;
    }

    const hadBrass = this.brassShellInst.count > 0;
    let brassCount = 0;
    for (let i = this.shells.length - 1; i >= 0; i -= 1) {
      const sh = this.shells[i];
      sh.age += dt;
      if (sh.age >= sh.ttl) {
        const last = this.shells.length - 1;
        if (i !== last) this.shells[i] = this.shells[last];
        this.shells.pop();
        continue;
      }
      sh.vy -= 16 * dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.z += sh.vz * dt;
      sh.rx += sh.ax * dt;
      sh.ry += sh.ay * dt;
      sh.rz += sh.az * dt;
      if (sh.y < 0.02) {
        sh.y = 0.02;
        sh.vy = Math.abs(sh.vy) * 0.45;
        sh.vx *= 0.72;
        sh.vz *= 0.72;
        sh.ax *= 0.6;
        sh.ay *= 0.6;
        sh.az *= 0.6;
      }
      dummy.position.set(sh.x, sh.y, sh.z);
      dummy.rotation.set(sh.rx, sh.ry, sh.rz);
      dummy.scale.setScalar(sh.scale);
      dummy.updateMatrix();
      if (brassCount < 36) this.brassShellInst.setMatrixAt(brassCount++, dummy.matrix);
    }
    this.brassShellInst.count = brassCount;
    if (brassCount > 0 || hadBrass) {
      this.brassShellInst.instanceMatrix.needsUpdate = true;
    }

    for (let i = this.grenades.length - 1; i >= 0; i -= 1) {
      const g = this.grenades[i];
      g.fuse -= dt;
      g.bounceCooldown = Math.max(0, g.bounceCooldown - dt);
      g.vel.y -= 18.5 * dt;
      g.pos.addScaledVector(g.vel, dt);
      g.mesh.position.copy(g.pos);
      g.mesh.rotation.x += g.angVel.x * dt;
      g.mesh.rotation.y += g.angVel.y * dt;
      g.mesh.rotation.z += g.angVel.z * dt;

      if (arena) {
        const hit = arena.resolveSphere(g.pos, g.vel, 0.12, 0.48, 0.76);
        if (hit) {
          g.mesh.position.copy(g.pos);
          g.angVel.multiplyScalar(0.75);
          if (g.bounceCooldown <= 0 && g.vel.lengthSq() > 3.24) {
            g.bounceCooldown = 0.14;
            onBounce?.(g.pos);
          }
        }
      }

      if (g.fuse <= 0) {
        this.scene.remove(g.mesh);
        this.grenades.splice(i, 1);
        this.spawnExplosion(g.pos);
        onDetonate?.(g);
      }
    }

    for (let i = 0; i < this.blastPool.length; i += 1) {
      const b = this.blastPool[i];
      if (!b.active) continue;
      b.age += dt;
      if (b.age >= b.ttl) {
        b.active = false;
        b.fireball.visible = false;
        b.wave.visible = false;
      } else {
        const t = b.age / b.ttl;
        const fScale = 0.5 + Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.5) * 3.8;
        b.fireball.scale.setScalar(fScale);
        b.fireballMat.opacity = Math.max(0, 1 - t * 1.15);
        b.fireballMat.color.setHex(t < 0.25 ? 0xffe47a : t < 0.55 ? 0xff7b24 : 0x524b4a);

        b.wave.scale.setScalar(0.6 + t * 5.8);
        b.waveMat.opacity = Math.max(0, 0.78 * (1 - t));
      }
    }
  }

  dispose() {
    this.clearProjectiles();
    this.camera.remove(this.vmRoot);
    for (const tpl of Object.values(this.templates)) {
      tpl.traverse((o) => {
        if (o.isMesh) {
          o.geometry?.dispose?.();
          o.material?.dispose?.();
        }
      });
    }
    this.templates = {};
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.sparkInstMesh?.dispose?.();
    this.scene.remove(this.sparkInstMesh);
    this.shellGeo.dispose();
    this.brassMat.dispose();
    this.brassShellInst?.dispose?.();
    this.scene.remove(this.brassShellInst);
    this.blastGeo.dispose();
    this.ringGeo.dispose();
    this.scene.remove(this.tracerLines);
    this.tracerLines.geometry.dispose();
    this.tracerMat.dispose();
    for (const b of this.blastPool) {
      this.scene.remove(b.fireball, b.wave);
      b.fireballMat.dispose();
      b.waveMat.dispose();
    }
    if (this.tpsMuzzleFlash) this.scene.remove(this.tpsMuzzleFlash);
    this._flashGeo?.dispose?.();
    this._flashMat?.dispose?.();
    this._flashGeo = null;
    this._flashMat = null;
    if (this.muzzleLight) {
      this.muzzleLight.dispose?.();
      this.muzzleLight = null;
    }
    if (this.tpsMuzzleLight) {
      this.scene.remove(this.tpsMuzzleLight);
      this.tpsMuzzleLight.dispose?.();
      this.tpsMuzzleLight = null;
    }
    if (this.slashArcMesh) {
      this.slashArcMesh.geometry?.dispose?.();
      this.slashArcMat?.dispose?.();
    }
  }
}
