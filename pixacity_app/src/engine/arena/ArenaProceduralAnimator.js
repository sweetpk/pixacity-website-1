import * as THREE from 'three';

const damp = (cur, target, lambda, dt) =>
  THREE.MathUtils.lerp(cur, target, 1 - Math.exp(-lambda * dt));

const _xAxis = new THREE.Vector3(1, 0, 0);
const _qRot = new THREE.Quaternion();

const _pB = new THREE.Vector3();
const _pC = new THREE.Vector3();
const _curDir = new THREE.Vector3();
const _tDirW = new THREE.Vector3();
const _qParent = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();

const _ikPS = new THREE.Vector3();
const _ikT = new THREE.Vector3();
const _ikToTarget = new THREE.Vector3();
const _ikClampedT = new THREE.Vector3();
const _ikPoleW = new THREE.Vector3();
const _ikBend = new THREE.Vector3();
const _ikElbowW = new THREE.Vector3();
const _ikUpperDir = new THREE.Vector3();
const _ikForeDir = new THREE.Vector3();
const _ikQRootInv = new THREE.Quaternion();

const _ohQHandW = new THREE.Quaternion();
const _ohCurFingerW = new THREE.Vector3();
const _ohTargetFingerW = new THREE.Vector3();

const ARM_RESET_BONES = [
  'Shoulder.R',
  'UpperArm.R',
  'Forearm.R',
  'Hand.R',
  'Shoulder.L',
  'UpperArm.L',
  'Forearm.L',
  'Hand.L',
];
const _ohTargetFingerParent = new THREE.Vector3();
const _ohQParent = new THREE.Quaternion();
const _ohQParentInv = new THREE.Quaternion();
const _ohAlign = new THREE.Quaternion();
const _ohCurPalmW = new THREE.Vector3();
const _ohTargetPalmW = new THREE.Vector3();
const _ohCross = new THREE.Vector3();
const _ohQTwist = new THREE.Quaternion();

const _uQRoot = new THREE.Quaternion();
const _uQRootInv = new THREE.Quaternion();
const _uWp = new THREE.Vector3();
const _uRShRoot = new THREE.Vector3();
const _uLShRoot = new THREE.Vector3();
const _uShoulderMid = new THREE.Vector3();
const _uQAim = new THREE.Quaternion();
const _uRightPalmOff = new THREE.Vector3();
const _uRightFingers = new THREE.Vector3();
const _uRightPalm = new THREE.Vector3();
const _uRightPole = new THREE.Vector3(0.82, -0.58, 0.22);
const _uRightPalmTarget = new THREE.Vector3();
const _uRightWristTarget = new THREE.Vector3();
const _uMountQParent = new THREE.Quaternion();
const _uAimEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _uQAimLocal = new THREE.Quaternion();
const _uQTargetWorld = new THREE.Quaternion();
const _uLeftPole = new THREE.Vector3(-0.78, -0.60, 0.20);
const _uLeftPalmOff = new THREE.Vector3();
const _uLeftPalmTarget = new THREE.Vector3();
const _uLeftFingers = new THREE.Vector3();
const _uLeftPalm = new THREE.Vector3();
const _uLocalGrip = new THREE.Vector3();
const _uGripWorld = new THREE.Vector3();
const _uLeftWristTarget = new THREE.Vector3();
const _uLeftMountQParent = new THREE.Quaternion();
const _uLeftAimEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _uLeftQTargetWorld = new THREE.Quaternion();

function updateNodeWorld(node) {
  node.updateMatrix();
  if (node.parent) {
    node.matrixWorld.multiplyMatrices(node.parent.matrixWorld, node.matrix);
  } else {
    node.matrixWorld.copy(node.matrix);
  }
}

/**
 * High-detail procedural combat animator & 2-bone arm IK for Pixacity's 25-bone rig.
 * Handles directional locomotion, crouch/jump, spine counter-twist, aim-pitch tracking,
 * analytical 2-bone IK (two-handed rifle foregrip, knife slash, grenade toss), and limb-loss poses.
 */
export class ArenaProceduralAnimator {
  constructor(charInst) {
    this.char = charInst;
    this.localAxes = {};
    this.handBasis = {};
    this.fingerCurlAxes = {};

    this.runPhase = Math.random() * Math.PI * 2;
    this.idlePhase = Math.random() * Math.PI * 2;

    this.velFwd = 0;
    this.velRight = 0;
    this.strideBlend = 0;
    this.airBlend = 0;
    this.wasGrounded = true;
    this.landCompress = 0;
    this.reloadBlend = 0;
    this.downedDrop = 0;
    this.crouchBlend = 0;
    this._airTime = 0;
    this._smoothAimPitch = 0;
    this._runDirSign = 1;

    this.fireKick = 0;
    this.slashTimer = 0;
    this.hitFlinch = 0;

    this._precomputeAxes();
  }

  _precomputeAxes() {
    const tpl = this.char.template;
    let cached = tpl?._cachedAnimMeta;
    if (!cached) {
      this.char.root.position.set(0, 0, 0);
      this.char.root.rotation.set(0, 0, 0);
      this.char.root.updateMatrixWorld(true);

      const worldRight = new THREE.Vector3(1, 0, 0);
      const worldUp = new THREE.Vector3(0, 1, 0);
      const worldFwd = new THREE.Vector3(0, 0, -1);

      const localAxes = {};
      const handBasis = {};
      const fingerCurlAxes = {};

      const qInv = new THREE.Quaternion();
      for (const [name, bone] of Object.entries(this.char.bones)) {
        bone.getWorldQuaternion(qInv);
        qInv.invert();
        localAxes[name] = {
          right: worldRight.clone().applyQuaternion(qInv).normalize(),
          up: worldUp.clone().applyQuaternion(qInv).normalize(),
          fwd: worldFwd.clone().applyQuaternion(qInv).normalize(),
        };
      }

      const distBetween = (aName, bName, fallback) => {
        const a = this.char.bones[aName];
        const b = this.char.bones[bName];
        if (!a || !b) return fallback;
        const pa = new THREE.Vector3();
        const pb = new THREE.Vector3();
        a.getWorldPosition(pa);
        b.getWorldPosition(pb);
        const d = pa.distanceTo(pb);
        return d > 1e-4 ? d : fallback;
      };

      const armLengths = {
        upperR: distBetween('UpperArm.R', 'Forearm.R', 0.25),
        foreR: distBetween('Forearm.R', 'Hand.R', 0.24),
        upperL: distBetween('UpperArm.L', 'Forearm.L', 0.25),
        foreL: distBetween('Forearm.L', 'Hand.L', 0.24),
      };

      for (const side of ['R', 'L']) {
        const isLeft = side === 'L';
        const handName = `Hand.${side}`;
        const hand = this.char.bones[handName];
        const fingers = this.char.bones[`Fingers.${side}`];
        const thumb = this.char.bones[`Thumb.${side}`];
        if (!hand) continue;

        hand.getWorldQuaternion(qInv);
        qInv.invert();

        const pH = new THREE.Vector3();
        hand.getWorldPosition(pH);

        let fingerDirW = new THREE.Vector3(isLeft ? -0.35 : 0.35, -0.92, 0).normalize();
        if (fingers) {
          const pF = new THREE.Vector3();
          fingers.getWorldPosition(pF);
          if (pF.distanceToSquared(pH) > 1e-6) {
            fingerDirW.subVectors(pF, pH).normalize();
          }
        }

        const inwardW = new THREE.Vector3(isLeft ? 1 : -1, 0, -0.15).normalize();
        let palmDirW = inwardW.clone().addScaledVector(fingerDirW, -inwardW.dot(fingerDirW));
        if (palmDirW.lengthSq() < 1e-5) {
          palmDirW.set(0, 0, -1);
        }
        palmDirW.normalize();

        const fingerL = fingerDirW.clone().applyQuaternion(qInv).normalize();
        const palmL = palmDirW.clone().applyQuaternion(qInv).normalize();
        handBasis[handName] = { fingerL, palmL };

        if (fingers) {
          fingers.getWorldQuaternion(qInv);
          qInv.invert();
          const curlAxisW = new THREE.Vector3().crossVectors(fingerDirW, palmDirW).normalize();
          fingerCurlAxes[`Fingers.${side}`] = curlAxisW.clone().applyQuaternion(qInv).normalize();
        }
        if (thumb) {
          thumb.getWorldQuaternion(qInv);
          qInv.invert();
          const thumbCurlW = new THREE.Vector3(0, 0, isLeft ? 1 : -1).normalize();
          fingerCurlAxes[`Thumb.${side}`] = thumbCurlW.clone().applyQuaternion(qInv).normalize();
        }
      }

      let mountPosR = null;
      if (this.char.weaponMount && handBasis['Hand.R']) {
        const hbR = handBasis['Hand.R'];
        const ws = this.char.handWorldScale?.x || 1;
        const invS = ws > 1e-5 ? 1.0 / ws : 1.0;
        mountPosR = new THREE.Vector3()
          .copy(hbR.fingerL)
          .multiplyScalar(0.044 * invS)
          .addScaledVector(hbR.palmL, 0.022 * invS);
      }

      let mountPosL = null;
      if (this.char.leftWeaponMount && handBasis['Hand.L']) {
        const hbL = handBasis['Hand.L'];
        const wsL = this.char.leftHandWorldScale?.x || 1;
        const invSL = wsL > 1e-5 ? 1.0 / wsL : 1.0;
        mountPosL = new THREE.Vector3()
          .copy(hbL.fingerL)
          .multiplyScalar(0.044 * invSL)
          .addScaledVector(hbL.palmL, 0.022 * invSL);
      }

      const hips = this.char.bones['Hips'];
      let hipsInvScaleY = 1.0;
      if (hips?.parent) {
        const ws = new THREE.Vector3();
        hips.parent.getWorldScale(ws);
        hipsInvScaleY = ws.y > 1e-5 ? 1.0 / ws.y : 1.0;
      }

      cached = {
        localAxes,
        armLengths,
        handBasis,
        fingerCurlAxes,
        hipsInvScaleY,
        mountPosR,
        mountPosL,
      };
      if (tpl) tpl._cachedAnimMeta = cached;
    }

    this.localAxes = cached.localAxes;
    this.armLengths = cached.armLengths;
    this.handBasis = cached.handBasis;
    this.fingerCurlAxes = cached.fingerCurlAxes;
    this.hipsInvScaleY = cached.hipsInvScaleY;
    if (this.char.weaponMount && cached.mountPosR) {
      this.char.weaponMount.position.copy(cached.mountPosR);
    }
    if (this.char.leftWeaponMount && cached.mountPosL) {
      this.char.leftWeaponMount.position.copy(cached.mountPosL);
    }
  }

  _rotateBone(name, rx = 0, ry = 0, rz = 0) {
    const bone = this.char.bones[name];
    const rest = this.char.restPose[name];
    const axes = this.localAxes[name];
    if (!bone || !rest || !axes) return;

    bone.quaternion.copy(rest.quat);
    if (rx !== 0) bone.quaternion.multiply(_qRot.setFromAxisAngle(axes.right, rx));
    if (ry !== 0) bone.quaternion.multiply(_qRot.setFromAxisAngle(axes.up, ry));
    if (rz !== 0) bone.quaternion.multiply(_qRot.setFromAxisAngle(axes.fwd, rz));
  }

  _alignBoneDir(bName, cName, targetDirRoot, qRoot) {
    const b = this.char.bones[bName];
    const c = this.char.bones[cName];
    if (!b || !c || !b.parent) return;
    updateNodeWorld(b);
    updateNodeWorld(c);
    _pB.setFromMatrixPosition(b.matrixWorld);
    _pC.setFromMatrixPosition(c.matrixWorld);
    _curDir.subVectors(_pC, _pB);
    if (_curDir.lengthSq() < 1e-8) return;
    _curDir.normalize();

    _tDirW.copy(targetDirRoot).normalize().applyQuaternion(qRoot);
    b.parent.getWorldQuaternion(_qParent);
    _qParentInv.copy(_qParent).invert();

    _curDir.applyQuaternion(_qParentInv);
    _tDirW.applyQuaternion(_qParentInv);
    _qDelta.setFromUnitVectors(_curDir, _tDirW);
    b.quaternion.premultiply(_qDelta);
    updateNodeWorld(b);
    updateNodeWorld(c);
  }

  _solveTwoBoneIK(upperName, foreName, handName, wristTargetRoot, poleDirRoot, upperLen, foreLen, qRoot) {
    const upper = this.char.bones[upperName];
    const fore = this.char.bones[foreName];
    const hand = this.char.bones[handName];
    if (!upper || !fore || !hand) return;

    const rootPos = this.char.root.position;
    _ikPS.setFromMatrixPosition(upper.matrixWorld);

    _ikT.copy(wristTargetRoot).applyQuaternion(qRoot).add(rootPos);
    _ikToTarget.subVectors(_ikT, _ikPS);
    const maxReach = upperLen + foreLen - 0.008;
    const minReach = Math.abs(upperLen - foreLen) + 0.025;
    const rawDist = _ikToTarget.length();
    if (rawDist < 1e-6) return;

    const d = THREE.MathUtils.clamp(rawDist, minReach, maxReach);
    const f = _ikToTarget.divideScalar(rawDist);
    _ikClampedT.copy(_ikPS).addScaledVector(f, d);

    const cosA = THREE.MathUtils.clamp(
      (upperLen * upperLen + d * d - foreLen * foreLen) / (2 * upperLen * d),
      -0.999,
      0.999
    );
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

    _ikPoleW.copy(poleDirRoot).normalize().applyQuaternion(qRoot);
    _ikBend.copy(_ikPoleW).addScaledVector(f, -_ikPoleW.dot(f));
    if (_ikBend.lengthSq() < 1e-6) _ikBend.set(0, -1, 0);
    _ikBend.normalize();

    _ikElbowW
      .copy(_ikPS)
      .addScaledVector(f, upperLen * cosA)
      .addScaledVector(_ikBend, upperLen * sinA);

    _ikQRootInv.copy(qRoot).invert();
    _ikUpperDir.subVectors(_ikElbowW, _ikPS).applyQuaternion(_ikQRootInv).normalize();
    _ikForeDir.subVectors(_ikClampedT, _ikElbowW).applyQuaternion(_ikQRootInv).normalize();

    this._alignBoneDir(upperName, foreName, _ikUpperDir, qRoot);
    this._alignBoneDir(foreName, handName, _ikForeDir, qRoot);
  }

  _orientHandBasis(handName, targetFingerDirRoot, targetPalmDirRoot, qRoot) {
    const hand = this.char.bones[handName];
    const hb = this.handBasis[handName];
    if (!hand || !hb || !hand.parent) return;

    hand.getWorldQuaternion(_ohQHandW);
    _ohCurFingerW.copy(hb.fingerL).applyQuaternion(_ohQHandW).normalize();
    _ohTargetFingerW.copy(targetFingerDirRoot).normalize().applyQuaternion(qRoot);

    hand.parent.getWorldQuaternion(_ohQParent);
    _ohQParentInv.copy(_ohQParent).invert();

    _ohCurFingerW.applyQuaternion(_ohQParentInv);
    _ohTargetFingerParent.copy(_ohTargetFingerW).applyQuaternion(_ohQParentInv);
    _ohAlign.setFromUnitVectors(_ohCurFingerW, _ohTargetFingerParent);
    hand.quaternion.premultiply(_ohAlign);
    updateNodeWorld(hand);

    hand.getWorldQuaternion(_ohQHandW);
    _ohCurPalmW.copy(hb.palmL).applyQuaternion(_ohQHandW);
    _ohCurPalmW.addScaledVector(_ohTargetFingerW, -_ohCurPalmW.dot(_ohTargetFingerW));
    _ohTargetPalmW.copy(targetPalmDirRoot).normalize().applyQuaternion(qRoot);
    _ohTargetPalmW.addScaledVector(_ohTargetFingerW, -_ohTargetPalmW.dot(_ohTargetFingerW));

    if (_ohCurPalmW.lengthSq() > 1e-6 && _ohTargetPalmW.lengthSq() > 1e-6) {
      _ohCurPalmW.normalize();
      _ohTargetPalmW.normalize();
      _ohCross.crossVectors(_ohCurPalmW, _ohTargetPalmW);
      const angle = Math.atan2(_ohCross.dot(_ohTargetFingerW), _ohCurPalmW.dot(_ohTargetPalmW));
      hand.quaternion.multiply(_ohQTwist.setFromAxisAngle(hb.fingerL, angle));
      updateNodeWorld(hand);
    }
  }

  _curlFingers(side, fingerCurl = 0.85, thumbCurl = 0.45) {
    const fName = `Fingers.${side}`;
    const fBone = this.char.bones[fName];
    const fRest = this.char.restPose[fName];
    const fAxis = this.fingerCurlAxes[fName];
    if (fBone && fRest && fAxis) {
      fBone.quaternion.copy(fRest.quat).multiply(_qRot.setFromAxisAngle(fAxis, fingerCurl * 1.15));
    }
    const tName = `Thumb.${side}`;
    const tBone = this.char.bones[tName];
    const tRest = this.char.restPose[tName];
    const tAxis = this.fingerCurlAxes[tName];
    if (tBone && tRest && tAxis) {
      tBone.quaternion.copy(tRest.quat).multiply(_qRot.setFromAxisAngle(tAxis, thumbCurl * 0.65));
    }
  }

  triggerFire(strength = 1.0) {
    this.fireKick = Math.min(1.2, this.fireKick + strength);
  }

  triggerSlash() {
    this.slashTimer = 0.34;
  }

  triggerFlinch() {
    this.hitFlinch = 1.0;
  }

  update(dt, state = {}) {
    const velX = state.vel?.x ?? 0;
    const velZ = state.vel?.z ?? 0;
    const yaw = state.yaw ?? 0;
    const grounded = state.grounded ?? true;
    const rawAimPitch = state.aimPitch ?? 0;
    const weaponType = state.weaponType ?? 'rifle';
    const isReloading = state.isReloading ?? false;
    const reloadProg = state.reloadProg ?? 0;
    const crouchTarget = state.crouchAlpha ?? 0;

    this.fireKick = Math.max(0, this.fireKick - dt * 5.8);
    this.slashTimer = Math.max(0, this.slashTimer - dt);
    this.hitFlinch = Math.max(0, this.hitFlinch - dt * 5.2);

    this._smoothAimPitch = damp(this._smoothAimPitch, rawAimPitch, 22, dt);
    const aimPitch = this._smoothAimPitch;

    if (!grounded) {
      this._airTime += dt;
    } else {
      // Only trigger landing compression after sustained airborne time, ignoring 1-2 frame ramp seam flickers
      if (!this.wasGrounded && this._airTime > 0.14) {
        this.landCompress = Math.min(1.0, (this._airTime - 0.1) * 4.5);
      }
      this._airTime = 0;
    }
    this.wasGrounded = grounded;
    this.landCompress = Math.max(0, this.landCompress - dt * 5.4);
    this.airBlend = damp(this.airBlend, grounded || this._airTime < 0.09 ? 0 : 1, 14, dt);

    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    let rawFwd = velX * fwdX + velZ * fwdZ;
    let rawRight = velX * rightX + velZ * rightZ;
    const rawSpeed = Math.hypot(rawFwd, rawRight);
    if (rawSpeed < 0.08) {
      rawFwd = 0;
      rawRight = 0;
    }

    this.velFwd = damp(this.velFwd, rawFwd, 14, dt);
    this.velRight = damp(this.velRight, rawRight, 14, dt);
    this.strideBlend = damp(this.strideBlend, Math.min(1, rawSpeed / 6.0), 12, dt);
    this.reloadBlend = damp(this.reloadBlend, isReloading ? 1 : 0, 12, dt);
    this.crouchBlend = damp(this.crouchBlend, crouchTarget, 12, dt);

    const speedMag = Math.hypot(this.velFwd, this.velRight);
    if (this.velFwd > -0.15) this._runDirSign = 1;
    else if (this.velFwd < -0.45) this._runDirSign = -1;
    if (speedMag > 0.35 && (grounded || this._airTime < 0.09)) {
      this.runPhase += dt * (4.2 + speedMag * 1.45) * this._runDirSign;
    }
    this.idlePhase += dt * 2.1;

    const s = Math.sin(this.runPhase);
    const c = Math.cos(this.runPhase);
    const stride = this.strideBlend * (1 - this.airBlend * 0.75);
    const fwdFactor = THREE.MathUtils.clamp(this.velFwd / 6.0, -1, 1);
    const strafeFactor = THREE.MathUtils.clamp(this.velRight / 6.0, -1, 1);

    // 1. LEGS (+rx swings leg forward -Z; -rx bends knee backward +Z)
    const sev = this.char.severedZones;
    const missingLeftLeg = !!sev?.has('leftLeg');
    const missingRightLeg = !!sev?.has('rightLeg');
    const bothLegsLost = missingLeftLeg && missingRightLeg;
    const oneLegLost = (missingLeftLeg || missingRightLeg) && !bothLegsLost;

    const targetDownedDrop = bothLegsLost ? 0.82 : oneLegLost ? 0.48 : 0;
    this.downedDrop = damp(this.downedDrop, targetDownedDrop, 14, dt);

    const idleShift = Math.sin(this.idlePhase * 0.65) * 0.04;
    const landKnee = this.landCompress * 0.48;

    let thighLRx = 0.14 + idleShift - landKnee * 0.8;
    let shinLRx = -0.20 - landKnee * 1.5;
    let footLRx = 0.08 + landKnee * 0.5;
    let thighLRz = 0.05;

    let thighRRx = -0.12 - idleShift - landKnee * 0.8;
    let shinRRx = -0.18 - landKnee * 1.5;
    let footRRx = 0.20 + landKnee * 0.5;
    let thighRRz = -0.05;

    if (stride > 0.01) {
      const swingAmp = 0.78 * (0.45 + 0.55 * Math.abs(fwdFactor));
      const runThighL = s * swingAmp;
      const runThighR = -s * swingAmp;
      const liftL = Math.max(0, c * 0.85 + 0.22);
      const liftR = Math.max(0, -c * 0.85 + 0.22);
      const runShinL = -(0.12 + liftL * 0.98) - landKnee;
      const runShinR = -(0.12 + liftR * 0.98) - landKnee;
      const runFootL = -runThighL * 0.35 - liftL * 0.25;
      const runFootR = -runThighR * 0.35 - liftR * 0.25;

      const strafeL = 0.06 + Math.max(0, -s) * strafeFactor * 0.26 - strafeFactor * 0.08;
      const strafeR = -0.06 + Math.max(0, s) * strafeFactor * 0.26 - strafeFactor * 0.08;

      thighLRx = THREE.MathUtils.lerp(thighLRx, runThighL, stride);
      shinLRx = THREE.MathUtils.lerp(shinLRx, runShinL, stride);
      footLRx = THREE.MathUtils.lerp(footLRx, runFootL, stride);
      thighLRz = THREE.MathUtils.lerp(thighLRz, strafeL, stride);

      thighRRx = THREE.MathUtils.lerp(thighRRx, runThighR, stride);
      shinRRx = THREE.MathUtils.lerp(shinRRx, runShinR, stride);
      footRRx = THREE.MathUtils.lerp(footRRx, runFootR, stride);
      thighRRz = THREE.MathUtils.lerp(thighRRz, strafeR, stride);
    }

    if (this.airBlend > 0.01 && !bothLegsLost) {
      thighLRx = THREE.MathUtils.lerp(thighLRx, 0.82, this.airBlend);
      shinLRx = THREE.MathUtils.lerp(shinLRx, -1.18, this.airBlend);
      footLRx = THREE.MathUtils.lerp(footLRx, 0.32, this.airBlend);

      thighRRx = THREE.MathUtils.lerp(thighRRx, -0.32, this.airBlend);
      shinRRx = THREE.MathUtils.lerp(shinRRx, -0.52, this.airBlend);
      footRRx = THREE.MathUtils.lerp(footRRx, 0.45, this.airBlend);
    }

    if (bothLegsLost) {
      thighLRx = 1.24 + s * 0.09 * stride;
      thighRRx = 1.24 - s * 0.09 * stride;
      thighLRz = 0.22;
      thighRRz = -0.22;
    } else if (oneLegLost) {
      if (!missingLeftLeg) {
        thighLRx = 0.96 + s * 0.16 * stride;
        shinLRx = -1.78;
        footLRx = 0.72;
        thighLRz = 0.12;
        thighRRx = 1.10;
      } else {
        thighRRx = 0.96 + c * 0.16 * stride;
        shinRRx = -1.78;
        footRRx = 0.72;
        thighRRz = -0.12;
        thighLRx = 1.10;
      }
    } else if (this.crouchBlend > 0.01) {
      const cb = this.crouchBlend * (1 - this.airBlend * 0.6);
      thighLRx = THREE.MathUtils.lerp(thighLRx, 0.86 + s * 0.25 * stride, cb);
      shinLRx = THREE.MathUtils.lerp(shinLRx, -1.52, cb);
      footLRx = THREE.MathUtils.lerp(footLRx, 0.58, cb);
      thighRRx = THREE.MathUtils.lerp(thighRRx, 0.56 - s * 0.25 * stride, cb);
      shinRRx = THREE.MathUtils.lerp(shinRRx, -1.28, cb);
      footRRx = THREE.MathUtils.lerp(footRRx, 0.62, cb);
    }

    this._rotateBone('UpperLeg.L', thighLRx, 0.08, thighLRz);
    this._rotateBone('LowerLeg.L', shinLRx, 0, 0);
    this._rotateBone('Foot.L', footLRx, 0, 0);
    this._rotateBone('Toe.L', -footLRx * 0.45, 0, 0);

    this._rotateBone('UpperLeg.R', thighRRx, -0.08, thighRRz);
    this._rotateBone('LowerLeg.R', shinRRx, 0, 0);
    this._rotateBone('Foot.R', footRRx, 0, 0);
    this._rotateBone('Toe.R', -footRRx * 0.45, 0, 0);

    // 2. SPINE, COUNTER-TWIST, BREATHING, LEAN & HEAD LOOK
    const breathe = Math.sin(this.idlePhase) * 0.025;
    const flinchBack = -this.hitFlinch * 0.28;
    const recoilBack = -this.fireKick * 0.095;
    const fwdLean = 0.12 * Math.max(0, fwdFactor) + 0.04 + this.landCompress * 0.15;
    const sideLean = -strafeFactor * 0.11;

    const limpTilt = bothLegsLost
      ? Math.sin(this.runPhase) * 0.06 * stride
      : missingLeftLeg
        ? -0.10 - Math.abs(s) * 0.06
        : missingRightLeg
          ? 0.10 + Math.abs(s) * 0.06
          : 0;
    const recline = bothLegsLost ? -0.14 : oneLegLost ? 0.06 : 0;

    const hipTwist = s * (oneLegLost || bothLegsLost ? 0.06 : 0.14) * stride;
    const hipRoll = c * 0.05 * stride + sideLean * 0.5 + limpTilt;

    this._rotateBone('Hips', -fwdLean * 0.18 + recline * 0.5, hipTwist, hipRoll);
    this._rotateBone('Spine', -fwdLean * 0.25 + breathe * 0.4 + recline * 0.5, -hipTwist * 0.45, sideLean * 0.3 - limpTilt * 0.5);
    this._rotateBone('Chest', -fwdLean * 0.28 + aimPitch * 0.38 + flinchBack * 0.5 + recoilBack + breathe * 0.5, -hipTwist * 0.4, 0);
    this._rotateBone('Neck', aimPitch * 0.24 + flinchBack * 0.25, 0, 0);
    const headScan = Math.sin(this.idlePhase * 0.45) * 0.05 * (1 - stride);
    this._rotateBone('Head', aimPitch * 0.32 + fwdLean * 0.3 + flinchBack * 0.42, headScan, -sideLean * 0.4);

    // 3. HIP VERTICAL BOB, CROUCH & LEG-LOSS DROP
    const hips = this.char.bones['Hips'];
    const restHips = this.char.restPose['Hips'];
    if (hips && restHips) {
      hips.position.copy(restHips.pos);
      const groundBob =
        bothLegsLost || oneLegLost
          ? Math.abs(Math.cos(this.runPhase)) * 0.018 * stride - this.landCompress * 0.035
          : Math.abs(Math.cos(this.runPhase)) * 0.045 * stride - this.landCompress * 0.09;
      const bob = THREE.MathUtils.lerp(groundBob, 0.03, bothLegsLost || oneLegLost ? 0 : this.airBlend);
      if (hips.parent) {
        const crouchDrop = !(bothLegsLost || oneLegLost) ? this.crouchBlend * 0.42 : 0;
        hips.position.y += (bob - this.downedDrop - crouchDrop) * this.hipsInvScaleY;
      }
    }

    // 4. ARMS, 2-BONE IK, PALM-GROUNDED GRIP & FINGER CURL
    for (let i = 0; i < ARM_RESET_BONES.length; i += 1) {
      const bName = ARM_RESET_BONES[i];
      const b = this.char.bones[bName];
      const r = this.char.restPose[bName];
      if (b && r) b.quaternion.copy(r.quat);
    }

    const twoHanded = weaponType === 'rifle';
    if (twoHanded) {
      this._rotateBone('Shoulder.L', 0, 0.24, 0.05);
      this._rotateBone('Shoulder.R', 0, -0.06, -0.04);
    }

    this.char.root.updateMatrixWorld(true);
    this.char.root.getWorldQuaternion(_uQRoot);
    _uQRootInv.copy(_uQRoot).invert();

    this._posToRoot(_uRShRoot, 'UpperArm.R', 0.19, 1.39, 0.01);
    this._posToRoot(_uLShRoot, 'UpperArm.L', -0.19, 1.39, 0.01);
    _uShoulderMid.addVectors(_uRShRoot, _uLShRoot).multiplyScalar(0.5);

    let slashArc = 0;
    let slashWind = 0;
    const k = Math.min(1.2, this.fireKick);
    const kickZ = k * 0.026;
    const kickY = k * 0.014;
    const muzzleFlip = k * 0.14;
    const swayY = Math.sin(this.idlePhase * 0.9) * 0.018 + c * 0.025 * stride;
    const reloadDip = this.reloadBlend * Math.sin(reloadProg * Math.PI);
    _uQAim.setFromAxisAngle(_xAxis, aimPitch + muzzleFlip * 0.45 + swayY);

    _uRightFingers.set(-0.20, -0.35, -0.91).applyQuaternion(_uQAim).normalize();
    _uRightPalm.set(-0.96, -0.20, 0.18).applyQuaternion(_uQAim).normalize();

    if (weaponType === 'knife') {
      if (this.slashTimer > 0) {
        const p = 1 - this.slashTimer / 0.34;
        if (p < 0.25) slashWind = p / 0.25;
        else slashArc = Math.sin(((p - 0.25) / 0.75) * Math.PI);
      }
      _uRightPalmOff
        .set(
          0.22 + slashWind * 0.10 - slashArc * 0.22,
          -0.14 + slashWind * 0.08 - slashArc * 0.04,
          -0.31 + slashWind * 0.08 - slashArc * 0.14
        )
        .applyQuaternion(_uQAim);
      _uRightFingers.set(-0.28 - slashArc * 0.5, -0.25, -0.92).normalize();
      _uRightPalm.set(-0.92, -0.22, 0.32).normalize();
    } else if (weaponType === 'grenade') {
      const toss = this.slashTimer > 0 ? Math.sin((1 - this.slashTimer / 0.34) * Math.PI) : 0;
      _uRightPalmOff
        .set(0.22 - toss * 0.06, -0.09 + toss * 0.24, -0.29 - toss * 0.18)
        .applyQuaternion(_uQAim);
      _uRightFingers.set(-0.24, 0.15 + toss * 0.5, -0.95).normalize();
      _uRightPalm.set(-0.94, 0.12, -0.30).normalize();
    } else {
      _uRightPalmOff.set(0.132, -0.068 + kickY, -0.250 + kickZ).applyQuaternion(_uQAim);
    }

    _uRightPalmTarget.copy(_uShoulderMid).add(_uRightPalmOff);
    _uRightWristTarget
      .copy(_uRightPalmTarget)
      .addScaledVector(_uRightFingers, -0.044)
      .addScaledVector(_uRightPalm, -0.022);

    this._solveTwoBoneIK(
      'UpperArm.R',
      'Forearm.R',
      'Hand.R',
      _uRightWristTarget,
      _uRightPole,
      this.armLengths.upperR,
      this.armLengths.foreR,
      _uQRoot
    );
    this._orientHandBasis('Hand.R', _uRightFingers, _uRightPalm, _uQRoot);
    this._curlFingers('R', weaponType === 'grenade' ? 1.05 : 0.92, 0.55);

    // 5. LOCK 3RD-PERSON WEAPON BARREL STRAIGHT ALONG CHARACTER AIM
    const mount = this.char.weaponMount;
    if (mount && mount.parent) {
      mount.parent.getWorldQuaternion(_uMountQParent);
      const reloadTilt = reloadDip * 0.45;
      _uAimEuler.set(
        aimPitch + muzzleFlip - slashArc * 0.85 + slashWind * 0.35 + reloadTilt,
        slashArc * 1.1 - slashWind * 0.4,
        reloadTilt * 0.4,
        'YXZ'
      );
      _uQAimLocal.setFromEuler(_uAimEuler);
      _uQTargetWorld.copy(_uQRoot).multiply(_uQAimLocal);
      mount.quaternion.copy(_uMountQParent.invert().multiply(_uQTargetWorld));
      updateNodeWorld(mount);
    }

    // 6. LEFT ARM 2-BONE IK LOCKED TO RIFLE FOREGRIP / MAG / GUARD
    const hasRightArm = !sev?.has('rightArm');
    const hasLeftArm = !sev?.has('leftArm');
    const leftKnifeMode = !hasRightArm && hasLeftArm && weaponType === 'knife';

    if (leftKnifeMode) {
      let lSlashArc = 0;
      let lSlashWind = 0;
      if (this.slashTimer > 0) {
        const p = 1 - this.slashTimer / 0.34;
        if (p < 0.25) lSlashWind = p / 0.25;
        else lSlashArc = Math.sin(((p - 0.25) / 0.75) * Math.PI);
      }
      _uLeftPalmOff
        .set(
          -0.22 - lSlashWind * 0.10 + lSlashArc * 0.22,
          -0.14 + lSlashWind * 0.08 - lSlashArc * 0.04,
          -0.31 + lSlashWind * 0.08 - lSlashArc * 0.14
        )
        .applyQuaternion(_uQAim);
      _uLeftPalmTarget.copy(_uShoulderMid).add(_uLeftPalmOff);
      _uLeftFingers.set(0.28 + lSlashArc * 0.5, -0.25, -0.92).normalize();
      _uLeftPalm.set(0.92, -0.22, 0.32).normalize();
    } else if (twoHanded && hasRightArm && mount && reloadDip < 0.15) {
      const ws = this.char.handWorldScale?.x || 1;
      const invS = ws > 1e-5 ? 1.0 / ws : 1.0;

      _uLocalGrip.set(-0.012, -0.018, -0.245);
      _uLeftFingers.set(0.74, 0.22, -0.63).applyQuaternion(_uQAim).normalize();
      _uLeftPalm.set(0.28, 0.92, 0.24).applyQuaternion(_uQAim).normalize();

      _uGripWorld.copy(_uLocalGrip).multiplyScalar(invS).applyMatrix4(mount.matrixWorld);
      _uLeftPalmTarget.copy(_uGripWorld).sub(this.char.root.position).applyQuaternion(_uQRootInv);
    } else if (twoHanded && reloadDip >= 0.15) {
      _uLeftPalmTarget.copy(_uShoulderMid).add(_uLeftPalmOff.set(-0.14, -0.32 * reloadDip - 0.12, -0.18));
      _uLeftFingers.set(0.7, -0.3, -0.6).normalize();
      _uLeftPalm.set(0.6, 0.6, 0.4).normalize();
    } else {
      const armSwing = s * 0.06 * stride;
      _uLeftPalmTarget.copy(_uShoulderMid).add(_uLeftPalmOff.set(-0.20, -0.14 + armSwing, -0.24));
      _uLeftFingers.set(0.55, -0.25, -0.79).normalize();
      _uLeftPalm.set(0.85, 0.15, 0.50).normalize();
    }

    _uLeftWristTarget
      .copy(_uLeftPalmTarget)
      .addScaledVector(_uLeftFingers, -0.040)
      .addScaledVector(_uLeftPalm, -0.018);

    this._solveTwoBoneIK(
      'UpperArm.L',
      'Forearm.L',
      'Hand.L',
      _uLeftWristTarget,
      _uLeftPole,
      this.armLengths.upperL,
      this.armLengths.foreL,
      _uQRoot
    );
    this._orientHandBasis('Hand.L', _uLeftFingers, _uLeftPalm, _uQRoot);
    this._curlFingers('L', leftKnifeMode ? 0.92 : twoHanded && reloadDip < 0.15 ? 0.78 : 0.95, leftKnifeMode ? 0.55 : 0.45);

    const leftMount = this.char.leftWeaponMount;
    if (leftKnifeMode && leftMount && leftMount.parent) {
      leftMount.parent.getWorldQuaternion(_uLeftMountQParent);
      let lSlashArc = 0;
      let lSlashWind = 0;
      if (this.slashTimer > 0) {
        const p = 1 - this.slashTimer / 0.34;
        if (p < 0.25) lSlashWind = p / 0.25;
        else lSlashArc = Math.sin(((p - 0.25) / 0.75) * Math.PI);
      }
      _uLeftAimEuler.set(
        aimPitch - lSlashArc * 0.85 + lSlashWind * 0.35,
        -lSlashArc * 1.1 + lSlashWind * 0.4,
        0,
        'YXZ'
      );
      _uLeftQTargetWorld.copy(_uQRoot).multiply(_uQAimLocal.setFromEuler(_uLeftAimEuler));
      leftMount.quaternion.copy(_uLeftMountQParent.invert().multiply(_uLeftQTargetWorld));
      updateNodeWorld(leftMount);
    }
  }

  _posToRoot(out, boneName, fx, fy, fz) {
    const b = this.char.bones[boneName];
    if (!b) return out.set(fx, fy, fz);
    _uWp.setFromMatrixPosition(b.matrixWorld);
    return out.copy(_uWp).sub(this.char.root.position).applyQuaternion(_uQRootInv);
  }
}
