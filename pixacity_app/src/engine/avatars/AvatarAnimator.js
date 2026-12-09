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
    this.avatar = avatarInstance;
    this.idleTime = Math.random() * 10;
    this.walkPhase = 0;
    this.moveBlend = 0;
    this.airBlend = 0;
    this.sitBlend = 0;
    this.barstoolBlend = 0;
    this.landSquash = 0;
    this.wasAirborne = false;
  }

  setAvatarInstance(nextInstance) {
    this.avatar = nextInstance;
  }

  _setBoneDeg(boneName, rxDeg = 0, ryDeg = 0, rzDeg = 0) {
    const bone = this.avatar.bonesByName.get(boneName);
    const restQuat = this.avatar.restQuats.get(boneName);
    if (!bone || !restQuat) return;
    TMP_EULER.set(rxDeg * DEG2RAD, ryDeg * DEG2RAD, rzDeg * DEG2RAD, 'ZXY');
    TMP_QUAT.setFromEuler(TMP_EULER);
    bone.quaternion.copy(restQuat).multiply(TMP_QUAT);
  }

  _poseLimb(prefix, side, swingFwdDeg = 0, twistInDeg = 0, abductOutDeg = 0) {
    const s = side === 'L' ? -1 : 1;
    this._setBoneDeg(`${prefix}.${side}`, -swingFwdDeg, s * twistInDeg, s * abductOutDeg);
  }

  _poseKnee(side, bendBackDeg = 0) {
    this._setBoneDeg(`LowerLeg.${side}`, bendBackDeg, 0, 0);
  }

  _getBoneWorldY(boneName, offsetY = 0) {
    const bone = this.avatar.bonesByName.get(boneName);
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

    // Reset all bones to rest pose before composing
    for (const [name, bone] of this.avatar.bonesByName.entries()) {
      const rq = this.avatar.restQuats.get(name);
      if (rq) bone.quaternion.copy(rq);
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

    // Blend final bone angles
    this._poseLimb(
      'UpperLeg',
      'L',
      locoLegL * locoWeight + sitLegFwd * this.sitBlend,
      0,
      2.5 * locoWeight + 3.5 * this.sitBlend
    );
    this._poseLimb(
      'UpperLeg',
      'R',
      locoLegR * locoWeight + sitLegFwd * this.sitBlend,
      0,
      2.5 * locoWeight + 3.5 * this.sitBlend
    );
    this._poseKnee('L', locoKneeL * locoWeight + sitKnee * this.sitBlend);
    this._poseKnee('R', locoKneeR * locoWeight + sitKnee * this.sitBlend);
    this._poseLimb('Foot', 'L', locoFootL * locoWeight + sitFoot * this.sitBlend, 0, 0);
    this._poseLimb('Foot', 'R', locoFootR * locoWeight + sitFoot * this.sitBlend, 0, 0);

    this._poseLimb(
      'UpperArm',
      'L',
      locoArmL * locoWeight + sitArmFwd * this.sitBlend,
      0,
      locoArmOut * locoWeight + sitArmOut * this.sitBlend
    );
    this._poseLimb(
      'UpperArm',
      'R',
      locoArmR * locoWeight + sitArmFwd * this.sitBlend,
      0,
      locoArmOut * locoWeight + sitArmOut * this.sitBlend
    );
    this._poseLimb('Forearm', 'L', locoElbowL * locoWeight + sitElbow * this.sitBlend, 14 * this.sitBlend, 0);
    this._poseLimb('Forearm', 'R', locoElbowR * locoWeight + sitElbow * this.sitBlend, 14 * this.sitBlend, 0);

    this._setBoneDeg(
      'Hips',
      -2 * this.sitBlend,
      hipTwist * locoWeight,
      hipTilt * locoWeight
    );
    this._setBoneDeg(
      'Spine',
      (fwdLean * 0.45 + breath * 0.7 * (1 - this.moveBlend)) * locoWeight +
        (3.5 + breath * 1.0) * this.sitBlend,
      chestTwist * 0.45 * locoWeight + sitLook * 0.3 * this.sitBlend,
      -hipTilt * 0.4 * locoWeight
    );
    this._setBoneDeg(
      'Chest',
      (fwdLean * 0.55 + breath * 1.1 * (1 - this.moveBlend)) * locoWeight +
        (2.5 + breath * 0.9) * this.sitBlend,
      chestTwist * 0.55 * locoWeight + sitLook * 0.4 * this.sitBlend,
      -hipTilt * 0.4 * locoWeight
    );
    this._setBoneDeg(
      'Head',
      (-fwdLean * 0.65) * locoWeight + (-2.5 + breath * 0.6) * this.sitBlend,
      (-chestTwist * 0.55) * locoWeight + sitLook * this.sitBlend,
      0
    );

    // --- Root-local Foot-Grounding IK & Seated Hip Drop ---
    const hips = this.avatar.bonesByName.get('Hips');
    const hipsRestPos = this.avatar.restPositions.get('Hips');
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
        const savedRootY = this.avatar.root.position.y;
        this.avatar.root.position.y = 0;
        hips.position.copy(hipsRestPos);
        this.avatar.root.updateMatrixWorld(true);

        let locoHipDeltaY = 0;
        if (fm && locoWeight > 0.01) {
          const clearL = Math.min(
            this._getBoneWorldY('Foot.L') - fm.heelL,
            this._getBoneWorldY('Toe.L') - fm.ballL,
            this._getBoneWorldY('Toe.L', 0.085) - fm.tipL
          );
          const clearR = Math.min(
            this._getBoneWorldY('Foot.R') - fm.heelR,
            this._getBoneWorldY('Toe.R') - fm.ballR,
            this._getBoneWorldY('Toe.R', 0.085) - fm.tipR
          );
          const minClearance = Math.max(-0.004, Math.min(clearL, clearR));
          locoHipDeltaY = -minClearance * groundWeight;
        }

        const sitHipDrop = THREE.MathUtils.lerp(-0.305, -0.22, this.barstoolBlend);
        hips.position.y = hipsRestPos.y + locoHipDeltaY * locoWeight + sitHipDrop * this.sitBlend;
        this.avatar.root.position.y = savedRootY;
        this.avatar.root.updateMatrixWorld(true);
      }
    }
  }
}
