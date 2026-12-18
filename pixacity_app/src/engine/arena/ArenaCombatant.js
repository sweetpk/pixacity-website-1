import * as THREE from 'three';
import { ARENA_PLAYER_RADIUS, WEAPON_STATS } from './arenaConfig.js';
import { ArenaProceduralAnimator } from './ArenaProceduralAnimator.js';

const _oc = new THREE.Vector3();
const _bpCenter = new THREE.Vector3();

const HIT_SPHERE_SPECS = [
  ['Head', 'head', 0.17, 0.08],
  ['Chest', 'chest', 0.24, 0],
  ['Spine', 'chest', 0.22, 0],
  ['Forearm.L', 'leftArm', 0.15, 0],
  ['UpperArm.L', 'leftArm', 0.15, 0],
  ['Forearm.R', 'rightArm', 0.15, 0],
  ['UpperArm.R', 'rightArm', 0.15, 0],
  ['UpperLeg.L', 'leftLeg', 0.17, -0.05],
  ['LowerLeg.L', 'leftLeg', 0.15, -0.05],
  ['UpperLeg.R', 'rightLeg', 0.17, -0.05],
  ['LowerLeg.R', 'rightLeg', 0.15, -0.05],
];

/**
 * Combatant state & visuals for local player, remote human peers, and AI bots.
 * Casual Pixacity FFA setup: 100 HP, zero armor, 3 weapons (knife, rifle, grenade).
 */
export class ArenaCombatant {
  constructor({
    id,
    name,
    isPlayer,
    isRemote = false,
    isHuman = isPlayer,
    avatarConfig,
    palette,
    charFactory,
    weaponSystem,
    scene,
  }) {
    this.id = id;
    this.name = name;
    this.isPlayer = Boolean(isPlayer);
    this.isRemote = Boolean(isRemote);
    this.isHuman = Boolean(isHuman);
    this.avatarConfig = avatarConfig;
    this.palette = palette;
    this.charFactory = charFactory;
    this.weaponSystem = weaponSystem;
    this.scene = scene;

    this.alive = true;
    this.respawnTimer = 0;
    this.spawnProtectTimer = 0;
    this.hp = 100;
    this.kills = 0;
    this.deaths = 0;
    this.gibs = 0;
    this.limbDmg = { leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0 };
    this.bleedRate = 0;
    this.bleedDripTimer = 0;
    this.lastAttacker = null;

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.grounded = false;
    this.isSprinting = false;
    this.isCrouching = false;
    this.crouchAlpha = 0;
    this.radius = ARENA_PLAYER_RADIUS;
    this.height = 1.76;

    this.netTargetPos = null;
    this.netTargetVel = new THREE.Vector3();
    this.netTargetYaw = 0;
    this.netTargetPitch = 0;
    this.netTargetCrouch = 0;
    this.netTargetGrounded = true;
    this.netTargetSprinting = false;
    this.netTargetReloading = false;
    this.netTargetReloadProg = 0;

    this.activeWeapon = 'rifle';
    this.fireCooldown = 0;
    this.reloadTimer = 0;
    this.isReloading = false;
    this.ammo = {};
    this.resetAmmo();

    this.charInst = null;
    this.animator = null;
    this._ownedPaletteState = null;
    this.lifeSeq = 0;
    this.lastRemoteSeq = -1;
    this._bonesWorldSynced = false;
    this._animState = {
      vel: this.vel,
      yaw: 0,
      grounded: false,
      aimPitch: 0,
      weaponType: 'rifle',
      isReloading: false,
      reloadProg: 0,
      crouchAlpha: 0,
    };
    this.nameCanvas = null;
    this.nameCtx = null;
    this.nameTex = null;
    this.nameSprite = null;
    this._lastDrawnHp = -1;
    this._nameplateLosTimer = Math.random() * 0.18;

    this._hitSphereSlots = HIT_SPHERE_SPECS.map(([boneName, zone, radius, yOffset]) => ({
      boneName,
      zone,
      radius,
      yOffset,
      center: new THREE.Vector3(),
    }));
    this._fallbackSpheres = [
      { zone: 'head', center: new THREE.Vector3(), radius: 0.21 },
      { zone: 'chest', center: new THREE.Vector3(), radius: 0.30 },
      { zone: 'chest', center: new THREE.Vector3(), radius: 0.28 },
    ];
    this._hitSpheresActive = [];
    this._hitSpheresDirty = true;

    if (!this.isPlayer) {
      this._initNameplate();
    }
    this._buildCharacter();
  }

  _initNameplate() {
    this.nameCanvas = document.createElement('canvas');
    this.nameCanvas.width = 180;
    this.nameCanvas.height = 46;
    this.nameCtx = this.nameCanvas.getContext('2d');
    this.nameTex = new THREE.CanvasTexture(this.nameCanvas);
    this.nameTex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: this.nameTex, transparent: true, depthTest: true });
    this.nameSprite = new THREE.Sprite(mat);
    this.nameSprite.scale.set(1.02, 0.26, 1);
    this.nameSprite.position.set(0, 2.02, 0);
    this._redrawNameplate();
  }

  _redrawNameplate() {
    if (!this.nameCtx || !this.nameTex) return;
    const drawHp = Math.ceil(this.hp);
    if (drawHp === this._lastDrawnHp) return;
    this._lastDrawnHp = drawHp;
    const ctx = this.nameCtx;
    ctx.clearRect(0, 0, 180, 46);
    ctx.fillStyle = 'rgba(10, 14, 22, 0.80)';
    ctx.fillRect(10, 2, 160, 40);
    ctx.strokeStyle = this.palette?.hex || '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 2, 160, 40);

    if (!this.isHuman) {
      const label = String(this.name || 'Bot').slice(0, 11);
      ctx.font = '900 13px "Plus Jakarta Sans", Inter, sans-serif';
      const nameW = ctx.measureText(label).width;
      const pillW = 24;
      const pillH = 12;
      const gap = 5;
      const totalW = nameW + gap + pillW;
      const startX = Math.max(15, 90 - totalW * 0.5);

      ctx.fillStyle = this.palette?.hex || '#ffffff';
      ctx.textAlign = 'left';
      ctx.fillText(label, startX, 19);

      const px = startX + nameW + gap;
      const py = 9;
      ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.fillRect(px, py, pillW, pillH);
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, pillW - 1, pillH - 1);

      ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
      ctx.font = '800 8.5px "Plus Jakarta Sans", Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('BOT', px + pillW * 0.5, 18);
    } else {
      ctx.fillStyle = this.palette?.hex || '#ffffff';
      ctx.font = '900 14px "Plus Jakarta Sans", Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(this.name || 'Player').slice(0, 14), 90, 19);
    }

    const ratio = Math.max(0, Math.min(1, this.hp / 100));
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(22, 27, 136, 8);
    ctx.fillStyle = ratio > 0.35 ? '#4ade80' : '#ef4444';
    ctx.fillRect(22, 27, Math.round(136 * ratio), 8);

    this.nameTex.needsUpdate = true;
  }

  _buildCharacter() {
    if (this.charInst) {
      if (this.charInst.root.parent) {
        this.scene.remove(this.charInst.root);
      }
      this.charFactory.disposeCharacter(this.charInst, true);
    }
    this.charInst = this.charFactory.createCharacter(this.avatarConfig, this._ownedPaletteState);
    if (!this._ownedPaletteState && this.charInst.paletteState) {
      this._ownedPaletteState = this.charInst.paletteState;
    }
    this.animator = new ArenaProceduralAnimator(this.charInst);
    this.weaponSystem.attachToCharacterHand(this.charInst, this.activeWeapon);
    if (this.nameSprite) {
      this._lastDrawnHp = -1;
      this.charInst.root.add(this.nameSprite);
      this.nameSprite.visible = true;
      this._redrawNameplate();
    }
    this.scene.add(this.charInst.root);
  }

  resetAmmo() {
    this.ammo = {
      knife: { mag: Infinity, reserve: Infinity },
      rifle: { mag: WEAPON_STATS.rifle.magSize, reserve: 120 },
      grenade: { mag: 3, reserve: 0 },
    };
  }

  spawnAt(spawnPos, yaw) {
    this.alive = true;
    this.spawnProtectTimer = 1.6;
    this.hp = 100;
    this.pos.copy(spawnPos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.isCrouching = false;
    this.crouchAlpha = 0;
    this.height = 1.76;
    this.fireCooldown = 0.25;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.activeWeapon = 'rifle';
    this.limbDmg = { leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0 };
    this.bleedRate = 0;
    this.bleedDripTimer = 0;
    this.lastAttacker = null;
    this.netTargetPos = spawnPos.clone();
    this.netTargetVel.set(0, 0, 0);
    this.netTargetYaw = yaw;
    this.netTargetPitch = 0;
    this.netTargetCrouch = 0;
    this.netTargetGrounded = true;
    this.netTargetSprinting = false;
    this.netTargetReloading = false;
    this.netTargetReloadProg = 0;
    this.resetAmmo();

    this._buildCharacter();
    this.syncTransform();
    if (this.animator) {
      this.updateAnimation(0.016);
    }
    this._hitSpheresDirty = true;
  }

  switchWeapon(weaponId) {
    if (!this.canUseWeapon(weaponId) || weaponId === this.activeWeapon) return false;
    this.activeWeapon = weaponId;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = Math.max(this.fireCooldown, 0.18);
    if (this.charInst) {
      if (this.hasRightArm()) {
        this.weaponSystem.attachToCharacterHand(this.charInst, weaponId, 'right');
      } else if (this.hasLeftArm() && weaponId === 'knife') {
        this.weaponSystem.attachToCharacterHand(this.charInst, 'knife', 'left');
      }
    }
    return true;
  }

  startReload() {
    const st = WEAPON_STATS[this.activeWeapon];
    const am = this.ammo[this.activeWeapon];
    if (!st || !am || this.isReloading || st.reloadTime <= 0) return false;
    if (am.mag >= st.magSize || am.reserve <= 0) return false;
    this.isReloading = true;
    this.reloadTimer = st.reloadTime;
    return true;
  }

  finishReload() {
    const st = WEAPON_STATS[this.activeWeapon];
    const am = this.ammo[this.activeWeapon];
    if (!st || !am) return;
    const needed = st.magSize - am.mag;
    const take = Math.min(needed, am.reserve);
    am.mag += take;
    am.reserve -= take;
    this.isReloading = false;
    this.reloadTimer = 0;
  }

  syncTransform() {
    if (!this.charInst) return;
    this.charInst.root.position.copy(this.pos);
    this.charInst.root.rotation.y = this.yaw;
    this._hitSpheresDirty = true;
    this._bonesWorldSynced = false;
  }

  updateTimers(dt) {
    if (this.spawnProtectTimer > 0) this.spawnProtectTimer = Math.max(0, this.spawnProtectTimer - dt);
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.finishReload();
      }
    }
  }

  updateAnimation(dt, skipTransform = false) {
    if (!this.charInst || !this.animator || !this.alive) return;
    // Sync root transform BEFORE animator.update so arm/weapon IK solves against current frame matrixWorld
    if (!skipTransform) this.syncTransform();
    const st = WEAPON_STATS[this.activeWeapon];
    const reloadProg = this.isReloading && st.reloadTime > 0 ? 1 - this.reloadTimer / st.reloadTime : 0;
    const as = this._animState;
    as.vel = this.vel;
    as.yaw = this.yaw;
    as.grounded = this.grounded;
    as.aimPitch = this.pitch;
    as.weaponType = this.activeWeapon;
    as.isReloading = this.isReloading;
    as.reloadProg = reloadProg;
    as.crouchAlpha = this.crouchAlpha;
    this.animator.update(dt, as);
    this._bonesWorldSynced = true;
    if (this.nameSprite) {
      this.nameSprite.position.y = 2.02 - this.crouchAlpha * 0.45 - this.getStanceDrop();
    }
    this._hitSpheresDirty = true;
  }

  getSeverMask() {
    if (!this.charInst) return 0;
    const s = this.charInst.severedZones;
    return (
      (s.has('leftArm') ? 1 : 0) |
      (s.has('rightArm') ? 2 : 0) |
      (s.has('leftLeg') ? 4 : 0) |
      (s.has('rightLeg') ? 8 : 0)
    );
  }

  applyRemoteSnapshot(snap) {
    if (!snap) return;
    if (typeof snap.ls === 'number') {
      if (snap.ls < this.lifeSeq) {
        // Older life snapshot (pre-kill) must never overwrite post-kill state
        return;
      }
      this.lifeSeq = snap.ls;
    }

    if (snap.alive === false && this.alive) {
      this.alive = false;
      this.isReloading = false;
      this.reloadTimer = 0;
      if (this.charInst?.root) this.charInst.root.visible = false;
      if (this.nameSprite) this.nameSprite.visible = false;
    } else if (snap.alive === true && !this.alive) {
      const spPos = snap.pos
        ? new THREE.Vector3(snap.pos[0], snap.pos[1], snap.pos[2])
        : this.pos.clone();
      this.spawnAt(spPos, typeof snap.yaw === 'number' ? snap.yaw : this.yaw);
    }

    if (typeof snap.nades === 'number' && this.ammo.grenade) {
      this.ammo.grenade.mag = snap.nades;
    }

    let snappedPos = false;
    if (snap.pos) {
      if (!this.netTargetPos) {
        this.netTargetPos = new THREE.Vector3(snap.pos[0], snap.pos[1], snap.pos[2]);
        this.pos.copy(this.netTargetPos);
        snappedPos = true;
      } else {
        this.netTargetPos.set(snap.pos[0], snap.pos[1], snap.pos[2]);
        if (this.pos.distanceToSquared(this.netTargetPos) > 4.5 * 4.5) {
          this.pos.copy(this.netTargetPos);
          snappedPos = true;
        }
      }
    }
    if (snap.vel) {
      this.netTargetVel.set(snap.vel[0], snap.vel[1], snap.vel[2]);
    }
    if (typeof snap.yaw === 'number') this.netTargetYaw = snap.yaw;
    if (typeof snap.pitch === 'number') this.netTargetPitch = snap.pitch;
    if (typeof snap.crouch === 'number') this.netTargetCrouch = snap.crouch;
    if (typeof snap.grounded === 'boolean') this.netTargetGrounded = snap.grounded;
    if (typeof snap.sprinting === 'boolean') this.netTargetSprinting = snap.sprinting;
    if (typeof snap.reloading === 'boolean') this.netTargetReloading = snap.reloading;
    if (typeof snap.reloadProg === 'number') this.netTargetReloadProg = snap.reloadProg;

    if (typeof snap.hp === 'number' && snap.hp !== this.hp) {
      this.hp = snap.hp;
      if (!this.isPlayer) this._redrawNameplate();
    }
    if (typeof snap.bleedRate === 'number') this.bleedRate = snap.bleedRate;
    if (typeof snap.kills === 'number') this.kills = snap.kills;
    if (typeof snap.deaths === 'number') this.deaths = snap.deaths;
    if (typeof snap.gibs === 'number') this.gibs = snap.gibs;
    if (typeof snap.sp === 'number') this.spawnProtectTimer = snap.sp;

    if (snap.weapon && snap.weapon !== this.activeWeapon && this.alive && this.canUseWeapon(snap.weapon)) {
      this.switchWeapon(snap.weapon);
    }

    if (snappedPos) {
      if (typeof snap.yaw === 'number') this.yaw = snap.yaw;
      this.syncTransform();
    }
  }

  updateRemoteInterpolation(dt, animDt = dt) {
    if (!this.alive || !this.netTargetPos) return;
    const posAlpha = 1 - Math.exp(-14 * dt);
    const rotAlpha = 1 - Math.exp(-18 * dt);
    const velAlpha = 1 - Math.exp(-12 * dt);

    this.pos.lerp(this.netTargetPos, posAlpha);

    let yawDiff = this.netTargetYaw - this.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.yaw += yawDiff * rotAlpha;
    this.pitch = THREE.MathUtils.lerp(this.pitch, this.netTargetPitch, rotAlpha);
    this.crouchAlpha = THREE.MathUtils.lerp(this.crouchAlpha, this.netTargetCrouch, posAlpha);
    this.isCrouching = this.crouchAlpha > 0.35;
    this.height = Math.max(0.75, THREE.MathUtils.lerp(1.76, 1.14, this.crouchAlpha) - this.getStanceDrop());

    this.vel.lerp(this.netTargetVel, velAlpha);
    this.grounded = this.netTargetGrounded;
    this.isSprinting = this.netTargetSprinting;
    this.isReloading = this.netTargetReloading;

    if (this.charInst) {
      this.syncTransform();
      if (this.animator && animDt > 0) {
        const as = this._animState;
        as.vel = this.vel;
        as.yaw = this.yaw;
        as.grounded = this.grounded;
        as.aimPitch = this.pitch;
        as.weaponType = this.activeWeapon;
        as.isReloading = this.isReloading;
        as.reloadProg = this.netTargetReloadProg;
        as.crouchAlpha = this.crouchAlpha;
        this.animator.update(animDt, as);
        this._bonesWorldSynced = true;
      }
      if (this.nameSprite) {
        this.nameSprite.position.y = 2.02 - this.crouchAlpha * 0.45 - this.getStanceDrop();
      }
      this._hitSpheresDirty = true;
    }
  }

  getEyePos(out = new THREE.Vector3()) {
    return out.set(this.pos.x, this.pos.y + 1.58 - this.crouchAlpha * 0.56 - this.getStanceDrop(), this.pos.z);
  }

  getHitSpheres() {
    if (!this.alive) return [];
    if (!this._hitSpheresDirty) return this._hitSpheresActive;

    const out = this._hitSpheresActive;
    out.length = 0;

    if (!this.charInst) {
      const c = this.crouchAlpha || 0;
      const fb = this._fallbackSpheres;
      fb[0].center.set(this.pos.x, this.pos.y + 1.56 - c * 0.56, this.pos.z);
      fb[1].center.set(this.pos.x, this.pos.y + 1.15 - c * 0.42, this.pos.z);
      fb[2].center.set(this.pos.x, this.pos.y + 0.72 - c * 0.25, this.pos.z);
      out.push(fb[0], fb[1], fb[2]);
      this._hitSpheresDirty = false;
      return out;
    }

    if (!this._bonesWorldSynced) {
      this.charInst.root.updateMatrixWorld(true);
      this._bonesWorldSynced = true;
    }
    const sev = this.charInst.severedZones;
    const bones = this.charInst.bones;
    const slots = this._hitSphereSlots;
    for (let i = 0; i < slots.length; i += 1) {
      const s = slots[i];
      if (sev.has(s.zone)) continue;
      const b = bones[s.boneName];
      if (!b) continue;
      b.getWorldPosition(s.center);
      s.center.y += s.yOffset;
      out.push(s);
    }

    this._hitSpheresDirty = false;
    return out;
  }

  raycastHit(origin, dir, maxDist, outHit = null) {
    if (!this.alive) return null;

    _bpCenter.set(this.pos.x, this.pos.y + 0.9, this.pos.z);
    _oc.subVectors(origin, _bpCenter);
    const bpB = _oc.dot(dir);
    const bpC = _oc.dot(_oc) - 1.69;
    const bpDisc = bpB * bpB - bpC;
    if (bpDisc < 0) return null;
    const bpSqrt = Math.sqrt(bpDisc);
    if (-bpB + bpSqrt < 0.05 || -bpB - bpSqrt > maxDist) return null;

    const spheres = this.getHitSpheres();
    let bestT = maxDist;
    let bestZone = null;

    for (let i = 0; i < spheres.length; i += 1) {
      const s = spheres[i];
      _oc.subVectors(origin, s.center);
      const b = _oc.dot(dir);
      const c = _oc.dot(_oc) - s.radius * s.radius;
      const disc = b * b - c;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t > 0.05 && t < bestT) {
        bestT = t;
        bestZone = s.zone;
      }
    }

    if (!bestZone) return null;
    if (outHit) {
      outHit.distance = bestT;
      outHit.point.copy(origin).addScaledVector(dir, bestT);
      outHit.zone = bestZone;
      return outHit;
    }
    return {
      distance: bestT,
      point: origin.clone().addScaledVector(dir, bestT),
      zone: bestZone,
    };
  }

  isLegCrippled() {
    if (!this.charInst) return false;
    return this.charInst.severedZones.has('leftLeg') || this.charInst.severedZones.has('rightLeg');
  }

  hasBothLegsSevered() {
    if (!this.charInst) return false;
    return this.charInst.severedZones.has('leftLeg') && this.charInst.severedZones.has('rightLeg');
  }

  getStanceDrop() {
    if (!this.charInst) return 0;
    const lLost = this.charInst.severedZones.has('leftLeg');
    const rLost = this.charInst.severedZones.has('rightLeg');
    if (lLost && rLost) return 0.82;
    if (lLost || rLost) return 0.48;
    return 0;
  }

  hasLeftArm() {
    return !this.charInst?.severedZones.has('leftArm');
  }

  hasRightArm() {
    return !this.charInst?.severedZones.has('rightArm');
  }

  hasBothArmsSevered() {
    return !this.hasRightArm() && !this.hasLeftArm();
  }

  isLeftHandKnifeOnly() {
    return !this.hasRightArm() && this.hasLeftArm();
  }

  canUseWeapon(weaponId) {
    if (!WEAPON_STATS[weaponId]) return false;
    if (this.hasRightArm()) return true;
    return this.hasLeftArm() && weaponId === 'knife';
  }

  canAttack() {
    return this.canUseWeapon(this.activeWeapon);
  }

  recordLimbDamage(zone, dmg) {
    if (!this.charInst || !(zone in this.limbDmg)) return false;
    if (this.charInst.severedZones.has(zone)) return false;
    this.limbDmg[zone] += dmg;
    return this.limbDmg[zone] >= 28;
  }

  applyDamage(rawDmg) {
    if (!this.alive || this.spawnProtectTimer > 0) return { killed: false, actualDmg: 0 };
    const dmg = Math.max(0, rawDmg);
    this.hp = Math.max(0, this.hp - dmg);
    if (this.animator) this.animator.triggerFlinch();
    if (!this.isPlayer) {
      this._redrawNameplate();
    }
    if (this.hp <= 0) {
      this.alive = false;
      this.isReloading = false;
      this.reloadTimer = 0;
      this.deaths += 1;
      this.respawnTimer = 3.0;
      if (this.nameSprite) {
        this.nameSprite.visible = false;
        this.nameSprite.parent?.remove(this.nameSprite);
      }
      return { killed: true, actualDmg: dmg };
    }
    return { killed: false, actualDmg: dmg };
  }

  dispose() {
    this.alive = false;
    if (this.charInst) {
      if (this.charInst.root) {
        this.scene.remove(this.charInst.root);
      }
      this.charFactory.disposeCharacter(this.charInst, true);
      this.charInst = null;
    }
    if (this._ownedPaletteState) {
      this._ownedPaletteState.paletteTexture?.dispose?.();
      this._ownedPaletteState.paletteMat?.dispose?.();
      this._ownedPaletteState = null;
    }
    if (this.nameSprite) {
      this.nameSprite.parent?.remove(this.nameSprite);
      this.nameSprite.material?.dispose?.();
      this.nameSprite = null;
    }
    if (this.nameTex) {
      this.nameTex.dispose();
      this.nameTex = null;
    }
  }
}
