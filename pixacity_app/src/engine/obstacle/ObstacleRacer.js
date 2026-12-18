import * as THREE from 'three';
import { createAvatarInstance } from '../avatars/AvatarFactory.js';
import {
  computeCourseProgress,
  OBSTACLE_CHECKPOINTS,
  OBSTACLE_PHYSICS,
} from './obstacleConfig.js';
import { ObstacleAvatarAnimator } from './ObstacleAvatarAnimator.js';

const P = OBSTACLE_PHYSICS;
const _starGeo = new THREE.OctahedronGeometry(0.075, 0);
const _starMat = new THREE.MeshBasicMaterial({ color: 0xffd500 });
const _tmpEmissive = new THREE.Color();

function shortestAngleLerp(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Represents one racer (local human, remote human, or AI bot) in Obstacle Rush.
 */
export class ObstacleRacer {
  constructor(options) {
    this.id = options.id;
    this.name = options.name || 'Racer';
    this.isPlayer = Boolean(options.isPlayer);
    this.isRemote = Boolean(options.isRemote);
    this.isHuman = options.isHuman !== false;
    this.isHost = Boolean(options.isHost);
    this.hex = options.hex || '#0ea5e9';
    this.avatarConfig = options.avatarConfig;
    this.scene = options.scene;
    this.slotIndex = Number(options.slotIndex) || 0;

    // Physics state
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.prevX = 0;
    this.prevY = 0;
    this.prevZ = 0;
    this.renderX = 0;
    this.renderY = 0;
    this.renderZ = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = Math.PI;
    this.grounded = true;
    this.groundY = 0;
    this.jumpHeight = 0;
    this.standingStoneId = -1;

    // Platforming & shove timers
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.bounceSoundCooldown = 0;
    this.state = 'normal'; // 'normal' | 'pushing' | 'tumble' | 'getup'
    this.stateTimer = 0;
    this.tumbleGroundTimer = 0;
    this.pushCooldown = 0;
    this.pushHitConsumed = false;
    this.pushDirX = 0;
    this.pushDirZ = -1;
    this.immunityTimer = 0;
    this.respawnGhostTimer = 0;

    // Race progression & stats
    this.checkpointIdx = 0;
    this.bestZ = 0;
    this.progress = 0;
    this.finished = false;
    this.finishTime = null;
    this.finishOrder = 999;
    this.podiumRank = 0; // 1 | 2 | 3 | 0
    this.shovesLanded = 0;
    this.falls = 0;
    this.celebrating = false;

    // Remote interpolation targets
    this.netX = 0;
    this.netY = 0;
    this.netZ = 0;
    this.netVx = 0;
    this.netVy = 0;
    this.netVz = 0;
    this.netYaw = Math.PI;
    this.netState = 'normal';
    this.netStateProgress = 0;
    this.netGrounded = true;
    this.netHasTarget = false;

    this.avatarInst = null;
    this.animator = null;
    this.dizzyGroup = null;
    this._dizzyPhase = Math.random() * Math.PI * 2;
    this._motion = {
      state: 'normal',
      stateProgress: 0,
      isMoving: false,
      isRunning: false,
      grounded: true,
      jumpHeight: 0,
      velocityY: 0,
      celebrating: false,
    };
    this._cpResult = { newCheckpoint: -1, justFinished: false };
  }

  async init(quality = 'high') {
    this.avatarInst = await createAvatarInstance(this.avatarConfig, {
      mergeSkinnedMeshes: true,
      castShadow: quality !== 'low',
      receiveShadow: false,
      showNametag: true,
      name: this.name,
      isHost: this.isHost,
    });
    if (this.avatarInst.nametag?.sprite) {
      this.avatarInst.nametag.sprite.visible = !this.isPlayer;
    }
    this.animator = new ObstacleAvatarAnimator(this.avatarInst);

    // Lightweight orbiting dizzy stars shown during knockdown tumble
    this.dizzyGroup = new THREE.Group();
    this.dizzyGroup.position.set(0, 1.88, 0);
    this.dizzyGroup.visible = false;
    for (let i = 0; i < 3; i += 1) {
      const a = (Math.PI * 2 * i) / 3;
      const star = new THREE.Mesh(_starGeo, _starMat);
      star.position.set(Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34);
      this.dizzyGroup.add(star);
    }
    this.avatarInst.root.add(this.dizzyGroup);
    this.scene.add(this.avatarInst.root);
    this.syncVisualPosition(0);
  }

  spawnAtSlot(slot) {
    this.x = slot.x;
    this.y = slot.y;
    this.z = slot.z;
    this.prevX = slot.x;
    this.prevY = slot.y;
    this.prevZ = slot.z;
    this.renderX = slot.x;
    this.renderY = slot.y;
    this.renderZ = slot.z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = slot.yaw ?? Math.PI;
    this.grounded = true;
    this.groundY = slot.y;
    this.jumpHeight = 0;
    this.standingStoneId = -1;
    this.state = 'normal';
    this.stateTimer = 0;
    this.tumbleGroundTimer = 0;
    this.pushCooldown = 0;
    this.pushHitConsumed = false;
    this.immunityTimer = 0;
    this.respawnGhostTimer = 0;
    this.checkpointIdx = 0;
    this.bestZ = slot.z;
    this.progress = 0;
    this.finished = false;
    this.finishTime = null;
    this.finishOrder = 999;
    this.podiumRank = 0;
    this.shovesLanded = 0;
    this.falls = 0;
    this.celebrating = false;

    this.netX = slot.x;
    this.netY = slot.y;
    this.netZ = slot.z;
    this.netVx = 0;
    this.netVy = 0;
    this.netVz = 0;
    this.netYaw = this.yaw;
    this.netState = 'normal';
    this.netHasTarget = false;
    this.syncVisualPosition(0);
  }

  respawnAtCheckpoint() {
    const cp = OBSTACLE_CHECKPOINTS[this.checkpointIdx] || OBSTACLE_CHECKPOINTS[0];
    // Spread across the checkpoint width based on slotIndex so racers don't overlap on respawn
    const spread = ((this.slotIndex % 5) - 2) * 1.15;
    this.x = Math.max(-cp.halfW + 0.6, Math.min(cp.halfW - 0.6, spread));
    this.y = cp.y + 0.35;
    this.z = cp.respawnZ + (this.slotIndex >= 6 ? 1.0 : 0.0);
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.renderX = this.x;
    this.renderY = this.y;
    this.renderZ = this.z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = Math.PI;
    this.grounded = false;
    this.standingStoneId = -1;
    this.state = 'normal';
    this.stateTimer = 0;
    this.tumbleGroundTimer = 0;
    this.immunityTimer = P.KNOCKBACK_IMMUNITY_DUR;
    this.respawnGhostTimer = P.RESPAWN_GHOST_DUR;
    this.falls += 1;
  }

  startPush(dirX, dirZ) {
    if (this.state !== 'normal' || this.pushCooldown > 0 || this.finished) return false;
    const len = Math.hypot(dirX, dirZ) || 1;
    this.pushDirX = dirX / len;
    this.pushDirZ = dirZ / len;
    this.yaw = Math.atan2(this.pushDirX, this.pushDirZ);
    this.state = 'pushing';
    this.stateTimer = 0;
    this.pushCooldown = P.PUSH_COOLDOWN;
    this.pushHitConsumed = false;
    // Brief forward shove burst
    if (this.grounded) {
      this.vx += this.pushDirX * P.PUSH_LUNGE_SPEED;
      this.vz += this.pushDirZ * P.PUSH_LUNGE_SPEED;
    }
    return true;
  }

  applyKnockback(vx, vy, vz, _source = 'push') {
    this.vx = vx;
    this.vy = vy;
    this.vz = vz;
    this.grounded = false;
    this.standingStoneId = -1;
    this.state = 'tumble';
    this.stateTimer = 0;
    this.tumbleGroundTimer = 0;
    // Face opposite knockback direction so backward sprawl looks natural!
    const hLen = Math.hypot(vx, vz);
    if (hLen > 0.25) {
      this.yaw = Math.atan2(-vx, -vz);
    }
  }

  updateCheckpointsAndProgress(raceTime) {
    const res = this._cpResult;
    res.newCheckpoint = -1;
    res.justFinished = false;
    if (this.finished) {
      this.progress = 1;
      return res;
    }

    if (this.z < this.bestZ) {
      this.bestZ = this.z;
    }
    this.progress = computeCourseProgress(this.z, false);

    // Checkpoints 1..4
    for (let idx = this.checkpointIdx + 1; idx <= 4; idx += 1) {
      const cp = OBSTACLE_CHECKPOINTS[idx];
      if (this.z <= cp.triggerZ && Math.abs(this.y - cp.y) <= 1.8) {
        this.checkpointIdx = idx;
        res.newCheckpoint = idx;
      }
    }

    // Finish line check (FinishPlaza y = 3.40, z <= -153.2)
    if (this.z <= P.FINISH_Z && this.y >= 2.75) {
      this.finished = true;
      this.finishTime = raceTime;
      this.checkpointIdx = 5;
      this.progress = 1;
      this.celebrating = true;
      res.justFinished = true;
    }

    return res;
  }

  applyNetworkTarget(packet) {
    this.netX = packet.x;
    this.netY = packet.y;
    this.netZ = packet.z;
    this.netVx = packet.vx || 0;
    this.netVy = packet.vy || 0;
    this.netVz = packet.vz || 0;
    this.netYaw = packet.yaw ?? Math.PI;
    this.netState = packet.st || 'normal';
    this.netStateProgress = packet.sp || 0;
    this.netGrounded = packet.gr !== false;
    if (typeof packet.cp === 'number') this.checkpointIdx = Math.max(this.checkpointIdx, packet.cp);
    if (typeof packet.pr === 'number') this.progress = packet.pr;
    if (typeof packet.fn === 'boolean') this.finished = packet.fn;
    if (typeof packet.ft === 'number') this.finishTime = packet.ft;
    if (typeof packet.fo === 'number') this.finishOrder = packet.fo;
    if (typeof packet.sh === 'number') this.shovesLanded = packet.sh;
    if (typeof packet.fl === 'number') this.falls = packet.fl;
    if (typeof packet.im === 'number') this.immunityTimer = packet.im;
    if (typeof packet.gh === 'number') this.respawnGhostTimer = packet.gh;

    if (!this.netHasTarget) {
      this.netHasTarget = true;
      this.x = this.netX;
      this.y = this.netY;
      this.z = this.netZ;
      this.prevX = this.x;
      this.prevY = this.y;
      this.prevZ = this.z;
      this.renderX = this.x;
      this.renderY = this.y;
      this.renderZ = this.z;
      this.yaw = this.netYaw;
    }
  }

  capturePrevPose() {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
  }

  updateRenderPose(alpha = 1) {
    if (this.isRemote || alpha >= 1) {
      this.renderX = this.x;
      this.renderY = this.y;
      this.renderZ = this.z;
    } else {
      this.renderX = this.prevX + (this.x - this.prevX) * alpha;
      this.renderY = this.prevY + (this.y - this.prevY) * alpha;
      this.renderZ = this.prevZ + (this.z - this.prevZ) * alpha;
    }
  }

  updateRemote(dt) {
    if (!this.netHasTarget) return;
    this.immunityTimer = Math.max(0, this.immunityTimer - dt);
    this.respawnGhostTimer = Math.max(0, this.respawnGhostTimer - dt);

    const dist = Math.hypot(this.netX - this.x, this.netY - this.y, this.netZ - this.z);
    if (dist > 6.5) {
      // Snap on respawn / podium teleport
      this.x = this.netX;
      this.y = this.netY;
      this.z = this.netZ;
      this.yaw = this.netYaw;
    } else {
      const k = Math.min(1, dt * 16);
      this.x += (this.netX + this.netVx * 0.03 - this.x) * k;
      this.y += (this.netY + this.netVy * 0.02 - this.y) * k;
      this.z += (this.netZ + this.netVz * 0.03 - this.z) * k;
      this.yaw = shortestAngleLerp(this.yaw, this.netYaw, Math.min(1, dt * 18));
    }

    this.vx = this.netVx;
    this.vy = this.netVy;
    this.vz = this.netVz;
    this.state = this.netState;
    this.grounded = this.netGrounded;
    this.jumpHeight = this.grounded ? 0 : 0.35;
    this.celebrating = this.finished;

    if (this.state === 'pushing') {
      this.stateTimer = this.netStateProgress * P.PUSH_ANIM_DUR;
    } else if (this.state === 'getup') {
      this.stateTimer = this.netStateProgress * P.GETUP_DUR;
    } else {
      this.stateTimer += dt;
    }
  }

  getStateProgress() {
    if (this.state === 'pushing') return Math.min(1, this.stateTimer / P.PUSH_ANIM_DUR);
    if (this.state === 'getup') return Math.min(1, this.stateTimer / P.GETUP_DUR);
    return 0;
  }

  updateVisuals(dt, hideModel = false, skipAnim = false, skipFootIK = false, hideNametag = false) {
    if (!this.avatarInst) return;
    this.avatarInst.root.visible = !hideModel;
    this.syncVisualPosition(dt);
    if (this.avatarInst.nametag?.sprite) {
      this.avatarInst.nametag.sprite.visible =
        !hideModel && !hideNametag && (!this.isPlayer || this.podiumRank > 0);
    }
    if (hideModel || skipAnim) return;

    const horizSpeed = Math.hypot(this.vx, this.vz);
    this._motion.state = this.state;
    this._motion.stateProgress = this.getStateProgress();
    this._motion.isMoving = horizSpeed > 0.35 && this.state !== 'tumble' && this.state !== 'getup';
    this._motion.isRunning = horizSpeed > 4.25;
    this._motion.grounded = this.grounded;
    this._motion.jumpHeight = this.jumpHeight;
    this._motion.velocityY = this.vy;
    this._motion.celebrating = this.celebrating || this.podiumRank > 0;

    this.animator?.update(dt, this._motion, skipFootIK);

    // Subtle shimmer on merged palette material for respawn ghost or post-getup shove immunity
    const mat = this.avatarInst.paletteState?.paletteMat;
    if (mat && mat.emissive) {
      if (this.respawnGhostTimer > 0) {
        const pulse = 0.25 + 0.2 * Math.sin(performance.now() * 0.02);
        mat.emissive.setHex(0x48e5ff);
        mat.emissiveIntensity = pulse;
      } else if (this.immunityTimer > 0 && this.state !== 'tumble') {
        mat.emissive.setHex(0xffd500);
        mat.emissiveIntensity = 0.14;
      } else if (mat.emissiveIntensity !== 0) {
        _tmpEmissive.setHex(0x000000);
        mat.emissive.copy(_tmpEmissive);
        mat.emissiveIntensity = 0;
      }
    }

    // Orbit dizzy stars during tumble
    if (this.dizzyGroup) {
      const showDizzy = this.state === 'tumble';
      this.dizzyGroup.visible = showDizzy;
      if (showDizzy) {
        this._dizzyPhase += dt * 7.5;
        this.dizzyGroup.rotation.y = this._dizzyPhase;
        this.dizzyGroup.position.y = this.grounded ? 0.85 : 1.75;
      }
    }
  }

  syncVisualPosition(dt) {
    if (!this.avatarInst) return;
    this.avatarInst.root.position.set(this.renderX, this.renderY, this.renderZ);
    if (dt > 0 && !this.isRemote) {
      this.avatarInst.root.rotation.y = shortestAngleLerp(
        this.avatarInst.root.rotation.y,
        this.yaw,
        Math.min(1, dt * 18)
      );
    } else {
      this.avatarInst.root.rotation.y = this.yaw;
    }
  }

  dispose() {
    if (this.avatarInst) {
      this.scene.remove(this.avatarInst.root);
      this.avatarInst.dispose();
      this.avatarInst = null;
    }
    this.animator = null;
  }
}
