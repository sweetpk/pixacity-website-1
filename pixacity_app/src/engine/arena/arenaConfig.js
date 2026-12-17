/**
 * Arena Shooter Configuration — Courtyard Chowk Map, Colliders, Spawns,
 * Health/Supply Pickups (no armor), Bot Waypoints, and 3-Weapon Stats.
 */

export const ARENA_PLAYER_RADIUS = 0.32;
export const ARENA_BOUNDS = {
  minX: -17.52,
  maxX: 17.52,
  minZ: -17.52,
  maxZ: 17.52,
};

const SQRT1_2 = Math.SQRT1_2;

export function getArenaSurfaceHeight(x, z, currentY = 0) {
  let best = 0.0;
  const stepLimit = currentY + 0.58;
  const consider = (h) => {
    if (h <= stepLimit && h > best) best = h;
  };

  // Central Chowk Octagonal Plinth (Y = 0.65)
  if (Math.max(Math.abs(x), Math.abs(z), (Math.abs(x) + Math.abs(z)) * SQRT1_2) <= 4.52) {
    consider(0.65);
  }
  // Chowk 4 Cardinal Ramps (apothem 4.42 -> 6.47, width +-1.25)
  if (Math.abs(x) <= 1.28) {
    if (z <= -4.38 && z >= -6.52) consider(0.65 * Math.max(0, Math.min(1, (-z - 6.47) / -2.05)));
    if (z >= 4.38 && z <= 6.52) consider(0.65 * Math.max(0, Math.min(1, (z - 6.47) / -2.05)));
  }
  if (Math.abs(z) <= 1.28) {
    if (x >= 4.38 && x <= 6.52) consider(0.65 * Math.max(0, Math.min(1, (x - 6.47) / -2.05)));
    if (x <= -4.38 && x >= -6.52) consider(0.65 * Math.max(0, Math.min(1, (-x - 6.47) / -2.05)));
  }

  // NW Blue Chhat Terrace (Y = 3.00)
  if (x <= -9.80 && x >= -18.0 && z <= -9.80 && z >= -18.0) {
    consider(3.00);
  }
  // NW Blue Chhat West & North Ramps
  if (x >= -17.78 && x <= -15.32 && z <= -2.60 && z >= -9.90) {
    consider(3.00 * Math.max(0, Math.min(1, (-z - 2.60) / 7.25)));
  }
  if (z >= -17.78 && z <= -15.32 && x <= -2.60 && x >= -9.90) {
    consider(3.00 * Math.max(0, Math.min(1, (-x - 2.60) / 7.25)));
  }

  // SE Pink Chhat Terrace (Y = 3.00)
  if (x >= 9.80 && x <= 18.0 && z >= 9.80 && z <= 18.0) {
    consider(3.00);
  }
  // SE Pink Chhat East & South Ramps
  if (x >= 15.32 && x <= 17.78 && z >= 2.60 && z <= 9.90) {
    consider(3.00 * Math.max(0, Math.min(1, (z - 2.60) / 7.25)));
  }
  if (z >= 15.32 && z <= 17.78 && x >= 2.60 && x <= 9.90) {
    consider(3.00 * Math.max(0, Math.min(1, (x - 2.60) / 7.25)));
  }

  // SW Mid-Level Plinth (Y = 1.40)
  if (x <= -12.58 && x >= -18.0 && z >= 12.58 && z <= 18.0) {
    consider(1.40);
  }
  if (x >= -17.68 && x <= -15.32 && z >= 9.40 && z <= 12.68) {
    consider(1.40 * Math.max(0, Math.min(1, (z - 9.40) / 3.25)));
  }
  if (z >= 15.32 && z <= 17.68 && x <= -9.40 && x >= -12.68) {
    consider(1.40 * Math.max(0, Math.min(1, (-x - 9.40) / 3.25)));
  }

  // NE Mid-Level Plinth (Y = 1.40)
  if (x >= 12.58 && x <= 18.0 && z <= -12.58 && z >= -18.0) {
    consider(1.40);
  }
  if (x >= 15.32 && x <= 17.68 && z <= -9.40 && z >= -12.68) {
    consider(1.40 * Math.max(0, Math.min(1, (-z - 9.40) / 3.25)));
  }
  if (z >= -17.68 && z <= -15.32 && x >= 9.40 && x <= 12.68) {
    consider(1.40 * Math.max(0, Math.min(1, (x - 9.40) / 3.25)));
  }

  return best;
}

export const ARENA_BOX_COLLIDERS = [
  { x0: -17.80, x1: -15.15, z0: 5.00, z1: 8.60, yMin: 0.0, yMax: 3.1 },
  { x0: -14.45, x1: -13.85, z0: 6.08, z1: 8.12, yMin: 0.0, yMax: 0.6 },
  { x0: 15.10, x1: 17.75, z0: -10.05, z1: -6.15, yMin: 0.0, yMax: 3.0 },
  { x0: 6.15, x1: 10.05, z0: -17.75, z1: -15.10, yMin: 0.0, yMax: 3.0 },
  { x0: -2.18, x1: 2.18, z0: -11.55, z1: -10.45, yMin: 0.0, yMax: 2.8 },
  { x0: -2.18, x1: 2.18, z0: 10.45, z1: 11.55, yMin: 0.0, yMax: 2.8 },
  { x0: -12.74, x1: -10.86, z0: 5.56, z1: 6.04, yMin: 0.0, yMax: 1.25 },
  { x0: -11.33, x1: -10.86, z0: 4.30, z1: 5.80, yMin: 0.0, yMax: 1.25 },
  { x0: 10.86, x1: 12.74, z0: -6.04, z1: -5.56, yMin: 0.0, yMax: 1.25 },
  { x0: 10.86, x1: 11.33, z0: -5.80, z1: -4.30, yMin: 0.0, yMax: 1.25 },
  { x0: -15.28, x1: -12.56, z0: 12.56, z1: 15.28, yMin: 0.0, yMax: 1.15 },
  { x0: 12.56, x1: 15.28, z0: -15.28, z1: -12.56, yMin: 0.0, yMax: 1.15 },
  { x0: -10.46, x1: -9.84, z0: -10.46, z1: -9.84, yMin: 0.0, yMax: 2.8 },
  { x0: -14.32, x1: -13.68, z0: -10.46, z1: -9.84, yMin: 0.0, yMax: 2.8 },
  { x0: -10.46, x1: -9.84, z0: -14.32, z1: -13.68, yMin: 0.0, yMax: 2.8 },
  { x0: 9.84, x1: 10.46, z0: 9.84, z1: 10.46, yMin: 0.0, yMax: 2.8 },
  { x0: 13.68, x1: 14.32, z0: 9.84, z1: 10.46, yMin: 0.0, yMax: 2.8 },
  { x0: 9.84, x1: 10.46, z0: 13.68, z1: 14.32, yMin: 0.0, yMax: 2.8 },
  { x0: -15.32, x1: -15.05, z0: -9.80, z1: -4.20, yMin: 0.0, yMax: 2.2 },
  { x0: -9.80, x1: -4.20, z0: -15.32, z1: -15.05, yMin: 0.0, yMax: 2.2 },
  { x0: 15.05, x1: 15.32, z0: 4.20, z1: 9.80, yMin: 0.0, yMax: 2.2 },
  { x0: 4.20, x1: 9.80, z0: 15.05, z1: 15.32, yMin: 0.0, yMax: 2.2 },
  { x0: -15.16, x1: -11.84, z0: -10.20, z1: -9.75, yMin: 2.8, yMax: 4.4 },
  { x0: -10.20, x1: -9.75, z0: -15.16, z1: -11.84, yMin: 2.8, yMax: 4.4 },
  { x0: -10.28, x1: -9.76, z0: -10.28, z1: -9.76, yMin: 2.8, yMax: 4.4 },
  { x0: -14.15, x1: -12.25, z0: -17.10, z1: -16.10, yMin: 2.8, yMax: 3.8 },
  { x0: 11.84, x1: 15.16, z0: 9.75, z1: 10.20, yMin: 2.8, yMax: 4.4 },
  { x0: 9.75, x1: 10.20, z0: 11.84, z1: 15.16, yMin: 2.8, yMax: 4.4 },
  { x0: 9.76, x1: 10.28, z0: 9.76, z1: 10.28, yMin: 2.8, yMax: 4.4 },
  { x0: 12.25, x1: 14.15, z0: 16.10, z1: 17.10, yMin: 2.8, yMax: 3.8 },
  { x0: -15.05, x1: -12.55, z0: 12.55, z1: 13.00, yMin: 1.2, yMax: 2.6 },
  { x0: -13.00, x1: -12.55, z0: 12.55, z1: 15.05, yMin: 1.2, yMax: 2.6 },
  { x0: 12.55, x1: 15.05, z0: -13.00, z1: -12.55, yMin: 1.2, yMax: 2.6 },
  { x0: 12.55, x1: 13.00, z0: -15.05, z1: -12.55, yMin: 1.2, yMax: 2.6 },
  { x0: 6.32, x1: 6.48, z0: -13.78, z1: -13.62, yMin: 0.0, yMax: 4.7 },
  { x0: 9.72, x1: 9.88, z0: -13.78, z1: -13.62, yMin: 0.0, yMax: 4.7 },
  { x0: 13.62, x1: 13.78, z0: -9.88, z1: -9.72, yMin: 0.0, yMax: 4.7 },
  { x0: 13.62, x1: 13.78, z0: -6.48, z1: -6.32, yMin: 0.0, yMax: 4.7 },
  { x0: -9.88, x1: -9.72, z0: 13.62, z1: 13.78, yMin: 0.0, yMax: 4.7 },
  { x0: -6.48, x1: -6.32, z0: 13.62, z1: 13.78, yMin: 0.0, yMax: 4.7 },
];

export const ARENA_OBB_COLLIDERS = [
  { cx: -10.8, cz: 0.8, hx: 0.68, hz: 1.32, yaw: (18 * Math.PI) / 180, yMin: 0.0, yMax: 2.0 },
  { cx: 10.8, cz: -0.8, hx: 0.68, hz: 1.25, yaw: (-18 * Math.PI) / 180, yMin: 0.0, yMax: 2.0 },
  { cx: -9.4, cz: -6.2, hx: 1.25, hz: 0.72, yaw: (25 * Math.PI) / 180, yMin: 0.0, yMax: 2.0 },
  { cx: 9.4, cz: 6.2, hx: 1.25, hz: 0.72, yaw: (205 * Math.PI) / 180, yMin: 0.0, yMax: 2.0 },
  { cx: 5.8, cz: -11.4, hx: 1.25, hz: 0.72, yaw: (-32 * Math.PI) / 180, yMin: 0.0, yMax: 2.0 },
  { cx: -5.8, cz: 11.4, hx: 1.25, hz: 0.72, yaw: (148 * Math.PI) / 180, yMin: 0.0, yMax: 2.0 },
  { cx: 3.02, cz: -3.02, hx: 1.42, hz: 0.24, yaw: (-45 * Math.PI) / 180, yMin: 0.5, yMax: 1.9 },
  { cx: -3.02, cz: -3.02, hx: 1.42, hz: 0.24, yaw: (45 * Math.PI) / 180, yMin: 0.5, yMax: 1.9 },
  { cx: -3.02, cz: 3.02, hx: 1.42, hz: 0.24, yaw: (-45 * Math.PI) / 180, yMin: 0.5, yMax: 1.9 },
  { cx: 3.02, cz: 3.02, hx: 1.42, hz: 0.24, yaw: (45 * Math.PI) / 180, yMin: 0.5, yMax: 1.9 },
].map((o) => ({ ...o, cos: Math.cos(o.yaw), sin: Math.sin(o.yaw) }));

export const ARENA_CIRCLE_COLLIDERS = [
  { x: -6.9, z: -6.9, r: 1.50, yMin: 0.0, yMax: 1.8 },
  { x: 6.9, z: -6.9, r: 1.50, yMin: 0.0, yMax: 1.8 },
  { x: 6.9, z: 6.9, r: 1.50, yMin: 0.0, yMax: 1.8 },
  { x: -6.9, z: 6.9, r: 1.50, yMin: 0.0, yMax: 1.8 },
  { x: -6.2, z: -13.8, r: 0.90, yMin: 0.0, yMax: 3.0 },
  { x: 6.2, z: 13.8, r: 0.90, yMin: 0.0, yMax: 3.0 },
  { x: -13.6, z: -5.6, r: 0.86, yMin: 0.0, yMax: 3.0 },
  { x: 13.6, z: 5.6, r: 0.86, yMin: 0.0, yMax: 3.0 },
  { x: -14.20, z: 5.75, r: 0.24, yMin: 0.0, yMax: 0.6 },
  { x: -15.6, z: -15.6, r: 1.25, yMin: 2.8, yMax: 5.4 },
  { x: 15.6, z: 15.6, r: 1.25, yMin: 2.8, yMax: 5.4 },
  { x: -11.4, z: -10.6, r: 0.34, yMin: 2.8, yMax: 4.0 },
  { x: -10.6, z: -15.6, r: 0.36, yMin: 2.8, yMax: 4.0 },
  { x: 11.4, z: 10.6, r: 0.34, yMin: 2.8, yMax: 4.0 },
  { x: 10.6, z: 15.6, r: 0.36, yMin: 2.8, yMax: 4.0 },
];

for (let i = 0; i < 8; i++) {
  const ang = (2 * Math.PI * i) / 8 + Math.PI / 8;
  ARENA_CIRCLE_COLLIDERS.push({
    x: Math.cos(ang) * 3.55,
    z: -Math.sin(ang) * 3.55,
    r: 0.28,
    yMin: 0.5,
    yMax: 4.8,
  });
}

export function resolveArenaCollisions(pos, playerY, radius = ARENA_PLAYER_RADIUS, height = 1.55) {
  pos.x = Math.max(ARENA_BOUNDS.minX, Math.min(ARENA_BOUNDS.maxX, pos.x));
  pos.z = Math.max(ARENA_BOUNDS.minZ, Math.min(ARENA_BOUNDS.maxZ, pos.z));

  const playerTop = playerY + height;

  for (let i = 0; i < ARENA_BOX_COLLIDERS.length; i++) {
    const b = ARENA_BOX_COLLIDERS[i];
    if (playerTop <= b.yMin || playerY >= b.yMax) continue;
    const cx = Math.max(b.x0, Math.min(b.x1, pos.x));
    const cz = Math.max(b.z0, Math.min(b.z1, pos.z));
    const dx = pos.x - cx;
    const dz = pos.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < radius * radius) {
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const push = radius - d;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      } else {
        const dl = Math.abs(pos.x - b.x0);
        const dr = Math.abs(b.x1 - pos.x);
        const dt = Math.abs(pos.z - b.z0);
        const db = Math.abs(b.z1 - pos.z);
        const m = Math.min(dl, dr, dt, db);
        if (m === dl) pos.x = b.x0 - radius;
        else if (m === dr) pos.x = b.x1 + radius;
        else if (m === dt) pos.z = b.z0 - radius;
        else pos.z = b.z1 + radius;
      }
    }
  }

  for (let i = 0; i < ARENA_OBB_COLLIDERS.length; i++) {
    const o = ARENA_OBB_COLLIDERS[i];
    if (playerTop <= o.yMin || playerY >= o.yMax) continue;
    const { cos, sin } = o;
    const rx = pos.x - o.cx;
    const rz = pos.z - o.cz;
    const lx = rx * cos - rz * sin;
    const lz = rx * sin + rz * cos;
    const cx = Math.max(-o.hx, Math.min(o.hx, lx));
    const cz = Math.max(-o.hz, Math.min(o.hz, lz));
    const dx = lx - cx;
    const dz = lz - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < radius * radius) {
      let pushLx = 0;
      let pushLz = 0;
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const push = radius - d;
        pushLx = (dx / d) * push;
        pushLz = (dz / d) * push;
      } else {
        const dl = Math.abs(lx + o.hx);
        const dr = Math.abs(o.hx - lx);
        const dt = Math.abs(lz + o.hz);
        const db = Math.abs(o.hz - lz);
        const m = Math.min(dl, dr, dt, db);
        if (m === dl) pushLx = -(dl + radius);
        else if (m === dr) pushLx = dr + radius;
        else if (m === dt) pushLz = -(dt + radius);
        else pushLz = db + radius;
      }
      pos.x += pushLx * cos + pushLz * sin;
      pos.z += -pushLx * sin + pushLz * cos;
    }
  }

  for (let i = 0; i < ARENA_CIRCLE_COLLIDERS.length; i++) {
    const c = ARENA_CIRCLE_COLLIDERS[i];
    if (playerTop <= c.yMin || playerY >= c.yMax) continue;
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    const minD = c.r + radius;
    const d2 = dx * dx + dz * dz;
    if (d2 < minD * minD && d2 > 1e-6) {
      const d = Math.sqrt(d2);
      const push = minD - d;
      pos.x += (dx / d) * push;
      pos.z += (dz / d) * push;
    }
  }
}

// 10 Arena Spawn Pads (Three.js coordinates; yaw = 0 faces -Z)
export const ARENA_SPAWN_POINTS = [
  { x: -12.4, y: 3.0, z: -12.4, yaw: -Math.PI * 0.75 }, // NW Blue Chhat
  { x: 12.4, y: 3.0, z: 12.4, yaw: Math.PI * 0.25 },    // SE Pink Chhat
  { x: -14.2, y: 1.4, z: 14.2, yaw: -Math.PI * 0.25 },  // SW Plinth
  { x: 14.2, y: 1.4, z: -14.2, yaw: Math.PI * 0.75 },   // NE Plinth
  { x: -13.4, y: 0.0, z: -13.4, yaw: -Math.PI * 0.75 }, // NW Underpass
  { x: 13.4, y: 0.0, z: 13.4, yaw: Math.PI * 0.25 },    // SE Underpass
  { x: -3.6, y: 0.0, z: -14.8, yaw: Math.PI },          // North Gate
  { x: 3.6, y: 0.0, z: 14.8, yaw: 0.0 },                // South Gate
  { x: 14.8, y: 0.0, z: 3.6, yaw: Math.PI * 0.5 },      // East Pocket
  { x: -14.8, y: 0.0, z: -3.6, yaw: -Math.PI * 0.5 },   // West Pocket
];

// Health & Supply Pickups (NO ARMOR)
export const ARENA_PICKUP_PADS = [
  { id: 'hp_chowk', kind: 'health', x: 0.0, y: 0.65, z: 0.0, respawnSec: 15 },
  { id: 'hp_chai', kind: 'health', x: -13.2, y: 0.0, z: 7.2, respawnSec: 16 },
  { id: 'hp_spice', kind: 'health', x: 13.2, y: 0.0, z: -7.2, respawnSec: 16 },
  { id: 'hp_nw_roof', kind: 'health', x: -13.8, y: 3.0, z: -13.8, respawnSec: 18 },
  { id: 'hp_se_roof', kind: 'health', x: 13.8, y: 3.0, z: 13.8, respawnSec: 18 },
  { id: 'sup_sw', kind: 'supply', x: -14.5, y: 1.4, z: 14.5, respawnSec: 18 },
  { id: 'sup_ne', kind: 'supply', x: 14.5, y: 1.4, z: -14.5, respawnSec: 18 },
  { id: 'sup_auto', kind: 'supply', x: -8.6, y: 0.0, z: 0.6, respawnSec: 18 },
  { id: 'sup_thela', kind: 'supply', x: 8.6, y: 0.0, z: -0.6, respawnSec: 18 },
];

// Connected Multi-Level Bot Navigation Waypoints
const RAW_WAYPOINTS = [
  [0, 0.65, 0],     // 0: Central Chowk
  [0, 0.0, -7.2],   // 1: North Chowk Ramp Bottom
  [0, 0.0, 7.2],    // 2: South Chowk Ramp Bottom
  [7.2, 0.0, 0],    // 3: East Chowk Ramp Bottom
  [-7.2, 0.0, 0],   // 4: West Chowk Ramp Bottom
  [-4.2, 0.0, -14.5], // 5: North Avenue W
  [4.2, 0.0, -14.5],  // 6: North Avenue E
  [-4.2, 0.0, 14.5],  // 7: South Avenue W
  [4.2, 0.0, 14.5],   // 8: South Avenue E
  [-13.5, 0.0, -4.5], // 9: West Avenue N
  [-13.5, 0.0, 4.5],  // 10: West Avenue S
  [13.5, 0.0, -4.5],  // 11: East Avenue N
  [13.5, 0.0, 4.5],   // 12: East Avenue S
  [-16.5, 0.0, -2.0], // 13: NW West Ramp Bottom
  [-16.5, 3.0, -10.5],// 14: NW Roof W
  [-12.4, 3.0, -12.4],// 15: NW Roof Center
  [-10.5, 3.0, -16.5],// 16: NW Roof N
  [-2.0, 0.0, -16.5], // 17: NW North Ramp Bottom
  [16.5, 0.0, 2.0],   // 18: SE East Ramp Bottom
  [16.5, 3.0, 10.5],  // 19: SE Roof E
  [12.4, 3.0, 12.4],  // 20: SE Roof Center
  [10.5, 3.0, 16.5],  // 21: SE Roof S
  [2.0, 0.0, 16.5],   // 22: SE South Ramp Bottom
  [-16.5, 0.0, 8.8],  // 23: SW Plinth W Ramp
  [-14.5, 1.4, 14.5], // 24: SW Plinth Top
  [-8.8, 0.0, 16.5],  // 25: SW Plinth S Ramp
  [16.5, 0.0, -8.8],  // 26: NE Plinth E Ramp
  [14.5, 1.4, -14.5], // 27: NE Plinth Top
  [8.8, 0.0, -16.5],  // 28: NE Plinth N Ramp
  [-13.0, 0.0, -13.0],// 29: NW Underpass
  [13.0, 0.0, 13.0],  // 30: SE Underpass
];

const WAYPOINT_EDGES = [
  [0, 1], [0, 2], [0, 3], [0, 4],
  [1, 5], [1, 6], [1, 3], [1, 4],
  [2, 7], [2, 8], [2, 3], [2, 4],
  [3, 11], [3, 12],
  [4, 9], [4, 10],
  [5, 6], [5, 17], [5, 29],
  [6, 28], [6, 11],
  [7, 8], [7, 25], [7, 10],
  [8, 22], [8, 30],
  [9, 13], [9, 29], [9, 10],
  [10, 23],
  [11, 26], [11, 12],
  [12, 18], [12, 30],
  [13, 14], [14, 15], [15, 16], [16, 17],
  [18, 19], [19, 20], [20, 21], [21, 22],
  [23, 24], [24, 25],
  [26, 27], [27, 28],
  [29, 9], [29, 5],
  [30, 12], [30, 8],
];

export const ARENA_WAYPOINTS = RAW_WAYPOINTS.map(([x, y, z], id) => ({
  id,
  x,
  y,
  z,
  links: [],
}));

for (const [a, b] of WAYPOINT_EDGES) {
  ARENA_WAYPOINTS[a].links.push(b);
  ARENA_WAYPOINTS[b].links.push(a);
}

// 3 Weapons Only: Knife, Rifle, Grenade
export const WEAPON_STATS = {
  knife: {
    id: 'knife',
    label: 'KNIFE',
    slot: 1,
    damage: 75,
    headMult: 1.85,
    fireRate: 0.34,
    auto: false,
    range: 2.9,
    pellets: 1,
    spread: 0.0,
    adsSpread: 0.0,
    magSize: Infinity,
    reserveMax: Infinity,
    reloadTime: 0,
    recoilPitch: 0.015,
    recoilYaw: 0.01,
    impulse: 6.2,
    hitKnockback: 3.8,
    dismemberChance: 0.95,
    tracerColor: 0x38bdf8,
  },
  rifle: {
    id: 'rifle',
    label: 'RIFLE',
    slot: 2,
    damage: 24,
    headMult: 2.0,
    fireRate: 0.095,
    auto: true,
    range: 75,
    pellets: 1,
    spread: 0.016,
    adsSpread: 0.004,
    magSize: 30,
    reserveMax: 150,
    reloadTime: 1.25,
    recoilPitch: 0.022,
    recoilYaw: 0.008,
    impulse: 5.4,
    hitKnockback: 1.8,
    dismemberChance: 0.45,
    tracerColor: 0xffd54f,
  },
  grenade: {
    id: 'grenade',
    label: 'FRAG',
    slot: 3,
    damage: 135,
    headMult: 1.0,
    fireRate: 0.78,
    auto: false,
    range: 28,
    pellets: 1,
    spread: 0.0,
    adsSpread: 0.0,
    magSize: 4,
    reserveMax: 4,
    reloadTime: 0,
    recoilPitch: 0.03,
    recoilYaw: 0.01,
    impulse: 12.5,
    hitKnockback: 8.0,
    dismemberChance: 1.0,
    tracerColor: 0xff5a28,
  },
};

export const ARENA_PALETTES = [
  { hex: '#24d8ff', color: 0x24d8ff },
  { hex: '#ef4444', color: 0xef4444 },
  { hex: '#3b82f6', color: 0x3b82f6 },
  { hex: '#84cc16', color: 0x84cc16 },
  { hex: '#fb923c', color: 0xfb923c },
  { hex: '#c084fc', color: 0xc084fc },
  { hex: '#f472b6', color: 0xf472b6 },
  { hex: '#facc15', color: 0xfacc15 },
];

export const BOT_PRESETS = [
  {
    name: 'ARJUN',
    avatar: {
      modelId: 'boy',
      colors: { hair: '#231b17', overshirt: '#ef4444', undershirt: '#ffffff', pants: '#1e293b', shoes: '#111827' },
    },
  },
  {
    name: 'MEERA',
    avatar: {
      modelId: 'girl',
      colors: { hair: '#1e1612', overshirt: '#3b82f6', undershirt: '#f8fafc', pants: '#0f172a', shoes: '#27272a' },
    },
  },
  {
    name: 'KABIR',
    avatar: {
      modelId: 'boy',
      colors: { hair: '#31231b', overshirt: '#84cc16', undershirt: '#ffffff', pants: '#334155', shoes: '#0f172a' },
    },
  },
  {
    name: 'ANANYA',
    avatar: {
      modelId: 'girl',
      colors: { hair: '#2a1d17', overshirt: '#fb923c', undershirt: '#fefce8', pants: '#1e293b', shoes: '#18181b' },
    },
  },
];
