import {
  EXTRA_BUMPERS,
  OBSTACLE_PHYSICS,
  STATIC_CIRCLE_COLLIDERS,
  STEPPING_STONES,
} from './obstacleConfig.js';
import { sampleWalkableFloor } from './ObstaclePhysics.js';

const P = OBSTACLE_PHYSICS;

const DIFF_CONFIG = {
  casual: {
    speedScale: 0.90,
    shoveEncounterProb: 0.36,
    shoveCooldown: 3.6,
    aggroSeekChance: 0.0,
    sweeperJumpError: 0.14,
    stoneReactionChance: 0.72,
  },
  spicy: {
    speedScale: 0.98,
    shoveEncounterProb: 0.76,
    shoveCooldown: 2.0,
    aggroSeekChance: 0.46,
    sweeperJumpError: 0.07,
    stoneReactionChance: 0.92,
  },
  ruthless: {
    speedScale: 1.03,
    shoveEncounterProb: 0.95,
    shoveCooldown: 1.45,
    aggroSeekChance: 0.76,
    sweeperJumpError: 0.03,
    stoneReactionChance: 0.99,
  },
};

const HURDLES = [
  { z: -40.5, x0: -5.7, x1: 5.7 },
  { z: -45.0, x0: -5.6, x1: -2.2 },
  { z: -45.0, x0: -1.6, x1: 1.6 },
  { z: -45.0, x0: 2.2, x1: 5.6 },
  { z: -48.9, x0: -5.6, x1: -2.0 },
  { z: -50.2, x0: -1.9, x1: 1.9 },
  { z: -48.9, x0: 2.0, x1: 5.6 },
  { z: -54.0, x0: -5.7, x1: 5.7 },
  { z: -58.5, x0: -5.6, x1: -0.8 },
  { z: -58.5, x0: 0.8, x1: 5.6 },
  { z: -140.05, x0: -3.9, x1: 3.9 },
];

const BOUNCY_POSTS = [
  ...STATIC_CIRCLE_COLLIDERS.filter((c) => c.bouncy),
  ...EXTRA_BUMPERS.map((eb) => ({ x: eb.x, z: eb.z, r: eb.r })),
];

const BRIDGE_PATH = [
  { x: 0.0, z: -107.0 },
  { x: 0.0, z: -114.4 },
  { x: 0.0, z: -117.4 },
  { x: 1.75, z: -120.8 },
  { x: 1.75, z: -124.0 },
  { x: 0.0, z: -127.6 },
  { x: 0.0, z: -130.0 },
];

const _botFloorScratch = { y: null, stoneId: -1 };

function predictPendulumBobX(p, leadSec) {
  const approxOmega = p.bobVx / Math.max(1, p.length);
  const sinEst = Math.sin(p.angle) + Math.cos(p.angle) * approxOmega * leadSec;
  const clampedSin = Math.max(-Math.sin(p.maxAngle), Math.min(Math.sin(p.maxAngle), sinEst));
  return p.px + clampedSin * p.length;
}

/**
 * Smart course-aware AI controller for Obstacle Rush bots.
 * Cleanly navigates crumbling stones, wall pistons, rolling ramp logs, bouncy bumpers,
 * sliding pushers, pendulums, sweepers, and narrow bridge chicanes while shoving rivals.
 */
export class ObstacleBotController {
  constructor(racer, difficulty = 'spicy') {
    this.racer = racer;
    this.diffKey = DIFF_CONFIG[difficulty] ? difficulty : 'spicy';
    this.cfg = DIFF_CONFIG[this.diffKey];

    this.laneBias = ((racer.slotIndex % 5) - 2) * 1.15;
    this.targetX = this.laneBias;
    this.targetZ = -155;
    this.chosenStoneByRow = new Map();
    this.botPushWait = 0.7 + Math.random() * 1.1;
    this.shoveCheckTimer = Math.random() * 0.16;
    this.jumpCooldown = 0;

    this.stuckSampleTimer = 0;
    this.stuckDuration = 0;
    this.lastZCheck = racer.z;
    this.wiggleDir = Math.random() < 0.5 ? -1 : 1;
    this.sidestepTimer = 0;
    this.holdForHazard = false;
    this.bridgeCenterX = null;
    this.outInput = { moveX: 0, moveZ: 0, sprint: true, jumpPressed: false };
  }

  _pickStoneForRow(rowIdx, fromX, world, maxReachX = 4.6) {
    const cachedId = this.chosenStoneByRow.get(rowIdx);
    if (cachedId !== undefined) {
      const st = world.liveStones[cachedId];
      if (st && st.state === 'intact' && Math.abs(st.x - fromX) <= maxReachX) return st;
    }

    let best = null;
    let bestScore = -1e9;
    for (let i = 0; i < STEPPING_STONES.length; i += 1) {
      const meta = STEPPING_STONES[i];
      if (meta.row !== rowIdx) continue;
      if (Math.abs(meta.x - fromX) > maxReachX) continue;
      const live = world.liveStones[i];
      if (!live || live.dropped) continue;

      let score = -Math.abs(meta.x - fromX) * 0.85 - Math.abs(meta.x - this.laneBias) * 0.18;
      if (live.state === 'shaking') score -= 10.0 * this.cfg.stoneReactionChance;
      if (!meta.crumbleCapable) score += 2.4;
      score += (Math.random() - 0.5) * 0.35;

      if (score > bestScore) {
        bestScore = score;
        best = live;
      }
    }

    if (best) {
      this.chosenStoneByRow.set(rowIdx, best.id);
    }
    return best;
  }

  _avoidBouncyPosts(tx, z, maxHalfW) {
    for (let i = 0; i < BOUNCY_POSTS.length; i += 1) {
      const bp = BOUNCY_POSTS[i];
      if (Math.abs(z - bp.z) > 2.35) continue;
      const safeClear = bp.r + 0.72;
      if (Math.abs(tx - bp.x) < safeClear) {
        const left = bp.x - safeClear;
        const right = bp.x + safeClear;
        if (Math.abs(left) <= maxHalfW && Math.abs(right) <= maxHalfW) {
          tx = tx >= bp.x ? right : left;
        } else {
          tx = Math.abs(left) <= maxHalfW ? left : right;
        }
      }
    }
    return Math.max(-maxHalfW, Math.min(maxHalfW, tx));
  }

  _followBridgePath(r) {
    if (r.z > -107.25) {
      // Align strictly onto centerline before entering the 0.96m-half-width bridge
      this.targetX = 0.0;
      this.targetZ = -107.8;
      return 0.0;
    }

    let segIdx = BRIDGE_PATH.length - 2;
    for (let i = 0; i < BRIDGE_PATH.length - 1; i += 1) {
      if (r.z <= BRIDGE_PATH[i].z + 0.3 && r.z > BRIDGE_PATH[i + 1].z + 0.15) {
        segIdx = i;
        break;
      }
    }
    const a = BRIDGE_PATH[segIdx];
    const b = BRIDGE_PATH[segIdx + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz) || 1;
    const t = Math.max(0, Math.min(1, ((r.x - a.x) * dx + (r.z - a.z) * dz) / (segLen * segLen)));
    const projX = a.x + dx * t;
    const tAhead = Math.min(1, t + 1.05 / segLen);
    const aheadX = a.x + dx * tAhead;
    const aheadZ = a.z + dz * tAhead;

    // Strongly pull back onto bridge centerline if displaced sideways
    const errX = r.x - projX;
    this.targetX = Math.abs(errX) > 0.22 ? projX : aheadX;
    this.targetZ = aheadZ;
    return projX;
  }

  _computeNavigationTarget(world) {
    const r = this.racer;
    const z = r.z;
    this.holdForHazard = false;

    // 0. Start Plaza -> Row 0 Stones
    if (z > -6.3) {
      const stone0 = this._pickStoneForRow(0, r.x, world, 6.2);
      this.targetX = stone0 ? stone0.x : Math.max(-4.5, Math.min(4.5, this.laneBias));
      this.targetZ = stone0 ? stone0.z : -9.4;
      return;
    }

    // 1. Stepping Stones
    if (z > -30.5) {
      let targetRow = 0;
      if (z <= -27.2) {
        this.targetX = Math.max(-4.0, Math.min(4.0, this.laneBias * 0.7));
        this.targetZ = -34.0;
        return;
      }
      if (z <= -22.8) targetRow = 4;
      else if (z <= -18.2) targetRow = 3;
      else if (z <= -13.6) targetRow = 2;
      else if (z <= -9.1) targetRow = 1;
      else targetRow = 0;

      const curStone = r.standingStoneId >= 0 ? world.liveStones[r.standingStoneId] : null;
      const st = this._pickStoneForRow(targetRow, r.x, world, 4.6);
      if (st) {
        this.targetX = st.x;
        this.targetZ = st.z;
      } else if (curStone && curStone.state === 'intact') {
        // Wait at safe stone center until a target stone restores rather than jumping into void
        this.targetX = curStone.x;
        this.targetZ = curStone.z;
        this.holdForHazard = true;
      } else {
        this.targetX = 0;
        this.targetZ = z - 4.0;
      }
      return;
    }

    // 2. Hurdle Track, Pistons, Bumpers, Pendulums & Sliders
    if (z > -66.8) {
      let tx = Math.max(-4.5, Math.min(4.5, this.laneBias * 1.1));
      if (z < -42.5 && z > -47.2 && Math.abs(Math.abs(tx) - 1.9) < 0.95) {
        tx = tx >= 0 ? 3.55 : -3.55;
      }
      if (z < -55.0 && z > -60.5 && Math.abs(tx) < 1.65) {
        tx = this.laneBias >= 0 ? 2.6 : -2.6;
      }

      // Dodge sliding pushers 0, 1, 2, 6 (guard swept interval [curX, predX])
      for (const i of [0, 1, 2, 6]) {
        const sl = world.liveSliders[i];
        if (sl && z > sl.z && z - sl.z < 3.5) {
          const predX = sl.x + sl.vx * 0.28;
          const minX = Math.min(sl.x, predX) - sl.halfW - 0.85;
          const maxX = Math.max(sl.x, predX) + sl.halfW + 0.85;
          if (tx >= minX && tx <= maxX) {
            const left = Math.max(-4.6, sl.x - sl.halfW - 1.45);
            const right = Math.min(4.6, sl.x + sl.halfW + 1.45);
            tx = Math.abs(r.x - left) < Math.abs(r.x - right) ? left : right;
          }
        }
      }

      // Dodge Hurdle Track pendulums 9 & 2 laterally instead of getting bonked center
      for (const i of [9, 2]) {
        const p = world.livePendulums[i];
        if (p && z > p.pz && z - p.pz < 3.4) {
          const predBob = predictPendulumBobX(p, 0.28);
          if (Math.abs(tx - predBob) < p.bobRadius + 0.95 || Math.abs(tx - p.bobX) < p.bobRadius + 0.85) {
            tx = predBob >= 0 ? Math.max(-4.5, predBob - 1.85) : Math.min(4.5, predBob + 1.85);
          }
        }
      }

      // Dodge side wall puncher pistons 0..3
      for (let i = 0; i <= 3; i += 1) {
        const wp = world.livePistons[i];
        if (!wp || z <= wp.z - 0.5 || z - wp.z >= 3.5) continue;
        const punchSpeed = wp.vx * -wp.side;
        if (wp.ext > 0.22 || punchSpeed > 1.0) {
          if (wp.side < 0) {
            tx = Math.max(tx, wp.wallX + wp.stroke + 1.25);
          } else {
            tx = Math.min(tx, wp.wallX - wp.stroke - 1.25);
          }
        }
      }

      tx = this._avoidBouncyPosts(tx, z - 1.0, 4.7);
      this.targetX = tx;
      this.targetZ = Math.max(-68.0, z - 4.2);
      return;
    }

    // 3. Rotating Sweepers, Extra Bridge Bumpers & SpinMid Slider
    if (z > -103.5) {
      if (z > -70.4) {
        // Entry bridge [-3.44, 3.44] has Extra Bumpers at +-2.55: stay inside center lane!
        this.targetX = Math.max(-1.25, Math.min(1.25, this.laneBias * 0.35));
        this.targetZ = -72.8;
        return;
      }
      if (z > -82.8) {
        const side = r.x >= 0 ? 2.45 : -2.45;
        this.targetX = z > -79.2 ? side : Math.max(-1.35, Math.min(1.35, side * 0.55));
        this.targetZ = -84.4;
        return;
      }
      if (z > -86.2) {
        let tx = Math.max(-1.35, Math.min(1.35, r.x * 0.5));
        const midSl = world.liveSliders[3];
        if (midSl && z > midSl.z && z - midSl.z < 2.8) {
          const pred = midSl.x + midSl.vx * 0.28;
          if (Math.abs(r.x - pred) < midSl.halfW + 0.9 || Math.abs(r.x - midSl.x) < midSl.halfW + 0.9) {
            tx = midSl.x >= 0 ? -1.45 : 1.45;
          }
        }
        tx = this._avoidBouncyPosts(tx, -84.4, 1.65);
        this.targetX = tx;
        this.targetZ = -89.0;
        return;
      }
      if (z > -99.2) {
        const side = r.x >= 0 ? 2.45 : -2.45;
        this.targetX = z > -95.6 ? side : Math.max(-1.35, Math.min(1.35, side * 0.55));
        this.targetZ = -101.2;
        return;
      }
      // Exit bridge [-3.44, 3.44] has Extra Bumpers at +-2.55: stay center!
      this.targetX = Math.max(-1.25, Math.min(1.25, this.laneBias * 0.35));
      this.targetZ = -104.5;
      return;
    }

    // 4. Narrow Bridge & Chicane
    if (z > -128.0) {
      this.bridgeCenterX = this._followBridgePath(r);
      return;
    }
    this.bridgeCenterX = null;

    // 5. Final Stretch Steps, Pistons 4..5, Gap Pendulum & Rolling Logs
    if (z > -133.2) {
      this.targetX = Math.max(-3.0, Math.min(3.0, this.laneBias * 0.7));
      this.targetZ = -135.4;
      return;
    }
    if (z > -147.2) {
      let tx = Math.max(-3.1, Math.min(3.1, this.laneBias * 0.72));
      for (let i = 4; i <= 5; i += 1) {
        const sl = world.liveSliders[i];
        if (sl && z > sl.z && z - sl.z < 3.2) {
          const pred = sl.x + sl.vx * 0.32;
          if (Math.abs(r.x - pred) < sl.halfW + 0.95) {
            tx = pred >= 0 ? Math.max(-3.4, pred - sl.halfW - 1.35) : Math.min(3.4, pred + sl.halfW + 1.35);
          }
        }
      }
      // Step 2 pistons 4 & 5
      for (let i = 4; i <= 5; i += 1) {
        const wp = world.livePistons[i];
        if (!wp || z <= wp.z - 0.4 || z - wp.z >= 3.0) continue;
        if (wp.ext > 0.22 || wp.vx * -wp.side > 1.0) {
          tx = wp.side < 0 ? Math.max(tx, wp.wallX + wp.stroke + 1.05) : Math.min(tx, wp.wallX - wp.stroke - 1.05);
        }
      }
      // Step 2 -> Step 3 Gap Pendulum (#11 at -142.35)
      const gapPend = world.livePendulums[11];
      if (gapPend && z <= -140.4 && z >= -142.0) {
        const b1 = predictPendulumBobX(gapPend, 0.22);
        const b2 = predictPendulumBobX(gapPend, 0.44);
        if (Math.abs(tx - gapPend.bobX) < gapPend.bobRadius + 0.85 ||
            Math.abs(tx - b1) < gapPend.bobRadius + 0.85 ||
            Math.abs(tx - b2) < gapPend.bobRadius + 0.85) {
          if (z <= -141.15) {
            this.holdForHazard = true;
          } else {
            tx = b1 >= 0 ? Math.max(-3.2, b1 - 1.7) : Math.min(3.2, b1 + 1.7);
          }
        }
      }
      this.targetX = Math.max(-3.4, Math.min(3.4, tx));
      this.targetZ = z - 4.2;
      return;
    }

    // 6. Victory Ramp & Finish Line (dodge pendulum 7 at -151.0)
    let finX = Math.max(-4.2, Math.min(4.2, this.laneBias * 0.85));
    const finPend = world.livePendulums[7];
    if (finPend && z > -151.5 && z < -147.2) {
      const predBobX = predictPendulumBobX(finPend, 0.28);
      if (Math.abs(finX - predBobX) < finPend.bobRadius + 1.15) {
        finX = predBobX >= 0 ? Math.max(-4.2, predBobX - 1.95) : Math.min(4.2, predBobX + 1.95);
      }
    }
    this.targetX = finX;
    this.targetZ = -157.0;
  }

  _shouldJump(world) {
    const r = this.racer;
    if (!r.grounded || this.jumpCooldown > 0) return false;
    const z = r.z;

    // 1. Start Plaza forward lip -> Row 0 Stones
    if (z <= -5.50 && z > -6.25 && !this.holdForHazard) {
      return true;
    }

    // 2. Stepping Stones: bail out immediately if stone is shaking, or leap near forward rim
    if (z <= -6.5 && z >= -30.5 && r.standingStoneId >= 0) {
      const st = world.liveStones[r.standingStoneId];
      if (st) {
        if (st.state === 'shaking') return true;
        if (!this.holdForHazard && r.z <= st.z - st.r * 0.56 && r.vz < -0.9) {
          return true;
        }
      }
    }

    // 3. Hurdles in bot's X span
    for (let i = 0; i < HURDLES.length; i += 1) {
      const h = HURDLES[i];
      if (r.x < h.x0 || r.x > h.x1) continue;
      const dz = z - h.z;
      if (dz > 0.32 && dz < 1.28) {
        return true;
      }
    }

    // 4. Jump over an unavoidable approaching slider in Hurdle Track / Final Stretch
    for (let i = 0; i < world.liveSliders.length; i += 1) {
      const sl = world.liveSliders[i];
      if (i === 3) continue;
      const dz = z - sl.z;
      if (dz > 0.45 && dz < 1.32 && Math.abs(r.x - sl.x) < sl.halfW + 0.38 && r.vz < -1.0) {
        return true;
      }
    }

    // 5. Rotating Sweepers (using live surging angular speed + bar radius lead time)
    for (let i = 0; i < world.liveSweepers.length; i += 1) {
      const sw = world.liveSweepers[i];
      const dx = r.x - sw.x;
      const dz = r.z - sw.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.20 && dist < sw.armLen + 0.55) {
        const botAngle = Math.atan2(-dz, dx);
        const absOmega = Math.max(0.6, Math.abs(sw.omega));
        const contactLead = (P.PLAYER_RADIUS + sw.barRadius + 0.14) / Math.max(1.2, dist) / absOmega;
        for (let k = 0; k < sw.arms; k += 1) {
          const armAng = sw.angle + (Math.PI * 2 * k) / sw.arms;
          let diff = ((botAngle - armAng) * sw.dir) % (Math.PI * 2);
          if (diff < 0) diff += Math.PI * 2;
          const timeToImpact = diff / absOmega - contactLead;
          if (timeToImpact < 0.24 + this.cfg.sweeperJumpError && timeToImpact > -0.02) {
            return true;
          }
        }
      }
    }

    // 6. Final Stretch platform forward lips
    if (!this.holdForHazard) {
      if (
        (z <= -131.95 && z > -132.65) ||
        (z <= -136.55 && z > -137.20) ||
        (z <= -141.20 && z > -141.80) ||
        (z <= -145.95 && z > -146.60)
      ) {
        return true;
      }
    }

    // 7. Rolling Candy Logs on Victory Ramp
    if (z <= -146.8 && z >= -151.4 && world.liveLogs) {
      for (let i = 0; i < world.liveLogs.length; i += 1) {
        const rl = world.liveLogs[i];
        if (!rl.active || Math.abs(r.x) > rl.halfW + 0.2) continue;
        const dz = z - rl.z;
        if (dz > 0.45 && dz < 1.85) {
          return true;
        }
      }
    }

    return false;
  }

  _hasSafeGroundForSeek(world, x, z, refY) {
    sampleWalkableFloor(x, z, refY + 0.35, 0.55, world.liveStones, null, _botFloorScratch);
    return _botFloorScratch.y !== null && Math.abs(_botFloorScratch.y - refY) <= 0.75;
  }

  update(dt, world, allRacers, pushEnabled, onBotRequestPush) {
    const r = this.racer;
    this.outInput.jumpPressed = false;
    this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    this.botPushWait = Math.max(0, this.botPushWait - dt);
    this.shoveCheckTimer -= dt;
    this.sidestepTimer = Math.max(0, this.sidestepTimer - dt);

    if (r.finished || r.state === 'tumble' || r.state === 'getup') {
      this.outInput.moveX = 0;
      this.outInput.moveZ = 0;
      this.outInput.sprint = false;
      return this.outInput;
    }

    this._computeNavigationTarget(world);

    // Stop-then-sprint pendulum timing (disabled on Victory Ramp where logs roll downhill)
    let holdForPendulum = this.holdForHazard;
    if (!holdForPendulum && r.z > -146.8) {
      for (let i = 0; i < world.livePendulums.length; i += 1) {
        const p = world.livePendulums[i];
        if (r.z > p.pz + 0.42 && r.z - p.pz < 2.15 && Math.abs(p.bobY - (r.y + 0.9)) < 1.25) {
          const checkX = this.bridgeCenterX !== null ? this.bridgeCenterX : r.x;
          const pred1 = predictPendulumBobX(p, 0.16);
          const pred2 = predictPendulumBobX(p, 0.34);
          const guardR = p.bobRadius + 0.72;
          if (
            Math.abs(p.bobX - checkX) < guardR ||
            Math.abs(pred1 - checkX) < guardR ||
            Math.abs(pred2 - checkX) < guardR
          ) {
            holdForPendulum = true;
            break;
          }
        }
      }
    }

    // Reliable 0.65s interval stuck recovery with lateral sidestep + jump
    this.stuckSampleTimer += dt;
    if (this.stuckSampleTimer >= 0.65) {
      const progressedZ = this.lastZCheck - r.z;
      this.lastZCheck = r.z;
      this.stuckSampleTimer = 0;
      if (progressedZ < 0.25 && r.grounded && !holdForPendulum) {
        this.stuckDuration += 0.65;
        if (this.stuckDuration >= 1.3) {
          this.outInput.jumpPressed = true;
          this.jumpCooldown = 0.55;
          this.wiggleDir *= -1;
          this.sidestepTimer = 0.45;
          this.stuckDuration = 0;
        }
      } else {
        this.stuckDuration = 0;
      }
    }

    // Opportunistic & edge-aware shoving AI (disabled on narrow 0.86m bridge segments so bots don't walk off)
    let shoveSeekX = null;
    let shoveSeekZ = null;
    const onNarrowChicane = r.z <= -107.0 && r.z >= -127.6;
    if (pushEnabled && !holdForPendulum && r.state === 'normal' && r.pushCooldown <= 0 && this.botPushWait <= 0) {
      const highChaos = r.z > -31.0 || (r.z < -70.0 && r.z > -128.0) || r.z < -133.0;
      if (this.shoveCheckTimer <= 0) {
        this.shoveCheckTimer = 0.16;
        let bestTarget = null;
        let bestScore = -1e9;

        for (let i = 0; i < allRacers.length; i += 1) {
          const other = allRacers[i];
          if (other === r || other.finished || other.state === 'tumble' || other.state === 'getup') continue;
          if (other.immunityTimer > 0 || other.respawnGhostTimer > 0) continue;
          if (Math.abs(other.y - r.y) > 1.2) continue;

          const tx = other.x - r.x;
          const tz = other.z - r.z;
          const dist = Math.hypot(tx, tz);
          if (dist < 0.15 || dist > 3.1) continue;

          const nearEdge =
            Math.abs(other.x) > 2.2 ||
            other.z > -31.0 ||
            (other.z < -107.0 && other.z > -128.0) ||
            other.z < -133.0;

          let score = (3.2 - dist) * 2.0 + (nearEdge ? 1.8 : 0.0) + (other.isPlayer ? 0.8 : 0.0);
          if (dist <= P.PUSH_RANGE - 0.08) score += 4.0;
          else if (onNarrowChicane || !highChaos || tz > 0.7) continue;

          if (score > bestScore) {
            bestScore = score;
            bestTarget = other;
          }
        }

        if (bestTarget) {
          const tx = bestTarget.x - r.x;
          const tz = bestTarget.z - r.z;
          const dist = Math.hypot(tx, tz) || 1;
          if (dist <= P.PUSH_RANGE - 0.08) {
            const prob = this.cfg.shoveEncounterProb * (highChaos ? 1.0 : 0.78);
            if (Math.random() < prob) {
              this.botPushWait = this.cfg.shoveCooldown + Math.random() * 0.75;
              onBotRequestPush?.(r, tx / dist, tz / dist);
            } else {
              this.botPushWait = 0.50;
            }
          } else if (!onNarrowChicane && Math.random() < this.cfg.aggroSeekChance) {
            const probeX = r.x + (tx / dist) * 0.75;
            const probeZ = r.z + (tz / dist) * 0.75;
            if (this._hasSafeGroundForSeek(world, probeX, probeZ, r.y)) {
              shoveSeekX = bestTarget.x;
              shoveSeekZ = bestTarget.z;
            }
          }
        }
      }
    }

    if (holdForPendulum) {
      // Hold steady while staying strictly centered on bridge projection (never sideways onto b.x!)
      const holdTargetX = this.bridgeCenterX !== null ? this.bridgeCenterX : this.targetX;
      const cenDx = Math.max(-0.5, Math.min(0.5, holdTargetX - r.x));
      this.outInput.moveX = Math.abs(cenDx) > 0.05 ? cenDx * 0.6 : 0;
      this.outInput.moveZ = 0;
      this.outInput.sprint = false;
      return this.outInput;
    }

    const navX = (shoveSeekX !== null ? shoveSeekX : this.targetX) + (this.sidestepTimer > 0 ? this.wiggleDir * 1.4 : 0);
    const navZ = shoveSeekZ !== null ? shoveSeekZ : this.targetZ;
    const dx = navX - r.x;
    const dz = navZ - r.z;
    const len = Math.hypot(dx, dz) || 1;
    const spdScale = this.cfg.speedScale;

    this.outInput.moveX = (dx / len) * spdScale;
    this.outInput.moveZ = (dz / len) * spdScale;
    this.outInput.sprint = true;

    if (this._shouldJump(world)) {
      this.outInput.jumpPressed = true;
      this.jumpCooldown = 0.42;
    }

    return this.outInput;
  }
}
