import * as THREE from 'three';

const DEG2RAD = Math.PI / 180;
const TMP_VEC = new THREE.Vector3();
const TMP_EULER = new THREE.Euler(0, 0, 0, 'ZXY');
const TMP_QUAT = new THREE.Quaternion();

/**
 * Procedural 25-bone skeletal animator for Boy-1 & Girl-1 rigs.
 *
 * Implements grounded gait cycles with root-local foot clearance IK,
 * smooth jump/fall/landing squash arcs, and zero-clipping seated poses.
 */
export class AvatarAnimator {
  constructor(avatarInstance) {
    this.avatar = null;
    this.idleTime = Math.random() * 10;
    this.walkPhase = 0;
    this.moveBlend = 0;
    this.airBlend = 0;
    this.sitBlend = 0;
    this.barstoolBlend = 0;
    this.landSquash = 0;
    this.wasAirborne = false;
    this._bonesList = [];
    this._hips = null;
    this._hipsRestPos = null;
    this._spine = null;
    this._spineRest = null;
    this._chest = null;
    this._chestRest = null;
    this._head = null;
    this._headRest = null;
    this._upperLegL = null;
    this._upperLegLRest = null;
    this._upperLegR = null;
    this._upperLegRRest = null;
    this._lowerLegL = null;
    this._lowerLegLRest = null;
    this._lowerLegR = null;
    this._lowerLegRRest = null;
    this._footL = null;
    this._footLRest = null;
    this._footR = null;
    this._footRRest = null;
    this._toeL = null;
    this._toeR = null;
    this._upperArmL = null;
    this._upperArmLRest = null;
    this._upperArmR = null;
    this._upperArmRRest = null;
    this._forearmL = null;
    this._forearmLRest = null;
    this._forearmR = null;
    this._forearmRRest = null;
    this.setAvatarInstance(avatarInstance);
  }

  setAvatarInstance(nextInstance) {
    this.avatar = nextInstance;
    this._bonesList = [];
    if (!nextInstance?.bonesByName) return;
    const b = nextInstance.bonesByName;
    const r = nextInstance.restQuats;
    for (const [name, bone] of b.entries()) {
      const rq = r.get(name);
      if (rq) this._bonesList.push({ bone, rq });
    }
    this._hips = b.get('Hips') || null;
    this._hipsRest = r.get('Hips') || null;
    this._hipsRestPos = nextInstance.restPositions?.get('Hips') || null;
    this._spine = b.get('Spine') || null;
    this._spineRest = r.get('Spine') || null;
    this._chest = b.get('Chest') || null;
    this._chestRest = r.get('Chest') || null;
    this._head = b.get('Head') || null;
    this._headRest = r.get('Head') || null;
    this._upperLegL = b.get('UpperLeg.L') || null;
    this._upperLegLRest = r.get('UpperLeg.L') || null;
    this._upperLegR = b.get('UpperLeg.R') || null;
    this._upperLegRRest = r.get('UpperLeg.R') || null;
    this._lowerLegL = b.get('LowerLeg.L') || null;
    this._lowerLegLRest = r.get('LowerLeg.L') || null;
    this._lowerLegR = b.get('LowerLeg.R') || null;
    this._lowerLegRRest = r.get('LowerLeg.R') || null;
    this._footL = b.get('Foot.L') || null;
    this._footLRest = r.get('Foot.L') || null;
    this._footR = b.get('Foot.R') || null;
    this._footRRest = r.get('Foot.R') || null;
    this._toeL = b.get('Toe.L') || null;
    this._toeR = b.get('Toe.R') || null;
    this._upperArmL = b.get('UpperArm.L') || null;
    this._upperArmLRest = r.get('UpperArm.L') || null;
    this._upperArmR = b.get('UpperArm.R') || null;
    this._upperArmRRest = r.get('UpperArm.R') || null;
    this._forearmL = b.get('Forearm.L') || null;
    this._forearmLRest = r.get('Forearm.L') || null;
    this._forearmR = b.get('Forearm.R') || null;
    this._forearmRRest = r.get('Forearm.R') || null;
  }

  _setBoneRefDeg(bone, restQuat, rxDeg = 0, ryDeg = 0, rzDeg = 0) {
    if (!bone || !restQuat) return;
    TMP_EULER.set(rxDeg * DEG2RAD, ryDeg * DEG2RAD, rzDeg * DEG2RAD, 'ZXY');
    TMP_QUAT.setFromEuler(TMP_EULER);
    bone.quaternion.copy(restQuat).multiply(TMP_QUAT);
  }

  _getBoneRefWorldY(bone, offsetY = 0) {
    if (!bone) return 0;
    TMP_VEC.set(0, offsetY, 0).applyMatrix4(bone.matrixWorld);
    return TMP_VEC.y;
  }

  update(dt, motion = {}) {
    if (!this.avatar) return;
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.idleTime += clampedDt;

    const animState = typeof motion === 'string' ? motion : motion.animState || 'idle';
    const isSeated = animState === 'sit' || animState === 'sit_barstool';
    const isBarstool = animState === 'sit_barstool';
    const isMoving =
      typeof motion === 'object'
        ? Boolean(motion.isMoving)
        : animState === 'walk' || animState === 'run';
    const isRunning =
      typeof motion === 'object' ? Boolean(motion.isRunning) : animState === 'run';
    const jumpHeight =
      typeof motion === 'object'
        ? Number(motion.jumpHeight || 0)
        : animState === 'jump' || animState === 'fall'
          ? 0.35
          : 0;
    const velY =
      typeof motion === 'object'
        ? Number(motion.velocityY || 0)
        : animState === 'jump'
          ? 3.8
          : animState === 'fall'
            ? -2.0
            : 0;

    // Track landing impact squash
    const currentlyAirborne = !isSeated && (jumpHeight > 0.03 || animState === 'jump' || animState === 'fall');
    if (this.wasAirborne && !currentlyAirborne) {
      this.landSquash = 1.0;
    }
    this.wasAirborne = currentlyAirborne;
    this.landSquash = Math.max(0, this.landSquash - clampedDt * 5.8);

    // Smooth locomotion parameters
    if (isMoving && !isSeated) {
      this.walkPhase += clampedDt * (isRunning ? 12.2 : 8.2);
    }
    this.moveBlend += ((isMoving && !isSeated ? 1 : 0) - this.moveBlend) * Math.min(1, clampedDt * 10);
    const targetAir = currentlyAirborne ? Math.min(1, Math.max(0.45, jumpHeight / 0.14)) : 0;
    this.airBlend += (targetAir - this.airBlend) * Math.min(1, clampedDt * 14);
    this.sitBlend += ((isSeated ? 1 : 0) - this.sitBlend) * Math.min(1, clampedDt * 12);
    this.barstoolBlend += ((isBarstool ? 1 : 0) - this.barstoolBlend) * Math.min(1, clampedDt * 12);

    // Reset all bones to rest pose before composing (zero iterator/tuple allocs)
    const bonesList = this._bonesList;
    for (let i = 0; i < bonesList.length; i += 1) {
      const item = bonesList[i];
      item.bone.quaternion.copy(item.rq);
    }

    const breath = Math.sin(this.idleTime * 2.1);
    const locoWeight = 1 - this.sitBlend;
    const airBlend = this.airBlend;
    const groundWeight = 1 - airBlend;

    // --- Locomotion (Idle / Walk / Run / Jump / Fall / Land) ---
    const strideAmp = isRunning ? 42 : 28;
    const armAmp = isRunning ? 40 : 23;
    const sinP = Math.sin(this.walkPhase);
    const cosP = Math.cos(this.walkPhase);

    const swingBendL = Math.max(0, cosP);
    const swingBendR = Math.max(0, -cosP);
    const strikeBendL = Math.max(0, sinP) * 0.25;
    const strikeBendR = Math.max(0, -sinP) * 0.25;

    const walkLegL = this.moveBlend * (sinP * strideAmp);
    const walkLegR = this.moveBlend * (-sinP * strideAmp);
    const walkKneeL = this.moveBlend * (4 + swingBendL * (isRunning ? 66 : 44) + strikeBendL * 20);
    const walkKneeR = this.moveBlend * (4 + swingBendR * (isRunning ? 66 : 44) + strikeBendR * 20);

    const pushOffL = Math.max(0, -sinP - 0.2) * 1.25;
    const pushOffR = Math.max(0, sinP - 0.2) * 1.25;
    const walkFootL = this.moveBlend * (Math.max(0, sinP) * 10 + swingBendL * 6 - pushOffL * 10);
    const walkFootR = this.moveBlend * (Math.max(0, -sinP) * 10 + swingBendR * 6 - pushOffR * 10);

    const riseFactor = Math.max(0, Math.min(1, velY / 4.5));
    const jumpLegFwd = airBlend * (18 + riseFactor * 16);
    const jumpKnee = airBlend * (30 + riseFactor * 28);
    const squashKnee = this.landSquash * 28;
    const squashLeg = this.landSquash * 14;

    const locoLegL = walkLegL * groundWeight + jumpLegFwd + squashLeg;
    const locoLegR = walkLegR * groundWeight + jumpLegFwd + squashLeg;
    const locoKneeL = walkKneeL * groundWeight + jumpKnee + squashKnee;
    const locoKneeR = walkKneeR * groundWeight + jumpKnee + squashKnee;
    const locoFootL = walkFootL * groundWeight - airBlend * 14 - squashLeg * 0.8;
    const locoFootR = walkFootR * groundWeight - airBlend * 14 - squashLeg * 0.8;

    const walkArmL = this.moveBlend * (-sinP * armAmp) + breath * 1.3 * (1 - this.moveBlend);
    const walkArmR = this.moveBlend * (sinP * armAmp) + breath * 1.3 * (1 - this.moveBlend);
    const walkElbowL =
      10 + this.moveBlend * (isRunning ? 46 : 20) + Math.max(0, -sinP) * this.moveBlend * 14;
    const walkElbowR =
      10 + this.moveBlend * (isRunning ? 46 : 20) + Math.max(0, sinP) * this.moveBlend * 14;

    const jumpArmFwd = airBlend * (28 + riseFactor * 22);
    const jumpArmOut = airBlend * 22;

    const locoArmL = walkArmL * groundWeight + jumpArmFwd;
    const locoArmR = walkArmR * groundWeight + jumpArmFwd;
    const locoArmOut = 6 + this.moveBlend * 4 + jumpArmOut;
    const locoElbowL = walkElbowL * groundWeight + airBlend * 32;
    const locoElbowR = walkElbowR * groundWeight + airBlend * 32;

    const fwdLean = this.moveBlend * (isRunning ? 10 : 4.2) + this.landSquash * 8;
    const hipTwist = this.moveBlend * (sinP * (isRunning ? 6.5 : 4.2)) * groundWeight;
    const hipTilt = this.moveBlend * (cosP * 2.2) * groundWeight;
    const chestTwist = this.moveBlend * (-sinP * (isRunning ? 10.5 : 6.5)) * groundWeight;

    // --- Seated Pose (Smoothly blended with Locomotion via sitBlend) ---
    const sitLook = Math.sin(this.idleTime * 0.75) * 2.8;
    const sitLegFwd = THREE.MathUtils.lerp(86, 66, this.barstoolBlend);
    const sitKnee = THREE.MathUtils.lerp(83, 75, this.barstoolBlend);
    const sitFoot = THREE.MathUtils.lerp(2, -10, this.barstoolBlend);
    const sitArmFwd = 16;
    const sitArmOut = 8;
    const sitElbow = 50;

    // Blend final bone angles (direct cached bone/rest refs — zero string concat)
    const abL = locoArmOut * locoWeight + sitArmOut * this.sitBlend;
    const legAbd = 2.5 * locoWeight + 3.5 * this.sitBlend;

    this._setBoneRefDeg(this._upperLegL, this._upperLegLRest, -(locoLegL * locoWeight + sitLegFwd * this.sitBlend), 0, -legAbd);
    this._setBoneRefDeg(this._upperLegR, this._upperLegRRest, -(locoLegR * locoWeight + sitLegFwd * this.sitBlend), 0, legAbd);
    this._setBoneRefDeg(this._lowerLegL, this._lowerLegLRest, locoKneeL * locoWeight + sitKnee * this.sitBlend, 0, 0);
    this._setBoneRefDeg(this._lowerLegR, this._lowerLegRRest, locoKneeR * locoWeight + sitKnee * this.sitBlend, 0, 0);
    this._setBoneRefDeg(this._footL, this._footLRest, -(locoFootL * locoWeight + sitFoot * this.sitBlend), 0, 0);
    this._setBoneRefDeg(this._footR, this._footRRest, -(locoFootR * locoWeight + sitFoot * this.sitBlend), 0, 0);

    this._setBoneRefDeg(this._upperArmL, this._upperArmLRest, -(locoArmL * locoWeight + sitArmFwd * this.sitBlend), 0, -abL);
    this._setBoneRefDeg(this._upperArmR, this._upperArmRRest, -(locoArmR * locoWeight + sitArmFwd * this.sitBlend), 0, abL);
    this._setBoneRefDeg(this._forearmL, this._forearmLRest, -(locoElbowL * locoWeight + sitElbow * this.sitBlend), -14 * this.sitBlend, 0);
    this._setBoneRefDeg(this._forearmR, this._forearmRRest, -(locoElbowR * locoWeight + sitElbow * this.sitBlend), 14 * this.sitBlend, 0);

    this._setBoneRefDeg(this._hips, this._hipsRest, -2 * this.sitBlend, hipTwist * locoWeight, hipTilt * locoWeight);
    this._setBoneRefDeg(
      this._spine,
      this._spineRest,
      (fwdLean * 0.45 + breath * 0.7 * (1 - this.moveBlend)) * locoWeight + (3.5 + breath * 1.0) * this.sitBlend,
      chestTwist * 0.45 * locoWeight + sitLook * 0.3 * this.sitBlend,
      -hipTilt * 0.4 * locoWeight
    );
    this._setBoneRefDeg(
      this._chest,
      this._chestRest,
      (fwdLean * 0.55 + breath * 1.1 * (1 - this.moveBlend)) * locoWeight + (2.5 + breath * 0.9) * this.sitBlend,
      chestTwist * 0.55 * locoWeight + sitLook * 0.4 * this.sitBlend,
      -hipTilt * 0.4 * locoWeight
    );
    this._setBoneRefDeg(
      this._head,
      this._headRest,
      (-fwdLean * 0.65) * locoWeight + (-2.5 + breath * 0.6) * this.sitBlend,
      (-chestTwist * 0.55) * locoWeight + sitLook * this.sitBlend,
      0
    );

    // --- Root-local Foot-Grounding IK & Seated Hip Drop ---
    const hips = this._hips;
    const hipsRestPos = this._hipsRestPos;
    const fm = this.avatar.footRestMetrics;

    if (hips && hipsRestPos) {
      const needsFootIK =
        this.moveBlend >= 0.005 ||
        this.airBlend >= 0.005 ||
        this.landSquash >= 0.005 ||
        this.sitBlend >= 0.005;

      if (!needsFootIK) {
        hips.position.copy(hipsRestPos);
      } else {
        let locoHipDeltaY = 0;
        if (fm && locoWeight > 0.01) {
          const savedRootY = this.avatar.root.position.y;
          this.avatar.root.position.y = 0;
          hips.position.copy(hipsRestPos);
          this.avatar.root.updateMatrixWorld(true);

          const clearL = Math.min(
            this._getBoneRefWorldY(this._footL) - fm.heelL,
            this._getBoneRefWorldY(this._toeL) - fm.ballL,
            this._getBoneRefWorldY(this._toeL, 0.085) - fm.tipL
          );
          const clearR = Math.min(
            this._getBoneRefWorldY(this._footR) - fm.heelR,
            this._getBoneRefWorldY(this._toeR) - fm.ballR,
            this._getBoneRefWorldY(this._toeR, 0.085) - fm.tipR
          );
          const minClearance = Math.max(-0.004, Math.min(clearL, clearR));
          locoHipDeltaY = -minClearance * groundWeight;
          this.avatar.root.position.y = savedRootY;
        }

        const sitHipDrop = THREE.MathUtils.lerp(-0.305, -0.22, this.barstoolBlend);
        hips.position.y = hipsRestPos.y + locoHipDeltaY * locoWeight + sitHipDrop * this.sitBlend;
      }
    }
  }
}
