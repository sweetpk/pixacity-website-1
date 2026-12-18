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

  if (Math.abs(dx) < 1e-8) {
    if (ax < box.minX || ax > box.maxX) return false;
  } else {
    const invDx = 1 / dx;
    let t1 = (box.minX - ax) * invDx;
    let t2 = (box.maxX - ax) * invDx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  if (Math.abs(dz) < 1e-8) {
    if (az < box.minZ || az > box.maxZ) return false;
  } else {
    const invDz = 1 / dz;
    let t1 = (box.minZ - az) * invDz;
    let t2 = (box.maxZ - az) * invDz;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }
  return true;
}

export class CollisionSystem {
  constructor() {
    this.colliders = [...GLASS_DIVIDER_WALLS, ...COLLISION_BOXES];
    this.cameraBoxes = [
      ...GLASS_DIVIDER_WALLS.map((b) => ({
        minX: b.minX,
        maxX: b.maxX,
        minY: 0,
        maxY: b.maxY ?? 5.0,
        minZ: b.minZ,
        maxZ: b.maxZ,
      })),
      ...COLLISION_BOXES.map((b) => ({
        minX: b.minX,
        maxX: b.maxX,
        minY: 0,
        maxY: b.maxY ?? 2.0,
        minZ: b.minZ,
        maxZ: b.maxZ,
      })),
      ...ELEVATED_ZONES.map((z) => ({
        minX: z.minX,
        maxX: z.maxX,
        minY: 0,
        maxY: z.floorY,
        minZ: z.minZ,
        maxZ: z.maxZ,
      })),
    ];
    this.extraCameraBoxes = [];
  }

  setExtraCameraBoxes(boxes) {
    this.extraCameraBoxes = Array.isArray(boxes) ? boxes : [];
  }

  _raycastBoxes(boxes, ox, oy, oz, hasX, invX, hasY, invY, hasZ, invZ, bestT) {
    for (let i = 0; i < boxes.length; i += 1) {
      const b = boxes[i];
      let tMin = 0.05;
      let tMax = bestT;

      if (!hasX) {
        if (ox < b.minX || ox > b.maxX) continue;
      } else {
        let t1 = (b.minX - ox) * invX;
        let t2 = (b.maxX - ox) * invX;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      if (!hasY) {
        if (oy < b.minY || oy > b.maxY) continue;
      } else {
        let t1 = (b.minY - oy) * invY;
        let t2 = (b.maxY - oy) * invY;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      if (!hasZ) {
        if (oz < b.minZ || oz > b.maxZ) continue;
      } else {
        let t1 = (b.minZ - oz) * invZ;
        let t2 = (b.maxZ - oz) * invZ;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      if (tMin >= 0.05 && tMin < bestT) {
        bestT = tMin;
      }
    }
    return bestT;
  }

  raycastCamera(ox, oy, oz, dx, dy, dz, maxDist) {
    let bestT = maxDist;

    // 1. Outer room enclosure planes (walls, floor, ceiling)
    if (dx > 1e-6) bestT = Math.min(bestT, (9.75 - ox) / dx);
    else if (dx < -1e-6) bestT = Math.min(bestT, (-9.75 - ox) / dx);

    if (dz > 1e-6) bestT = Math.min(bestT, (7.25 - oz) / dz);
    else if (dz < -1e-6) bestT = Math.min(bestT, (-7.3 - oz) / dz);

    if (dy > 1e-6) bestT = Math.min(bestT, (4.72 - oy) / dy);
    else if (dy < -1e-6) bestT = Math.min(bestT, (0.35 - oy) / dy);

    if (bestT < 0.05) bestT = 0.05;

    const hasX = Math.abs(dx) >= 1e-8;
    const invX = hasX ? 1 / dx : 0;
    const hasY = Math.abs(dy) >= 1e-8;
    const invY = hasY ? 1 / dy : 0;
    const hasZ = Math.abs(dz) >= 1e-8;
    const invZ = hasZ ? 1 / dz : 0;

    bestT = this._raycastBoxes(this.cameraBoxes, ox, oy, oz, hasX, invX, hasY, invY, hasZ, invZ, bestT);
    if (this.extraCameraBoxes.length > 0) {
      bestT = this._raycastBoxes(this.extraCameraBoxes, ox, oy, oz, hasX, invX, hasY, invY, hasZ, invZ, bestT);
    }

    return bestT;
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

  hasLineOfSight(ax, az, bx, bz, ignoreIds = null) {
    const hasIgnore = ignoreIds && ignoreIds.length > 0;
    for (let i = 0; i < this.colliders.length; i += 1) {
      const box = this.colliders[i];
      if (hasIgnore && ignoreIds.includes(box.id)) continue;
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
