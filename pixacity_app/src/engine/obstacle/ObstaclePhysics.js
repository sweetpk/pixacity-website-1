import {
  OBSTACLE_PHYSICS,
  STATIC_BOX_COLLIDERS,
  STATIC_BOX_SURFACES,
  STATIC_CIRCLE_COLLIDERS,
  STATIC_CIRCLE_SURFACES,
  STATIC_RAMP_SURFACES,
} from './obstacleConfig.js';

const P = OBSTACLE_PHYSICS;
const FOOT_SAMPLE_R = P.PLAYER_RADIUS * 0.58;
const FOOT_OFFSETS = [
  [0, 0],
  [FOOT_SAMPLE_R, 0],
  [-FOOT_SAMPLE_R, 0],
  [0, FOOT_SAMPLE_R],
  [0, -FOOT_SAMPLE_R],
];

const _singleSampleScratch = { y: null, stoneId: -1 };

function sampleSinglePointHeight(x, z, maxY, liveStones) {
  let bestY = null;
  let stoneId = -1;

  for (let i = 0; i < STATIC_BOX_SURFACES.length; i += 1) {
    const b = STATIC_BOX_SURFACES[i];
    if (z < b.z0 || z > b.z1 || x < b.x0 || x > b.x1) continue;
    if (b.y <= maxY && (bestY === null || b.y > bestY)) {
      bestY = b.y;
      stoneId = -1;
    }
  }

  for (let i = 0; i < STATIC_CIRCLE_SURFACES.length; i += 1) {
    const c = STATIC_CIRCLE_SURFACES[i];
    const dz = z - c.z;
    if (dz > c.r || dz < -c.r) continue;
    const dx = x - c.x;
    if (dx * dx + dz * dz <= c.r * c.r && c.y <= maxY && (bestY === null || c.y > bestY)) {
      bestY = c.y;
      stoneId = -1;
    }
  }

  if (z <= -106.0) {
    for (let i = 0; i < STATIC_RAMP_SURFACES.length; i += 1) {
      const r = STATIC_RAMP_SURFACES[i];
      if (z < r.zMin - 0.30 || z > r.zMax + 0.30) continue;
      const px = x - r.ax;
      const pz = z - r.az;
      const along = px * r.ux + pz * r.uz;
      if (along >= -0.22 && along <= r.len + 0.22) {
        const perp = Math.abs(-px * r.uz + pz * r.ux);
        if (perp <= r.halfW + 0.08) {
          const t = Math.max(0, Math.min(1, along / r.len));
          const hy = r.yA + t * (r.yB - r.yA);
          if (hy <= maxY && (bestY === null || hy > bestY)) {
            bestY = hy;
            stoneId = -1;
          }
        }
      }
    }
  }

  if (liveStones && z <= -6.0 && z >= -31.0) {
    for (let i = 0; i < liveStones.length; i += 1) {
      const s = liveStones[i];
      if (s.dropped) continue;
      const dz = z - s.z;
      if (dz > s.r || dz < -s.r) continue;
      const dx = x - s.x;
      if (dx * dx + dz * dz <= s.r * s.r && s.y <= maxY && (bestY === null || s.y > bestY)) {
        bestY = s.y;
        stoneId = s.id;
      }
    }
  }

  _singleSampleScratch.y = bestY;
  _singleSampleScratch.stoneId = stoneId;
  return _singleSampleScratch;
}

/**
 * Queries 5-point character footprint against static decks, ramps, hurdles,
 * podiums, and active stepping stones. Prevents snapping up from below decks.
 */
export function sampleWalkableFloor(x, z, refY, stepAllow, liveStones, _unused, out) {
  const maxY = refY + stepAllow;
  let bestY = null;
  let bestStoneId = -1;

  for (let i = 0; i < FOOT_OFFSETS.length; i += 1) {
    const ox = FOOT_OFFSETS[i][0];
    const oz = FOOT_OFFSETS[i][1];
    const res = sampleSinglePointHeight(x + ox, z + oz, maxY, liveStones);
    if (res.y !== null && (bestY === null || res.y > bestY)) {
      bestY = res.y;
      bestStoneId = res.stoneId;
    }
  }

  out.y = bestY;
  out.stoneId = bestStoneId;
  return out;
}

/**
 * Solid slab side-wall collision so jumping short into a platform lip
 * bumps off the side/front face instead of clipping inside and falling through.
 */
function resolveDeckSideVolumes(racer, liveStones) {
  const r = P.PLAYER_RADIUS;
  const r2 = r * r;
  const pTop = racer.y + P.PLAYER_HEIGHT;
  const restitution = racer.state === 'tumble' ? 0.35 : 0.0;

  // 1. Box decks
  for (let i = 0; i < STATIC_BOX_SURFACES.length; i += 1) {
    const b = STATIC_BOX_SURFACES[i];
    if (!b.thickness || b.thickness <= 0) continue;
    if (racer.z < b.z0 - r || racer.z > b.z1 + r) continue;
    // Allow clean landing/stepping onto top surface without side push
    if (racer.y >= b.y - P.STEP_UP_MAX) continue;
    if (pTop <= b.y - b.thickness) continue;

    const cx = Math.max(b.x0, Math.min(b.x1, racer.x));
    const cz = Math.max(b.z0, Math.min(b.z1, racer.z));
    const dx = racer.x - cx;
    const dz = racer.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r2) continue;

    let nx = 0;
    let nz = 0;
    let push = 0;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      nx = dx / d;
      nz = dz / d;
      push = r - d;
    } else {
      const dl = Math.abs(racer.x - b.x0);
      const dr = Math.abs(b.x1 - racer.x);
      const dt = Math.abs(racer.z - b.z0);
      const db = Math.abs(b.z1 - racer.z);
      const m = Math.min(dl, dr, dt, db);
      if (m === dl) {
        nx = -1;
        push = dl + r;
      } else if (m === dr) {
        nx = 1;
        push = dr + r;
      } else if (m === dt) {
        nz = -1;
        push = dt + r;
      } else {
        nz = 1;
        push = db + r;
      }
    }

    racer.x += nx * push;
    racer.z += nz * push;
    const vn = racer.vx * nx + racer.vz * nz;
    if (vn < 0) {
      racer.vx -= (1 + restitution) * vn * nx;
      racer.vz -= (1 + restitution) * vn * nz;
    }
  }

  // 2. Circular decks
  for (let i = 0; i < STATIC_CIRCLE_SURFACES.length; i += 1) {
    const c = STATIC_CIRCLE_SURFACES[i];
    if (!c.thickness || c.thickness <= 0) continue;
    const dz = racer.z - c.z;
    const minD = c.r + r;
    if (dz > minD || dz < -minD) continue;
    if (racer.y >= c.y - P.STEP_UP_MAX) continue;
    if (pTop <= c.y - c.thickness) continue;

    const dx = racer.x - c.x;
    const d2 = dx * dx + dz * dz;
    if (d2 >= minD * minD) continue;

    const d = d2 > 1e-8 ? Math.sqrt(d2) : 0.001;
    const nx = d2 > 1e-8 ? dx / d : 0;
    const nz = d2 > 1e-8 ? dz / d : 1;
    racer.x += nx * (minD - d);
    racer.z += nz * (minD - d);
    const vn = racer.vx * nx + racer.vz * nz;
    if (vn < 0) {
      racer.vx -= (1 + restitution) * vn * nx;
      racer.vz -= (1 + restitution) * vn * nz;
    }
  }

  // 3. Active Stepping Stones side rims
  if (liveStones && racer.z <= -5.5 && racer.z >= -31.5) {
    for (let i = 0; i < liveStones.length; i += 1) {
      const s = liveStones[i];
      if (s.dropped) continue;
      const dz = racer.z - s.z;
      const minD = s.r + r;
      if (dz > minD || dz < -minD) continue;
      if (racer.y >= s.y - P.STEP_UP_MAX) continue;
      if (pTop <= s.y - 0.72) continue;

      const dx = racer.x - s.x;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minD * minD) continue;

      const d = d2 > 1e-8 ? Math.sqrt(d2) : 0.001;
      const nx = d2 > 1e-8 ? dx / d : 0;
      const nz = d2 > 1e-8 ? dz / d : 1;
      racer.x += nx * (minD - d);
      racer.z += nz * (minD - d);
      const vn = racer.vx * nx + racer.vz * nz;
      if (vn < 0) {
        racer.vx -= (1 + restitution) * vn * nx;
        racer.vz -= (1 + restitution) * vn * nz;
      }
    }
  }

  // 4. Ramps side walls
  if (racer.z <= -106.0) {
    for (let i = 0; i < STATIC_RAMP_SURFACES.length; i += 1) {
      const rm = STATIC_RAMP_SURFACES[i];
      if (!rm.thickness) continue;
      if (racer.z < rm.zMin - r - 0.2 || racer.z > rm.zMax + r + 0.2) continue;
      const px = racer.x - rm.ax;
      const pz = racer.z - rm.az;
      const along = px * rm.ux + pz * rm.uz;
      if (along < -r || along > rm.len + r) continue;

      const signedPerp = -px * rm.uz + pz * rm.ux;
      const absPerp = Math.abs(signedPerp);
      if (absPerp >= rm.halfW + r) continue;

      const t = Math.max(0, Math.min(1, along / rm.len));
      const topY = rm.yA + t * (rm.yB - rm.yA);
      if (racer.y >= topY - P.STEP_UP_MAX) continue;
      if (pTop <= topY - rm.thickness) continue;

      // Push out sideways or off near/far end
      const sgn = signedPerp >= 0 ? 1 : -1;
      const nx = -rm.uz * sgn;
      const nz = rm.ux * sgn;
      const push = rm.halfW + r - absPerp;
      racer.x += nx * push;
      racer.z += nz * push;
      const vn = racer.vx * nx + racer.vz * nz;
      if (vn < 0) {
        racer.vx -= (1 + restitution) * vn * nx;
        racer.vz -= (1 + restitution) * vn * nz;
      }
    }
  }
}

export function resolveStaticColliders(racer, gateClosed, worldOrStones, callbacks) {
  const r = P.PLAYER_RADIUS;
  const r2 = r * r;
  const pTop = racer.y + P.PLAYER_HEIGHT;
  const restitution = racer.state === 'tumble' ? 0.42 : 0.0;
  const liveStones = Array.isArray(worldOrStones) ? worldOrStones : worldOrStones?.liveStones;
  const world = Array.isArray(worldOrStones) ? null : worldOrStones;

  for (let i = 0; i < STATIC_BOX_COLLIDERS.length; i += 1) {
    const b = STATIC_BOX_COLLIDERS[i];
    if (b.isGate && !gateClosed) continue;
    if (racer.z < b.z0 - r || racer.z > b.z1 + r) continue;
    if (pTop <= b.yMin + 0.04 || racer.y >= b.yMax - 0.04) continue;

    const cx = Math.max(b.x0, Math.min(b.x1, racer.x));
    const cz = Math.max(b.z0, Math.min(b.z1, racer.z));
    const dx = racer.x - cx;
    const dz = racer.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r2) continue;

    let nx = 0;
    let nz = 0;
    let push = 0;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      nx = dx / d;
      nz = dz / d;
      push = r - d;
    } else {
      const dl = Math.abs(racer.x - b.x0);
      const dr = Math.abs(b.x1 - racer.x);
      const dt = Math.abs(racer.z - b.z0);
      const db = Math.abs(b.z1 - racer.z);
      const m = Math.min(dl, dr, dt, db);
      if (m === dl) {
        nx = -1;
        push = dl + r;
      } else if (m === dr) {
        nx = 1;
        push = dr + r;
      } else if (m === dt) {
        nz = -1;
        push = dt + r;
      } else {
        nz = 1;
        push = db + r;
      }
    }

    racer.x += nx * push;
    racer.z += nz * push;
    const vn = racer.vx * nx + racer.vz * nz;
    if (vn < 0) {
      racer.vx -= (1 + restitution) * vn * nx;
      racer.vz -= (1 + restitution) * vn * nz;
    }
  }

  for (let i = 0; i < STATIC_CIRCLE_COLLIDERS.length; i += 1) {
    const c = STATIC_CIRCLE_COLLIDERS[i];
    const dz = racer.z - c.z;
    const minD = c.r + r;
    if (dz > minD || dz < -minD) continue;
    if (pTop <= c.yMin + 0.04 || racer.y >= c.yMax - 0.04) continue;

    const dx = racer.x - c.x;
    const d2 = dx * dx + dz * dz;
    if (d2 >= minD * minD) continue;

    const d = d2 > 1e-8 ? Math.sqrt(d2) : 0.001;
    const nx = d2 > 1e-8 ? dx / d : 0;
    const nz = d2 > 1e-8 ? dz / d : 1;
    const push = minD - d;
    racer.x += nx * push;
    racer.z += nz * push;

    const vn = racer.vx * nx + racer.vz * nz;
    if (c.bouncy && vn < -0.9 && racer.bounceSoundCooldown <= 0) {
      const bounceSpd = Math.max(c.bounceSpeed || 6.4, Math.abs(vn) * 1.15);
      racer.vx = racer.vx - vn * nx + nx * bounceSpd;
      racer.vz = racer.vz - vn * nz + nz * bounceSpd;
      racer.vy = Math.max(racer.vy, 2.2);
      racer.grounded = false;
      racer.bounceSoundCooldown = 0.22;
      callbacks?.onBouncyHit?.(racer, c);
    } else if (vn < 0) {
      racer.vx -= (1 + restitution) * vn * nx;
      racer.vz -= (1 + restitution) * vn * nz;
    }
  }

  // Extra glossy pinball bumpers
  if (world?.liveExtraBumpers) {
    const bumpers = world.liveExtraBumpers;
    for (let i = 0; i < bumpers.length; i += 1) {
      const eb = bumpers[i];
      const dz = racer.z - eb.z;
      const minD = eb.r + r;
      if (dz > minD || dz < -minD) continue;
      if (pTop <= eb.yMin + 0.04 || racer.y >= eb.yMax - 0.04) continue;

      const dx = racer.x - eb.x;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minD * minD) continue;

      const d = d2 > 1e-8 ? Math.sqrt(d2) : 0.001;
      const nx = d2 > 1e-8 ? dx / d : 0;
      const nz = d2 > 1e-8 ? dz / d : 1;
      racer.x += nx * (minD - d);
      racer.z += nz * (minD - d);

      const vn = racer.vx * nx + racer.vz * nz;
      if (vn < -0.7 && racer.bounceSoundCooldown <= 0) {
        const bounceSpd = Math.max(eb.bounceSpeed || 7.4, Math.abs(vn) * 1.2);
        racer.vx = racer.vx - vn * nx + nx * bounceSpd;
        racer.vz = racer.vz - vn * nz + nz * bounceSpd;
        racer.vy = Math.max(racer.vy, 2.5);
        racer.grounded = false;
        racer.bounceSoundCooldown = 0.22;
        world.triggerBumperPop?.(eb.id);
        callbacks?.onBouncyHit?.(racer, eb);
      } else if (vn < 0) {
        racer.vx -= (1 + restitution) * vn * nx;
        racer.vz -= (1 + restitution) * vn * nz;
      }
    }
  }

  resolveDeckSideVolumes(racer, liveStones);
}

function resolveDynamicHazards(racer, world, callbacks) {
  const r = P.PLAYER_RADIUS;
  const pMinY = racer.y + 0.06;
  const pMaxY = racer.y + P.PLAYER_HEIGHT - 0.08;
  const canTakeKnockback =
    racer.immunityTimer <= 0 &&
    racer.respawnGhostTimer <= 0 &&
    racer.state !== 'tumble' &&
    racer.state !== 'getup';

  // 1. Counter-rotating Sweepers
  const sweepers = world.liveSweepers;
  for (let i = 0; i < sweepers.length; i += 1) {
    const sw = sweepers[i];
    if (racer.z < sw.z - sw.armLen - r - 0.2 || racer.z > sw.z + sw.armLen + r + 0.2) continue;
    if (pMaxY < sw.y - sw.barRadius || pMinY > sw.y + sw.barRadius) continue;

    for (let k = 0; k < sw.arms; k += 1) {
      const ang = sw.angle + (Math.PI * 2 * k) / sw.arms;
      const ux = Math.cos(ang);
      const uz = -Math.sin(ang);

      const relX = racer.x - sw.x;
      const relZ = racer.z - sw.z;
      const proj = Math.max(0.95, Math.min(sw.armLen, relX * ux + relZ * uz));
      const cx = sw.x + ux * proj;
      const cz = sw.z + uz * proj;

      const dx = racer.x - cx;
      const dz = racer.z - cz;
      const minD = r + sw.barRadius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minD * minD) continue;

      const d = d2 > 1e-8 ? Math.sqrt(d2) : 0.001;
      const nx = d2 > 1e-8 ? dx / d : uz;
      const nz = d2 > 1e-8 ? dz / d : -ux;
      racer.x += nx * (minD - d + 0.04);
      racer.z += nz * (minD - d + 0.04);

      if (canTakeKnockback) {
        const tanVx = proj * sw.omega * uz;
        const tanVz = -proj * sw.omega * ux;
        const rawVx = tanVx * 0.96 + nx * 4.5;
        const rawVz = tanVz * 0.96 + nz * 4.5;
        const mag = Math.hypot(rawVx, rawVz) || 1;
        const cap = Math.min(13.0, mag) / mag;
        racer.applyKnockback(rawVx * cap, 5.4, rawVz * cap, 'sweeper');
        callbacks?.onHazardHit?.(racer, 'sweeper');
        return;
      }
    }
  }

  // 2. Sliding Candy Bumpers
  const sliders = world.liveSliders;
  for (let i = 0; i < sliders.length; i += 1) {
    const sl = sliders[i];
    if (racer.z < sl.z - sl.halfD - r - 0.1 || racer.z > sl.z + sl.halfD + r + 0.1) continue;
    if (pMaxY < sl.y + 0.04 || racer.y >= sl.y + sl.height) continue;

    const x0 = sl.x - sl.halfW;
    const x1 = sl.x + sl.halfW;
    const z0 = sl.z - sl.halfD;
    const z1 = sl.z + sl.halfD;

    const cx = Math.max(x0, Math.min(x1, racer.x));
    const cz = Math.max(z0, Math.min(z1, racer.z));
    const dx = racer.x - cx;
    const dz = racer.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;

    let nx = 0;
    let nz = 0;
    let push = 0;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      nx = dx / d;
      nz = dz / d;
      push = r - d;
    } else {
      nx = sl.vx >= 0 ? 1 : -1;
      push = r + 0.2;
    }
    racer.x += nx * (push + 0.04);
    racer.z += nz * (push + 0.04);

    if (canTakeKnockback) {
      const hitVx = Math.max(-12.5, Math.min(12.5, sl.vx * 0.72 + nx * 5.2));
      const hitVz = nz * 5.8;
      racer.applyKnockback(hitVx, 4.9, hitVz, 'slider');
      callbacks?.onHazardHit?.(racer, 'slider');
      return;
    }
  }

  // 3. Spring-Loaded Side Wall Pushers
  const pistons = world.livePistons;
  if (pistons) {
    for (let i = 0; i < pistons.length; i += 1) {
      const wp = pistons[i];
      if (racer.z < wp.z - wp.halfD - r - 0.1 || racer.z > wp.z + wp.halfD + r + 0.1) continue;
      if (pMaxY < wp.yBase + 0.04 || racer.y >= wp.yBase + wp.height) continue;

      const x0 = wp.x - wp.halfW;
      const x1 = wp.x + wp.halfW;
      const z0 = wp.z - wp.halfD;
      const z1 = wp.z + wp.halfD;

      const cx = Math.max(x0, Math.min(x1, racer.x));
      const cz = Math.max(z0, Math.min(z1, racer.z));
      const dx = racer.x - cx;
      const dz = racer.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;

      let nx = 0;
      let nz = 0;
      let push = 0;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        nx = dx / d;
        nz = dz / d;
        push = r - d;
      } else {
        nx = -wp.side;
        push = r + 0.25;
      }
      racer.x += nx * (push + 0.05);
      racer.z += nz * (push + 0.05);

      if (canTakeKnockback) {
        const hitVx = Math.max(-12.5, Math.min(12.5, wp.vx * 0.85 + nx * 5.8));
        const hitVz = nz * 4.2;
        racer.applyKnockback(hitVx, 4.7, hitVz, 'piston');
        callbacks?.onHazardHit?.(racer, 'piston');
        return;
      }
    }
  }

  // 4. Overhead Swinging Pendulums
  const pendulums = world.livePendulums;
  for (let i = 0; i < pendulums.length; i += 1) {
    const p = pendulums[i];
    if (Math.abs(racer.z - p.bobZ) > p.bobRadius + r) continue;
    const segMinY = racer.y + 0.35;
    const segMaxY = racer.y + 1.35;
    const cy = Math.max(segMinY, Math.min(segMaxY, p.bobY));
    const dx = racer.x - p.bobX;
    const dy = cy - p.bobY;
    const dz = racer.z - p.bobZ;
    const minD = p.bobRadius + r * 0.92;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= minD * minD) continue;

    const xzLen = Math.hypot(dx, dz) || 0.001;
    const nx = dx / xzLen;
    const nz = dz / xzLen;
    racer.x += nx * 0.28;
    racer.z += nz * 0.28;

    if (canTakeKnockback) {
      const hitVx = Math.max(-12.5, Math.min(12.5, p.bobVx * 0.75 + nx * 4.8));
      const hitVz = nz * 5.0;
      const hitVy = Math.max(4.8, Math.min(7.2, Math.abs(p.bobVy) * 0.55 + 3.8));
      racer.applyKnockback(hitVx, hitVy, hitVz, 'pendulum');
      callbacks?.onHazardHit?.(racer, 'pendulum');
      return;
    }
  }

  // 5. Oncoming Rolling Candy Logs on Victory Ramp
  const logs = world.liveLogs;
  if (logs && racer.z <= -146.5 && racer.z >= -152.0) {
    for (let i = 0; i < logs.length; i += 1) {
      const rl = logs[i];
      if (!rl.active) continue;
      if (Math.abs(racer.x) > rl.halfW + r) continue;
      const cy = Math.max(racer.y + 0.45, Math.min(racer.y + 1.25, rl.y));
      const dy = cy - rl.y;
      const dz = racer.z - rl.z;
      const minD = rl.radius + r * 0.85;
      if (dy * dy + dz * dz >= minD * minD) continue;

      const sgnZ = dz >= 0 ? 1 : -1;
      racer.z = rl.z + sgnZ * (minD + 0.12);

      if (canTakeKnockback) {
        const sideNudge = racer.x !== 0 ? Math.sign(racer.x) * 2.2 : 0;
        const hitVz = Math.max(6.2, rl.vz * 1.45 + 4.8);
        racer.applyKnockback(sideNudge, 4.9, hitVz, 'log');
        callbacks?.onHazardHit?.(racer, 'log');
        return;
      }
    }
  }
}

const _floorScratch = { y: null, stoneId: -1 };

/**
 * Advances one fixed physics sub-step (dt = 1/120) for a simulated racer.
 */
export function stepRacerPhysics(racer, input, dt, world, gateClosed, callbacks) {
  racer.bounceSoundCooldown = Math.max(0, racer.bounceSoundCooldown - dt);
  racer.immunityTimer = Math.max(0, racer.immunityTimer - dt);
  racer.respawnGhostTimer = Math.max(0, racer.respawnGhostTimer - dt);
  racer.pushCooldown = Math.max(0, racer.pushCooldown - dt);

  if (racer.state === 'pushing') {
    racer.stateTimer += dt;
    if (racer.stateTimer >= P.PUSH_ANIM_DUR) {
      racer.state = 'normal';
      racer.stateTimer = 0;
    }
  } else if (racer.state === 'tumble') {
    racer.stateTimer += dt;
    if (racer.grounded) {
      racer.tumbleGroundTimer += dt;
      if (
        (racer.stateTimer >= P.TUMBLE_MIN_DUR && racer.tumbleGroundTimer >= P.TUMBLE_GROUND_SLIDE_DUR) ||
        racer.stateTimer >= P.TUMBLE_MAX_DUR
      ) {
        racer.state = 'getup';
        racer.stateTimer = 0;
        racer.tumbleGroundTimer = 0;
        racer.immunityTimer = P.KNOCKBACK_IMMUNITY_DUR;
        callbacks?.onGetupStart?.(racer);
      }
    } else if (racer.stateTimer >= P.TUMBLE_MAX_DUR + 1.2) {
      racer.tumbleGroundTimer = 0;
    }
  } else if (racer.state === 'getup') {
    racer.stateTimer += dt;
    if (racer.stateTimer >= P.GETUP_DUR) {
      racer.state = 'normal';
      racer.stateTimer = 0;
    }
  }

  // Inherit vertical motion from bobbing stepping stone
  if (racer.grounded && racer.standingStoneId >= 0) {
    const st = world.liveStones[racer.standingStoneId];
    if (st && !st.dropped) {
      racer.y += st.y - st.prevY;
    } else {
      racer.grounded = false;
      racer.standingStoneId = -1;
    }
  }

  if (racer.grounded && (racer.state === 'normal' || racer.state === 'pushing')) {
    racer.coyoteTimer = P.COYOTE_TIME;
  } else {
    racer.coyoteTimer = Math.max(0, racer.coyoteTimer - dt);
  }

  if (input.jumpPressed) {
    racer.jumpBufferTimer = P.JUMP_BUFFER_TIME;
  } else {
    racer.jumpBufferTimer = Math.max(0, racer.jumpBufferTimer - dt);
  }

  if (racer.state === 'normal' || racer.state === 'pushing') {
    const wishMag = Math.min(1, Math.hypot(input.moveX, input.moveZ));
    const maxSpeed = input.sprint ? P.SPRINT_SPEED : P.WALK_SPEED;
    const denom = Math.max(1e-4, Math.hypot(input.moveX, input.moveZ));
    const targetVx = wishMag > 0.01 ? (input.moveX / denom) * wishMag * maxSpeed : 0;
    const targetVz = wishMag > 0.01 ? (input.moveZ / denom) * wishMag * maxSpeed : 0;

    if (racer.grounded) {
      const rate = wishMag > 0.01 ? P.GROUND_ACCEL : P.GROUND_DECEL;
      const blend = Math.min(1, rate * dt);
      racer.vx += (targetVx - racer.vx) * blend;
      racer.vz += (targetVz - racer.vz) * blend;
    } else {
      const rate = wishMag > 0.01 ? P.AIR_ACCEL : P.AIR_DRAG;
      const blend = Math.min(1, rate * dt);
      racer.vx += (targetVx - racer.vx) * blend;
      racer.vz += (targetVz - racer.vz) * blend;
    }

    if (racer.jumpBufferTimer > 0 && racer.coyoteTimer > 0) {
      racer.vy = P.JUMP_VEL;
      racer.grounded = false;
      racer.coyoteTimer = 0;
      racer.jumpBufferTimer = 0;
      racer.standingStoneId = -1;
      callbacks?.onJump?.(racer);
    }
  } else if (racer.state === 'tumble') {
    const drag = racer.grounded ? 4.4 : 0.65;
    const factor = Math.max(0, 1 - drag * dt);
    racer.vx *= factor;
    racer.vz *= factor;
  } else if (racer.state === 'getup') {
    const factor = Math.max(0, 1 - 12.0 * dt);
    racer.vx *= factor;
    racer.vz *= factor;
  }

  // Integrate horizontal position & resolve solid walls + slab side volumes
  racer.x += racer.vx * dt;
  racer.z += racer.vz * dt;
  resolveStaticColliders(racer, gateClosed, world, callbacks);

  // Gravity & swept vertical floor landing
  const prevY = racer.y;
  const grav = racer.vy > 0 ? P.GRAVITY_RISE : P.GRAVITY_FALL;
  if (!racer.grounded) {
    racer.vy = Math.max(-28.0, racer.vy - grav * dt);
  }
  const nextY = racer.grounded ? prevY : prevY + racer.vy * dt;

  const stepAllow = racer.grounded ? P.STEP_UP_MAX + 0.06 : 0.30;
  sampleWalkableFloor(
    racer.x,
    racer.z,
    Math.max(prevY, nextY),
    stepAllow,
    world.liveStones,
    null,
    _floorScratch
  );

  const surfY = _floorScratch.y;
  if (surfY !== null) {
    if (!racer.grounded) {
      // Swept downward / ramp-edge landing — never snaps upward from under a deck
      if (
        (racer.vy <= 1.2 && prevY >= surfY - 0.30 && nextY <= surfY + 0.05) ||
        (racer.vy <= 0 && prevY >= surfY - 0.36 && nextY < surfY)
      ) {
        const impactVy = Math.max(0, -racer.vy);
        racer.y = surfY;
        racer.vy = 0;
        racer.grounded = true;
        racer.standingStoneId = _floorScratch.stoneId;
        if (impactVy > 2.8) {
          callbacks?.onLand?.(racer, impactVy);
        }
      } else {
        racer.y = nextY;
        racer.standingStoneId = -1;
      }
    } else {
      const diff = prevY - surfY;
      if (diff >= -0.36 && diff <= 0.44) {
        racer.y = surfY;
        racer.vy = 0;
        racer.standingStoneId = _floorScratch.stoneId;
      } else {
        racer.grounded = false;
        racer.y = nextY;
        racer.standingStoneId = -1;
      }
    }
  } else {
    racer.grounded = false;
    racer.y = nextY;
    racer.standingStoneId = -1;
  }

  if (racer.grounded && racer.standingStoneId >= 0) {
    callbacks?.onStoneStepped?.(racer, racer.standingStoneId);
  }

  resolveDynamicHazards(racer, world, callbacks);

  if (racer.grounded) {
    racer.groundY = racer.y;
    racer.jumpHeight = 0;
  } else {
    sampleWalkableFloor(racer.x, racer.z, racer.y, 0.02, world.liveStones, null, _floorScratch);
    racer.groundY = _floorScratch.y !== null ? _floorScratch.y : racer.y - 1.5;
    racer.jumpHeight = Math.max(0.08, racer.y - racer.groundY);
  }
}

/**
 * Pairwise soft-solid body separation so players jostle without overlapping inside each other.
 */
export function resolveRacerBodyCollisions(racers, world = null, gateClosed = false) {
  const minD = P.PLAYER_RADIUS * 1.9;
  const minD2 = minD * minD;
  for (let i = 0; i < racers.length; i += 1) {
    const a = racers[i];
    if (a.respawnGhostTimer > 0 || a.finished) continue;
    for (let j = i + 1; j < racers.length; j += 1) {
      const b = racers[j];
      if (b.respawnGhostTimer > 0 || b.finished) continue;
      if (Math.abs(a.y - b.y) > 1.35) continue;

      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minD2) continue;

      const d = d2 > 1e-6 ? Math.sqrt(d2) : 0.001;
      const nx = d2 > 1e-6 ? dx / d : 1;
      const nz = d2 > 1e-6 ? dz / d : 0;
      const overlap = (minD - d) * 0.45;

      a.x -= nx * overlap;
      a.z -= nz * overlap;
      b.x += nx * overlap;
      b.z += nz * overlap;

      const rvx = b.vx - a.vx;
      const rvz = b.vz - a.vz;
      const relVn = rvx * nx + rvz * nz;
      if (relVn < 0) {
        const jImp = relVn * 0.25;
        a.vx += nx * jImp;
        a.vz += nz * jImp;
        b.vx -= nx * jImp;
        b.vz -= nz * jImp;
      }
    }
  }

  // Keep separated racers outside solid walls & deck edges
  if (world) {
    for (let i = 0; i < racers.length; i += 1) {
      const r = racers[i];
      if (!r.finished) {
        resolveStaticColliders(r, gateClosed, world, null);
      }
    }
  }
}
