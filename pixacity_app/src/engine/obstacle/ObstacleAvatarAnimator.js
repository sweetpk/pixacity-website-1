import * as THREE from 'three';

const DEG2RAD = Math.PI / 180;
const TMP_VEC = new THREE.Vector3();
const TMP_EULER = new THREE.Euler(0, 0, 0, 'ZXY');
const TMP_QUAT = new THREE.Quaternion();

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = t - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

/**
 * Procedural 25-bone animator for Boy-1 & Girl-1 rigs in Obstacle Rush.
 *
 * Preserves Hangout's exact locomotion + root-local foot-grounding IK while adding
 * expressive, smooth cartoony animations for:
 *  - Two-handed lunge shove (anticipation -> overshoot lunge -> follow-through)
 *  - Knockdown tumble (mid-air flail -> deck sprawl with damped bounce & dizzy head)
 *  - Kip-up recovery (curl & brace -> spring pop onto feet)
 *  - Podium / Finish victory celebration
 */
export class ObstacleAvatarAnimator {
  constructor(avatarInstance) {
    this.avatar = null;
    this.idleTime = Math.random() * 10;
    this.walkPhase = 0;
    this.moveBlend = 0;
    this.airBlend = 0;
    this.landSquash = 0;
    this.wasAirborne = false;

    this.pushBlend = 0;
    this.tumbleBlend = 0;
    this.tumbleGroundBlend = 0;
    this.getupBlend = 0;
    this.celebrateBlend = 0;
    this.tumbleTime = 0;
    this.tumbleGroundTime = 0;
    this.celebrateTime = 0;

    this._bonesList = [];
    this._hips = null;
    this._hipsRest = null;
    this._hipsRestPos = null;
    this._hipsRestRootY = 0.92;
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

    if (this._hips && nextInstance.root) {
      const savedY = nextInstance.root.position.y;
      nextInstance.root.position.y = 0;
      nextInstance.root.updateMatrixWorld(true);
      this._hipsRestRootY = this._getBoneRefWorldY(this._hips, 0);
      nextInstance.root.position.y = savedY;
      nextInstance.root.updateMatrixWorld(true);
    }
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

  update(dt, motion = {}, skipFootIK = false) {
    if (!this.avatar) return;
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.idleTime += clampedDt;

    const state = motion.state || 'normal'; // 'normal' | 'pushing' | 'tumble' | 'getup'
    const isPushing = state === 'pushing';
    const isTumble = state === 'tumble';
    const isGetup = state === 'getup';
    const isCelebrating = Boolean(motion.celebrating) && !isTumble && !isGetup;

    const stateProgress = clamp01(Number(motion.stateProgress || 0));
    const isMoving = Boolean(motion.isMoving) && !isTumble && !isGetup;
    const isRunning = Boolean(motion.isRunning);
    const grounded = motion.grounded !== false;
    const jumpHeight = Number(motion.jumpHeight || 0);
    const velY = Number(motion.velocityY || 0);

    // Landing squash tracking (disabled while tumbling)
    const currentlyAirborne = !isTumble && !isGetup && (!grounded || jumpHeight > 0.04);
    if (this.wasAirborne && !currentlyAirborne && !isTumble) {
      this.landSquash = 1.0;
    }
    this.wasAirborne = currentlyAirborne;
    this.landSquash = Math.max(0, this.landSquash - clampedDt * 5.8);

    // Action timers
    if (isTumble) {
      this.tumbleTime += clampedDt;
      if (grounded) this.tumbleGroundTime += clampedDt;
      else this.tumbleGroundTime = 0;
    } else {
      this.tumbleTime = 0;
      this.tumbleGroundTime = 0;
    }

    if (isCelebrating) {
      this.celebrateTime += clampedDt;
    }

    // Smooth blend channels
    if (isMoving) {
      this.walkPhase += clampedDt * (isRunning ? 12.8 : 8.8);
    }
    this.moveBlend += ((isMoving ? 1 : 0) - this.moveBlend) * Math.min(1, clampedDt * 11);
    const targetAir = currentlyAirborne ? Math.min(1, Math.max(0.45, jumpHeight / 0.14)) : 0;
    this.airBlend += (targetAir - this.airBlend) * Math.min(1, clampedDt * 14);

    this.pushBlend += ((isPushing ? 1 : 0) - this.pushBlend) * Math.min(1, clampedDt * (isPushing ? 24 : 14));
    this.tumbleBlend += ((isTumble ? 1 : 0) - this.tumbleBlend) * Math.min(1, clampedDt * (isTumble ? 18 : 16));
    this.tumbleGroundBlend += ((isTumble && grounded ? 1 : 0) - this.tumbleGroundBlend) * Math.min(1, clampedDt * 16);
    this.getupBlend += ((isGetup ? 1 : 0) - this.getupBlend) * Math.min(1, clampedDt * (isGetup ? 20 : 14));
    this.celebrateBlend += ((isCelebrating ? 1 : 0) - this.celebrateBlend) * Math.min(1, clampedDt * 10);

    // Reset all bones to rest
    const bonesList = this._bonesList;
    for (let i = 0; i < bonesList.length; i += 1) {
      const item = bonesList[i];
      item.bone.quaternion.copy(item.rq);
    }

    // -------------------------------------------------------------------------
    // 1. Base Hangout Locomotion Pose (Idle / Walk / Run / Jump / Land)
    // -------------------------------------------------------------------------
    const breath = Math.sin(this.idleTime * 2.1);
    const airBlend = this.airBlend;
    const groundWeight = 1 - airBlend;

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

    const riseFactor = Math.max(0, Math.min(1, velY / 4.8));
    const jumpLegFwd = airBlend * (18 + riseFactor * 16);
    const jumpKnee = airBlend * (30 + riseFactor * 28);
    const squashKnee = this.landSquash * 28;
    const squashLeg = this.landSquash * 14;

    let legL = walkLegL * groundWeight + jumpLegFwd + squashLeg;
    let legR = walkLegR * groundWeight + jumpLegFwd + squashLeg;
    let kneeL = walkKneeL * groundWeight + jumpKnee + squashKnee;
    let kneeR = walkKneeR * groundWeight + jumpKnee + squashKnee;
    let footL = walkFootL * groundWeight - airBlend * 14 - squashLeg * 0.8;
    let footR = walkFootR * groundWeight - airBlend * 14 - squashLeg * 0.8;
    let legAbdL = 2.5;
    let legAbdR = 2.5;
    let legYawL = 0;
    let legYawR = 0;
    let footYawL = 0;
    let footYawR = 0;

    const walkArmL = this.moveBlend * (-sinP * armAmp) + breath * 1.3 * (1 - this.moveBlend);
    const walkArmR = this.moveBlend * (sinP * armAmp) + breath * 1.3 * (1 - this.moveBlend);
    const walkElbowL = 10 + this.moveBlend * (isRunning ? 46 : 20) + Math.max(0, -sinP) * this.moveBlend * 14;
    const walkElbowR = 10 + this.moveBlend * (isRunning ? 46 : 20) + Math.max(0, sinP) * this.moveBlend * 14;

    const jumpArmFwd = airBlend * (28 + riseFactor * 22);
    const jumpArmOut = airBlend * 22;

    let armL = walkArmL * groundWeight + jumpArmFwd;
    let armR = walkArmR * groundWeight + jumpArmFwd;
    let armOutL = 6 + this.moveBlend * 4 + jumpArmOut;
    let armOutR = armOutL;
    let armYawL = 0;
    let armYawR = 0;
    let elbowL = walkElbowL * groundWeight + airBlend * 32;
    let elbowR = walkElbowR * groundWeight + airBlend * 32;

    let hipsPitch = 0;
    let hipsYaw = this.moveBlend * (sinP * (isRunning ? 6.5 : 4.2)) * groundWeight;
    let hipsRoll = this.moveBlend * (cosP * 2.2) * groundWeight;

    let spinePitch = (this.moveBlend * (isRunning ? 10 : 4.2) + this.landSquash * 8) * 0.45 + breath * 0.7 * (1 - this.moveBlend);
    let spineYaw = this.moveBlend * (-sinP * (isRunning ? 10.5 : 6.5)) * groundWeight * 0.45;
    let spineRoll = -hipsRoll * 0.4;

    let chestPitch = (this.moveBlend * (isRunning ? 10 : 4.2) + this.landSquash * 8) * 0.55 + breath * 1.1 * (1 - this.moveBlend);
    let chestYaw = this.moveBlend * (-sinP * (isRunning ? 10.5 : 6.5)) * groundWeight * 0.55;
    let chestRoll = -hipsRoll * 0.4;

    let headPitch = -(this.moveBlend * (isRunning ? 10 : 4.2) + this.landSquash * 8) * 0.65;
    let headYaw = -chestYaw;
    let headRoll = 0;

    // -------------------------------------------------------------------------
    // 2. Cartoony Two-Handed Push Lunge (anticipation -> overshoot -> settle)
    // -------------------------------------------------------------------------
    if (this.pushBlend > 0.005) {
      const pb = this.pushBlend;
      const t = stateProgress;
      let pArm = 0;
      let pElbow = 16;
      let pArmOut = 8;
      let pTorso = 0;
      let pLegSplit = 0;
      let pKneeL = 12;

      if (t < 0.22) {
        // Anticipation coil
        const u = smoothstep(0, 0.22, t);
        pArm = lerp(12, -32, u);
        pElbow = lerp(18, 92, u);
        pArmOut = lerp(8, 22, u);
        pTorso = lerp(0, -14, u);
        pLegSplit = lerp(0, -12, u);
        pKneeL = lerp(10, 26, u);
      } else if (t < 0.52) {
        // Snappy two-handed shove lunge with overshoot
        const u = clamp01((t - 0.22) / 0.30);
        const snap = easeOutBack(u);
        pArm = lerp(-32, 102, snap);
        pElbow = lerp(92, 6, clamp01(u * 1.3));
        pArmOut = lerp(22, -6, clamp01(u * 1.2));
        pTorso = lerp(-14, 24, snap);
        pLegSplit = lerp(-12, 32, snap);
        pKneeL = lerp(26, 36, u);
      } else {
        // Follow-through recover
        const u = smoothstep(0.52, 1.0, t);
        pArm = lerp(102, armL, u);
        pElbow = lerp(6, elbowL, u);
        pArmOut = lerp(-6, armOutL, u);
        pTorso = lerp(24, spinePitch + chestPitch, u);
        pLegSplit = lerp(32, 0, u);
        pKneeL = lerp(36, kneeL, u);
      }

      armL = lerp(armL, pArm, pb);
      armR = lerp(armR, pArm, pb);
      elbowL = lerp(elbowL, pElbow, pb);
      elbowR = lerp(elbowR, pElbow, pb);
      armOutL = lerp(armOutL, pArmOut, pb);
      armOutR = lerp(armOutR, pArmOut, pb);
      spinePitch = lerp(spinePitch, pTorso * 0.48, pb);
      chestPitch = lerp(chestPitch, pTorso * 0.52, pb);
      headPitch = lerp(headPitch, -pTorso * 0.55, pb);
      legL = lerp(legL, pLegSplit, pb);
      legR = lerp(legR, -pLegSplit * 0.75, pb);
      kneeL = lerp(kneeL, pKneeL, pb);
      kneeR = lerp(kneeR, pKneeL * 0.45, pb);
    }

    // -------------------------------------------------------------------------
    // 3. Podium / Victory Dance: Cool C-Walk (V-Step Heel-Toe + Shuffle + Glide)
    // -------------------------------------------------------------------------
    let celebrateHipLift = 0;
    let celebrateHipX = 0;
    if (this.celebrateBlend > 0.005) {
      const cb = this.celebrateBlend;
      const cycleDur = 4.6;
      const cycT = this.celebrateTime % cycleDur;
      const beatTotal = (cycT / cycleDur) * 8.0; // 8-beat groove (~104 BPM)
      const beatIdx = Math.min(7, Math.floor(beatTotal));
      const bu = beatTotal - beatIdx;
      const bounce = Math.sin(bu * Math.PI);
      const sharpPivot = Math.sin(Math.min(1, bu / 0.55) * Math.PI * 0.5);

      let cHipsPitch = 4;
      let cHipsYaw = 0;
      let cHipsRoll = 0;
      let cSpinePitch = 7;
      let cChestPitch = 5;
      let cChestYaw = 0;
      let cChestRoll = 0;
      let cHeadPitch = 6 * bounce;
      let cHeadYaw = 0;
      let cHeadRoll = 0;
      let cArmL = 16;
      let cArmR = 16;
      let cArmOutL = 14;
      let cArmOutR = 14;
      let cArmYawL = 10;
      let cArmYawR = -10;
      let cElbowL = 46;
      let cElbowR = 46;
      let cLegL = 16;
      let cLegR = 16;
      let cKneeL = 22;
      let cKneeR = 22;
      let cAbd = 6;
      let cLegYawL = 0;
      let cLegYawR = 0;
      let cFootL = 0;
      let cFootR = 0;
      let cFootYawL = 0;
      let cFootYawR = 0;
      let cHipY = bounce * 0.028 - 0.04;
      let cHipX = 0;

      if (beatIdx < 4) {
        // Phase A (Beats 0..3): Classic C-Walk V-Step Heel-Toe Pivot & Glide
        const dir = beatIdx < 2 ? 1 : -1;
        const isOut = beatIdx % 2 === 0;
        const stepP = isOut ? sharpPivot : 1 - sharpPivot * 0.85;

        // Lateral smooth glide from center -> right -> center -> left -> center
        const glideCurve = isOut
          ? lerp(0, dir * 0.16, smoothstep(0.0, 0.85, bu))
          : lerp(dir * 0.16, 0, smoothstep(0.0, 0.85, bu));
        cHipX = glideCurve;

        // Classic V-shape footwork: heels rotate out, active foot plants sharp on heel / pivots on toe
        cLegYawL = dir * (isOut ? 26 * sharpPivot : -14 * sharpPivot);
        cLegYawR = dir * (isOut ? -14 * sharpPivot : 26 * sharpPivot);
        cFootYawL = cLegYawL * 0.85;
        cFootYawR = cLegYawR * 0.85;

        if (dir > 0) {
          cLegL = isOut ? 24 * stepP + 10 : 12;
          cKneeL = isOut ? 34 * stepP + 12 : 20;
          cFootL = isOut ? 28 * sharpPivot : -18 * sharpPivot; // heel plant vs toe pivot
          cLegR = 14 + (1 - stepP) * 14;
          cKneeR = 24 + bounce * 10;
          cFootR = isOut ? -16 * sharpPivot : 24 * sharpPivot;
        } else {
          cLegR = isOut ? 24 * stepP + 10 : 12;
          cKneeR = isOut ? 34 * stepP + 12 : 20;
          cFootR = isOut ? 28 * sharpPivot : -18 * sharpPivot;
          cLegL = 14 + (1 - stepP) * 14;
          cKneeL = 24 + bounce * 10;
          cFootL = isOut ? -16 * sharpPivot : 24 * sharpPivot;
        }

        cAbd = 6 + stepP * 7;
        cHipsYaw = dir * (14 * sharpPivot);
        cHipsRoll = -dir * 4 * bounce;
        cChestYaw = -cHipsYaw * 0.75;
        cChestRoll = dir * 8 * bounce;
        cHeadYaw = -cHipsYaw * 0.4;
        cHeadRoll = dir * 5 * bounce;
        cArmL = 16 + Math.sin(beatTotal * Math.PI) * 10;
        cArmR = 16 - Math.sin(beatTotal * Math.PI) * 10;
        cArmOutL = 16 + (dir > 0 ? 8 : 3) * bounce;
        cArmOutR = 16 + (dir < 0 ? 8 : 3) * bounce;
        cElbowL = 50 + Math.cos(beatTotal * Math.PI) * 14;
        cElbowR = 50 - Math.cos(beatTotal * Math.PI) * 14;
        cArmYawL = 14 + dir * 10;
        cArmYawR = -14 + dir * 10;
      } else {
        // Phase B (Beats 4..7): Crisp Heel-Toe Shuffle & X-Step Switch
        const shufIdx = beatIdx - 4;
        const side = shufIdx % 2 === 0 ? 1 : -1;
        const kick = Math.sin(bu * Math.PI);
        const switchYaw = Math.sin((shufIdx + bu) * Math.PI * 0.5);

        cHipX = side * 0.09 * kick;
        cHipsYaw = side * (16 * sharpPivot);
        cHipsRoll = side * 5 * bounce;
        cChestYaw = -side * 12 * sharpPivot;
        cChestRoll = -side * 9 * bounce;
        cHeadYaw = side * 8 * sharpPivot;
        cHeadPitch = 8 * bounce + 4;

        // Snappy alternating heel-kick & cross-tap
        cLegL = side > 0 ? 28 * kick + 8 : 14;
        cLegR = side < 0 ? 28 * kick + 8 : 14;
        cKneeL = side > 0 ? 20 + 26 * bounce : 36;
        cKneeR = side < 0 ? 20 + 26 * bounce : 36;
        cLegYawL = side * 28 * switchYaw;
        cLegYawR = -side * 28 * switchYaw;
        cFootYawL = cLegYawL * 0.8;
        cFootYawR = cLegYawR * 0.8;
        cFootL = side > 0 ? 26 * kick : -16 * kick;
        cFootR = side < 0 ? 26 * kick : -16 * kick;
        cAbd = 5 + kick * 8;
        cHipY = kick * 0.042 - 0.035;

        // Cool rhythmic low-arm bounce & elbow pump
        cArmL = 14 + side * 12 * bounce;
        cArmR = 14 - side * 12 * bounce;
        cArmOutL = 18 + kick * 7;
        cArmOutR = 18 + kick * 7;
        cElbowL = 56 + kick * 14;
        cElbowR = 56 + kick * 14;
        cArmYawL = 16 - side * 12;
        cArmYawR = -16 - side * 12;
      }

      hipsPitch = lerp(hipsPitch, cHipsPitch, cb);
      hipsYaw = lerp(hipsYaw, cHipsYaw, cb);
      hipsRoll = lerp(hipsRoll, cHipsRoll, cb);
      spinePitch = lerp(spinePitch, cSpinePitch, cb);
      chestPitch = lerp(chestPitch, cChestPitch, cb);
      chestYaw = lerp(chestYaw, cChestYaw, cb);
      chestRoll = lerp(chestRoll, cChestRoll, cb);
      headPitch = lerp(headPitch, cHeadPitch, cb);
      headYaw = lerp(headYaw, cHeadYaw, cb);
      headRoll = lerp(headRoll, cHeadRoll, cb);
      armL = lerp(armL, cArmL, cb);
      armR = lerp(armR, cArmR, cb);
      armOutL = lerp(armOutL, cArmOutL, cb);
      armOutR = lerp(armOutR, cArmOutR, cb);
      armYawL = lerp(armYawL, cArmYawL, cb);
      armYawR = lerp(armYawR, cArmYawR, cb);
      elbowL = lerp(elbowL, cElbowL, cb);
      elbowR = lerp(elbowR, cElbowR, cb);
      legL = lerp(legL, cLegL, cb);
      legR = lerp(legR, cLegR, cb);
      kneeL = lerp(kneeL, cKneeL, cb);
      kneeR = lerp(kneeR, cKneeR, cb);
      legAbdL = lerp(legAbdL, cAbd, cb);
      legAbdR = lerp(legAbdR, cAbd, cb);
      legYawL = lerp(legYawL, cLegYawL, cb);
      legYawR = lerp(legYawR, cLegYawR, cb);
      footL = lerp(footL, cFootL, cb);
      footR = lerp(footR, cFootR, cb);
      footYawL = lerp(footYawL, cFootYawL, cb);
      footYawR = lerp(footYawR, cFootYawR, cb);
      celebrateHipLift = cHipY * cb;
      celebrateHipX = cHipX * cb;
    }

    // -------------------------------------------------------------------------
    // 4. Knockdown Tumble (Airborne Flail -> Ground Sprawl with Bounce)
    // -------------------------------------------------------------------------
    let tumbleHipDrop = 0;
    if (this.tumbleBlend > 0.005) {
      const tb = this.tumbleBlend;
      const gb = this.tumbleGroundBlend;
      const tt = this.tumbleTime;
      const gt = this.tumbleGroundTime;

      // Airborne pose
      const airKick = Math.sin(tt * 17.5);
      const airFlail = Math.cos(tt * 15.0);
      const airHipsPitch = -66 + Math.sin(tt * 8.5) * 8;
      const airHipsRoll = Math.sin(tt * 9.5) * 14;
      const airArmL = 68 + airFlail * 32;
      const airArmR = 68 - airFlail * 32;
      const airArmOut = 48 + Math.sin(tt * 13) * 16;
      const airLegL = 36 + airKick * 28;
      const airLegR = 36 - airKick * 28;
      const airKneeL = 46 + Math.cos(tt * 17.5) * 24;
      const airKneeR = 46 - Math.cos(tt * 17.5) * 24;

      // Ground sprawl + damped spring impact bounce
      const bounce = Math.exp(-gt * 7.5) * Math.sin(gt * 22.0);
      const gHipsPitch = -85 + bounce * 10;
      const gHipsRoll = Math.sin(gt * 6.0) * 5;
      const gArmL = 22 + bounce * 18;
      const gArmR = 18 + bounce * 18;
      const gArmOut = 58 + bounce * 12;
      const gLegL = 18 + bounce * 16;
      const gLegR = 24 + bounce * 14;
      const gKneeL = 30 + bounce * 14;
      const gKneeR = 38 + bounce * 14;

      hipsPitch = lerp(hipsPitch, lerp(airHipsPitch, gHipsPitch, gb), tb);
      hipsRoll = lerp(hipsRoll, lerp(airHipsRoll, gHipsRoll, gb), tb);
      hipsYaw = lerp(hipsYaw, 0, tb);

      armL = lerp(armL, lerp(airArmL, gArmL, gb), tb);
      armR = lerp(armR, lerp(airArmR, gArmR, gb), tb);
      armOutL = lerp(armOutL, lerp(airArmOut, gArmOut, gb), tb);
      armOutR = lerp(armOutR, lerp(airArmOut, gArmOut + 6, gb), tb);
      elbowL = lerp(elbowL, lerp(36, 22, gb), tb);
      elbowR = lerp(elbowR, lerp(36, 26, gb), tb);

      legL = lerp(legL, lerp(airLegL, gLegL, gb), tb);
      legR = lerp(legR, lerp(airLegR, gLegR, gb), tb);
      kneeL = lerp(kneeL, lerp(airKneeL, gKneeL, gb), tb);
      kneeR = lerp(kneeR, lerp(airKneeR, gKneeR, gb), tb);
      legAbdL = lerp(legAbdL, lerp(10, 15, gb), tb);
      legAbdR = lerp(legAbdR, lerp(10, 12, gb), tb);
      footL = lerp(footL, -18, tb);
      footR = lerp(footR, -18, tb);

      spinePitch = lerp(spinePitch, lerp(-12, -5, gb), tb);
      chestPitch = lerp(chestPitch, lerp(-10, -4, gb), tb);
      headPitch = lerp(headPitch, lerp(14, 22, gb), tb);
      headYaw = lerp(headYaw, Math.sin(tt * 11.5) * 18, tb);
      headRoll = lerp(headRoll, Math.cos(tt * 9.0) * 10, tb);

      // Lower hips smoothly onto deck surface when sprawling so back rests cleanly on ground
      const targetFloorHips = 0.17;
      const dropNeeded = Math.min(0, targetFloorHips - this._hipsRestRootY);
      tumbleHipDrop = dropNeeded * gb * tb;
    }

    // -------------------------------------------------------------------------
    // 5. Bouncy Kip-Up / Get-Up Recovery
    // -------------------------------------------------------------------------
    let getupHipDrop = 0;
    if (this.getupBlend > 0.005) {
      const gb = this.getupBlend;
      const t = stateProgress;
      const targetFloorHips = 0.17;
      const maxDrop = Math.min(0, targetFloorHips - this._hipsRestRootY);

      let guHipsPitch = 0;
      let guSpine = 0;
      let guArm = 0;
      let guArmOut = 10;
      let guElbow = 20;
      let guLeg = 0;
      let guKnee = 0;
      let guDrop = 0;

      if (t < 0.44) {
        // Curl torso forward & tuck legs beneath hips to push off deck
        const u = smoothstep(0, 0.44, t);
        guHipsPitch = lerp(-84, -14, u);
        guSpine = lerp(-4, 24, u);
        guArm = lerp(20, 72, u);
        guArmOut = lerp(54, 24, u);
        guElbow = lerp(24, 58, u);
        guLeg = lerp(20, 74, u);
        guKnee = lerp(32, 98, u);
        guDrop = lerp(maxDrop, maxDrop * 0.38, u);
      } else if (t < 0.84) {
        // Springy hop onto feet!
        const u = clamp01((t - 0.44) / 0.40);
        const pop = easeOutBack(u);
        const miniHop = Math.sin(u * Math.PI) * 0.11;
        guHipsPitch = lerp(-14, 0, pop);
        guSpine = lerp(24, 6, u);
        guArm = lerp(72, 16, u);
        guArmOut = lerp(24, 34 * (1 - u * 0.6), u);
        guElbow = lerp(58, 22, u);
        guLeg = lerp(74, 10, u);
        guKnee = lerp(98, 16, u);
        guDrop = lerp(maxDrop * 0.38, 0, u) + miniHop;
      } else {
        const u = smoothstep(0.84, 1.0, t);
        guHipsPitch = 0;
        guSpine = lerp(6, spinePitch, u);
        guArm = lerp(16, armL, u);
        guArmOut = lerp(14, armOutL, u);
        guElbow = lerp(22, elbowL, u);
        guLeg = lerp(10, legL, u);
        guKnee = lerp(16, kneeL, u);
        guDrop = 0;
      }

      hipsPitch = lerp(hipsPitch, guHipsPitch, gb);
      hipsRoll = lerp(hipsRoll, 0, gb);
      hipsYaw = lerp(hipsYaw, 0, gb);
      spinePitch = lerp(spinePitch, guSpine * 0.48, gb);
      chestPitch = lerp(chestPitch, guSpine * 0.52, gb);
      headPitch = lerp(headPitch, -guSpine * 0.4, gb);
      headYaw = lerp(headYaw, 0, gb);
      headRoll = lerp(headRoll, 0, gb);
      armL = lerp(armL, guArm, gb);
      armR = lerp(armR, guArm, gb);
      armOutL = lerp(armOutL, guArmOut, gb);
      armOutR = lerp(armOutR, guArmOut, gb);
      elbowL = lerp(elbowL, guElbow, gb);
      elbowR = lerp(elbowR, guElbow, gb);
      legL = lerp(legL, guLeg, gb);
      legR = lerp(legR, guLeg * 0.9, gb);
      kneeL = lerp(kneeL, guKnee, gb);
      kneeR = lerp(kneeR, guKnee * 0.92, gb);
      getupHipDrop = guDrop * gb;
    }

    // -------------------------------------------------------------------------
    // 6. Apply Final Bone Transforms
    // -------------------------------------------------------------------------
    this._setBoneRefDeg(this._upperLegL, this._upperLegLRest, -legL, legYawL, -legAbdL);
    this._setBoneRefDeg(this._upperLegR, this._upperLegRRest, -legR, legYawR, legAbdR);
    this._setBoneRefDeg(this._lowerLegL, this._lowerLegLRest, kneeL, 0, 0);
    this._setBoneRefDeg(this._lowerLegR, this._lowerLegRRest, kneeR, 0, 0);
    this._setBoneRefDeg(this._footL, this._footLRest, -footL, footYawL, 0);
    this._setBoneRefDeg(this._footR, this._footRRest, -footR, footYawR, 0);

    this._setBoneRefDeg(this._upperArmL, this._upperArmLRest, -armL, armYawL, -armOutL);
    this._setBoneRefDeg(this._upperArmR, this._upperArmRRest, -armR, armYawR, armOutR);
    this._setBoneRefDeg(this._forearmL, this._forearmLRest, -elbowL, 0, 0);
    this._setBoneRefDeg(this._forearmR, this._forearmRRest, -elbowR, 0, 0);

    this._setBoneRefDeg(this._hips, this._hipsRest, hipsPitch, hipsYaw, hipsRoll);
    this._setBoneRefDeg(this._spine, this._spineRest, spinePitch, spineYaw, spineRoll);
    this._setBoneRefDeg(this._chest, this._chestRest, chestPitch, chestYaw, chestRoll);
    this._setBoneRefDeg(this._head, this._headRest, headPitch, headYaw, headRoll);

    // -------------------------------------------------------------------------
    // 7. Root-Local Foot-Grounding IK + Sprawl/Getup/Celebration Hip Offset
    // -------------------------------------------------------------------------
    const hips = this._hips;
    const hipsRestPos = this._hipsRestPos;
    const fm = this.avatar.footRestMetrics;

    if (hips && hipsRestPos) {
      const locoWeight = clamp01(1 - Math.max(this.tumbleBlend, this.getupBlend));
      const needsFootIK =
        !skipFootIK &&
        locoWeight > 0.05 &&
        (this.moveBlend >= 0.005 ||
          this.airBlend >= 0.005 ||
          this.landSquash >= 0.005 ||
          this.pushBlend >= 0.005);

      let locoHipDeltaY = 0;
      if (needsFootIK && fm) {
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

      hips.position.x = hipsRestPos.x + celebrateHipX * locoWeight;
      hips.position.y =
        hipsRestPos.y +
        locoHipDeltaY * locoWeight +
        tumbleHipDrop +
        getupHipDrop +
        celebrateHipLift;
    }
  }
}
