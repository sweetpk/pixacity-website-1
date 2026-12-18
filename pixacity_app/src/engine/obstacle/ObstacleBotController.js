import { OBSTACLE_PHYSICS, STEPPING_STONES } from './obstacleConfig.js';

const P = OBSTACLE_PHYSICS;

const DIFF_CONFIG = {
  casual: {
    speedScale: 0.88,
    shoveEncounterProb: 0.34,
    shoveCooldown: 3.8,
    aggroSeekChance: 0.0,
    sweeperJumpError: 0.18,
    stoneReactionChance: 0.60,
  },
  spicy: {
    speedScale: 0.96,
    shoveEncounterProb: 0.72,
    shoveCooldown: 2.2,
    aggroSeekChance: 0.40,
    sweeperJumpError: 0.09,
    stoneReactionChance: 0.85,
  },
  ruthless: {
    speedScale: 1.02,
    shoveEncounterProb: 0.95,
    shoveCooldown: 1.5,
    aggroSeekChance: 0.72,
    sweeperJumpError: 0.04,
    stoneReactionChance: 0.96,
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

const BRIDGE_PATH = [
  { x: 0.0, z: -107.0 },
  { x: 0.0, z: -114.4 },
  { x: 0.0, z: -117.4 },
  { x: 1.75, z: -120.8 },
  { x: 1.75, z: -124.0 },
  { x: 0.0, z: -127.6 },
  { x: 0.0, z: -130.0 },
];

/**
 * Course-aware AI controller for Obstacle Rush bots.
 * Cleanly navigates stepping stones, hurdles, sweepers, bridge chicanes,
 * sliders, and pendulums, while aggressively shoving nearby rivals.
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
    this.botPushWait = 0.8 + Math.random() * 1.2;
    this.shoveCheckTimer = Math.random() * 0.18;
    this.jumpCooldown = 0;

    // Sample progress over 0.70s windows (prevents false stuck detection per sub-step)
    this.stuckSampleTimer = 0;
    this.stuckDuration = 0;
    this.lastZCheck = racer.z;
    this.wiggleDir = Math.random() < 0.5 ? -1 : 1;
    this.outInput = { moveX: 0, moveZ: 0, sprint: true, jumpPressed: false };
  }

  _pickStoneForRow(rowIdx, fromX, world) {
    const cachedId = this.chosenStoneByRow.get(rowIdx);
    if (cachedId !== undefined) {
      const st = world.liveStones[cachedId];
      if (st && st.state === 'intact') return st;
    }

    let best = null;
    let bestScore = -1e9;
    for (let i = 0; i < STEPPING_STONES.length; i += 1) {
      const meta = STEPPING_STONES[i];
      if (meta.row !== rowIdx) continue;
      const live = world.liveStones[i];
      if (!live || live.dropped) continue;

      let score = -Math.abs(meta.x - fromX) * 0.8 - Math.abs(meta.x - this.laneBias) * 0.2;
      if (live.state === 'shaking') score -= 8.0 * this.cfg.stoneReactionChance;
      if (!meta.crumbleCapable) score += 2.2;
      score += (Math.random() - 0.5) * 0.5;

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

  _followBridgePath(r) {
    // Find current bridge segment and project 1.9m lookahead along polyline
    let segIdx = 0;
    for (let i = 0; i < BRIDGE_PATH.length - 1; i += 1) {
      if (r.z <= BRIDGE_PATH[i].z + 0.4 && r.z >= BRIDGE_PATH[i + 1].z - 0.2) {
        segIdx = i;
        break;
      }
    }
    const a = BRIDGE_PATH[segIdx];
    const b = BRIDGE_PATH[Math.min(BRIDGE_PATH.length - 1, segIdx + 1)];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const t = Math.max(0, Math.min(1, ((r.x - a.x) * dx + (r.z - a.z) * dz) / (len * len)));
    const projX = a.x + dx * t;
    const projZ = a.z + dz * t;
    // Pull strongly back onto centerline + look ahead toward b
    this.targetX = projX * 0.35 + b.x * 0.65;
    this.targetZ = Math.min(projZ - 1.5, b.z);
  }

  _computeNavigationTarget(world) {
    const r = this.racer;
    const z = r.z;

    // 0. Start Plaza -> Row 1
    if (z > -6.3) {
      const stone0 = this._pickStoneForRow(0, r.x, world);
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

      const st = this._pickStoneForRow(targetRow, r.x, world);
      if (st) {
        this.targetX = st.x;
        this.targetZ = st.z;
      } else {
        this.targetX = 0;
        this.targetZ = z - 4.0;
      }
      return;
    }

    // 2. Hurdle Track & CP1/CP2
    if (z > -66.8) {
      let tx = Math.max(-4.6, Math.min(4.6, this.laneBias * 1.1));
      if (z < -42.5 && z > -47.0 && Math.abs(Math.abs(tx) - 1.9) < 0.85) {
        tx = tx >= 0 ? 3.5 : -3.5;
      }
      if (z < -56.5 && z > -60.5 && Math.abs(tx) < 0.95) {
        tx = this.laneBias >= 0 ? 2.4 : -2.4;
      }
      for (let i = 0; i <= 2; i += 1) {
        const sl = world.liveSliders[i];
        if (sl && z > sl.z && z - sl.z < 3.4) {
          const predX = sl.x + sl.vx * 0.35;
          if (Math.abs(r.x - predX) < sl.halfW + 1.15) {
            tx = predX >= 0 ? Math.max(-4.8, predX - sl.halfW - 1.45) : Math.min(4.8, predX + sl.halfW + 1.45);
          }
        }
      }
      this.targetX = tx;
      this.targetZ = Math.max(-68.0, z - 4.2);
      return;
    }

    // 3. Rotating Sweepers & SpinMid Slider
    if (z > -103.5) {
      if (z > -69.5) {
        this.targetX = Math.max(-2.0, Math.min(2.0, this.laneBias * 0.5));
        this.targetZ = -72.0;
        return;
      }
      if (z > -83.2) {
        const side = r.x >= 0 ? 2.55 : -2.55;
        this.targetX = z > -79.5 ? side : Math.max(-1.6, Math.min(1.6, side * 0.45));
        this.targetZ = -84.4;
        return;
      }
      if (z > -86.2) {
        let tx = Math.max(-1.5, Math.min(1.5, r.x * 0.5));
        const midSl = world.liveSliders[3];
        if (midSl && z > midSl.z && z - midSl.z < 2.8) {
          const pred = midSl.x + midSl.vx * 0.3;
          if (Math.abs(r.x - pred) < midSl.halfW + 0.9) {
            tx = pred >= 0 ? -1.8 : 1.8;
          }
        }
        this.targetX = tx;
        this.targetZ = -89.0;
        return;
      }
      if (z > -99.6) {
        const side = r.x >= 0 ? 2.55 : -2.55;
        this.targetX = z > -96.0 ? side : Math.max(-1.6, Math.min(1.6, side * 0.45));
        this.targetZ = -101.2;
        return;
      }
      this.targetX = Math.max(-2.0, Math.min(2.0, this.laneBias * 0.5));
      this.targetZ = -104.5;
      return;
    }

    // 4. Narrow Bridge & Chicane
    if (z > -128.0) {
      this._followBridgePath(r);
      return;
    }

    // 5. Final Stretch & Finish Plaza
    if (z > -133.2) {
      this.targetX = Math.max(-3.0, Math.min(3.0, this.laneBias * 0.7));
      this.targetZ = -135.4;
      return;
    }
    if (z > -147.2) {
      let tx = Math.max(-3.1, Math.min(3.1, this.laneBias * 0.75));
      for (let i = 4; i <= 5; i += 1) {
        const sl = world.liveSliders[i];
        if (sl && z > sl.z && z - sl.z < 3.0) {
          const pred = sl.x + sl.vx * 0.3;
          if (Math.abs(r.x - pred) < sl.halfW + 0.95) {
            tx = pred >= 0 ? Math.max(-3.4, pred - sl.halfW - 1.35) : Math.min(3.4, pred + sl.halfW + 1.35);
          }
        }
      }
      this.targetX = tx;
      this.targetZ = z - 4.2;
      return;
    }

    // Victory Ramp & Finish Line (dodge pendulum 7)
    let finX = Math.max(-4.2, Math.min(4.2, this.laneBias * 0.85));
    const finPend = world.livePendulums[7];
    if (finPend && z > -150.2 && z < -147.2) {
      const predBobX = finPend.bobX + finPend.bobVx * 0.32;
      if (Math.abs(finX - predBobX) < finPend.bobRadius + 1.1) {
        finX = predBobX >= 0 ? Math.max(-4.2, predBobX - 1.9) : Math.min(4.2, predBobX + 1.9);
      }
    }
    this.targetX = finX;
    this.targetZ = -157.0;
  }

  _shouldJump(world) {
    const r = this.racer;
    if (!r.grounded || this.jumpCooldown > 0) return false;
    const z = r.z;

    // 1. Start Plaza forward lip -> Row 1
    if (z <= -5.25 && z > -6.2) {
      return true;
    }

    // 2. Stepping stones forward edge jump (only after passing stone center!)
    if (z <= -6.5 && z >= -30.5 && r.standingStoneId >= 0) {
      const st = world.liveStones[r.standingStoneId];
      if (st && r.z <= st.z - st.r * 0.30 && r.vz < -1.0) {
        return true;
      }
    }

    // 3. Hurdles in bot's X span
    for (let i = 0; i < HURDLES.length; i += 1) {
      const h = HURDLES[i];
      if (r.x < h.x0 || r.x > h.x1) continue;
      const dz = z - h.z;
      if (dz > 0.38 && dz < 1.35) {
        return true;
      }
    }

    // 4. Rotating Sweepers
    for (let i = 0; i < world.liveSweepers.length; i += 1) {
      const sw = world.liveSweepers[i];
      const dx = r.x - sw.x;
      const dz = r.z - sw.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.25 && dist < sw.armLen + 0.45) {
        const botAngle = Math.atan2(-dz, dx);
        const absOmega = Math.max(0.5, Math.abs(sw.omega));
        for (let k = 0; k < sw.arms; k += 1) {
          const armAng = sw.angle + (Math.PI * 2 * k) / sw.arms;
          let diff = ((botAngle - armAng) * sw.dir) % (Math.PI * 2);
          if (diff < 0) diff += Math.PI * 2;
          const timeToImpact = diff / absOmega;
          if (timeToImpact < 0.28 + this.cfg.sweeperJumpError && timeToImpact > 0.04) {
            return true;
          }
        }
      }
    }

    // 5. Final Stretch platform forward lips -> next step / Victory Ramp
    if (
      (z <= -131.65 && z > -132.65) ||
      (z <= -136.30 && z > -137.20) ||
      (z <= -140.90 && z > -141.80) ||
      (z <= -145.65 && z > -146.60)
    ) {
      return true;
    }

    return false;
  }

  update(dt, world, allRacers, pushEnabled, onBotRequestPush) {
    const r = this.racer;
    this.outInput.jumpPressed = false;
    this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    this.botPushWait = Math.max(0, this.botPushWait - dt);
    this.shoveCheckTimer -= dt;

    if (r.finished || r.state === 'tumble' || r.state === 'getup') {
      this.outInput.moveX = 0;
      this.outInput.moveZ = 0;
      this.outInput.sprint = false;
      return this.outInput;
    }

    this._computeNavigationTarget(world);

    // Pause briefly only when a pendulum bob is actively crossing directly ahead
    let holdForPendulum = false;
    for (let i = 0; i < world.livePendulums.length; i += 1) {
      const p = world.livePendulums[i];
      if (r.z > p.pz + 0.35 && r.z - p.pz < 1.95 && Math.abs(p.bobY - (r.y + 0.9)) < 1.15) {
        if (Math.abs(p.bobX - r.x) < p.bobRadius + 0.72) {
          holdForPendulum = true;
          break;
        }
      }
    }

    // Reliable 0.70s interval stuck recovery (never fires during normal movement!)
    this.stuckSampleTimer += dt;
    if (this.stuckSampleTimer >= 0.70) {
      const progressedZ = this.lastZCheck - r.z;
      this.lastZCheck = r.z;
      this.stuckSampleTimer = 0;
      if (progressedZ < 0.25 && r.grounded && !holdForPendulum) {
        this.stuckDuration += 0.70;
        if (this.stuckDuration >= 1.4) {
          this.outInput.jumpPressed = true;
          this.jumpCooldown = 0.55;
          this.wiggleDir *= -1;
          this.stuckDuration = 0;
        }
      } else {
        this.stuckDuration = 0;
      }
    }

    // Opportunistic & mean shoving AI (checked every 0.18s)
    let shoveSeekX = null;
    let shoveSeekZ = null;
    if (pushEnabled && r.state === 'normal' && r.pushCooldown <= 0 && this.botPushWait <= 0) {
      const highChaos = r.z > -31.0 || (r.z < -70.0 && r.z > -128.0) || r.z < -133.0;
      const shouldScan = this.shoveCheckTimer <= 0;
      if (shouldScan) {
        this.shoveCheckTimer = 0.18;
        let closestTarget = null;
        let closestDist = 3.2;

        for (let i = 0; i < allRacers.length; i += 1) {
          const other = allRacers[i];
          if (other === r || other.finished || other.state === 'tumble' || other.state === 'getup') continue;
          if (other.immunityTimer > 0 || other.respawnGhostTimer > 0) continue;
          if (Math.abs(other.y - r.y) > 1.2) continue;

          const tx = other.x - r.x;
          const tz = other.z - r.z;
          const dist = Math.hypot(tx, tz);
          if (dist < 0.15 || dist > closestDist) continue;

          // Prefer targets within range or slightly ahead
          if (dist <= P.PUSH_RANGE - 0.08) {
            closestDist = dist;
            closestTarget = other;
          } else if (highChaos && tz <= 0.8 && dist < closestDist) {
            closestDist = dist;
            closestTarget = other;
          }
        }

        if (closestTarget) {
          const tx = closestTarget.x - r.x;
          const tz = closestTarget.z - r.z;
          const dist = Math.hypot(tx, tz) || 1;
          if (dist <= P.PUSH_RANGE - 0.08) {
            const prob = this.cfg.shoveEncounterProb * (highChaos ? 1.0 : 0.72);
            if (Math.random() < prob) {
              this.botPushWait = this.cfg.shoveCooldown + Math.random() * 0.8;
              onBotRequestPush?.(r, tx / dist, tz / dist);
            } else {
              this.botPushWait = 0.55;
            }
          } else if (Math.random() < this.cfg.aggroSeekChance) {
            shoveSeekX = closestTarget.x;
            shoveSeekZ = closestTarget.z;
          }
        }
      }
    }

    const navX = shoveSeekX !== null ? shoveSeekX : this.targetX;
    const navZ = shoveSeekZ !== null ? shoveSeekZ : this.targetZ;
    const dx = navX - r.x;
    const dz = navZ - r.z;
    const len = Math.hypot(dx, dz) || 1;
    const spdScale = holdForPendulum ? 0.10 : this.cfg.speedScale;

    this.outInput.moveX = (dx / len) * spdScale;
    this.outInput.moveZ = (dz / len) * spdScale;
    this.outInput.sprint = !holdForPendulum && (r.z > -107.0 || r.z < -128.0);

    if (this._shouldJump(world)) {
      this.outInput.jumpPressed = true;
      this.jumpCooldown = 0.44;
    }

    return this.outInput;
  }
}
