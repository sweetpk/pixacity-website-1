import {
  COLLISION_BOXES,
  ELEVATED_ZONES,
  GLASS_DIVIDER_WALLS,
  PLAYER_RADIUS,
  ROOM_BOUNDS,
} from '../../config/hangoutSpaceConfig.js';

function segmentIntersectsBox2D(ax, az, bx, bz, box) {
  let tMin = 0;
  let tMax = 1;
  const dx = bx - ax;
  const dz = bz - az;

  const axes = [
    [ax, dx, box.minX, box.maxX],
    [az, dz, box.minZ, box.maxZ],
  ];

  for (const [p, d, minB, maxB] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (p < minB || p > maxB) return false;
    } else {
      let t1 = (minB - p) / d;
      let t2 = (maxB - p) / d;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return false;
    }
  }
  return true;
}

export class CollisionSystem {
  constructor() {
    this.colliders = [...GLASS_DIVIDER_WALLS, ...COLLISION_BOXES];
  }

  getFloorHeight(x, z) {
    let floorY = 0;
    for (const zone of ELEVATED_ZONES) {
      if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ) {
        if (zone.floorY > floorY) floorY = zone.floorY;
      }
    }
    return floorY;
  }

  hasLineOfSight(ax, az, bx, bz, ignoreIds = []) {
    const ignore = new Set(ignoreIds || []);
    for (const box of this.colliders) {
      if (ignore.has(box.id)) continue;
      if (segmentIntersectsBox2D(ax, az, bx, bz, box)) {
        return false;
      }
    }
    return true;
  }

  resolveMovement(pos, radius = PLAYER_RADIUS) {
    // 1. Clamp inside outer loft + balcony walls
    if (pos.x < ROOM_BOUNDS.minX) pos.x = ROOM_BOUNDS.minX;
    if (pos.x > ROOM_BOUNDS.maxX) pos.x = ROOM_BOUNDS.maxX;
    if (pos.z < ROOM_BOUNDS.minZ) pos.z = ROOM_BOUNDS.minZ;
    if (pos.z > ROOM_BOUNDS.maxZ) pos.z = ROOM_BOUNDS.maxZ;

    // 2. Circle vs 2D AABB push-out (2 passes prevents corner snagging)
    for (let pass = 0; pass < 2; pass += 1) {
      for (const box of this.colliders) {
        if (pos.y > (box.maxY ?? 2.0) + 0.05) continue;

        const closestX = Math.max(box.minX, Math.min(pos.x, box.maxX));
        const closestZ = Math.max(box.minZ, Math.min(pos.z, box.maxZ));

        const dx = pos.x - closestX;
        const dz = pos.z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq >= radius * radius) continue;

        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          pos.x += (dx / dist) * overlap;
          pos.z += (dz / dist) * overlap;
        } else {
          // Center is inside the box; push out along shortest axis
          const leftPen = Math.abs(pos.x - box.minX);
          const rightPen = Math.abs(box.maxX - pos.x);
          const frontPen = Math.abs(pos.z - box.minZ);
          const backPen = Math.abs(box.maxZ - pos.z);
          const minPen = Math.min(leftPen, rightPen, frontPen, backPen);

          if (minPen === leftPen) pos.x = box.minX - radius;
          else if (minPen === rightPen) pos.x = box.maxX + radius;
          else if (minPen === frontPen) pos.z = box.minZ - radius;
          else pos.z = box.maxZ + radius;
        }
      }
    }

    // Re-clamp outer perimeter after push-out
    pos.x = Math.max(ROOM_BOUNDS.minX, Math.min(ROOM_BOUNDS.maxX, pos.x));
    pos.z = Math.max(ROOM_BOUNDS.minZ, Math.min(ROOM_BOUNDS.maxZ, pos.z));
    return pos;
  }

  clampCameraPosition(camPos) {
    camPos.x = Math.max(-9.75, Math.min(9.75, camPos.x));
    camPos.z = Math.max(-7.3, Math.min(7.25, camPos.z));
    camPos.y = Math.max(0.45, Math.min(4.75, camPos.y));
    return camPos;
  }
}
