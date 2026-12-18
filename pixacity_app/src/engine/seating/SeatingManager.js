import * as THREE from 'three';
import { PODIUM_CONFIG, SEATS, SEAT_MAP } from '../../config/hangoutSpaceConfig.js';

const INTERACT_RADIUS = 1.65;

export class SeatingManager {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.allowPodiumShare = options.allowPodiumShare !== false;
    this.seats = SEATS;
    this.seatMap = SEAT_MAP;
    /** @type {Record<string, string>} seatId -> peerId */
    this.occupancy = {};
    this.nearestAvailable = null;
    this.nearPodium = false;
    this._updateResult = { nearestSeat: null, nearPodium: false };

    // Subtle glowing highlight ring for nearest unoccupied seat
    const ringGeo = new THREE.RingGeometry(0.24, 0.34, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd500,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.highlightRing = new THREE.Mesh(ringGeo, ringMat);
    this.highlightRing.visible = false;
    this.scene.add(this.highlightRing);

    // Subtle podium interaction ring
    const podGeo = new THREE.RingGeometry(0.52, 0.64, 32);
    podGeo.rotateX(-Math.PI / 2);
    const podMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.podiumRing = new THREE.Mesh(podGeo, podMat);
    this.podiumRing.position.set(
      PODIUM_CONFIG.pos[0],
      PODIUM_CONFIG.pos[1] + 0.02,
      PODIUM_CONFIG.pos[2]
    );
    this.podiumRing.visible = false;
    this.scene.add(this.podiumRing);
  }

  setOccupancyMap(nextOccupancy) {
    this.occupancy = { ...(nextOccupancy || {}) };
  }

  isSeatOccupied(seatId, ignorePeerId = null) {
    const occupant = this.occupancy[seatId];
    return Boolean(occupant && occupant !== ignorePeerId);
  }

  getSeat(seatId) {
    return this.seatMap[seatId] || null;
  }

  canApproachSeat(playerPos, seat, collisionSystem) {
    const dx = playerPos.x - seat.seatPos[0];
    const dz = playerPos.z - seat.seatPos[2];
    const dist = Math.hypot(dx, dz);
    if (dist > INTERACT_RADIUS || dist < 0.05) return false;

    const nx = dx / dist;
    const nz = dz / dist;
    const fx = Math.sin(seat.facingYaw);
    const fz = Math.cos(seat.facingYaw);
    const dot = nx * fx + nz * fz;

    if (seat.approachSide === 'front' && dot <= 0.05) {
      return false;
    }
    if (seat.approachSide === 'back_or_side' && dot >= 0.35) {
      return false;
    }

    if (
      collisionSystem &&
      !collisionSystem.hasLineOfSight(
        playerPos.x,
        playerPos.z,
        seat.seatPos[0],
        seat.seatPos[2],
        seat.ignoreColliderIds
      )
    ) {
      return false;
    }

    return true;
  }

  findNearestAvailable(playerPos, localPeerId, collisionSystem) {
    let bestSeat = null;
    let bestDistSq = INTERACT_RADIUS * INTERACT_RADIUS;

    for (let i = 0; i < this.seats.length; i += 1) {
      const seat = this.seats[i];
      if (this.isSeatOccupied(seat.id, localPeerId)) continue;

      const dx = playerPos.x - seat.seatPos[0];
      const dz = playerPos.z - seat.seatPos[2];
      const distSq = dx * dx + dz * dz;
      if (distSq >= bestDistSq || distSq < 0.0025) continue;

      const dist = Math.sqrt(distSq);
      const fx = Math.sin(seat.facingYaw);
      const fz = Math.cos(seat.facingYaw);
      const dot = (dx * fx + dz * fz) / dist;

      if (seat.approachSide === 'front' && dot <= 0.05) continue;
      if (seat.approachSide === 'back_or_side' && dot >= 0.35) continue;

      if (
        collisionSystem &&
        !collisionSystem.hasLineOfSight(
          playerPos.x,
          playerPos.z,
          seat.seatPos[0],
          seat.seatPos[2],
          seat.ignoreColliderIds
        )
      ) {
        continue;
      }

      bestDistSq = distSq;
      bestSeat = seat;
    }

    this.nearestAvailable = bestSeat;
    return bestSeat;
  }

  isNearPodium(playerPos) {
    if (playerPos.y < 0.1) return false;
    const dx = playerPos.x - PODIUM_CONFIG.pos[0];
    const dz = playerPos.z - PODIUM_CONFIG.pos[2];
    const r = PODIUM_CONFIG.interactRadius;
    return dx * dx + dz * dz <= r * r;
  }

  update(elapsed, playerPos, localPeerId, isSeated, collisionSystem) {
    if (isSeated) {
      this.nearestAvailable = null;
      this.nearPodium = false;
      this.highlightRing.visible = false;
      this.podiumRing.visible = false;
      this._updateResult.nearestSeat = null;
      this._updateResult.nearPodium = false;
      return this._updateResult;
    }

    const nearPodium = this.allowPodiumShare && this.isNearPodium(playerPos);
    this.nearPodium = nearPodium;
    this.podiumRing.visible = nearPodium;
    if (nearPodium) {
      const pulse = 1.0 + Math.sin(elapsed * 4.0) * 0.06;
      this.podiumRing.scale.set(pulse, 1, pulse);
    }

    const candidate = this.findNearestAvailable(playerPos, localPeerId, collisionSystem);
    if (candidate) {
      this.highlightRing.visible = true;
      const ringY = (candidate.surfaceY ?? 0.42) + 0.025;
      this.highlightRing.position.set(candidate.seatPos[0], ringY, candidate.seatPos[2]);
      const pulse = 1.0 + Math.sin(elapsed * 4.5) * 0.08;
      this.highlightRing.scale.set(pulse, 1, pulse);
      this.highlightRing.material.color.setHex(
        candidate.isPresentationSeat ? 0x0ea5e9 : 0xffd500
      );
    } else {
      this.highlightRing.visible = false;
    }

    this._updateResult.nearestSeat = candidate;
    this._updateResult.nearPodium = nearPodium;
    return this._updateResult;
  }

  setRingVisible(visible) {
    this.highlightRing.visible = Boolean(visible);
  }

  dispose() {
    this.scene.remove(this.highlightRing, this.podiumRing);
    this.highlightRing.geometry.dispose();
    this.highlightRing.material.dispose();
    this.podiumRing.geometry.dispose();
    this.podiumRing.material.dispose();
  }
}
