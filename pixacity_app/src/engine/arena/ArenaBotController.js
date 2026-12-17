import * as THREE from 'three';

const _eyeA = new THREE.Vector3();
const _eyeB = new THREE.Vector3();
const _losDir = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _toEnemy = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _targetAim = new THREE.Vector3();
const _eyePos = new THREE.Vector3();
const _botEyeOut = new THREE.Vector3();
const _botAimDir = new THREE.Vector3();
const _botTargetPt = new THREE.Vector3();
const _losHit = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };

const DIFF_CONFIG = {
  normal: {
    reactionTime: 0.72,
    aimSpeed: 7.2,
    spread: 0.145,
    fireCooldownMult: 2.35,
    dmgMult: 0.50,
    burstShots: 3,
    burstPause: 0.65,
  },
  hard: {
    reactionTime: 0.44,
    aimSpeed: 9.0,
    spread: 0.095,
    fireCooldownMult: 1.65,
    dmgMult: 0.72,
    burstShots: 4,
    burstPause: 0.38,
  },
  nightmare: {
    reactionTime: 0.24,
    aimSpeed: 11.5,
    spread: 0.055,
    fireCooldownMult: 1.25,
    dmgMult: 0.95,
    burstShots: 6,
    burstPause: 0.20,
  },
};

/**
 * Multi-level waypoint + LOS combat AI for Arena Shooter bots.
 * Uses only Rifle, Knife, and Frag Grenades; seeks Health & Supply pads (no armor).
 */
export class ArenaBotController {
  constructor(combatant, arena, difficulty = 'hard') {
    this.bot = combatant;
    this.arena = arena;
    this.cfg = DIFF_CONFIG[difficulty] || DIFF_CONFIG.hard;

    this.path = [];
    this.repathTimer = Math.random() * 0.6;
    this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    this.strafeTimer = 1.0 + Math.random() * 1.5;

    this.enemy = null;
    this.enemySeenTime = 0;
    this.losTimer = Math.random() * 0.15;
    this.hasLos = false;

    this.burstCount = 0;
    this.burstPauseTimer = 0;
    this.nadeCooldown = 8 + Math.random() * 8;

    this.lastCheckPos = combatant.pos.clone();
    this.stuckTimer = 0;
  }

  onSpawn() {
    this.path = [];
    this.enemy = null;
    this.hasLos = false;
    this.enemySeenTime = 0;
    this.burstCount = 0;
    this.burstPauseTimer = 0;
    this.nadeCooldown = 7 + Math.random() * 8;
    this.repathTimer = 0.1;
    this.stuckTimer = 0;
    this.lastCheckPos.copy(this.bot.pos);
  }

  _nearestWaypoint(pos) {
    let best = null;
    let bestD2 = Infinity;
    for (let i = 0; i < this.arena.waypoints.length; i += 1) {
      const wp = this.arena.waypoints[i];
      const dx = wp.pos.x - pos.x;
      const dy = (wp.pos.y - pos.y) * 2.2;
      const dz = wp.pos.z - pos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = wp;
      }
    }
    return best;
  }

  _findPath(startId, goalId) {
    if (startId === goalId) return [goalId];
    const queue = [startId];
    const prev = new Map([[startId, null]]);
    while (queue.length > 0) {
      const cur = queue.shift();
      if (cur === goalId) break;
      const links = this.arena.waypoints[cur].links;
      for (let i = 0; i < links.length; i += 1) {
        const nxt = links[i];
        if (!prev.has(nxt)) {
          prev.set(nxt, cur);
          queue.push(nxt);
        }
      }
    }
    if (!prev.has(goalId)) return [goalId];
    const path = [];
    let c = goalId;
    while (c !== null && c !== startId) {
      path.unshift(c);
      c = prev.get(c);
    }
    return path;
  }

  _chooseGoalWaypoint(allCombatants) {
    const pos = this.bot.pos;
    const pickups = this.arena.pickups;

    // 1. Seek Health if hurt or bleeding
    if (this.bot.hp < 60 || this.bot.bleedRate > 0) {
      let bestHp = null;
      let bestHpD2 = Infinity;
      for (let i = 0; i < pickups.length; i += 1) {
        const pk = pickups[i];
        if (!pk.active || pk.kind !== 'health') continue;
        const d2 = pk.position.distanceToSquared(pos);
        if (d2 < bestHpD2) {
          bestHpD2 = d2;
          bestHp = pk;
        }
      }
      if (bestHp) return this._nearestWaypoint(bestHp.position);
    }

    // 2. Seek Supply pad if low on Rifle ammo or Frags
    const rifleTotal = (this.bot.ammo.rifle?.mag || 0) + (this.bot.ammo.rifle?.reserve || 0);
    if ((rifleTotal < 35 || (this.bot.ammo.grenade?.mag || 0) === 0) && Math.random() < 0.75) {
      let bestSup = null;
      let bestSupD2 = Infinity;
      for (let i = 0; i < pickups.length; i += 1) {
        const pk = pickups[i];
        if (!pk.active || pk.kind !== 'supply') continue;
        const d2 = pk.position.distanceToSquared(pos);
        if (d2 < bestSupD2) {
          bestSupD2 = d2;
          bestSup = pk;
        }
      }
      if (bestSup) return this._nearestWaypoint(bestSup.position);
    }

    // 3. Hunt toward an alive opponent
    if (Math.random() < 0.78) {
      let nearest = null;
      let nearestD2 = Infinity;
      let randomPick = null;
      let seen = 0;
      for (let i = 0; i < allCombatants.length; i += 1) {
        const c = allCombatants[i];
        if (c === this.bot || !c.alive) continue;
        seen += 1;
        if (Math.random() * seen < 1) randomPick = c;
        const d2 = c.pos.distanceToSquared(pos);
        if (d2 < nearestD2) {
          nearestD2 = d2;
          nearest = c;
        }
      }
      const chosen = Math.random() < 0.7 ? nearest : randomPick;
      if (chosen) return this._nearestWaypoint(chosen.pos);
    }

    return this.arena.waypoints[Math.floor(Math.random() * this.arena.waypoints.length)];
  }

  _checkLosTo(target) {
    const eyeA = this.bot.getEyePos(_eyeA);
    _eyeB.set(
      target.pos.x,
      target.pos.y + 1.35 - (target.crouchAlpha || 0) * 0.45 - target.getStanceDrop(),
      target.pos.z
    );
    _losDir.subVectors(_eyeB, eyeA);
    const dist = _losDir.length();
    if (dist < 0.1) return true;
    _losDir.divideScalar(dist);
    const wallHit = this.arena.raycast(eyeA, _losDir, dist, _losHit);
    return !wallHit || wallHit.distance >= dist - 0.15;
  }

  update(dt, allCombatants) {
    const b = this.bot;
    if (!b.alive) return null;

    this.losTimer -= dt;
    if (this.losTimer <= 0) {
      this.losTimer = 0.10 + Math.random() * 0.05;
      let bestTarget = null;
      let bestDist = 38;
      for (let i = 0; i < allCombatants.length; i += 1) {
        const other = allCombatants[i];
        if (other === b || !other.alive || other.spawnProtectTimer > 0) continue;
        const d = b.pos.distanceTo(other.pos);
        if (d < bestDist && this._checkLosTo(other)) {
          bestDist = d;
          bestTarget = other;
        }
      }
      this.enemy = bestTarget;
      this.hasLos = Boolean(bestTarget);
    }

    if (this.hasLos && this.enemy && this.enemy.alive) {
      this.enemySeenTime += dt;
    } else {
      if (this.enemy && !this.enemy.alive) {
        this.enemy = null;
        this.losTimer = 0;
      }
      this.enemySeenTime = 0;
      this.hasLos = false;
    }

    this.repathTimer -= dt;
    if (this.repathTimer <= 0 || this.path.length === 0) {
      this.repathTimer = 1.4 + Math.random() * 0.8;
      const startWp = this._nearestWaypoint(b.pos);
      const goalWp = this._chooseGoalWaypoint(allCombatants);
      if (startWp && goalWp) {
        this.path = this._findPath(startWp.id, goalWp.id);
      }
    }

    const moveDir = _moveDir.set(0, 0, 0);
    let desiredSpeed = 5.4;

    if (this.hasLos && this.enemy) {
      _toEnemy.subVectors(this.enemy.pos, b.pos);
      const dist = Math.hypot(_toEnemy.x, _toEnemy.z);
      if (dist > 0.01) _fwd.set(_toEnemy.x / dist, 0, _toEnemy.z / dist);
      else _fwd.set(0, 0, -1);
      _right.set(-_fwd.z, 0, _fwd.x);

      this.strafeTimer -= dt;
      if (this.strafeTimer <= 0) {
        this.strafeTimer = 0.7 + Math.random() * 1.1;
        this.strafeDir *= -1;
      }

      if (b.activeWeapon === 'knife' || dist > 11) {
        moveDir.copy(_fwd).addScaledVector(_right, this.strafeDir * 0.35).normalize();
        desiredSpeed = 6.2;
      } else if (dist < 4.5 && b.activeWeapon !== 'knife') {
        moveDir.copy(_fwd).multiplyScalar(-0.4).addScaledVector(_right, this.strafeDir).normalize();
        desiredSpeed = 4.6;
      } else {
        moveDir.copy(_right).multiplyScalar(this.strafeDir);
        desiredSpeed = 4.4;
      }

      if (b.grounded && !b.isLegCrippled() && Math.random() < dt * 0.35) {
        b.vel.y = 6.8;
      }
    } else if (this.path.length > 0) {
      const wp = this.arena.waypoints[this.path[0]];
      const dx = wp.pos.x - b.pos.x;
      const dz = wp.pos.z - b.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.15 && Math.abs(wp.pos.y - b.pos.y) < 1.3) {
        this.path.shift();
      } else if (d > 0.05) {
        moveDir.set(dx / d, 0, dz / d);
      }
    }

    if (b.hasBothLegsSevered()) desiredSpeed *= 0.16;
    else if (b.isLegCrippled()) desiredSpeed *= 0.40;

    const targetVx = moveDir.x * desiredSpeed;
    const targetVz = moveDir.z * desiredSpeed;
    b.vel.x = THREE.MathUtils.lerp(b.vel.x, targetVx, Math.min(1, dt * 10));
    b.vel.z = THREE.MathUtils.lerp(b.vel.z, targetVz, Math.min(1, dt * 10));

    this.stuckTimer += dt;
    if (this.stuckTimer > 0.85) {
      if (b.pos.distanceTo(this.lastCheckPos) < 0.35 && desiredSpeed > 1) {
        if (b.grounded && !b.hasBothLegsSevered()) b.vel.y = 7.0;
        this.path = [];
        this.repathTimer = 0;
        this.strafeDir *= -1;
      }
      this.lastCheckPos.copy(b.pos);
      this.stuckTimer = 0;
    }

    let targetYaw = b.yaw;
    let targetPitch = 0;

    if (this.hasLos && this.enemy) {
      const eye = b.getEyePos(_eyePos);
      _targetAim.set(
        this.enemy.pos.x,
        this.enemy.pos.y + 1.28 - (this.enemy.crouchAlpha || 0) * 0.45 - this.enemy.getStanceDrop(),
        this.enemy.pos.z
      );
      const delta = _targetAim.sub(eye);
      const dist = delta.length();
      targetYaw = Math.atan2(-delta.x, -delta.z);
      targetPitch = Math.atan2(delta.y, Math.hypot(delta.x, delta.z));

      if (b.hasRightArm() && (!b.isReloading || dist < 2.1)) {
        if (dist < 2.2) {
          b.switchWeapon('knife');
        } else if (b.ammo.rifle.mag > 0 || b.ammo.rifle.reserve > 0) {
          b.switchWeapon('rifle');
        } else {
          b.switchWeapon('knife');
        }
      } else if (b.isLeftHandKnifeOnly() && b.activeWeapon !== 'knife') {
        b.switchWeapon('knife');
      }
    } else if (moveDir.lengthSq() > 0.05) {
      targetYaw = Math.atan2(-moveDir.x, -moveDir.z);
    }

    let diffYaw = targetYaw - b.yaw;
    while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
    while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
    b.yaw += diffYaw * Math.min(1, dt * this.cfg.aimSpeed);
    b.pitch = THREE.MathUtils.lerp(b.pitch, targetPitch, Math.min(1, dt * this.cfg.aimSpeed));

    const am = b.ammo[b.activeWeapon];
    if (b.hasRightArm() && am && am.mag <= 0 && am.reserve > 0 && !b.isReloading) {
      b.startReload();
      return { action: 'reload' };
    }

    this.nadeCooldown = Math.max(0, this.nadeCooldown - dt);
    if (this.burstPauseTimer > 0) {
      this.burstPauseTimer = Math.max(0, this.burstPauseTimer - dt);
    }

    if (
      b.canAttack() &&
      this.hasLos &&
      this.enemy &&
      this.enemySeenTime >= this.cfg.reactionTime &&
      b.fireCooldown <= 0 &&
      this.burstPauseTimer <= 0 &&
      !b.isReloading &&
      Math.abs(diffYaw) < 0.14
    ) {
      const dist = b.pos.distanceTo(this.enemy.pos);
      if (
        b.hasRightArm() &&
        this.nadeCooldown <= 0 &&
        b.ammo.grenade?.mag > 0 &&
        dist > 6.5 &&
        dist < 17 &&
        Math.random() < dt * 0.65
      ) {
        const eye = b.getEyePos(_botEyeOut);
        _botTargetPt.set(this.enemy.pos.x, this.enemy.pos.y + 1.0, this.enemy.pos.z);
        const aimDir = _botAimDir.subVectors(_botTargetPt, eye).normalize();
        aimDir.y += 0.14;
        aimDir.normalize();
        const nearBlock = this.arena.raycast(eye, aimDir, Math.min(4.2, dist * 0.6), _losHit);
        if (!nearBlock) {
          this.nadeCooldown = 14 + Math.random() * 8;
          b.fireCooldown = 0.75;
          return { action: 'grenade', origin: eye, dir: aimDir };
        }
      }

      if (b.activeWeapon === 'knife' && dist > 2.45) return null;
      if (am && am.mag <= 0) return null;

      this.burstCount += 1;
      if (b.activeWeapon === 'rifle' && this.burstCount >= this.cfg.burstShots) {
        this.burstCount = 0;
        this.burstPauseTimer = this.cfg.burstPause;
      }

      const effSpread = this.cfg.spread + (b.hasLeftArm() ? 0 : 0.075);
      const eye = b.getEyePos(_botEyeOut);
      _botTargetPt.set(
        this.enemy.pos.x,
        this.enemy.pos.y + 1.25 - (this.enemy.crouchAlpha || 0) * 0.45 - this.enemy.getStanceDrop(),
        this.enemy.pos.z
      );
      const aimDir = _botAimDir.subVectors(_botTargetPt, eye).normalize();
      aimDir.x += (Math.random() - 0.5) * effSpread;
      aimDir.y += (Math.random() - 0.5) * effSpread;
      aimDir.z += (Math.random() - 0.5) * effSpread;
      aimDir.normalize();

      return {
        action: 'fire',
        origin: eye,
        dir: aimDir,
        dmgMult: this.cfg.dmgMult,
        cooldownMult: this.cfg.fireCooldownMult,
      };
    }

    return null;
  }
}
