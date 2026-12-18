import {
  OBSTACLE_PHYSICS,
  STATIC_BOX_COLLIDERS,
  STATIC_BOX_SURFACES,
  STATIC_CIRCLE_COLLIDERS,
  STATIC_CIRCLE_SURFACES,
  STATIC_RAMP_SURFACES,
} from './obstacleConfig.js';

const P = OBSTACLE_PHYSICS;
const FOOT_SAMPLE_R = P.PLAYER_RADIUS * 0.56;
const FOOT_OFFSETS = [
  [0, 0],
  [FOOT_SAMPLE_R, 0],
  [-FOOT_SAMPLE_R, 0],
  [0, FOOT_SAMPLE_R],
  [0, -FOOT_SAMPLE_R],
];

function sampleSinglePointHeight(x, z, maxY, liveStones, liveSliders) {
  let bestY = null;
  let stoneId = -1;

  const consider = (h, sId = -1) => {
    if (h !== null && h <= maxY && (bestY === null || h > bestY)) {
      bestY = h;
      stoneId = sId;
    }
  };

  for (let i = 0; i < STATIC_BOX_SURFACES.length; i += 1) {
    const b = STATIC_BOX_SURFACES[i];
    if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) {
      consider(b.y, -1);
    }
  }

  for (let i = 0; i < STATIC_CIRCLE_SURFACES.length; i += 1) {
    const c = STATIC_CIRCLE_SURFACES[i];
    const dx = x - c.x;
    const dz = z - c.z;
    if (dx * dx + dz * dz <= c.r * c.r) {
      consider(c.y, -1);
    }
  }

  for (let i = 0; i < STATIC_RAMP_SURFACES.length; i += 1) {
    const r = STATIC_RAMP_SURFACES[i];
    const dx = r.bx - r.ax;
    const dz = r.bz - r.az;
    const len = Math.hypot(dx, dz);
    const ux = dx / len;
    const uz = dz / len;
    const px = x - r.ax;
    const pz = z - r.az;
    const along = px * ux + pz * uz;
    if (along >= -0.08 && along <= len + 0.08) {
      const perp = Math.abs(-px * uz + pz * ux);
      if (perp <= r.halfW) {
        const t = Math.max(0, Math.min(1, along / len));
        consider(r.yA + t * (r.yB - r.yA), -1);
      }
    }
  }

  if (liveStones) {
    for (let i = 0; i < liveStones.length; i += 1) {
      const s = liveStones[i];
      if (s.dropped) continue;
      const dx = x - s.x;
      const dz = z - s.z;
      if (dx * dx + dz * dz <= s.r * s.r) {
        consider(s.y, s.id);
      }
    }
  }

  if (liveSliders) {
    for (let i = 0; i < liveSliders.length; i += 1) {
      const sl = liveSliders[i];
      if (
        x >= sl.x - sl.halfW &&
        x <= sl.x + sl.halfW &&
        z >= sl.z - sl.halfD &&
        z <= sl.z + sl.halfD
      ) {
        consider(sl.y + sl.height + 0.08, -1);
      }
    }
  }

  return { y: bestY, stoneId };
}

/**
 * Queries 5-point character footprint against static decks, ramps, hurdles,
 * podiums, and active stepping stones. Prevents snapping up from below decks.
 */
export function sampleWalkableFloor(x, z, refY, stepAllow, liveStones, liveSliders, out) {
  const maxY = refY + stepAllow;
  let bestY = null;
  let bestStoneId = -1;

  for (let i = 0; i < FOOT_OFFSETS.length; i += 1) {
    const ox = FOOT_OFFSETS[i][0];
    const oz = FOOT_OFFSETS[i][1];
    const res = sampleSinglePointHeight(x + ox, z + oz, maxY, liveStones, liveSliders);
    if (res.y !== null && (bestY === null || res.y > bestY)) {
      bestY = res.y;
      bestStoneId = res.stoneId;
    }
  }

  out.y = bestY;
  out.stoneId = bestStoneId;
  return out;
}

function resolveStaticColliders(racer, gateClosed, callbacks) {
  const r = P.PLAYER_RADIUS;
  const r2 = r * r;
  const pTop = racer.y + P.PLAYER_HEIGHT;
  const restitution = racer.state === 'tumble' ? 0.42 : 0.0;

  for (let i = 0; i < STATIC_BOX_COLLIDERS.length; i += 1) {
    const b = STATIC_BOX_COLLIDERS[i];
    if (b.isGate && !gateClosed) continue;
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
    if (pTop <= c.yMin + 0.04 || racer.y >= c.yMax - 0.04) continue;

    const dx = racer.x - c.x;
    const dz = racer.z - c.z;
    const minD = c.r + r;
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
      const bounceSpd = Math.max(c.bounceSpeed || 6.6, Math.abs(vn) * 1.15);
      racer.vx = racer.vx - vn * nx + nx * bounceSpd;
      racer.vz = racer.vz - vn * nz + nz * bounceSpd;
      racer.vy = Math.max(racer.vy, 2.3);
      racer.grounded = false;
      racer.bounceSoundCooldown = 0.22;
      callbacks?.onBouncyHit?.(racer, c);
    } else if (vn < 0) {
      racer.vx -= (1 + restitution) * vn * nx;
      racer.vz -= (1 + restitution) * vn * nz;
    }
  }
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
        // Exact tangential bar velocity: d/dt (r*cos(a), -r*sin(a)) = (r*omega*uz, -r*omega*ux)
        const tanVx = proj * sw.omega * uz;
        const tanVz = -proj * sw.omega * ux;
        const hitVx = tanVx * 1.32 + nx * 4.2;
        const hitVz = tanVz * 1.32 + nz * 4.2;
        racer.applyKnockback(hitVx, 5.2, hitVz, 'sweeper');
        callbacks?.onHazardHit?.(racer, 'sweeper');
        return;
      }
    }
  }

  // 2. Sliding Candy Bumpers
  const sliders = world.liveSliders;
  for (let i = 0; i < sliders.length; i += 1) {
    const sl = sliders[i];
    if (pMaxY < sl.y + 0.04 || racer.y >= sl.y + sl.height - 0.04) continue;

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
    racer.x += nx * (push + 0.03);
    racer.z += nz * (push + 0.03);

    if (canTakeKnockback) {
      const hitVx = sl.vx * 1.35 + nx * 6.4;
      const hitVz = nz * 6.4;
      racer.applyKnockback(hitVx, 4.6, hitVz, 'slider');
      callbacks?.onHazardHit?.(racer, 'slider');
      return;
    }
  }

  // 3. Overhead Swinging Pendulums
  const pendulums = world.livePendulums;
  for (let i = 0; i < pendulums.length; i += 1) {
    const p = pendulums[i];
    // Closest Y along torso capsule [y + 0.35, y + 1.35]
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
      const hitVx = p.bobVx * 1.30 + nx * 5.2;
      const hitVz = nz * 5.2;
      const hitVy = Math.max(4.6, Math.abs(p.bobVy) + 3.4);
      racer.applyKnockback(hitVx, hitVy, hitVz, 'pendulum');
      callbacks?.onHazardHit?.(racer, 'pendulum');
      return;
    }
  }
}

const _floorScratch = { y: null, stoneId: -1 };

/**
 * Advances one fixed physics sub-step (dt = 1/120) for a simulated racer
 * (local player or host-simulated bot).
 */
export function stepRacerPhysics(racer, input, dt, world, gateClosed, callbacks) {
  racer.bounceSoundCooldown = Math.max(0, racer.bounceSoundCooldown - dt);
  racer.immunityTimer = Math.max(0, racer.immunityTimer - dt);
  racer.respawnGhostTimer = Math.max(0, racer.respawnGhostTimer - dt);
  racer.pushCooldown = Math.max(0, racer.pushCooldown - dt);

  // State timers (push, tumble, getup)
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
      // Safety guard if airborne long before void
      racer.tumbleGroundTimer = 0;
    }
  } else if (racer.state === 'getup') {
    racer.stateTimer += dt;
    if (racer.stateTimer >= P.GETUP_DUR) {
      racer.state = 'normal';
      racer.stateTimer = 0;
    }
  }

  // Inherit vertical bob when standing on a stepping stone
  if (racer.grounded && racer.standingStoneId >= 0) {
    const st = world.liveStones[racer.standingStoneId];
    if (st && !st.dropped) {
      racer.y += st.y - st.prevY;
    } else {
      racer.grounded = false;
      racer.standingStoneId = -1;
    }
  }

  // Coyote time & jump buffering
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

  // Horizontal acceleration / deceleration
  if (racer.state === 'normal' || racer.state === 'pushing') {
    const wishMag = Math.min(1, Math.hypot(input.moveX, input.moveZ));
    const maxSpeed = input.sprint ? P.SPRINT_SPEED : P.WALK_SPEED;
    const targetVx = wishMag > 0.01 ? (input.moveX / Math.max(1e-4, Math.hypot(input.moveX, input.moveZ))) * wishMag * maxSpeed : 0;
    const targetVz = wishMag > 0.01 ? (input.moveZ / Math.max(1e-4, Math.hypot(input.moveX, input.moveZ))) * wishMag * maxSpeed : 0;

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

    // Execute buffered / coyote jump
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

  // Integrate horizontal position & resolve static walls/obstacles
  racer.x += racer.vx * dt;
  racer.z += racer.vz * dt;
  resolveStaticColliders(racer, gateClosed, callbacks);

  // Gravity & swept vertical surface landing
  const prevY = racer.y;
  const grav = racer.vy > 0 ? P.GRAVITY_RISE : P.GRAVITY_FALL;
  if (!racer.grounded) {
    racer.vy = Math.max(-28.0, racer.vy - grav * dt);
  }
  const nextY = racer.grounded ? prevY : prevY + racer.vy * dt;

  const stepAllow = racer.grounded ? P.STEP_UP_MAX : 0.14;
  sampleWalkableFloor(
    racer.x,
    racer.z,
    Math.max(prevY, nextY),
    stepAllow,
    world.liveStones,
    world.liveSliders,
    _floorScratch
  );

  const surfY = _floorScratch.y;
  if (surfY !== null) {
    if (!racer.grounded) {
      // Swept downward landing check — never snaps upward through deck undersides
      if (racer.vy <= 0.05 && prevY >= surfY - 0.14 && nextY <= surfY + 0.02) {
        const impactVy = -racer.vy;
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
      // Already grounded: smooth ramp stick & step-up
      const diff = prevY - surfY;
      if (diff >= -P.STEP_UP_MAX && diff <= P.RAMP_STICK_MAX) {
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

  // Trigger crumbling stepping stone if standing on one
  if (racer.grounded && racer.standingStoneId >= 0) {
    callbacks?.onStoneStepped?.(racer, racer.standingStoneId);
  }

  // Resolve dynamic course hazards (Sweepers, Sliders, Pendulums)
  resolveDynamicHazards(racer, world, callbacks);

  // Compute current ground clearance for animation
  if (racer.grounded) {
    racer.groundY = racer.y;
    racer.jumpHeight = 0;
  } else {
    sampleWalkableFloor(racer.x, racer.z, racer.y, 0.02, world.liveStones, world.liveSliders, _floorScratch);
    racer.groundY = _floorScratch.y !== null ? _floorScratch.y : racer.y - 1.5;
    racer.jumpHeight = Math.max(0.08, racer.y - racer.groundY);
  }
}

/**
 * Pairwise soft-solid body separation so players jostle without overlapping inside each other.
 */
export function resolveRacerBodyCollisions(racers) {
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
      const overlap = (minD - d) * 0.48;

      a.x -= nx * overlap;
      a.z -= nz * overlap;
      b.x += nx * overlap;
      b.z += nz * overlap;

      // Gentle momentum transfer on bump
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
}
