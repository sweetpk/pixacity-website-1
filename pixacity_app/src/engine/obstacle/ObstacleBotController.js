import { OBSTACLE_PHYSICS, STEPPING_STONES, SWEEPERS } from './obstacleConfig.js';

const P = OBSTACLE_PHYSICS;

const DIFF_CONFIG = {
  casual: {
    speedScale: 0.88,
    shoveChancePerSec: 0.14,
    shoveCooldown: 4.4,
    sweeperJumpError: 0.20,
    stoneReactionChance: 0.55,
  },
  spicy: {
    speedScale: 0.98,
    shoveChancePerSec: 0.36,
    shoveCooldown: 2.9,
    sweeperJumpError: 0.10,
    stoneReactionChance: 0.82,
  },
  ruthless: {
    speedScale: 1.04,
    shoveChancePerSec: 0.62,
    shoveCooldown: 2.1,
    sweeperJumpError: 0.04,
    stoneReactionChance: 0.96,
  },
};

const HURDLE_ZS = [-40.5, -45.0, -48.9, -50.2, -54.0, -58.5, -140.05];

/**
 * Course-aware AI controller for Obstacle Rush bots.
 * Reads live stepping stones, sweepers, sliders, pendulums, and rivals
 * to navigate jumps cleanly and playfully shove nearby runners.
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
    this.botPushWait = 1.0 + Math.random() * 1.5;
    this.jumpCooldown = 0;
    this.stuckTimer = 0;
    this.lastZCheck = 0;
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

      let score = -Math.abs(meta.x - fromX) * 0.85 - Math.abs(meta.x - this.laneBias) * 0.25;
      if (live.state === 'shaking') score -= 8.0 * this.cfg.stoneReactionChance;
      if (!meta.crumbleCapable) score += 1.6;
      score += (Math.random() - 0.5) * 0.8;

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

  _computeNavigationTarget(world) {
    const r = this.racer;
    const z = r.z;

    // 0. Start Plaza -> Row 1 of Stepping Stones
    if (z > -6.4) {
      const stone0 = this._pickStoneForRow(0, r.x, world);
      this.targetX = stone0 ? stone0.x : Math.max(-4.5, Math.min(4.5, this.laneBias));
      this.targetZ = stone0 ? stone0.z : -9.4;
      return;
    }

    // 1. Stepping Stones (z in [-30.8, -6.4])
    if (z > -30.5) {
      let targetRow = 0;
      if (z <= -26.2) {
        // Past last row -> aim for CP1 deck
        this.targetX = Math.max(-4.2, Math.min(4.2, this.laneBias * 0.8));
        this.targetZ = -34.0;
        return;
      }
      if (z <= -21.7) targetRow = 4;
      else if (z <= -17.1) targetRow = 3;
      else if (z <= -12.6) targetRow = 2;
      else if (z <= -8.1) targetRow = 1;
      else targetRow = 0;

      const st = this._pickStoneForRow(targetRow, r.x, world);
      if (st) {
        this.targetX = st.x;
        this.targetZ = st.z;
      } else {
        this.targetX = 0;
        this.targetZ = z - 4.2;
      }
      return;
    }

    // 2. Hurdle Track & CP1/CP2
    if (z > -66.8) {
      let tx = Math.max(-4.6, Math.min(4.6, this.laneBias * 1.15));
      // Avoid bollards at (-1.9, -45), (1.9, -45), (0, -58.5)
      if (z < -42.5 && z > -47.0 && Math.abs(Math.abs(tx) - 1.9) < 0.85) {
        tx = tx >= 0 ? 3.5 : -3.5;
      }
      if (z < -56.5 && z > -60.5 && Math.abs(tx) < 0.95) {
        tx = this.laneBias >= 0 ? 2.4 : -2.4;
      }
      // Steer around sliding candy bumpers when close
      for (let i = 0; i <= 1; i += 1) {
        const sl = world.liveSliders[i];
        if (sl && z > sl.z && z - sl.z < 3.4) {
          const predictX = sl.x + sl.vx * 0.35;
          if (Math.abs(r.x - predictX) < sl.halfW + 1.1) {
            tx = predictX >= 0 ? Math.max(-4.8, predictX - sl.halfW - 1.5) : Math.min(4.8, predictX + sl.halfW + 1.5);
          }
        }
      }
      this.targetX = tx;
      this.targetZ = Math.max(-68.0, z - 4.5);
      return;
    }

    // 3. Rotating Sweepers (z in [-103.5, -66.8])
    if (z > -103.5) {
      if (z > -69.5) {
        this.targetX = Math.max(-2.0, Math.min(2.0, this.laneBias * 0.5));
        this.targetZ = -72.0;
        return;
      }
      if (z > -83.2) {
        // Arena 1: skirt left or right of central hub (0, -76.2)
        const side = r.x >= 0 ? 2.45 : -2.45;
        this.targetX = z > -79.5 ? side : Math.max(-1.8, Math.min(1.8, side * 0.5));
        this.targetZ = -84.4;
        return;
      }
      if (z > -86.2) {
        this.targetX = Math.max(-1.5, Math.min(1.5, r.x * 0.6));
        this.targetZ = -89.0;
        return;
      }
      if (z > -99.6) {
        // Arena 2: skirt around central hub (0, -92.6)
        const side = r.x >= 0 ? 2.45 : -2.45;
        this.targetX = z > -96.0 ? side : Math.max(-1.8, Math.min(1.8, side * 0.5));
        this.targetZ = -101.2;
        return;
      }
      this.targetX = Math.max(-2.0, Math.min(2.0, this.laneBias * 0.5));
      this.targetZ = -104.5;
      return;
    }

    // 4. Narrow Bridge & Chicane (exact centerline waypoints)
    if (z > -128.0) {
      if (z > -114.2) {
        this.targetX = 0.0;
        this.targetZ = -114.8;
      } else if (z > -117.3) {
        this.targetX = 0.0;
        this.targetZ = -117.6;
      } else if (z > -120.7) {
        this.targetX = 1.75;
        this.targetZ = -120.8;
      } else if (z > -123.9) {
        this.targetX = 1.75;
        this.targetZ = -124.0;
      } else {
        this.targetX = 0.0;
        this.targetZ = -128.2;
      }
      return;
    }

    // 5. Final Stretch & Finish Plaza
    if (z > -133.5) {
      this.targetX = Math.max(-3.0, Math.min(3.0, this.laneBias * 0.7));
      this.targetZ = -135.4;
      return;
    }
    if (z > -147.2) {
      let tx = Math.max(-3.2, Math.min(3.2, this.laneBias * 0.8));
      for (let i = 2; i <= 3; i += 1) {
        const sl = world.liveSliders[i];
        if (sl && z > sl.z && z - sl.z < 3.0) {
          const pred = sl.x + sl.vx * 0.3;
          if (Math.abs(r.x - pred) < sl.halfW + 0.9) {
            tx = pred >= 0 ? Math.max(-3.5, pred - sl.halfW - 1.3) : Math.min(3.5, pred + sl.halfW + 1.3);
          }
        }
      }
      this.targetX = tx;
      this.targetZ = z - 4.4;
      return;
    }

    // Victory Ramp & Finish Line
    this.targetX = Math.max(-4.5, Math.min(4.5, this.laneBias * 0.9));
    this.targetZ = -157.0;
  }

  _shouldJump(world) {
    const r = this.racer;
    if (!r.grounded || this.jumpCooldown > 0) return false;
    const z = r.z;

    // 1. Stepping stone lip jump when heading to next stone / CP1
    if (z <= -5.0 && z >= -30.5) {
      if (r.standingStoneId >= 0) {
        const st = world.liveStones[r.standingStoneId];
        if (st) {
          const distFromCenter = Math.hypot(r.x - st.x, r.z - st.z);
          if (distFromCenter > st.r * 0.60 && r.vz < -1.5) {
            return true;
          }
        }
      } else if (z <= -5.05 && z > -6.3) {
        return true;
      }
    }

    // 2. Hurdles
    for (let i = 0; i < HURDLE_ZS.length; i += 1) {
      const hz = HURDLE_ZS[i];
      const dz = z - hz;
      if (dz > 0.45 && dz < 1.55) {
        // Skip center R2 gap if bot is aligned with R2_C? Still jump cleanly.
        return true;
      }
    }

    // 3. Rotating Sweepers: compute angle to bot and check oncoming bar!
    for (let i = 0; i < world.liveSweepers.length; i += 1) {
      const sw = world.liveSweepers[i];
      const dx = r.x - sw.x;
      const dz = r.z - sw.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.25 && dist < sw.armLen + 0.45) {
        // Arm angle formula: ux = cos(a), uz = -sin(a) => a = atan2(-dz, dx)
        const botAngle = Math.atan2(-dz, dx);
        for (let k = 0; k < sw.arms; k += 1) {
          const armAng = sw.angle + (Math.PI * 2 * k) / sw.arms;
          // Angular lead of arm relative to bot in direction of sw.dir
          let diff = ((botAngle - armAng) * sw.dir) % (Math.PI * 2);
          if (diff < 0) diff += Math.PI * 2;
          const timeToImpact = diff / Math.abs(sw.omega);
          if (timeToImpact < 0.28 + this.cfg.sweeperJumpError && timeToImpact > 0.04) {
            return true;
          }
        }
      }
    }

    // 4. Final Stretch platform gaps
    if ((z <= -131.6 && z > -133.2) || (z <= -136.2 && z > -137.8) || (z <= -140.8 && z > -142.4) || (z <= -145.6 && z > -147.2)) {
      return true;
    }

    return false;
  }

  update(dt, world, allRacers, pushEnabled, onBotRequestPush) {
    const r = this.racer;
    this.outInput.jumpPressed = false;
    this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    this.botPushWait = Math.max(0, this.botPushWait - dt);

    if (r.finished || r.state === 'tumble' || r.state === 'getup') {
      this.outInput.moveX = 0;
      this.outInput.moveZ = 0;
      this.outInput.sprint = false;
      return this.outInput;
    }

    this._computeNavigationTarget(world);

    // Pause briefly before Narrow Bridge pendulums if bob is right in the lane ahead
    let holdForPendulum = false;
    if (r.z < -108.5 && r.z > -127.0) {
      for (let i = 0; i < world.livePendulums.length; i += 1) {
        const p = world.livePendulums[i];
        if (r.z > p.pz + 0.3 && r.z - p.pz < 2.2) {
          if (Math.abs(p.bobX - r.x) < p.bobRadius + 0.75 && p.bobY < r.y + 1.55) {
            holdForPendulum = true;
            break;
          }
        }
      }
    }

    // Stuck recovery micro-wiggle
    if (Math.abs(r.z - this.lastZCheck) < 0.08 && r.grounded && !holdForPendulum) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 1.1) {
        this.targetX += this.wiggleDir * 2.2;
        if (this.stuckTimer > 1.8) {
          this.outInput.jumpPressed = true;
          this.jumpCooldown = 0.5;
          this.stuckTimer = 0;
          this.wiggleDir *= -1;
        }
      }
    } else {
      this.stuckTimer = 0;
      this.lastZCheck = r.z;
    }

    const dx = this.targetX - r.x;
    const dz = this.targetZ - r.z;
    const len = Math.hypot(dx, dz) || 1;
    const spdScale = holdForPendulum ? 0.12 : this.cfg.speedScale;

    this.outInput.moveX = (dx / len) * spdScale;
    this.outInput.moveZ = (dz / len) * spdScale;
    this.outInput.sprint = !holdForPendulum && (r.z > -107.0 || r.z < -128.0);

    if (this._shouldJump(world)) {
      this.outInput.jumpPressed = true;
      this.jumpCooldown = 0.42;
    }

    // Mean bot shoving logic (near edges, bridge, stones, sweepers)
    if (pushEnabled && r.state === 'normal' && r.pushCooldown <= 0 && this.botPushWait <= 0) {
      const fX = Math.sin(r.yaw);
      const fZ = Math.cos(r.yaw);
      const highChaosZone = r.z > -31.0 || (r.z < -70.0 && r.z > -128.0) || r.z < -133.0;
      const chance = this.cfg.shoveChancePerSec * (highChaosZone ? 1.55 : 0.75) * dt;

      if (Math.random() < chance) {
        for (let i = 0; i < allRacers.length; i += 1) {
          const other = allRacers[i];
          if (other === r || other.finished || other.state === 'tumble' || other.state === 'getup') continue;
          if (other.immunityTimer > 0 || other.respawnGhostTimer > 0) continue;
          if (Math.abs(other.y - r.y) > 1.1) continue;

          const tx = other.x - r.x;
          const tz = other.z - r.z;
          const dist = Math.hypot(tx, tz);
          if (dist < 0.2 || dist > P.PUSH_RANGE - 0.15) continue;

          const dot = (tx * fX + tz * fZ) / dist;
          if (dot >= P.PUSH_CONE_COS) {
            this.botPushWait = this.cfg.shoveCooldown + Math.random() * 1.4;
            onBotRequestPush?.(r, tx / dist, tz / dist);
            break;
          }
        }
      }
    }

    return this.outInput;
  }
}
