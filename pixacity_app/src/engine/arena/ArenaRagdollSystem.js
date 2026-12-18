import * as THREE from 'three';
import { ARENA_BOUNDS, getArenaSurfaceHeight } from './arenaConfig.js';

const GRAVITY = -21.0;
const FIXED_DT = 1 / 60;
const _zAxis = new THREE.Vector3(0, 0, 1);

function updateNodeWorld(node) {
  node.updateMatrix();
  if (node.parent) {
    node.matrixWorld.multiplyMatrices(node.parent.matrixWorld, node.matrix);
  } else {
    node.matrixWorld.copy(node.matrix);
  }
}

/**
 * Fixed-60Hz Verlet Ragdoll, Dismemberment & Instanced Blood/Decal System.
 * Supports Blood ON (full gore, flying severed limbs, blood droplets & decals)
 * and Blood OFF (zero blood/gore, extra-expressive weighty ragdoll physics).
 */
export class ArenaRagdollSystem {
  constructor(scene, arena, charFactory, { bloodEnabled = true, isMobile = false } = {}) {
    this.scene = scene;
    this.arena = arena;
    this.charFactory = charFactory;
    this.bloodEnabled = Boolean(bloodEnabled);
    this.isMobile = Boolean(isMobile);

    this.maxDecals = this.isMobile ? 42 : 90;
    this.maxBloodDrops = this.isMobile ? 96 : 190;
    this.maxRagdolls = this.isMobile ? 4 : 6;
    this.maxLimbs = this.isMobile ? 6 : 12;

    this.ragdolls = [];
    this.limbs = [];
    this.droppedWeapons = [];
    this.bloodDrops = [];
    this.accumulator = 0;

    this.dropGeo = null;
    this.dropMat = null;
    this.bloodInstMesh = null;
    this.unitDecalGeo = null;
    this.decalMat = null;
    this.decalInstMesh = null;
    this.decalWriteIdx = 0;
    this.decalCount = 0;

    if (this.bloodEnabled) {
      this.dropGeo = new THREE.SphereGeometry(0.038, 5, 4);
      this.dropMat = new THREE.MeshBasicMaterial({ color: 0xa80810 });
      this.bloodInstMesh = new THREE.InstancedMesh(this.dropGeo, this.dropMat, this.maxBloodDrops);
      this.bloodInstMesh.frustumCulled = false;
      this.bloodInstMesh.matrixAutoUpdate = false;
      this.bloodInstMesh.updateMatrix();
      this.bloodInstMesh.count = 0;
      this.scene.add(this.bloodInstMesh);

      this.unitDecalGeo = new THREE.CircleGeometry(1.0, 10);
      this.decalMat = new THREE.MeshBasicMaterial({
        color: 0x6b0308,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      this.decalInstMesh = new THREE.InstancedMesh(this.unitDecalGeo, this.decalMat, this.maxDecals);
      this.decalInstMesh.frustumCulled = false;
      this.decalInstMesh.matrixAutoUpdate = false;
      this.decalInstMesh.updateMatrix();
      this.decalInstMesh.count = 0;
      this.scene.add(this.decalInstMesh);
    }
    this._bloodCursor = 0;

    // Zero-allocation scratch objects
    this._dummy = new THREE.Object3D();
    this._floorEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._tmpVel = new THREE.Vector3();
    this._bPos = new THREE.Vector3();
    this._bVel = new THREE.Vector3();
    this._vUp = new THREE.Vector3();
    this._vRight = new THREE.Vector3();
    this._vFwd = new THREE.Vector3();
    this._vOrthoRight = new THREE.Vector3();
    this._vLocalHips = new THREE.Vector3();
    this._vDirInParent = new THREE.Vector3();
    this._qParent = new THREE.Quaternion();
    this._qTargetWorld = new THREE.Quaternion();
    this._qTargetBasis = new THREE.Quaternion();
    this._qDelta = new THREE.Quaternion();
    this._mBasis = new THREE.Matrix4();
    this._vDecalPos = new THREE.Vector3();
  }

  spawnRagdoll(charInst, hitImpulse, hitBoneZone = 'chest', initVel = new THREE.Vector3(), droppedWeaponMesh = null) {
    if (!charInst) return;
    charInst._cachedMuzzlePoint = null;
    while (this.ragdolls.length >= this.maxRagdolls) {
      let evictIdx = this.ragdolls.findIndex((item) => item.sleeping);
      if (evictIdx === -1) evictIdx = 0;
      const [oldRag] = this.ragdolls.splice(evictIdx, 1);
      this.scene.remove(oldRag.charInst.root);
      this.charFactory.disposeCharacter(oldRag.charInst, true);
    }
    if (charInst.skinnedMeshes) {
      for (const sm of charInst.skinnedMeshes) sm.frustumCulled = false;
    }
    charInst.root.updateMatrixWorld(true);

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

    const getBoneWorld = (name, fallback) => {
      const b = charInst.bones[name];
      const v = fallback ? fallback.clone() : new THREE.Vector3();
      if (b) b.getWorldPosition(v);
      return v;
    };

    const pHips = getBoneWorld('Hips');
    const pChest = getBoneWorld('Chest');
    const pHead = getBoneWorld('Head', pChest.clone().add(new THREE.Vector3(0, 0.34, 0)));
    const pShoulderL = getBoneWorld('UpperArm.L');
    const pElbowL = getBoneWorld('Forearm.L');
    const pHandL = getBoneWorld('Fingers.L', getBoneWorld('Hand.L'));
    const pShoulderR = getBoneWorld('UpperArm.R');
    const pElbowR = getBoneWorld('Forearm.R');
    const pHandR = getBoneWorld('Fingers.R', getBoneWorld('Hand.R'));
    const pHipL = getBoneWorld('UpperLeg.L');
    const pKneeL = getBoneWorld('LowerLeg.L');
    const pFootL = getBoneWorld('Foot.L');
    const pHipR = getBoneWorld('UpperLeg.R');
    const pKneeR = getBoneWorld('LowerLeg.R');
    const pFootR = getBoneWorld('Foot.R');

    if (droppedWeaponMesh) {
      this.spawnDroppedWeapon(droppedWeaponMesh, pHandR, initVel, hitImpulse);
    }

    const clampedInitVel = initVel.clone().clampLength(0, 6.5);
    const impulseBoost = this.bloodEnabled ? 1.0 : 1.28;
    const clampedImpulse = hitImpulse.clone().multiplyScalar(impulseBoost).clampLength(0, 13.5);

    const makeNode = (pos, radius = 0.085, weight = 1.0, disabled = false) => ({
      pos: pos.clone(),
      prev: pos.clone().addScaledVector(clampedInitVel, -FIXED_DT),
      radius,
      weight,
      disabled,
      bloodied: false,
      grounded: false,
    });

    const sev = charInst.severedZones;
    const nodes = {
      hips: makeNode(pHips, 0.14, 1.5),
      chest: makeNode(pChest, 0.16, 1.5),
      head: makeNode(pHead, 0.12, 0.9, sev.has('head')),
      shoulderL: makeNode(pShoulderL, 0.09, 1.0),
      elbowL: makeNode(pElbowL, 0.075, 0.7, sev.has('leftArm')),
      handL: makeNode(pHandL, 0.065, 0.5, sev.has('leftArm')),
      shoulderR: makeNode(pShoulderR, 0.09, 1.0),
      elbowR: makeNode(pElbowR, 0.075, 0.7, sev.has('rightArm')),
      handR: makeNode(pHandR, 0.065, 0.5, sev.has('rightArm')),
      hipL: makeNode(pHipL, 0.10, 1.1),
      kneeL: makeNode(pKneeL, 0.085, 0.85, sev.has('leftLeg')),
      footL: makeNode(pFootL, 0.075, 0.65, sev.has('leftLeg')),
      hipR: makeNode(pHipR, 0.10, 1.1),
      kneeR: makeNode(pKneeR, 0.085, 0.85, sev.has('rightLeg')),
      footR: makeNode(pFootR, 0.075, 0.65, sev.has('rightLeg')),
    };

    const addVel = (node, scale) => {
      if (node.disabled) return;
      node.prev.addScaledVector(clampedImpulse, -FIXED_DT * scale);
    };
    addVel(nodes.shoulderL, 0.82);
    addVel(nodes.shoulderR, 0.82);
    addVel(nodes.hipL, 0.62);
    addVel(nodes.hipR, 0.62);

    if (hitBoneZone === 'head') {
      addVel(nodes.head, 1.55);
      addVel(nodes.chest, 1.08);
      addVel(nodes.hips, 0.56);
    } else if (hitBoneZone === 'leftLeg') {
      addVel(nodes.chest, 0.58);
      addVel(nodes.hips, 0.72);
      addVel(nodes.head, 0.65);
      addVel(nodes.kneeL, 1.45);
      addVel(nodes.footL, 1.55);
      if (!nodes.footL.disabled) nodes.footL.prev.y -= FIXED_DT * 2.2;
    } else if (hitBoneZone === 'rightLeg') {
      addVel(nodes.chest, 0.58);
      addVel(nodes.hips, 0.72);
      addVel(nodes.head, 0.65);
      addVel(nodes.kneeR, 1.45);
      addVel(nodes.footR, 1.55);
      if (!nodes.footR.disabled) nodes.footR.prev.y -= FIXED_DT * 2.2;
    } else if (hitBoneZone === 'leftArm') {
      addVel(nodes.chest, 0.96);
      addVel(nodes.hips, 0.74);
      addVel(nodes.head, 0.85);
      addVel(nodes.elbowL, 1.35);
    } else if (hitBoneZone === 'rightArm') {
      addVel(nodes.chest, 0.96);
      addVel(nodes.hips, 0.74);
      addVel(nodes.head, 0.85);
      addVel(nodes.elbowR, 1.35);
    } else {
      addVel(nodes.chest, 0.98);
      addVel(nodes.hips, 0.74);
      addVel(nodes.head, 0.85);
    }

    if (clampedImpulse.lengthSq() > 49) {
      // Heavy blast / grenade lift & natural air tumble
      for (const nd of [nodes.chest, nodes.hips, nodes.shoulderL, nodes.shoulderR, nodes.kneeL, nodes.kneeR]) {
        if (!nd.disabled) nd.prev.y -= FIXED_DT * 2.2;
      }
      if (!nodes.kneeL.disabled) nodes.kneeL.prev.x -= FIXED_DT * 1.4;
      if (!nodes.kneeR.disabled) nodes.kneeR.prev.z += FIXED_DT * 1.4;
    }

    // Subtle lateral shoulder twist for dramatic, natural ragdoll tumble (especially in Blood OFF)
    const spinDir = Math.random() < 0.5 ? 1 : -1;
    const twistMag = this.bloodEnabled ? 1.5 : 2.8;
    if (!nodes.shoulderL.disabled && !nodes.shoulderR.disabled) {
      nodes.shoulderL.prev.x -= spinDir * FIXED_DT * twistMag;
      nodes.shoulderR.prev.x += spinDir * FIXED_DT * twistMag;
      nodes.head.prev.y -= FIXED_DT * (this.bloodEnabled ? 1.1 : 2.3);
    }

    const link = (a, b, stiffness = 0.95, minScale = 1.0, maxScale = 1.0) => {
      const nA = nodes[a];
      const nB = nodes[b];
      if (nA.disabled || nB.disabled) return null;
      const dist = Math.max(0.05, nA.pos.distanceTo(nB.pos));
      const minD = dist * minScale;
      const maxD = dist * maxScale;
      const wSum = nA.weight + nB.weight;
      return {
        a: nA,
        b: nB,
        minD,
        maxD,
        minDSq: minD * minD,
        maxDSq: maxD * maxD,
        wA: nB.weight / wSum,
        wB: nA.weight / wSum,
        stiffness,
      };
    };

    const constraints = [
      link('hips', 'chest', 0.98, 0.95, 1.05),
      link('chest', 'head', 0.92, 0.90, 1.05),
      link('chest', 'shoulderL', 0.98, 0.95, 1.05),
      link('chest', 'shoulderR', 0.98, 0.95, 1.05),
      link('shoulderL', 'shoulderR', 0.98, 0.94, 1.04),
      link('shoulderL', 'elbowL', 0.98, 0.96, 1.04),
      link('elbowL', 'handL', 0.95, 0.94, 1.05),
      link('shoulderR', 'elbowR', 0.98, 0.96, 1.04),
      link('elbowR', 'handR', 0.95, 0.94, 1.05),
      link('hips', 'hipL', 0.98, 0.95, 1.05),
      link('hips', 'hipR', 0.98, 0.95, 1.05),
      link('hipL', 'hipR', 0.98, 0.94, 1.04),
      link('hipL', 'kneeL', 0.98, 0.96, 1.04),
      link('kneeL', 'footL', 0.95, 0.94, 1.05),
      link('hipR', 'kneeR', 0.98, 0.96, 1.04),
      link('kneeR', 'footR', 0.95, 0.94, 1.05),
      link('hips', 'shoulderL', 0.85, 0.88, 1.10),
      link('hips', 'shoulderR', 0.85, 0.88, 1.10),
      link('shoulderL', 'hipR', 0.72, 0.85, 1.14),
      link('shoulderR', 'hipL', 0.72, 0.85, 1.14),
      link('hips', 'head', 0.75, 0.82, 1.08),
      link('chest', 'hipL', 0.80, 0.88, 1.10),
      link('chest', 'hipR', 0.80, 0.88, 1.10),
      // Anatomical anti-folding guards prevent limbs/head from folding inside the torso
      link('chest', 'elbowL', 0.45, 0.58, 2.2),
      link('chest', 'elbowR', 0.45, 0.58, 2.2),
      link('chest', 'kneeL', 0.42, 0.52, 2.0),
      link('chest', 'kneeR', 0.42, 0.52, 2.0),
      link('head', 'shoulderL', 0.60, 0.72, 1.35),
      link('head', 'shoulderR', 0.60, 0.72, 1.35),
      link('kneeL', 'kneeR', 0.45, 0.65, 2.6),
      link('hips', 'footL', 0.40, 0.55, 1.15),
      link('hips', 'footR', 0.40, 0.55, 1.15),
    ].filter(Boolean);

    for (const bName of ['Spine', 'Chest', 'Neck', 'Shoulder.L', 'Shoulder.R']) {
      const b = charInst.bones[bName];
      const r = charInst.restPose[bName];
      if (b && r) b.quaternion.copy(r.quat);
    }
    charInst.root.updateMatrixWorld(true);

    const bonePairs = [
      ['Neck', 'Head', nodes.chest, nodes.head, 'head'],
      ['UpperArm.L', 'Forearm.L', nodes.shoulderL, nodes.elbowL, 'leftArm'],
      ['Forearm.L', 'Hand.L', nodes.elbowL, nodes.handL, 'leftArm'],
      ['UpperArm.R', 'Forearm.R', nodes.shoulderR, nodes.elbowR, 'rightArm'],
      ['Forearm.R', 'Hand.R', nodes.elbowR, nodes.handR, 'rightArm'],
      ['UpperLeg.L', 'LowerLeg.L', nodes.hipL, nodes.kneeL, 'leftLeg'],
      ['LowerLeg.L', 'Foot.L', nodes.kneeL, nodes.footL, 'leftLeg'],
      ['UpperLeg.R', 'LowerLeg.R', nodes.hipR, nodes.kneeR, 'rightLeg'],
      ['LowerLeg.R', 'Foot.R', nodes.kneeR, nodes.footR, 'rightLeg'],
    ];

    const aligners = [];
    for (const [bName, childName, nA, nB, zone] of bonePairs) {
      if (sev.has(zone)) continue;
      const bone = charInst.bones[bName];
      const rest = charInst.restPose[bName];
      const childRest = charInst.restPose[childName];
      if (!bone || !rest || !childRest) continue;

      const restDirInParent = childRest.pos.clone().applyQuaternion(rest.quat).normalize();
      aligners.push({
        bone,
        restQuat: rest.quat.clone(),
        restDirInParent,
        nA,
        nB,
      });
    }

    const spineBone = charInst.bones['Hips'];
    const spineParent = spineBone?.parent;
    const up0 = nodes.chest.pos.clone().sub(nodes.hips.pos).normalize();
    const right0 = nodes.shoulderR.pos.clone().sub(nodes.shoulderL.pos).normalize();
    const fwd0 = new THREE.Vector3().crossVectors(up0, right0).normalize();
    if (fwd0.lengthSq() < 0.01) fwd0.set(0, 0, -1);
    const orthoRight0 = new THREE.Vector3().crossVectors(fwd0, up0).normalize();
    const restBasisQuat = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(orthoRight0, up0, fwd0)
    );
    const spineInitWorldQuat = new THREE.Quaternion();
    if (spineBone) spineBone.getWorldQuaternion(spineInitWorldQuat);
    const basisToSpineQuat = restBasisQuat.clone().invert().multiply(spineInitWorldQuat);

    const ragdoll = {
      charInst,
      nodes,
      nodeList: Object.values(nodes).filter((n) => !n.disabled),
      constraints,
      aligners,
      spineBone,
      spineParent,
      basisToSpineQuat,
      lastFwd: fwd0.clone(),
      sleepTimer: 0,
      sleeping: false,
      age: 0,
      ttl: 10.5,
    };
    this.ragdolls.push(ragdoll);
    this._syncRagdollBones(ragdoll);
  }

  spawnDroppedWeapon(weaponMesh, pos, initVel, hitImpulse) {
    if (!weaponMesh) return;
    weaponMesh.position.copy(pos);
    weaponMesh.rotation.set(Math.random() * 3, Math.random() * 6, Math.random() * 3);
    this.scene.add(weaponMesh);
    const vel = initVel
      .clone()
      .multiplyScalar(0.5)
      .addScaledVector(hitImpulse, 0.22)
      .add(new THREE.Vector3((Math.random() - 0.5) * 2.5, 2.4 + Math.random() * 1.8, (Math.random() - 0.5) * 2.5));
    this.droppedWeapons.push({
      mesh: weaponMesh,
      pos: weaponMesh.position,
      vel,
      angVel: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12),
      sleeping: false,
      age: 0,
      ttl: 8.5,
    });
  }

  spawnSeveredLimb(charInst, zoneName, worldPos, impulseVel) {
    if (!this.bloodEnabled) return;
    const limbMesh = this.charFactory.createSeveredLimbMesh(charInst, zoneName);
    if (!limbMesh) return;

    while (this.limbs.length >= this.maxLimbs) {
      let evictIdx = this.limbs.findIndex((item) => item.sleeping);
      if (evictIdx === -1) evictIdx = 0;
      const [oldLimb] = this.limbs.splice(evictIdx, 1);
      this.scene.remove(oldLimb.mesh);
    }

    limbMesh.position.copy(worldPos);
    limbMesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    this.scene.add(limbMesh);

    const vel = impulseVel
      .clone()
      .clampLength(0, 8.0)
      .add(new THREE.Vector3((Math.random() - 0.5) * 4.2, 2.8 + Math.random() * 3.2, (Math.random() - 0.5) * 4.2));

    this.limbs.push({
      mesh: limbMesh,
      pos: limbMesh.position,
      vel,
      angVel: new THREE.Vector3((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16),
      radius: zoneName === 'head' ? 0.13 : 0.09,
      sleeping: false,
      age: 0,
      ttl: 10.5,
      dripTimer: 0,
    });

    this.spawnBloodBurst(worldPos, vel.clone().multiplyScalar(0.5), this.isMobile ? 10 : 18, true);
  }

  spawnBloodBurst(pos, dirVel = new THREE.Vector3(), count = 10, heavy = false) {
    if (!this.bloodEnabled || !this.bloodInstMesh) return;
    const actualCount = this.isMobile ? Math.max(2, Math.round(count * 0.6)) : count;
    const spread = heavy ? 5.2 : 3.2;
    for (let i = 0; i < actualCount; i += 1) {
      const s = heavy ? 0.7 + Math.random() * 1.1 : 0.44 + Math.random() * 0.72;
      const vx = dirVel.x + (Math.random() - 0.5) * spread;
      const vy = dirVel.y + 1.2 + Math.random() * (heavy ? 4.2 : 2.6);
      const vz = dirVel.z + (Math.random() - 0.5) * spread;
      if (this.bloodDrops.length < this.maxBloodDrops) {
        this.bloodDrops.push({
          x: pos.x,
          y: pos.y,
          z: pos.z,
          vx,
          vy,
          vz,
          scale: s,
          age: 0,
          ttl: 1.35,
          splatted: false,
        });
      } else {
        const drop = this.bloodDrops[this._bloodCursor % this.bloodDrops.length];
        this._bloodCursor += 1;
        drop.x = pos.x;
        drop.y = pos.y;
        drop.z = pos.z;
        drop.vx = vx;
        drop.vy = vy;
        drop.vz = vz;
        drop.scale = s;
        drop.age = 0;
        drop.ttl = 1.35;
        drop.splatted = false;
      }
    }
  }

  _writeDecalMatrix() {
    if (!this.bloodEnabled || !this.decalInstMesh) return;
    this._dummy.updateMatrix();
    this.decalInstMesh.setMatrixAt(this.decalWriteIdx, this._dummy.matrix);
    this.decalWriteIdx = (this.decalWriteIdx + 1) % this.maxDecals;
    if (this.decalCount < this.maxDecals) this.decalCount += 1;
    this.decalInstMesh.count = this.decalCount;
    this.decalInstMesh.instanceMatrix.needsUpdate = true;
  }

  spawnBloodDecal(pos, scale = 1.0) {
    if (!this.bloodEnabled || !this.decalInstMesh) return;
    this._dummy.position.set(pos.x, pos.y + 0.016, pos.z);
    this._floorEuler.set(-Math.PI / 2, Math.random() * Math.PI * 2, 0);
    this._dummy.quaternion.setFromEuler(this._floorEuler);
    const sx = 0.45 * scale * (0.7 + Math.random() * 0.7);
    const sz = 0.45 * scale * (0.7 + Math.random() * 0.7);
    this._dummy.scale.set(sx, sz, 1);
    this._writeDecalMatrix();
  }

  spawnWallBloodSplatter(point, normal, scale = 1.0) {
    if (!this.bloodEnabled || !this.decalInstMesh) return;
    this._dummy.position.copy(point).addScaledVector(normal, 0.018);
    this._dummy.quaternion.setFromUnitVectors(_zAxis, normal);
    this._dummy.rotateZ(Math.random() * Math.PI * 2);
    const sx = 0.38 * scale * (0.75 + Math.random() * 0.65);
    const sy = 0.38 * scale * (0.75 + Math.random() * 0.8);
    this._dummy.scale.set(sx, sy, 1);
    this._writeDecalMatrix();
  }

  update(dt) {
    const clampedDt = Math.min(dt, 0.05);
    this.accumulator += clampedDt;

    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 3) {
      this._stepRagdolls(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps += 1;
    }

    if (steps > 0) {
      for (let i = 0; i < this.ragdolls.length; i += 1) {
        const r = this.ragdolls[i];
        if (!r.sleeping && r.age <= r.ttl - 1.0) {
          this._syncRagdollBones(r);
        }
      }
    }

    this._updatePropsAndBlood(clampedDt);
  }

  _stepRagdolls(dt) {
    const tmpVel = this._tmpVel;
    const decalPos = this._vDecalPos;

    for (let i = this.ragdolls.length - 1; i >= 0; i -= 1) {
      const r = this.ragdolls[i];
      r.age += dt;
      if (r.age >= r.ttl) {
        this.scene.remove(r.charInst.root);
        this.charFactory.disposeCharacter(r.charInst, true);
        this.ragdolls.splice(i, 1);
        continue;
      }

      if (r.age > r.ttl - 1.0) {
        r.charInst.root.position.y -= dt * 0.85;
        continue;
      }

      if (r.sleeping) continue;

      let allGrounded = true;
      let maxSpeedSq = 0;
      for (let ni = 0; ni < r.nodeList.length; ni += 1) {
        const n = r.nodeList[ni];
        let vx = n.pos.x - n.prev.x;
        let vy = n.pos.y - n.prev.y;
        let vz = n.pos.z - n.prev.z;

        const drag = n.grounded ? (r.age > 0.75 ? 0.82 : 0.87) : 0.988;
        vx *= drag;
        vy *= drag;
        vz *= drag;

        const v2 = vx * vx + vy * vy + vz * vz;
        if (v2 > maxSpeedSq) maxSpeedSq = v2;
        if (!n.grounded) allGrounded = false;

        if (n.grounded && v2 < 0.000018) {
          vx = 0;
          vy = 0;
          vz = 0;
        }

        n.prev.copy(n.pos);
        n.pos.x += vx;
        n.pos.y += vy + GRAVITY * dt * dt;
        n.pos.z += vz;
        n.grounded = false;
      }

      const iters = this.isMobile ? 5 : 6;
      for (let iter = 0; iter < iters; iter += 1) {
        for (let ci = 0; ci < r.constraints.length; ci += 1) {
          const c = r.constraints[ci];
          const dx = c.b.pos.x - c.a.pos.x;
          const dy = c.b.pos.y - c.a.pos.y;
          const dz = c.b.pos.z - c.a.pos.z;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq >= c.minDSq && dSq <= c.maxDSq) continue;
          const d = Math.sqrt(dSq) || 1e-6;
          const target = d < c.minD ? c.minD : c.maxD;

          const diff = ((d - target) / d) * c.stiffness;
          const ox = dx * diff;
          const oy = dy * diff;
          const oz = dz * diff;
          c.a.pos.x += ox * c.wA;
          c.a.pos.y += oy * c.wA;
          c.a.pos.z += oz * c.wA;
          c.b.pos.x -= ox * c.wB;
          c.b.pos.y -= oy * c.wB;
          c.b.pos.z -= oz * c.wB;
        }

        const fullCollision = iter === 1 || iter === iters - 1;
        for (let ni = 0; ni < r.nodeList.length; ni += 1) {
          const n = r.nodeList[ni];
          if (fullCollision) {
            tmpVel.subVectors(n.pos, n.prev).divideScalar(dt);
            const speedSqBefore = tmpVel.lengthSq();
            const isTorso = n === r.nodes.hips || n === r.nodes.chest;
            const bounce = r.age < 0.45 ? (isTorso ? 0.20 : 0.28) : 0.10;
            const friction = r.age < 0.45 ? (isTorso ? 0.74 : 0.78) : 0.68;
            const hit = this.arena.resolveSphere(n.pos, tmpVel, n.radius, bounce, friction);
            if (hit) {
              n.grounded = true;
              n.prev.copy(n.pos).addScaledVector(tmpVel, -dt);
              if (this.bloodEnabled && !n.bloodied && speedSqBefore > 5.76) {
                n.bloodied = true;
                decalPos.set(n.pos.x, n.pos.y - n.radius, n.pos.z);
                this.spawnBloodDecal(decalPos, 0.78);
              }
            }
          } else {
            const floorH = 0.0;
            if (n.pos.y - n.radius < floorH) {
              n.pos.y = floorH + n.radius;
              n.grounded = true;
            }
            if (n.pos.x < ARENA_BOUNDS.minX + n.radius) n.pos.x = ARENA_BOUNDS.minX + n.radius;
            else if (n.pos.x > ARENA_BOUNDS.maxX - n.radius) n.pos.x = ARENA_BOUNDS.maxX - n.radius;
            if (n.pos.z < ARENA_BOUNDS.minZ + n.radius) n.pos.z = ARENA_BOUNDS.minZ + n.radius;
            else if (n.pos.z > ARENA_BOUNDS.maxZ - n.radius) n.pos.z = ARENA_BOUNDS.maxZ - n.radius;
          }
        }
      }

      if (r.age > 0.6 && allGrounded && maxSpeedSq < 0.00004) {
        r.sleepTimer += dt;
        if (r.sleepTimer >= 0.35) r.sleeping = true;
      } else {
        r.sleepTimer = 0;
      }
    }
  }

  _updatePropsAndBlood(dt) {
    const decalPos = this._vDecalPos;
    const bPos = this._bPos;
    const bVel = this._bVel;

    for (let i = this.droppedWeapons.length - 1; i >= 0; i -= 1) {
      const w = this.droppedWeapons[i];
      w.age += dt;
      if (w.age >= w.ttl) {
        this.scene.remove(w.mesh);
        this.droppedWeapons.splice(i, 1);
        continue;
      }
      if (w.sleeping) continue;
      w.vel.y += GRAVITY * dt;
      w.pos.addScaledVector(w.vel, dt);
      w.mesh.rotation.x += w.angVel.x * dt;
      w.mesh.rotation.y += w.angVel.y * dt;
      w.mesh.rotation.z += w.angVel.z * dt;
      const hit = this.arena.resolveSphere(w.pos, w.vel, 0.12, 0.28, 0.74);
      if (hit) {
        w.angVel.multiplyScalar(0.65);
        if (w.vel.lengthSq() < 0.002 && w.angVel.lengthSq() < 0.02) {
          w.sleeping = true;
        }
      }
    }

    if (!this.bloodEnabled) return;

    for (let i = this.limbs.length - 1; i >= 0; i -= 1) {
      const l = this.limbs[i];
      l.age += dt;
      if (l.age >= l.ttl) {
        this.scene.remove(l.mesh);
        this.limbs.splice(i, 1);
        continue;
      }
      if (l.sleeping) continue;

      l.vel.y += GRAVITY * dt;
      l.pos.addScaledVector(l.vel, dt);
      l.mesh.rotation.x += l.angVel.x * dt;
      l.mesh.rotation.y += l.angVel.y * dt;
      l.mesh.rotation.z += l.angVel.z * dt;

      const hit = this.arena.resolveSphere(l.pos, l.vel, l.radius, 0.34, 0.78);
      if (hit) {
        l.angVel.multiplyScalar(0.75);
        if (l.vel.lengthSq() > 3.24) {
          decalPos.set(l.pos.x, l.pos.y - l.radius, l.pos.z);
          this.spawnBloodDecal(decalPos, 0.42);
        } else if (l.vel.lengthSq() < 0.002 && l.angVel.lengthSq() < 0.02) {
          l.sleeping = true;
        }
      }

      l.dripTimer += dt;
      if (l.age < 1.8 && l.vel.lengthSq() > 2.25 && l.dripTimer > 0.11) {
        l.dripTimer = 0;
        bVel.copy(l.vel).multiplyScalar(0.25);
        this.spawnBloodBurst(l.pos, bVel, 1, false);
      }
    }

    if (!this.bloodInstMesh) return;
    const dummy = this._dummy;
    dummy.quaternion.set(0, 0, 0, 1);
    const hadDrops = this.bloodInstMesh.count > 0;
    for (let i = this.bloodDrops.length - 1; i >= 0; i -= 1) {
      const b = this.bloodDrops[i];
      b.age += dt;
      if (b.age >= b.ttl) {
        const last = this.bloodDrops.length - 1;
        if (i !== last) this.bloodDrops[i] = this.bloodDrops[last];
        this.bloodDrops.pop();
        continue;
      }
      if (!b.splatted) {
        b.vy += GRAVITY * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        const floorH = getArenaSurfaceHeight(b.x, b.z, b.y + 0.25);
        const hitFloor = b.y - 0.03 <= floorH;
        const outX = b.x < ARENA_BOUNDS.minX || b.x > ARENA_BOUNDS.maxX;
        const outZ = b.z < ARENA_BOUNDS.minZ || b.z > ARENA_BOUNDS.maxZ;
        if (hitFloor || outX || outZ) {
          if (hitFloor) b.y = floorH + 0.03;
          b.x = Math.max(ARENA_BOUNDS.minX, Math.min(ARENA_BOUNDS.maxX, b.x));
          b.z = Math.max(ARENA_BOUNDS.minZ, Math.min(ARENA_BOUNDS.maxZ, b.z));
          b.splatted = true;
          if (hitFloor && Math.random() < 0.34) {
            bPos.set(b.x, floorH, b.z);
            this.spawnBloodDecal(bPos, 0.30 + Math.random() * 0.32);
          }
          b.age = Math.max(b.age, b.ttl - 0.15);
        }
      }
      dummy.position.set(b.x, b.y, b.z);
      dummy.scale.setScalar(b.scale);
      dummy.updateMatrix();
      this.bloodInstMesh.setMatrixAt(i, dummy.matrix);
    }
    this.bloodInstMesh.count = this.bloodDrops.length;
    if (this.bloodDrops.length > 0 || hadDrops) {
      this.bloodInstMesh.instanceMatrix.needsUpdate = true;
    }
  }

  _syncRagdollBones(r) {
    const { spineBone, spineParent, nodes, aligners, basisToSpineQuat, lastFwd } = r;
    if (!spineBone || !spineParent) return;

    const localHips = this._vLocalHips.copy(nodes.hips.pos);
    spineParent.worldToLocal(localHips);
    spineBone.position.copy(localHips);

    const up = this._vUp.subVectors(nodes.chest.pos, nodes.hips.pos);
    const right = this._vRight.subVectors(nodes.shoulderR.pos, nodes.shoulderL.pos);
    if (up.lengthSq() > 0.02 && right.lengthSq() > 0.02) {
      up.normalize();
      right.normalize();
      const fwd = this._vFwd.crossVectors(up, right);
      if (fwd.lengthSq() < 0.04) {
        fwd.copy(lastFwd);
      } else {
        fwd.normalize();
        lastFwd.copy(fwd);
      }
      const orthoRight = this._vOrthoRight.crossVectors(fwd, up).normalize();
      this._mBasis.makeBasis(orthoRight, up, fwd);
      this._qTargetBasis.setFromRotationMatrix(this._mBasis);
      this._qTargetWorld.copy(this._qTargetBasis).multiply(basisToSpineQuat);
      spineParent.getWorldQuaternion(this._qParent);
      spineBone.quaternion.copy(this._qParent.invert().multiply(this._qTargetWorld));
    }

    spineBone.updateMatrixWorld(true);

    const qParent = this._qParent;
    const dirInParent = this._vDirInParent;
    const deltaQuat = this._qDelta;

    for (let i = 0; i < aligners.length; i += 1) {
      const al = aligners[i];
      const bone = al.bone;
      if (!bone.parent) continue;
      bone.parent.getWorldQuaternion(qParent);

      dirInParent.subVectors(al.nB.pos, al.nA.pos);
      if (dirInParent.lengthSq() < 1e-6) continue;
      dirInParent.normalize().applyQuaternion(qParent.invert());

      deltaQuat.setFromUnitVectors(al.restDirInParent, dirInParent);
      bone.quaternion.copy(deltaQuat).multiply(al.restQuat);
      updateNodeWorld(bone);
    }

    spineBone.updateMatrixWorld(true);
  }

  clearAll() {
    for (const r of this.ragdolls) {
      this.scene.remove(r.charInst.root);
      this.charFactory.disposeCharacter(r.charInst, true);
    }
    for (const l of this.limbs) this.scene.remove(l.mesh);
    for (const w of this.droppedWeapons) this.scene.remove(w.mesh);
    this.ragdolls.length = 0;
    this.limbs.length = 0;
    this.droppedWeapons.length = 0;
    this.bloodDrops.length = 0;
    if (this.bloodInstMesh) {
      this.bloodInstMesh.count = 0;
      this.bloodInstMesh.instanceMatrix.needsUpdate = true;
    }
    this.decalCount = 0;
    this.decalWriteIdx = 0;
    if (this.decalInstMesh) {
      this.decalInstMesh.count = 0;
      this.decalInstMesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    this.clearAll();
    if (this.bloodInstMesh) {
      this.scene.remove(this.bloodInstMesh);
      this.bloodInstMesh.dispose?.();
      this.dropGeo?.dispose?.();
      this.dropMat?.dispose?.();
    }
    if (this.decalInstMesh) {
      this.scene.remove(this.decalInstMesh);
      this.decalInstMesh.dispose?.();
      this.unitDecalGeo?.dispose?.();
      this.decalMat?.dispose?.();
    }
  }
}
