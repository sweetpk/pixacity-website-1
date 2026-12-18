import * as THREE from 'three';
import {
  ARENA_BOUNDS,
  ARENA_PALETTES,
  ARENA_SPAWN_POINTS,
  BOT_PRESETS,
  WEAPON_STATS,
} from './arenaConfig.js';
import { ArenaWorld } from './ArenaWorld.js';
import { ArenaCharacterFactory, LIMB_ZONES } from './ArenaCharacterFactory.js';
import { ArenaWeaponSystem } from './ArenaWeaponSystem.js';
import { ArenaRagdollSystem } from './ArenaRagdollSystem.js';
import { ArenaSoundEngine } from './ArenaSoundEngine.js';
import { ArenaCombatant } from './ArenaCombatant.js';
import { ArenaBotController } from './ArenaBotController.js';

const _upVec = new THREE.Vector3(0, 1, 0);
const _losHead = new THREE.Vector3();
const _losDir = new THREE.Vector3();
const _touchPt = new THREE.Vector3();
const _touchToBot = new THREE.Vector3();
const _touchEye = new THREE.Vector3();
const _touchDelta = new THREE.Vector3();
const _aimCamPos = new THREE.Vector3();
const _aimCamDir = new THREE.Vector3();
const _aimOrigin = new THREE.Vector3();
const _aimRayStart = new THREE.Vector3();
const _aimOutOrigin = new THREE.Vector3();
const _aimOutDir = new THREE.Vector3();
const _plCeilOrig = new THREE.Vector3();
const _plFwd = new THREE.Vector3();
const _plRight = new THREE.Vector3();
const _plWish = new THREE.Vector3();
const _tpsEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _tpsQCam = new THREE.Quaternion();
const _tpsCamFwd = new THREE.Vector3();
const _tpsCamRight = new THREE.Vector3();
const _tpsCamUp = new THREE.Vector3();
const _tpsPivot = new THREE.Vector3();
const _tpsShoulderPivot = new THREE.Vector3();
const _tpsBackDir = new THREE.Vector3();
const _tpsUpProbeOrigin = new THREE.Vector3();
const _tpsDiagDir = new THREE.Vector3();
const _touchCamDir = new THREE.Vector3();
const _fireDir = new THREE.Vector3();
const _fireMuzzle = new THREE.Vector3();
const _fireOrigin = new THREE.Vector3();
const _fireEndPt = new THREE.Vector3();
const _meleeFwd = new THREE.Vector3();
const _meleeTorso = new THREE.Vector3();
const _meleeHead = new THREE.Vector3();
const _meleeTo = new THREE.Vector3();
const _magChest = new THREE.Vector3();
const _magTo = new THREE.Vector3();
const _bleedSpurtPos = new THREE.Vector3();
const _bleedVel = new THREE.Vector3();
const _deathFocus = new THREE.Vector3();
const _deathBack = new THREE.Vector3();
const _deathRight = new THREE.Vector3();
const _deathTarget = new THREE.Vector3();
const _rayHitScratch = {
  distance: 0,
  point: new THREE.Vector3(),
  normal: new THREE.Vector3(),
};
const _rayHitWallBlockScratch = {
  distance: 0,
  point: new THREE.Vector3(),
  normal: new THREE.Vector3(),
};
const _combatantHitScratch = {
  distance: 0,
  point: new THREE.Vector3(),
  zone: null,
};
const _bestHitScratch = {
  distance: 0,
  point: new THREE.Vector3(),
  zone: null,
};
const _aimRayOut = {
  origin: _aimOutOrigin,
  dir: _aimOutDir,
};
const _SEVER_BITS = [
  [1, 'leftArm'],
  [2, 'rightArm'],
  [4, 'leftLeg'],
  [8, 'rightLeg'],
];

/**
 * Self-contained 3D Arena Shooter Engine for Pixacity.
 * Warm sunlit Indian afternoon PBR rendering, 3 weapons (Knife / Rifle / Frag),
 * no armor, customizable Pixacity avatars with 2-bone IK, Blood ON/OFF modes,
 * mobile touch controls + aim assist, and authoritative host-relayed P2P sync.
 */
export class ArenaEngine {
  constructor(container, options = {}) {
    this.container = container;
    this.options = options;
    this.isTouchMode = Boolean(options.isTouchMode);
    this.isMobilePerf = Boolean(options.isMobilePerf);
    this.quality = options.quality || (this.isMobilePerf ? 'medium' : 'high');
    this.sensitivity = Number(options.sensitivity) || 1.0;
    this.bloodEnabled = options.bloodEnabled !== false;
    this.isHost = Boolean(options.isHost);
    this.localPeerId = options.localPeerId || 'local';
    this.scoreLimit = Number(options.scoreLimit) || 20;
    this.matchTime = Number(options.matchDurationSec) || 300;
    this.callbacks = options.callbacks || {};

    this.renderer = new THREE.WebGLRenderer({
      antialias: this.quality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    this._minDpr = this.isMobilePerf ? 0.72 : 0.85;
    this._capDpr = 1.0;
    this._currentDpr = 1.0;
    this._drsFrames = 0;
    this._drsTime = 0;
    this._drsHighStreak = 0;
    this._applyQualityPixelRatio(this.quality);

    this.renderer.shadowMap.enabled = this.quality !== 'low';
    this.renderer.shadowMap.type =
      this.isMobilePerf || this.quality !== 'high' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.10;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.className = 'block w-full h-full touch-none-strict outline-none cursor-crosshair';
    container.appendChild(this.renderer.domElement);
    this.canvas = this.renderer.domElement;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      76,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.08,
      150
    );
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this._frustum = new THREE.Frustum();
    this._projScreenMatrix = new THREE.Matrix4();
    this._cullSphere = new THREE.Sphere(new THREE.Vector3(), 1.35);
    this._lastPointerUnlockAt = 0;
    this._lastHudKey = '';

    this.arena = new ArenaWorld(this.scene, this.quality, this.isMobilePerf, this.renderer);
    this.charFactory = new ArenaCharacterFactory(this.quality);
    this.weaponSystem = new ArenaWeaponSystem(this.scene, this.camera, this.quality, this.isMobilePerf);
    this.sound = new ArenaSoundEngine();
    this.ragdolls = null;

    this.state = 'loading'; // loading | playing | gameover
    this.paused = false;
    this.disposed = false;
    this.rafId = null;
    this.lastTime = performance.now();
    this._smoothedDt = 1 / 60;
    this.matchClock = 0;

    this.combatants = [];
    this.botControllers = [];
    this.combatantById = new Map();
    this.player = null;

    this.isMultiplayer = false;
    this.matchId = null;
    this._netSeq = 0;
    this._lastHostStateSeq = -1;
    this.netSendTimer = 0;
    this._nextGrenadeId = 1;
    this._explodedGids = new Set();
    this._standingsVersion = 0;
    this._cachedStandingsVer = -1;
    this._standingsCache = [];
    this._singleVictimHits = new Map();
    this._playerHorizSpeed = 0;
    this._grenadeSwitchTimer = null;
    this._gameoverRendered = false;

    // Player inputs & camera state
    this.keys = {};
    this.mouseDown = false;
    this.adsDown = false;
    this.pointerLocked = false;
    this.camRecoilPitch = 0;
    this.camRecoilYaw = 0;
    this.camShake = 0;
    this.fovKick = 0;
    this.multiKillCount = 0;
    this.multiKillTimer = 0;
    this.footstepTimer = 0;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.wasPlayerGrounded = true;
    this.landDip = 0;
    this.thirdPerson = false;
    this.tpsCamDist = 2.15;
    this.tpsActualDist = 2.15;
    this.tpsAdsAlpha = 0;
    this.tpsRecoilZ = 0;
    this._tpsRightOff = 0.46;
    this._tpsUpOff = 0.18;
    this._lastTouchDragAt = 0;
    this._lastTouchDragSpeed = 0;

    // Touch controls state
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchSprint = false;
    this.touchCrouch = false;
    this.touchLooking = false;

    this._frameId = 0;
    this._touchAimCacheFrame = -1;
    this._touchAimCacheCos = 0;
    this._touchAimCacheRange = 0;
    this._touchAimCacheRes = null;
    this._touchAimTargetObj = {
      combatant: null,
      aimPt: new THREE.Vector3(),
      dirTo: new THREE.Vector3(),
      dist: 0,
      dot: 0,
    };

    this._hudThrottleTimer = 0;
    this._lastCountdownSec = -1;
    this._hudFrameScratch = {
      spreadPx: 6,
      hideCrosshair: false,
      isReloading: false,
      reloadProg: 0,
      lowHp: false,
      nadeWarning: false,
    };
    this._onGrenadeDetonate = (g) => this._detonateGrenade(g);
    this._onGrenadeBounce = (pos) => {
      const d = this.player ? pos.distanceTo(this.player.pos) : 25;
      this.sound.playImpact(Math.max(0, 1 - d / 24) * 0.5);
    };

    if (typeof window !== 'undefined') {
      window.__PIXACITY_ARENA_PERF__ = () => ({
        drawCalls: this.renderer?.info?.render?.calls ?? 0,
        triangles: this.renderer?.info?.render?.triangles ?? 0,
        geometries: this.renderer?.info?.memory?.geometries ?? 0,
        textures: this.renderer?.info?.memory?.textures ?? 0,
        envDrawCalls: this.arena?.drawCallsCount ?? 0,
        dpr: Number((this._currentDpr || 1).toFixed(2)),
        quality: this.quality,
        isMobilePerf: this.isMobilePerf,
        bloodEnabled: this.bloodEnabled,
      });
    }

    this._bindDesktopEvents();
  }

  _applyQualityPixelRatio(quality) {
    const dpr = window.devicePixelRatio || 1;
    const cap = this.isMobilePerf
      ? quality === 'low'
        ? 0.9
        : quality === 'medium'
          ? 1.2
          : 1.4
      : quality === 'low'
        ? 1.0
        : quality === 'medium'
          ? 1.5
          : 2.0;
    this._capDpr = Math.min(dpr, cap);
    this._currentDpr = this._capDpr;
    this._drsFrames = 0;
    this._drsTime = 0;
    this._drsHighStreak = 0;
    this.renderer.setPixelRatio(this._currentDpr);
  }

  setQuality(quality) {
    this.quality = quality;
    this._applyQualityPixelRatio(quality);
    if (this.renderer.shadowMap) {
      this.renderer.shadowMap.enabled = quality !== 'low';
      this.renderer.shadowMap.type =
        this.isMobilePerf || quality !== 'high' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  setTouchMode(enabled) {
    const next = Boolean(enabled);
    if (this.isTouchMode === next) return;
    this.isTouchMode = next;
    if (!next) {
      this.resetTouchInputs();
    }
  }

  setSensitivity(val) {
    this.sensitivity = Math.max(0.2, Math.min(3.0, Number(val) || 1.0));
  }

  setSoundVolume(vol) {
    this.sound.setVolume(vol);
  }

  setSoundMuted(muted) {
    this.sound.setMuted(muted);
  }

  setPaused(paused) {
    const next = Boolean(paused);
    this.paused = next;
    this.sound?.setPaused(next || this._pageHidden);
    if (next) {
      this.mouseDown = false;
      this.adsDown = false;
      this.keys = {};
      this.resetTouchInputs();
      this.exitPointerLock();
    } else {
      this.lastTime = performance.now();
    }
  }

  requestPointerLock() {
    if (this.disposed || this.isTouchMode || this.paused || this.state !== 'playing') return;
    if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
      try {
        const res = this.canvas.requestPointerLock();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // Ignore browser pointer lock denial
      }
    }
  }

  exitPointerLock() {
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
  }

  _sendNet(payload, channel = 'control', targetId) {
    if (!this.callbacks.sendPacket) return;
    if (this.matchId && payload.m === undefined) payload.m = this.matchId;
    this.callbacks.sendPacket(payload, channel, targetId);
  }

  _reconcileSeverMask(c, mask) {
    if (!this.bloodEnabled || !c?.charInst || typeof mask !== 'number') return;
    for (let i = 0; i < _SEVER_BITS.length; i += 1) {
      const [bit, zone] = _SEVER_BITS[i];
      if ((mask & bit) !== 0 && !c.charInst.severedZones.has(zone)) {
        this.charFactory.severLimbOnSkeleton(c.charInst, zone);
        if (zone === 'rightArm' && c.charInst.weaponMount) {
          while (c.charInst.weaponMount.children.length > 0) {
            c.charInst.weaponMount.remove(c.charInst.weaponMount.children[0]);
          }
          if (c.hasLeftArm()) {
            c.activeWeapon = 'knife';
            this.weaponSystem.attachToCharacterHand(c.charInst, 'knife', 'left');
          }
        }
        if ((zone === 'leftArm' && !c.hasRightArm()) || (zone === 'rightArm' && !c.hasLeftArm())) {
          if (c.charInst.leftWeaponMount) {
            while (c.charInst.leftWeaponMount.children.length > 0) {
              c.charInst.leftWeaponMount.remove(c.charInst.leftWeaponMount.children[0]);
            }
          }
        }
      }
    }
  }

  async startMatch(matchConfig) {
    await Promise.all([
      this.arena.load(),
      this.charFactory.load(),
      this.weaponSystem.load(),
      this.sound.preload(),
    ]);
    if (this.disposed) return;

    this.bloodEnabled = matchConfig.bloodEnabled !== false;
    this.scoreLimit = Number(matchConfig.scoreLimit) || 20;
    this.matchTime = Number(matchConfig.matchDurationSec) || 300;
    this.isMultiplayer = Boolean(matchConfig.isMultiplayer);
    this.matchId = matchConfig.matchId || null;
    this._netSeq = 0;
    this._lastHostStateSeq = -1;
    this._standingsVersion += 1;
    this._gameoverRendered = false;
    this._smoothedDt = 1 / 60;
    if (this._grenadeSwitchTimer) {
      clearTimeout(this._grenadeSwitchTimer);
      this._grenadeSwitchTimer = null;
    }

    this.ragdolls = new ArenaRagdollSystem(this.scene, this.arena, this.charFactory, {
      bloodEnabled: this.bloodEnabled,
      isMobile: this.isMobilePerf,
    });

    this.combatants = [];
    this.botControllers = [];
    this.combatantById.clear();
    this._explodedGids.clear();
    this._nextGrenadeId = 1;

    const entries = matchConfig.combatants || [];
    entries.forEach((entry, idx) => {
      const isLocal = entry.id === this.localPeerId;
      const isBot = Boolean(entry.isBot);
      const palette = ARENA_PALETTES[idx % ARENA_PALETTES.length];
      const botPreset = BOT_PRESETS[idx % BOT_PRESETS.length];
      const c = new ArenaCombatant({
        id: entry.id,
        name: entry.name || botPreset.name,
        isPlayer: isLocal,
        isRemote: !isLocal,
        isHuman: !isBot,
        avatarConfig: entry.avatar || botPreset.avatar,
        palette,
        charFactory: this.charFactory,
        weaponSystem: this.weaponSystem,
        scene: this.scene,
      });

      const sp = entry.spawnPos
        ? { position: new THREE.Vector3(entry.spawnPos[0], entry.spawnPos[1], entry.spawnPos[2]), yaw: entry.spawnYaw ?? 0 }
        : this.arena.spawns[idx % this.arena.spawns.length];
      c.spawnAt(sp.position, sp.yaw);
      this.combatants.push(c);
      this.combatantById.set(c.id, c);
      if (isLocal) this.player = c;

      if (isBot && (this.isHost || !this.isMultiplayer)) {
        const bc = new ArenaBotController(c, this.arena, matchConfig.difficulty || 'hard');
        bc.onSpawn();
        this.botControllers.push(bc);
      }
    });

    if (this.player?.charInst) {
      this.player.charInst.root.visible = this.thirdPerson;
    }

    this.state = 'playing';
    this.paused = false;
    this.matchClock = 0;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.wasPlayerGrounded = true;
    this.landDip = 0;
    this.tpsCamDist = 2.15;
    this.tpsAdsAlpha = 0;
    this.tpsRecoilZ = 0;
    this._tpsRightOff = 0.46;
    this._tpsUpOff = 0.18;
    this._lastTouchDragAt = 0;
    this._lastTouchDragSpeed = 0;
    this.mouseDown = false;
    this.adsDown = false;
    this.camRecoilPitch = 0;
    this.camRecoilYaw = 0;
    this.camShake = 0;
    this.fovKick = 0;
    this.camera.fov = this.thirdPerson ? 72 : 76;
    this.camera.updateProjectionMatrix();

    if (this.player) {
      this.weaponSystem.setActiveViewmodel(this.player.activeWeapon, !this.thirdPerson);
    }

    // Briefly warm viewmodel materials during initial shader compile so first shot never stutters
    const vmWasVis = {};
    for (const [key, vm] of Object.entries(this.weaponSystem.vmWeapons || {})) {
      if (vm) {
        vmWasVis[key] = vm.visible;
        vm.visible = true;
      }
    }
    this.renderer.compile(this.scene, this.camera);
    for (const [key, vm] of Object.entries(this.weaponSystem.vmWeapons || {})) {
      if (vm) vm.visible = Boolean(vmWasVis[key]);
    }
    this.lastTime = performance.now();
    this._emitHudState(true);
    this.callbacks.onReady?.();
    this._loop();
  }

  /**
   * Generates a synchronized roster + spawns when host launches from lobby.
   */
  static buildMatchPayload(participants, settings, arenaSpawns) {
    const entries = [];
    participants.forEach((p, idx) => {
      entries.push({
        id: p.peerId,
        name: p.name || 'Player',
        avatar: p.avatar,
        isBot: false,
        slot: idx,
      });
    });

    if (settings.fillBots) {
      const targetTotal = Math.max(4, Math.min(8, entries.length + 4));
      let botIdx = 0;
      while (entries.length < targetTotal && botIdx < BOT_PRESETS.length) {
        const preset = BOT_PRESETS[botIdx];
        entries.push({
          id: `bot_${botIdx}`,
          name: preset.name,
          avatar: preset.avatar,
          isBot: true,
          slot: entries.length,
        });
        botIdx += 1;
      }
    }

    const spawnPool = Array.isArray(arenaSpawns) && arenaSpawns.length > 0 ? arenaSpawns : ARENA_SPAWN_POINTS;
    const spawns = [...spawnPool].sort(() => Math.random() - 0.5);
    entries.forEach((e, idx) => {
      const sp = spawns[idx % spawns.length];
      e.spawnPos = [sp.x, sp.y, sp.z];
      e.spawnYaw = sp.yaw;
    });

    return {
      matchId: `match_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      bloodEnabled: settings.bloodEnabled !== false,
      difficulty: settings.botDifficulty || 'hard',
      scoreLimit: Number(settings.scoreLimit) || 20,
      matchDurationSec: Number(settings.matchDurationSec) || 300,
      isMultiplayer: participants.length > 1,
      combatants: entries,
    };
  }

  removeRemotePeer(peerId) {
    const c = this.combatantById.get(peerId);
    if (!c) return;
    for (let i = 0; i < this.botControllers.length; i += 1) {
      if (this.botControllers[i].enemy === c) {
        this.botControllers[i].enemy = null;
      }
    }
    c.dispose();
    this.combatantById.delete(peerId);
    this.combatants = this.combatants.filter((item) => item.id !== peerId);
    this._standingsVersion += 1;
    this._emitHudState(true);
  }

  // ---- Mobile Touch Controls API ----
  setTouchJoystick(x, y, sprint = false) {
    if (this.state !== 'playing') return;
    this.touchMoveX = THREE.MathUtils.clamp(x, -1, 1);
    this.touchMoveY = THREE.MathUtils.clamp(y, -1, 1);
    this.touchSprint = Boolean(sprint);
    if (this.touchSprint && this.touchCrouch) {
      this.touchCrouch = false;
    }
  }

  applyTouchLook(dx, dy) {
    if (this.state !== 'playing' || this.paused || !this.player?.alive) return;
    this.touchLooking = true;
    const cdx = Math.max(-90, Math.min(90, dx));
    const cdy = Math.max(-90, Math.min(90, dy));
    this._lastTouchDragAt = performance.now();
    this._lastTouchDragSpeed = Math.hypot(cdx, cdy);

    const canAds = this.adsDown && this.player.hasLeftArm() && this.player.hasRightArm();
    const assistTarget = this._findTouchAimTarget(0.986, 28);
    const stickyMult = assistTarget ? 0.72 : 1.0;

    const lookSens = 0.0044 * this.sensitivity * (canAds ? 0.62 : 1.0) * stickyMult;
    this.player.yaw -= cdx * lookSens;
    this.player.pitch = THREE.MathUtils.clamp(
      this.player.pitch - cdy * lookSens * 0.88,
      -1.45,
      1.45
    );
    this.weaponSystem.addSway(cdx * 1.4, cdy * 1.4);
  }

  setTouchLooking(active) {
    this.touchLooking = Boolean(active);
  }

  setTouchFire(down, isClick = false) {
    if (this.state !== 'playing') {
      this.mouseDown = false;
      return;
    }
    this.sound.init();
    this.mouseDown = Boolean(down);
    if (isClick && !this.paused) {
      this._tryPlayerFire(true);
    }
  }

  toggleTouchAds() {
    if (this.state !== 'playing' || this.paused || !this.player?.alive) return;
    if (
      this.player.activeWeapon === 'knife' ||
      this.player.activeWeapon === 'grenade' ||
      !this.player.hasLeftArm() ||
      !this.player.hasRightArm()
    ) {
      this.adsDown = false;
      return;
    }
    this.adsDown = !this.adsDown;
  }

  triggerTouchJump() {
    if (this.state !== 'playing' || this.paused || !this.player?.alive) return;
    if (this.touchCrouch) this.touchCrouch = false;
    this.jumpBufferTimer = 0.15;
  }

  toggleTouchCrouch() {
    if (this.state !== 'playing' || this.paused || !this.player?.alive) return;
    if (this.player.isLegCrippled()) return;
    this.touchCrouch = !this.touchCrouch;
  }

  triggerTouchReload() {
    if (this.state !== 'playing' || this.paused || !this.player?.alive) return;
    if (this.player.hasRightArm() && this.player.startReload()) {
      this.adsDown = false;
      this.sound.playReload();
    }
  }

  triggerTouchFrag() {
    if (this.state !== 'playing' || this.paused || !this.player?.alive) return;
    this._throwQuickGrenade();
  }

  toggleCameraView() {
    this._toggleCameraView();
  }

  switchWeapon(weaponId) {
    if (this.state !== 'playing' || this.paused) return;
    this._switchPlayerWeapon(weaponId);
  }

  resetTouchInputs() {
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchSprint = false;
    this.touchCrouch = false;
    this.touchLooking = false;
    this.mouseDown = false;
    this.adsDown = false;
  }

  // ---- Desktop Input Bindings ----
  _bindDesktopEvents() {
    this._onResize = () => {
      if (!this.container || this.disposed) return;
      const w = Math.max(1, this.container.clientWidth);
      const h = Math.max(1, this.container.clientHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      if (this.state === 'gameover') {
        this._gameoverRendered = false;
      }
    };

    this._onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      this.callbacks.onPointerLockChange?.(this.pointerLocked);
      if (!this.pointerLocked && this.state === 'playing' && !this.paused && !this.isTouchMode) {
        this._lastPointerUnlockAt = performance.now();
        this.mouseDown = false;
        this.adsDown = false;
        this.keys = {};
        this.callbacks.onPauseRequested?.();
      }
    };

    this._onMouseMove = (e) => {
      if (!this.pointerLocked || this.state !== 'playing' || this.paused || !this.player?.alive) return;
      const sens = 0.0021 * this.sensitivity * (this.adsDown ? 0.55 : 1.0);
      this.player.yaw -= e.movementX * sens;
      this.player.pitch = THREE.MathUtils.clamp(this.player.pitch - e.movementY * sens, -1.45, 1.45);
      this.weaponSystem.addSway(e.movementX, e.movementY);
    };

    this._onMouseDown = (e) => {
      if (this.isTouchMode || this.state !== 'playing' || this.paused) return;
      if (e.target !== this.canvas) return;
      this.sound.init();
      if (!this.pointerLocked) {
        this.requestPointerLock();
        return;
      }
      if (e.button === 0) {
        this.mouseDown = true;
        this._tryPlayerFire(true);
      } else if (e.button === 2) {
        this.adsDown = true;
      }
    };

    this._onMouseUp = (e) => {
      if (this.isTouchMode) return;
      if (e.button === 0) this.mouseDown = false;
      if (e.button === 2) this.adsDown = false;
    };

    this._onWheel = (e) => {
      if (this.isTouchMode || this.state !== 'playing' || this.paused || !this.player?.alive) return;
      if (!this.pointerLocked) return;
      const order = ['knife', 'rifle', 'grenade'];
      const cur = order.indexOf(this.player.activeWeapon);
      const step = e.deltaY > 0 ? 1 : -1;
      for (let i = 1; i <= order.length; i += 1) {
        const nextId = order[(cur + step * i + order.length) % order.length];
        if (this.player.canUseWeapon(nextId)) {
          this._switchPlayerWeapon(nextId);
          break;
        }
      }
    };

    this._onKeyDown = (e) => {
      if (this.state !== 'playing') return;
      if (e.code === 'Tab' && !this.paused) {
        e.preventDefault();
        this.callbacks.onScoreboardToggle?.(true);
        return;
      }

      if (e.code === 'Escape' && !e.repeat && !this.pointerLocked) {
        if (performance.now() - this._lastPointerUnlockAt < 180) return;
        (this.callbacks.onPauseToggle || this.callbacks.onPauseRequested)?.();
        return;
      }
      if (this.paused || !this.player?.alive) return;
      this.keys[e.code] = true;

      if (e.code === 'Digit1') this._switchPlayerWeapon('knife');
      else if (e.code === 'Digit2') this._switchPlayerWeapon('rifle');
      else if (e.code === 'Digit3') this._switchPlayerWeapon('grenade');
      else if (e.code === 'KeyR' && !e.repeat) {
        if (this.player.hasRightArm() && this.player.startReload()) {
          this.adsDown = false;
          this.sound.playReload();
        }
      } else if (e.code === 'KeyG' && !e.repeat) {
        this._throwQuickGrenade();
      } else if (e.code === 'KeyV' && !e.repeat) {
        this._toggleCameraView();
      } else if (e.code === 'Space' && !e.repeat) {
        this.jumpBufferTimer = 0.15;
      }
    };

    this._onKeyUp = (e) => {
      this.keys[e.code] = false;
      if (e.code === 'Tab' && this.state === 'playing') {
        this.callbacks.onScoreboardToggle?.(false);
      }
    };

    this._onContextMenu = (e) => e.preventDefault();

    this._onWindowBlur = () => {
      this.mouseDown = false;
      this.adsDown = false;
      this.keys = {};
      this.resetTouchInputs();
      this.callbacks.onScoreboardToggle?.(false);
    };

    this._onVisibilityChange = () => {
      const hidden = typeof document !== 'undefined' && document.hidden;
      this._pageHidden = hidden;
      this.sound?.setPaused(this.paused || hidden);
      if (hidden) {
        this._onWindowBlur();
      } else {
        this.lastTime = performance.now();
      }
    };

    this._onContextLost = (e) => {
      e.preventDefault();
      this._contextLost = true;
    };

    this._onContextRestored = () => {
      this._contextLost = false;
      this.lastTime = performance.now();
      if (this.renderer.shadowMap) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    };

    window.addEventListener('resize', this._onResize);
    window.addEventListener('blur', this._onWindowBlur);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('wheel', this._onWheel, { passive: true });
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    this.canvas.addEventListener('contextmenu', this._onContextMenu);
    this.canvas.addEventListener('webglcontextlost', this._onContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this._onContextRestored, false);
  }

  _toggleCameraView() {
    if (this.state !== 'playing') return;
    this.thirdPerson = !this.thirdPerson;
    if (this.player) {
      if (this.player.charInst) {
        this.player.charInst.root.visible = this.thirdPerson && this.player.alive;
      }
      this.weaponSystem.setActiveViewmodel(this.player.activeWeapon, !this.thirdPerson && this.player.alive);
      if (this.thirdPerson) {
        this.tpsCamDist = 2.15;
        this.tpsAdsAlpha = 0;
        this.tpsRecoilZ = 0;
        this._tpsRightOff = 0.46;
        this._tpsUpOff = 0.18;
      }
    }
    this.sound.playSwitch();
    this._emitHudState(true);
  }

  _switchPlayerWeapon(weaponId) {
    if (!this.player?.alive) return;
    if (this.player.switchWeapon(weaponId)) {
      this.sound.stopReload();
      this.adsDown = false;
      this.weaponSystem.setActiveViewmodel(weaponId, !this.thirdPerson);
      this.weaponSystem.triggerSwitch();
      this.sound.playSwitch();
      if (
        weaponId === 'rifle' &&
        this.player.ammo.rifle.mag <= 0 &&
        this.player.ammo.rifle.reserve > 0 &&
        this.player.hasRightArm() &&
        this.player.startReload()
      ) {
        this.sound.playReload();
      }
      this._emitHudState(true);
    }
  }

  _findTouchAimTarget(minCos = 0.985, maxRange = 28) {
    if (!this.isTouchMode || !this.player?.alive) return null;
    if (
      this._touchAimCacheFrame === this._frameId &&
      this._touchAimCacheCos === minCos &&
      this._touchAimCacheRange === maxRange
    ) {
      return this._touchAimCacheRes;
    }

    const { origin: aimOrigin, dir: aimDir } = this._getPlayerAimRay();
    const eye = _touchEye.copy(aimOrigin);
    const camDir = _touchCamDir.copy(aimDir);
    let best = null;
    let bestScore = minCos;

    for (let i = 0; i < this.combatants.length; i += 1) {
      const c = this.combatants[i];
      if (c === this.player || !c.alive) continue;
      const drop = c.getStanceDrop();
      _touchPt.set(c.pos.x, c.pos.y + 1.24 - (c.crouchAlpha || 0) * 0.38 - drop, c.pos.z);
      _touchToBot.subVectors(_touchPt, eye);
      const dist = _touchToBot.length();
      if (dist < 0.8 || dist > maxRange) continue;
      _touchToBot.divideScalar(dist);
      const dot = camDir.dot(_touchToBot);
      if (dot > bestScore) {
        const wall = this.arena.raycast(eye, _touchToBot, dist, _rayHitScratch);
        if (!wall || wall.distance >= dist - 0.35) {
          bestScore = dot;
          const out = this._touchAimTargetObj;
          out.combatant = c;
          out.aimPt.copy(_touchPt);
          out.dirTo.copy(_touchToBot);
          out.dist = dist;
          out.dot = dot;
          best = out;
        }
      }
    }

    this._touchAimCacheFrame = this._frameId;
    this._touchAimCacheCos = minCos;
    this._touchAimCacheRange = maxRange;
    this._touchAimCacheRes = best;
    return best;
  }

  _applyTouchAimMagnetism(dt) {
    const p = this.player;
    if (!this.isTouchMode || !p?.alive || p.activeWeapon === 'grenade') return;
    if (!this.mouseDown && !this.adsDown) return;

    const isKnife = p.activeWeapon === 'knife';
    const minCos = isKnife ? 0.94 : 0.985;
    const range = isKnife ? 3.5 : 28;
    const target = this._findTouchAimTarget(minCos, range);
    if (!target) return;

    // Pull relative to player's own eye so 3P boom offset never introduces parallax oscillation
    const eyeHeight = Math.max(0.45, 1.60 - p.crouchAlpha * 0.58 - p.getStanceDrop());
    _touchEye.set(p.pos.x, p.pos.y + eyeHeight, p.pos.z);
    _touchDelta.subVectors(target.aimPt, _touchEye);
    const desiredYaw = Math.atan2(-_touchDelta.x, -_touchDelta.z);
    const desiredPitch = THREE.MathUtils.clamp(
      Math.atan2(_touchDelta.y, Math.max(0.01, Math.hypot(_touchDelta.x, _touchDelta.z))),
      -1.42,
      1.42
    );

    let dyaw = desiredYaw - p.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;

    const activelySwiping =
      performance.now() - this._lastTouchDragAt < 120 && this._lastTouchDragSpeed > 2.5;
    const baseStrength = this.mouseDown ? 3.4 : 2.0;
    const strength = activelySwiping ? baseStrength * 0.30 : baseStrength;
    const alpha = 1 - Math.exp(-strength * dt);
    p.yaw += dyaw * alpha;
    p.pitch = THREE.MathUtils.clamp(
      THREE.MathUtils.lerp(p.pitch, desiredPitch, alpha * 0.75),
      -1.45,
      1.45
    );
  }

  _pickBestSpawn() {
    let best = this.arena.spawns[0];
    let bestMinD2 = -1;
    for (let i = 0; i < this.arena.spawns.length; i += 1) {
      const sp = this.arena.spawns[i];
      let minD2 = Infinity;
      for (let j = 0; j < this.combatants.length; j += 1) {
        const c = this.combatants[j];
        if (!c.alive) continue;
        const d2 = c.pos.distanceToSquared(sp.position);
        if (d2 < minD2) minD2 = d2;
      }
      if (minD2 > bestMinD2) {
        bestMinD2 = minD2;
        best = sp;
      }
    }
    return best;
  }

  _getPlayerAimRay() {
    const p = this.player;
    if (!this.thirdPerson) {
      _aimOutOrigin.copy(this.camera.position);
      _aimOutDir.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
      return _aimRayOut;
    }

    const eyeHeight = Math.max(0.45, 1.60 - p.crouchAlpha * 0.58 - p.getStanceDrop());
    const origin = _aimOrigin.set(p.pos.x, p.pos.y + eyeHeight, p.pos.z);
    const camOrigin = _aimCamPos.copy(this.camera.position);
    const camDir = _aimCamDir.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const actualCamDist = this.tpsActualDist ?? this.tpsCamDist;
    const minOffset = Math.max(0.35, actualCamDist * 0.85);
    const rayStart = _aimRayStart.copy(camOrigin).addScaledVector(camDir, minOffset);

    const wallHit = this.arena.raycast(rayStart, camDir, 80, _rayHitScratch);
    let bestDist = wallHit ? wallHit.distance : 80;
    for (let i = 0; i < this.combatants.length; i += 1) {
      const other = this.combatants[i];
      if (other === p || !other.alive) continue;
      const res = other.raycastHit(rayStart, camDir, bestDist, _combatantHitScratch);
      if (res && res.distance < bestDist) bestDist = res.distance;
    }

    const aimPoint = rayStart.addScaledVector(camDir, bestDist);
    _aimOutOrigin.copy(origin);
    _aimOutDir.subVectors(aimPoint, origin).normalize();
    return _aimRayOut;
  }

  _tryPlayerFire(isClick) {
    const p = this.player;
    if (!p || !p.alive || !p.canAttack() || p.isReloading || p.fireCooldown > 0) return;
    const st = WEAPON_STATS[p.activeWeapon];
    const am = p.ammo[p.activeWeapon];
    if (am.mag <= 0) {
      if (am.reserve > 0 && p.startReload()) {
        this.adsDown = false;
        this.sound.playReload();
      } else if (isClick || st.auto) {
        this._switchPlayerWeapon('knife');
      }
      return;
    }
    if (!isClick && !st.auto) return;

    const { origin, dir } = this._getPlayerAimRay();

    if (p.activeWeapon === 'grenade') {
      this._throwGrenade(p, origin, dir);
      if (p.ammo.grenade.mag <= 0) {
        if (this._grenadeSwitchTimer) clearTimeout(this._grenadeSwitchTimer);
        this._grenadeSwitchTimer = setTimeout(() => {
          this._grenadeSwitchTimer = null;
          if (
            !this.disposed &&
            this.state === 'playing' &&
            this.player?.alive &&
            this.player.activeWeapon === 'grenade' &&
            this.player.ammo.grenade.mag <= 0
          ) {
            this._switchPlayerWeapon(this.player.ammo.rifle.mag > 0 ? 'rifle' : 'knife');
          }
        }, 280);
      }
      return;
    }

    if (p.activeWeapon === 'knife' && p.grounded && !p.isLegCrippled()) {
      _bleedVel.set(dir.x, 0, dir.z).normalize();
      p.vel.addScaledVector(_bleedVel, 4.2);
    }

    const effectiveAds = this.adsDown && p.hasLeftArm() && p.hasRightArm();
    this._executeFire(p, origin, dir, effectiveAds);

    // Auto-reload at 0 magazine ammo when reserve ammo remains
    if (p.activeWeapon === 'rifle' && am.mag <= 0 && am.reserve > 0 && p.hasRightArm() && !p.isReloading) {
      if (p.startReload()) {
        this.adsDown = false;
        this.sound.playReload();
      }
    }
  }

  _throwQuickGrenade() {
    const p = this.player;
    if (!p || !p.alive || !p.hasRightArm() || p.isReloading || p.fireCooldown > 0) return;
    if (!p.ammo.grenade || p.ammo.grenade.mag <= 0) return;
    const { origin, dir } = this._getPlayerAimRay();
    this._throwGrenade(p, origin, dir);
    if (p.activeWeapon === 'grenade' && p.ammo.grenade.mag <= 0) {
      if (this._grenadeSwitchTimer) clearTimeout(this._grenadeSwitchTimer);
      this._grenadeSwitchTimer = setTimeout(() => {
        this._grenadeSwitchTimer = null;
        if (
          !this.disposed &&
          this.state === 'playing' &&
          this.player?.alive &&
          this.player.activeWeapon === 'grenade' &&
          this.player.ammo.grenade.mag <= 0
        ) {
          this._switchPlayerWeapon(this.player.ammo.rifle.mag > 0 ? 'rifle' : 'knife');
        }
      }, 280);
    }
  }

  _throwGrenade(thrower, origin, dir) {
    const am = thrower.ammo.grenade;
    if (!am || am.mag <= 0) return;
    if (thrower.spawnProtectTimer > 0) thrower.spawnProtectTimer = 0;
    am.mag -= 1;
    thrower.fireCooldown = 0.65;

    const distToPlayer = thrower.isPlayer || !this.player ? 0 : thrower.pos.distanceTo(this.player.pos);
    const audioGain = thrower.isPlayer ? 1.0 : Math.max(0, 1.0 - distToPlayer / 30);
    this.sound.playGrenadePin(audioGain);

    if (thrower.isPlayer) {
      if (thrower.activeWeapon === 'grenade') this.weaponSystem.triggerFireFX('grenade');
      else this.weaponSystem.switchDrop = Math.max(this.weaponSystem.switchDrop, 0.14);
    }
    if (thrower.animator) thrower.animator.triggerSlash();

    if (this.isMultiplayer && !this.isHost && thrower.isPlayer) {
      this._sendNet(
        {
          type: 'c_grenade',
          origin: [origin.x, origin.y, origin.z],
          dir: [dir.x, dir.y, dir.z],
          vel: [thrower.vel.x, thrower.vel.y, thrower.vel.z],
        },
        'control',
        this.options.hostId
      );
      return;
    }

    const nearWall = this.arena.raycast(origin, dir, 0.65, _rayHitScratch);
    const fwdOffset = nearWall ? Math.max(0.10, nearWall.distance - 0.16) : 0.52;
    const spawnPos = origin.clone().addScaledVector(dir, fwdOffset);
    spawnPos.y -= 0.06;
    const gid = this.isMultiplayer ? this._nextGrenadeId++ : null;
    this.weaponSystem.spawnGrenade(spawnPos, dir, thrower, thrower.vel, gid);

    if (this.isMultiplayer && this.isHost) {
      this._sendNet(
        {
          type: 'ev_grenade',
          gid,
          throwerId: thrower.id,
          pos: [spawnPos.x, spawnPos.y, spawnPos.z],
          dir: [dir.x, dir.y, dir.z],
          vel: [thrower.vel.x, thrower.vel.y, thrower.vel.z],
        },
        'control'
      );
    }
  }

  _detonateGrenade(g) {
    if (this.isMultiplayer && !this.isHost) {
      if (g.gid != null && this._explodedGids.has(g.gid)) return;
      if (g.gid != null) this._explodedGids.add(g.gid);
      const distToPlayer = this.player ? g.pos.distanceTo(this.player.pos) : 30;
      const audioGain = Math.max(0, 1.0 - distToPlayer / 38);
      this.sound.playExplosion(audioGain);
      if (distToPlayer < 16) {
        this.camShake = Math.min(0.14, this.camShake + (1 - distToPlayer / 16) * 0.11);
      }
      return;
    }

    if (this.isMultiplayer && this.isHost && g.gid != null) {
      this._explodedGids.add(g.gid);
      this._sendNet(
        { type: 'ev_explode', gid: g.gid, pos: [g.pos.x, g.pos.y, g.pos.z] },
        'control'
      );
    }

    const distToPlayer = this.player ? g.pos.distanceTo(this.player.pos) : 30;
    this.sound.playExplosion(Math.max(0, 1.0 - distToPlayer / 38));
    if (distToPlayer < 16) {
      this.camShake = Math.min(0.14, this.camShake + (1 - distToPlayer / 16) * 0.11);
    }

    const blastCenter = g.pos.clone().add(new THREE.Vector3(0, 0.22, 0));
    const radius = 6.2;
    const st = WEAPON_STATS.grenade;

    for (let i = 0; i < this.combatants.length; i += 1) {
      const c = this.combatants[i];
      if (!c.alive || c.spawnProtectTimer > 0) continue;
      const torso = new THREE.Vector3(
        c.pos.x,
        c.pos.y + 1.05 - (c.crouchAlpha || 0) * 0.35 - c.getStanceDrop(),
        c.pos.z
      );
      const delta = torso.clone().sub(blastCenter);
      const dist = delta.length();
      if (dist > radius) continue;

      const dir = delta.clone().divideScalar(Math.max(0.01, dist));
      const wall = dist > 0.45 ? this.arena.raycast(blastCenter, dir, dist - 0.25, _rayHitScratch) : null;
      if (wall && wall.distance < dist - 0.35) continue;

      const falloff = Math.max(0.18, 1.0 - (dist / radius) * 0.82);
      const rawDmg = st.damage * falloff * (c === g.thrower ? 0.55 : 1.0);
      c.lastAttacker = g.thrower;
      const res = c.applyDamage(rawDmg);

      const blastDir = dir.clone();
      blastDir.y = Math.max(0.28, blastDir.y + 0.35);
      blastDir.normalize();

      if (c.isPlayer) {
        this.sound.playHurt();
        this.callbacks.onHudEvent?.({
          type: 'damage',
          attackerPos: { x: blastCenter.x, z: blastCenter.z },
          playerPos: { x: this.player.pos.x, z: this.player.pos.z },
          playerYaw: this.player.yaw,
        });
      }

      if (g.thrower?.isPlayer && c !== this.player) {
        this.sound.playHitmarker(false, res.killed);
        this.callbacks.onHudEvent?.({ type: 'hitmarker', isKill: res.killed });
      }

      if (res.killed) {
        const zones = ['leftArm', 'rightArm', 'leftLeg', 'rightLeg', 'head'];
        const hitInfo = {
          point: torso,
          dir: blastDir,
          zone: zones[Math.floor(Math.random() * zones.length)],
          dist,
          headshot: false,
        };
        const killer = c === g.thrower ? c : g.thrower;
        this._handleKill(killer, c, hitInfo, st);
      } else if (res.actualDmg > 0) {
        const kb = st.hitKnockback * falloff;
        c.vel.addScaledVector(blastDir, kb);
        if (this.bloodEnabled) {
          this.ragdolls.spawnBloodBurst(torso, blastDir.clone().multiplyScalar(3.5), 6, false);
        } else {
          this.weaponSystem.spawnImpactSparks(torso, blastDir, 5);
        }

        if (this.isMultiplayer && this.isHost) {
          this._sendNet(
            {
              type: 'ev_damage',
              shooterId: g.thrower?.id || null,
              victimId: c.id,
              weaponId: 'grenade',
              hp: c.hp,
              point: [torso.x, torso.y, torso.z],
              dir: [blastDir.x, blastDir.y, blastDir.z],
              headshot: false,
              actualDmg: res.actualDmg,
              knockback: kb,
              isBlast: true,
              blastCenter: [blastCenter.x, blastCenter.y, blastCenter.z],
            },
            'control'
          );
        }

        if (this.bloodEnabled && res.actualDmg >= 35 && c.charInst) {
          const intact = ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'].filter(
            (z) => !c.charInst.severedZones.has(z)
          );
          if (intact.length > 0 && (rawDmg >= 55 || Math.random() < 0.65)) {
            const z = intact[Math.floor(Math.random() * intact.length)];
            if (c.recordLimbDamage(z, 30)) {
              this._severCombatantLimb(c, z, torso, blastDir, st.impulse * 0.85, g.thrower);
            }
          }
        }
      }
    }
  }

  _severCombatantLimb(victim, zone, hitPoint, dir, impulse, shooter, broadcast = true) {
    if (!this.bloodEnabled || !victim?.charInst) return false;
    const boneName = LIMB_ZONES[zone]?.rootBone;
    const limbPos = new THREE.Vector3();
    const bone = boneName ? victim.charInst.bones[boneName] : null;
    if (bone) bone.getWorldPosition(limbPos);
    else limbPos.copy(hitPoint);

    if (!this.charFactory.severLimbOnSkeleton(victim.charInst, zone)) return false;

    victim.bleedRate += 4.5;
    if (shooter && shooter !== victim) shooter.gibs += 1;

    const launchVel = dir.clone().multiplyScalar(impulse * 0.72);
    this.ragdolls.spawnSeveredLimb(victim.charInst, zone, limbPos, launchVel);
    this.sound.playGore(shooter?.isPlayer || victim.isPlayer ? 1.0 : 0.55);

    if (zone === 'rightArm') {
      if (victim.charInst.weaponMount) {
        while (victim.charInst.weaponMount.children.length > 0) {
          victim.charInst.weaponMount.remove(victim.charInst.weaponMount.children[0]);
        }
      }
      const dropped = this.weaponSystem.createThirdPersonModel(victim.activeWeapon);
      this.ragdolls.spawnDroppedWeapon(dropped, limbPos, victim.vel, launchVel);

      victim.isReloading = false;
      victim.reloadTimer = 0;

      if (victim.hasLeftArm()) {
        victim.activeWeapon = 'knife';
        victim.fireCooldown = Math.max(victim.fireCooldown, 0.22);
        this.weaponSystem.attachToCharacterHand(victim.charInst, 'knife', 'left');
        if (victim.isPlayer) {
          this.sound.stopReload();
          this.adsDown = false;
          this.weaponSystem.setActiveViewmodel('knife', !this.thirdPerson);
          this.weaponSystem.triggerSwitch();
        }
      } else {
        if (victim.charInst.leftWeaponMount) {
          while (victim.charInst.leftWeaponMount.children.length > 0) {
            victim.charInst.leftWeaponMount.remove(victim.charInst.leftWeaponMount.children[0]);
          }
        }
        if (victim.isPlayer) {
          this.sound.stopReload();
          this.adsDown = false;
          this.weaponSystem.setActiveViewmodel(victim.activeWeapon, false);
        }
      }
    } else if (zone === 'leftArm') {
      if (victim.isPlayer) this.adsDown = false;
      if (!victim.hasRightArm()) {
        if (victim.charInst.leftWeaponMount) {
          while (victim.charInst.leftWeaponMount.children.length > 0) {
            victim.charInst.leftWeaponMount.remove(victim.charInst.leftWeaponMount.children[0]);
          }
        }
        const droppedKnife = this.weaponSystem.createThirdPersonModel('knife');
        this.ragdolls.spawnDroppedWeapon(droppedKnife, limbPos, victim.vel, launchVel);
        if (victim.isPlayer) {
          this.weaponSystem.setActiveViewmodel(victim.activeWeapon, false);
        }
      }
    }

    const partNames = {
      leftArm: 'LEFT ARM',
      rightArm: 'RIGHT ARM',
      leftLeg: 'LEFT LEG',
      rightLeg: 'RIGHT LEG',
    };

    if (victim.isPlayer) {
      this.camShake = Math.min(0.12, this.camShake + 0.085);
      const effectTag =
        zone === 'rightArm'
          ? victim.hasLeftArm()
            ? ' · LEFT-HAND KNIFE ONLY!'
            : ' · DISARMED!'
          : zone === 'leftArm'
            ? !victim.hasRightArm()
              ? ' · DISARMED!'
              : ' · UNSTEADY AIM!'
            : victim.hasBothLegsSevered()
              ? ' · IMMOBILIZED!'
              : ' · CRIPPLED!';
      this.callbacks.onHudEvent?.({
        type: 'banner',
        text: `YOUR ${partNames[zone] || 'LIMB'} WAS SEVERED${effectTag}`,
      });
    } else if (shooter?.isPlayer) {
      this.callbacks.onHudEvent?.({
        type: 'banner',
        text: `SEVERED ${victim.name}'S ${partNames[zone] || 'LIMB'}!`,
      });
    }

    if (broadcast && this.isMultiplayer && this.isHost) {
      this._sendNet(
        {
          type: 'ev_sever',
          victimId: victim.id,
          shooterId: shooter?.id || null,
          zone,
          point: [hitPoint.x, hitPoint.y, hitPoint.z],
          dir: [dir.x, dir.y, dir.z],
          impulse,
          bleedRate: victim.bleedRate,
          shooterGibs: shooter ? shooter.gibs : 0,
        },
        'control'
      );
    }

    return true;
  }

  _executeFire(shooter, origin, baseDir, isADS = false, dmgMult = 1.0, cooldownMult = 1.0) {
    const st = WEAPON_STATS[shooter.activeWeapon];
    const am = shooter.ammo[shooter.activeWeapon];
    if (shooter.spawnProtectTimer > 0) shooter.spawnProtectTimer = 0;
    if (am.mag !== Infinity) am.mag = Math.max(0, am.mag - 1);
    shooter.fireCooldown = st.fireRate * cooldownMult;

    const distToPlayer = shooter.isPlayer || !this.player ? 0 : shooter.pos.distanceTo(this.player.pos);
    const audioGain = shooter.isPlayer ? 1.0 : Math.max(0, 1.0 - distToPlayer / 34);

    if (shooter.activeWeapon === 'rifle') this.sound.playRifle(audioGain);
    else this.sound.playKnifeSlash(audioGain);

    if (shooter.isPlayer) {
      const crouchFactor = 1 - (shooter.crouchAlpha || 0) * 0.22;
      const oneHandPitch = shooter.hasLeftArm() ? 1.0 : 1.45;
      const oneHandYaw = shooter.hasLeftArm() ? 1.0 : 1.75;
      const tpsPitchBoost = this.thirdPerson ? 1.25 : 1.0;
      const tpsYawBoost = this.thirdPerson ? 1.2 : 1.0;
      const tpsShakeMult = this.thirdPerson ? 1.45 : 1.0;

      this.weaponSystem.triggerFireFX(
        shooter.activeWeapon,
        this.thirdPerson ? shooter.charInst : null,
        shooter.isLeftHandKnifeOnly()
      );
      this.camRecoilPitch += st.recoilPitch * (isADS ? 0.68 : 1.0) * crouchFactor * oneHandPitch * tpsPitchBoost;
      this.camRecoilYaw += (Math.random() - 0.5) * st.recoilYaw * crouchFactor * oneHandYaw * tpsYawBoost;
      this.camShake = Math.min(0.05 * tpsShakeMult, this.camShake + (st.id === 'rifle' ? 0.01 : 0.02) * tpsShakeMult);
      if (this.thirdPerson && st.id === 'rifle') {
        this.tpsRecoilZ = Math.min(0.22, this.tpsRecoilZ + 0.028);
      }
    }
    if (shooter.animator) {
      if (shooter.activeWeapon === 'knife') shooter.animator.triggerSlash();
      else shooter.animator.triggerFire(0.55);
    }

    let muzzleStart;
    if (shooter.isPlayer && !this.thirdPerson) {
      muzzleStart = this.weaponSystem.getMuzzleWorldPos(shooter.activeWeapon, origin, baseDir, _fireMuzzle);
    } else if (shooter.charInst?._cachedMuzzlePoint) {
      shooter.charInst.root.updateMatrixWorld(true);
      muzzleStart = shooter.charInst._cachedMuzzlePoint.getWorldPosition(_fireMuzzle);
    } else if (shooter.charInst?.weaponMount) {
      shooter.charInst.root.updateMatrixWorld(true);
      const mp = shooter.charInst.weaponMount.getObjectByName('MuzzlePoint');
      if (mp) {
        shooter.charInst._cachedMuzzlePoint = mp;
        muzzleStart = mp.getWorldPosition(_fireMuzzle);
      } else {
        muzzleStart = _fireMuzzle.copy(origin).addScaledVector(baseDir, 0.5).setY(_fireMuzzle.y - 0.18);
      }
    } else {
      muzzleStart = _fireMuzzle.copy(origin).addScaledVector(baseDir, 0.5).setY(_fireMuzzle.y - 0.18);
    }

    if (shooter.isPlayer && this.thirdPerson && st.id !== 'knife') {
      this.weaponSystem.triggerThirdPersonFlash(muzzleStart, baseDir);
    }

    let anyHit = false;
    let anyHeadshot = false;
    const oneHandSpread = shooter.isPlayer && !shooter.hasLeftArm() ? 0.038 : 0;
    const spreadAmt =
      ((isADS ? st.adsSpread : st.spread) + oneHandSpread) * (1 - (shooter.crouchAlpha || 0) * 0.22);

    const victimHits = this._singleVictimHits;
    victimHits.clear();
    const collectTracers = this.isMultiplayer && st.id !== 'knife';
    const tracerSegments = collectTracers ? [] : null;

    const dir = _fireDir.copy(baseDir);
    if (spreadAmt > 0) {
      dir.x += (Math.random() - 0.5) * spreadAmt * 2;
      dir.y += (Math.random() - 0.5) * spreadAmt * 2;
      dir.z += (Math.random() - 0.5) * spreadAmt * 2;
      dir.normalize();
    }

    const wallHit = this.arena.raycast(origin, dir, st.range, _rayHitScratch);
    let maxT = wallHit ? wallHit.distance : st.range;
    let hitTarget = null;
    let hitRes = null;

    for (let i = 0; i < this.combatants.length; i += 1) {
      const other = this.combatants[i];
      if (other === shooter || !other.alive) continue;
      const res = other.raycastHit(origin, dir, maxT, _combatantHitScratch);
      if (res && res.distance < maxT) {
        maxT = res.distance;
        hitTarget = other;
        _bestHitScratch.distance = res.distance;
        _bestHitScratch.point.copy(res.point);
        _bestHitScratch.zone = res.zone;
        hitRes = _bestHitScratch;
      }
    }

    // Touch-only subtle bullet magnetism
    if (!hitTarget && this.isTouchMode && shooter.isPlayer && st.id !== 'knife') {
      let bestMagDot = 0.9988;
      for (let i = 0; i < this.combatants.length; i += 1) {
        const other = this.combatants[i];
        if (other === shooter || !other.alive) continue;
        const drop = other.getStanceDrop();
        _magChest.set(
          other.pos.x,
          other.pos.y + 1.18 - (other.crouchAlpha || 0) * 0.35 - drop,
          other.pos.z
        );
        _magTo.subVectors(_magChest, origin);
        const dist = _magTo.length();
        if (dist > maxT || dist < 0.5) continue;
        _magTo.divideScalar(dist);
        const dot = dir.dot(_magTo);
        if (dot > bestMagDot) {
          const snapRes = other.raycastHit(origin, _magTo, maxT, _combatantHitScratch);
          if (snapRes && snapRes.distance < maxT) {
            bestMagDot = dot;
            maxT = snapRes.distance;
            hitTarget = other;
            _bestHitScratch.distance = snapRes.distance;
            _bestHitScratch.point.copy(snapRes.point);
            _bestHitScratch.zone = snapRes.zone;
            hitRes = _bestHitScratch;
          }
        }
      }
    }

    // Wide melee cone fallback for reliable knife hits
    if (!hitTarget && st.id === 'knife') {
      let bestMeleeDist = st.range;
      for (let i = 0; i < this.combatants.length; i += 1) {
        const other = this.combatants[i];
        if (other === shooter || !other.alive) continue;
        const drop = other.getStanceDrop();
        _meleeTorso.set(other.pos.x, other.pos.y + 1.15 - drop, other.pos.z);
        _meleeTo.subVectors(_meleeTorso, origin);
        const dist = _meleeTo.length();
        if (dist > bestMeleeDist) continue;
        _meleeFwd.copy(_meleeTo).divideScalar(Math.max(0.001, dist));
        if (_meleeFwd.dot(baseDir) < 0.72) continue;

        const wallBlock = this.arena.raycast(origin, _meleeFwd, dist, _rayHitWallBlockScratch);
        if (wallBlock && wallBlock.distance < dist - 0.15) continue;

        _meleeHead.set(other.pos.x, other.pos.y + 1.56 - drop, other.pos.z);
        _meleeTo.subVectors(_meleeHead, origin).normalize();
        const isHeadSlash = _meleeTo.dot(baseDir) > 0.91;

        bestMeleeDist = dist;
        hitTarget = other;
        _bestHitScratch.distance = dist;
        _bestHitScratch.point.copy(isHeadSlash ? _meleeHead : _meleeTorso);
        _bestHitScratch.zone = isHeadSlash ? 'head' : 'chest';
        hitRes = _bestHitScratch;
      }
    }

    if (hitTarget && hitRes) {
      anyHit = true;
      const isHead = hitRes.zone === 'head';
      if (isHead) anyHeadshot = true;
      const dmg = st.damage * (isHead ? st.headMult : 1.0) * dmgMult;
      victimHits.set(hitTarget, {
        dmg,
        zone: hitRes.zone,
        point: hitRes.point,
        dir: _fireOrigin.copy(dir),
        dist: hitRes.distance,
        headshot: isHead,
      });

      if (hitTarget.spawnProtectTimer <= 0) {
        if (this.bloodEnabled) {
          this.ragdolls.spawnBloodBurst(hitRes.point, _bleedVel.copy(dir).multiplyScalar(3.0), 6, false);
        } else {
          this.weaponSystem.spawnImpactSparks(hitRes.point, _bleedVel.copy(dir).negate(), 6);
        }
      }

      if (st.id !== 'knife') {
        const tracerOrigin = hitRes.distance < 0.75 ? _fireEndPt.copy(origin).lerp(muzzleStart, 0.35) : muzzleStart;
        this.weaponSystem.spawnTracer(tracerOrigin, hitRes.point, st.tracerColor);
        if (collectTracers) {
          tracerSegments.push({ end: [hitRes.point.x, hitRes.point.y, hitRes.point.z], wallNormal: null });
        }
      }
    } else {
      const endPt = wallHit ? wallHit.point : _fireEndPt.copy(origin).addScaledVector(dir, st.range);
      if (st.id !== 'knife') {
        const tracerOrigin = wallHit && wallHit.distance < 0.75 ? _fireOrigin.copy(origin).lerp(muzzleStart, 0.35) : muzzleStart;
        this.weaponSystem.spawnTracer(tracerOrigin, endPt, st.tracerColor);
        if (collectTracers) {
          tracerSegments.push({
            end: [endPt.x, endPt.y, endPt.z],
            wallNormal: wallHit ? [wallHit.normal.x, wallHit.normal.y, wallHit.normal.z] : null,
          });
        }
      }
      if (wallHit) {
        this.weaponSystem.spawnImpactSparks(wallHit.point, wallHit.normal, 5);
        this.sound.playImpact(audioGain * 0.7);
      }
    }

    if (shooter.isPlayer && this.thirdPerson && st.id === 'rifle') {
      this.fovKick = Math.min(5.5, this.fovKick + 1.1);
    }

    if (this.isMultiplayer && !this.isHost && shooter.isPlayer) {
      const hits = [];
      let anyVulnerableHit = false;
      for (const [victim, info] of victimHits.entries()) {
        if (victim.spawnProtectTimer <= 0) anyVulnerableHit = true;
        hits.push({
          victimId: victim.id,
          dmg: info.dmg,
          zone: info.zone,
          point: [info.point.x, info.point.y, info.point.z],
          dir: [info.dir.x, info.dir.y, info.dir.z],
          dist: info.dist,
          headshot: info.headshot,
        });
      }
      victimHits.clear();
      this._sendNet(
        {
          type: 'c_fire',
          weapon: shooter.activeWeapon,
          muzzle: [muzzleStart.x, muzzleStart.y, muzzleStart.z],
          dir: [baseDir.x, baseDir.y, baseDir.z],
          tracers: tracerSegments,
          hits,
        },
        'control',
        this.options.hostId
      );
      if (anyHit && anyVulnerableHit) {
        if (st.id === 'knife') {
          this.sound.playKnifeHit();
          this.camShake = Math.min(0.06, this.camShake + 0.022);
        }
        this.sound.playHitmarker(anyHeadshot, false);
        this.callbacks.onHudEvent?.({ type: 'hitmarker', isKill: false });
      }
      return;
    }

    if (this.isMultiplayer && this.isHost) {
      this._sendNet(
        {
          type: 'ev_fire',
          shooterId: shooter.id,
          weapon: shooter.activeWeapon,
          muzzle: [muzzleStart.x, muzzleStart.y, muzzleStart.z],
          dir: [baseDir.x, baseDir.y, baseDir.z],
          tracers: tracerSegments,
        },
        'control'
      );
    }

    const { anyKill, anyDamaged } = this._applyAuthoritativeHits(shooter, st, victimHits, true);
    victimHits.clear();
    if (shooter.isPlayer && anyDamaged) {
      if (st.id === 'knife') {
        this.sound.playKnifeHit();
        this.camShake = Math.min(0.06, this.camShake + 0.022);
      }
      this.sound.playHitmarker(anyHeadshot, anyKill);
      this.callbacks.onHudEvent?.({ type: 'hitmarker', isKill: anyKill });
    }
  }

  _applyAuthoritativeHits(shooter, st, victimHits, skipImpactFx = false) {
    let anyKill = false;
    let anyDamaged = false;
    for (const [victim, info] of victimHits.entries()) {
      victim.lastAttacker = shooter;
      const result = victim.applyDamage(info.dmg);

      if (result.actualDmg > 0 && this.bloodEnabled) {
        const wallBehind = this.arena.raycast(info.point, info.dir, 2.4, _rayHitScratch);
        if (wallBehind && wallBehind.distance < 2.4) {
          this.ragdolls.spawnWallBloodSplatter(wallBehind.point, wallBehind.normal, 0.68);
        }
      }

      if (result.actualDmg > 0 && victim.isPlayer) {
        this.sound.playHurt();
        this.camShake = Math.min(0.06, this.camShake + 0.025);
        this.callbacks.onHudEvent?.({
          type: 'damage',
          attackerPos: { x: shooter.pos.x, z: shooter.pos.z },
          playerPos: { x: this.player.pos.x, z: this.player.pos.z },
          playerYaw: this.player.yaw,
        });
      }

      if (result.killed) {
        anyKill = true;
        anyDamaged = true;
        this._handleKill(shooter, victim, info, st);
      } else if (result.actualDmg > 0) {
        anyDamaged = true;
        const kb = st.hitKnockback || 1.5;
        victim.vel.x += info.dir.x * kb;
        victim.vel.z += info.dir.z * kb;
        if (!skipImpactFx) {
          if (this.bloodEnabled) {
            this.ragdolls.spawnBloodBurst(info.point, _bleedVel.copy(info.dir).multiplyScalar(3.4), 6, false);
          } else {
            this.weaponSystem.spawnImpactSparks(info.point, _bleedVel.copy(info.dir).negate(), 5);
          }
        }

        if (this.isMultiplayer && this.isHost) {
          this._sendNet(
            {
              type: 'ev_damage',
              shooterId: shooter.id,
              victimId: victim.id,
              weaponId: st.id,
              hp: victim.hp,
              point: [info.point.x, info.point.y, info.point.z],
              dir: [info.dir.x, info.dir.y, info.dir.z],
              headshot: !!info.headshot,
              actualDmg: result.actualDmg,
              knockback: kb,
              isBlast: false,
            },
            'control'
          );
        }

        if (this.bloodEnabled && victim.charInst && victim.recordLimbDamage(info.zone, info.dmg)) {
          this._severCombatantLimb(victim, info.zone, info.point, info.dir, st.impulse, shooter);
        }
      }
    }
    return { anyKill, anyDamaged };
  }

  _handleKill(killer, victim, hitInfo, weaponStats) {
    this._standingsVersion += 1;
    victim.isReloading = false;
    victim.reloadTimer = 0;
    victim.lifeSeq += 1;
    const isSelfKill = !killer || killer === victim;
    if (!isSelfKill) {
      killer.kills += 1;
      if (killer.isHuman && killer.alive) {
        killer.hp = Math.min(100, killer.hp + 15);
      }
      if (killer.isPlayer && killer.alive) {
        this.fovKick = Math.min(4.0, this.fovKick + 1.8);
        if (this.multiKillTimer > 0) this.multiKillCount += 1;
        else this.multiKillCount = 1;
        this.multiKillTimer = 4.5;
        if (this.multiKillCount >= 2) this.sound.playKillStreak(this.multiKillCount);
      }
    }

    let dismemberedZone = null;
    if (victim.charInst) {
      victim.charInst.root.visible = true;

      if (this.bloodEnabled) {
        let targetZone = hitInfo.zone;
        if (targetZone === 'chest' && weaponStats.id === 'knife') {
          const limbs = ['head', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
          targetZone = limbs[Math.floor(Math.random() * limbs.length)];
        }
        const shouldSever =
          LIMB_ZONES[targetZone] &&
          !victim.charInst.severedZones.has(targetZone) &&
          (hitInfo.headshot || Math.random() < weaponStats.dismemberChance);

        if (shouldSever) {
          const boneName = LIMB_ZONES[targetZone].rootBone;
          const limbWorldPos = new THREE.Vector3();
          const bone = victim.charInst.bones[boneName];
          if (bone) bone.getWorldPosition(limbWorldPos);
          else limbWorldPos.copy(hitInfo.point);

          if (this.charFactory.severLimbOnSkeleton(victim.charInst, targetZone)) {
            dismemberedZone = targetZone;
            if (killer && killer !== victim) killer.gibs += 1;
            const launchVel = hitInfo.dir.clone().multiplyScalar(weaponStats.impulse * 0.65);
            this.ragdolls.spawnSeveredLimb(victim.charInst, targetZone, limbWorldPos, launchVel);
            this.sound.playGore(killer?.isPlayer || victim.isPlayer ? 1.0 : 0.5);
          }
        }
      }

      const impulse = hitInfo.dir.clone().multiplyScalar(weaponStats.impulse);
      impulse.y += weaponStats.id === 'grenade' ? 2.1 : 1.05;
      const droppedWeapon = victim.canAttack()
        ? this.weaponSystem.createThirdPersonModel(victim.activeWeapon)
        : null;
      this.ragdolls.spawnRagdoll(victim.charInst, impulse, hitInfo.zone, victim.vel, droppedWeapon);
      victim.charInst = null;
    }

    if (this.bloodEnabled) {
      this.ragdolls.spawnBloodBurst(hitInfo.point, hitInfo.dir.clone().multiplyScalar(3.2), 20, true);
      this.ragdolls.spawnBloodDecal(new THREE.Vector3(victim.pos.x, victim.pos.y, victim.pos.z), 1.1);
    } else {
      this.weaponSystem.spawnImpactSparks(hitInfo.point, _upVec, 12);
    }

    this.callbacks.onHudEvent?.({
      type: 'killfeed',
      killerName: killer ? killer.name : victim.name,
      killerColor: killer ? killer.palette.hex : victim.palette.hex,
      killerIsBot: Boolean(killer && !killer.isHuman),
      victimName: victim.name,
      victimColor: victim.palette.hex,
      victimIsBot: Boolean(!victim.isHuman),
      weaponLabel: weaponStats.label,
      isHeadshot: Boolean(hitInfo.headshot),
      dismemberedZone,
    });

    if (killer?.isPlayer && !isSelfKill) {
      const tags = [];
      if (this.multiKillCount === 2) tags.push('DOUBLE KILL');
      else if (this.multiKillCount === 3) tags.push('TRIPLE KILL');
      else if (this.multiKillCount >= 4) tags.push('RAMPAGE');
      if (hitInfo.headshot) tags.push('HEADSHOT');
      if (dismemberedZone) tags.push('DISMEMBERED');
      const tagsText = tags.length ? tags.join(' · ') : '';
      this.callbacks.onHudEvent?.({
        type: 'banner',
        victimName: victim.name,
        victimIsBot: Boolean(!victim.isHuman),
        tagsText,
        text: `ELIMINATED ${victim.name}${tagsText ? ' · ' + tagsText : ''}`,
      });
    }

    if (victim.isPlayer) {
      this.multiKillCount = 0;
      this.multiKillTimer = 0;
      this.sound.stopReload();
      if (this.isTouchMode) {
        this.adsDown = false;
        this.touchCrouch = false;
        this.mouseDown = false;
      }
      this.weaponSystem.setActiveViewmodel(this.player.activeWeapon, false);
      this.callbacks.onHudEvent?.({
        type: 'death',
        killerName: isSelfKill ? 'YOURSELF' : killer.name,
        killerIsBot: Boolean(!isSelfKill && killer && !killer.isHuman),
      });
    }

    if (this.isMultiplayer && this.isHost) {
      this._sendNet(
        {
          type: 'ev_kill',
          killerId: killer?.id || null,
          victimId: victim.id,
          weaponId: weaponStats.id,
          zone: hitInfo.zone,
          point: [hitInfo.point.x, hitInfo.point.y, hitInfo.point.z],
          dir: [hitInfo.dir.x, hitInfo.dir.y, hitInfo.dir.z],
          dist: hitInfo.dist,
          headshot: Boolean(hitInfo.headshot),
          dismemberedZone,
          killerKills: killer ? killer.kills : 0,
          killerGibs: killer ? killer.gibs : 0,
          killerHp: killer ? killer.hp : 0,
          victimDeaths: victim.deaths,
        },
        'control'
      );
    }

    if (!isSelfKill && killer.kills >= this.scoreLimit) {
      this._endMatch();
    }
  }

  _clearAllActiveInputs() {
    this.keys = {};
    this.mouseDown = false;
    this.adsDown = false;
    this.jumpBufferTimer = 0;
    this.coyoteTimer = 0;
    this.resetTouchInputs();
    this.sound.stopReload();
    this.exitPointerLock();
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock?.();
      } catch {
        // Ignore pointer lock exit failure
      }
    }
  }

  forceGameOver() {
    this.state = 'gameover';
    this.paused = false;
    this._gameoverRendered = false;
    this._clearAllActiveInputs();
    this.sound.resume();
    if (this.player) {
      this.weaponSystem.setActiveViewmodel(this.player.activeWeapon, false);
    }
  }

  _endMatch() {
    if (this.state === 'gameover') return;
    const standings = this.getStandings();
    if (this.isMultiplayer && this.isHost) {
      this._sendNet({ type: 'ev_gameover', standings }, 'control');
    }
    this.state = 'gameover';
    this.paused = false;
    this._gameoverRendered = false;
    this._clearAllActiveInputs();
    this.sound.resume();
    if (this.player) {
      this.weaponSystem.setActiveViewmodel(this.player.activeWeapon, false);
    }
    this._emitHudState(true);
    this.callbacks.onMatchEnded?.(standings);
  }

  getStandings() {
    if (this._cachedStandingsVer === this._standingsVersion && this._standingsCache.length === this.combatants.length) {
      return this._standingsCache;
    }
    this._cachedStandingsVer = this._standingsVersion;
    this._standingsCache = [...this.combatants]
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)
      .map((c) => ({
        id: c.id,
        name: c.name,
        hex: c.palette.hex,
        kills: c.kills,
        deaths: c.deaths,
        gibs: c.gibs,
        isHuman: c.isHuman,
        isPlayer: c.isPlayer,
      }));
    return this._standingsCache;
  }

  _checkPickups(combatant) {
    if (!combatant.alive) return;
    for (let i = 0; i < this.arena.pickups.length; i += 1) {
      const pk = this.arena.pickups[i];
      if (!pk.active) continue;
      const dx = combatant.pos.x - pk.position.x;
      const dz = combatant.pos.z - pk.position.z;
      const dy = Math.abs(combatant.pos.y - pk.position.y);
      if (dx * dx + dz * dz > 1.55 * 1.55 || dy > 1.35) continue;

      let consumed = false;
      if (pk.kind === 'health' && (combatant.hp < 100 || combatant.bleedRate > 0)) {
        combatant.hp = Math.min(100, combatant.hp + 45);
        combatant.bleedRate = 0;
        consumed = true;
      } else if (pk.kind === 'supply') {
        const curRes = combatant.ammo.rifle.reserve;
        const curNades = combatant.ammo.grenade.mag;
        if (curRes < WEAPON_STATS.rifle.reserveMax || curNades < WEAPON_STATS.grenade.magSize) {
          combatant.ammo.rifle.reserve = Math.min(WEAPON_STATS.rifle.reserveMax, curRes + 60);
          combatant.ammo.grenade.mag = Math.min(WEAPON_STATS.grenade.magSize, curNades + 1);
          consumed = true;
        }
      }

      if (consumed) {
        pk.active = false;
        pk.mesh.visible = false;
        pk.respawnTimer = pk.respawnSec;
        if (!combatant.isPlayer) combatant._redrawNameplate();
        if (combatant.isPlayer) {
          this.sound.playPickup();
          this.callbacks.onHudEvent?.({ type: 'pickup' });
          this._emitHudState(true);
        }
        if (this.isMultiplayer && this.isHost) {
          this._sendNet(
            {
              type: 'ev_pickup',
              index: i,
              collectorId: combatant.id,
              kind: pk.kind,
              hp: combatant.hp,
              bleedRate: combatant.bleedRate,
            },
            'control'
          );
        }
      }
    }
  }

  _updatePlayer(dt) {
    const p = this.player;
    if (!p) return;
    p.updateTimers(dt);

    if (!p.alive) {
      p.respawnTimer = Math.max(0, p.respawnTimer - dt);
      const sec = Math.max(0, Math.ceil(p.respawnTimer));
      if (sec !== this._lastCountdownSec) {
        this._lastCountdownSec = sec;
        this.callbacks.onHudEvent?.({ type: 'respawn_countdown', sec });
      }
      if (this.thirdPerson) {
        const focus = _deathFocus.set(p.pos.x, p.pos.y + 0.52, p.pos.z);
        const backDir = _deathBack.set(Math.sin(p.yaw), 0.36, Math.cos(p.yaw)).normalize();
        const deathRight = _deathRight.crossVectors(_upVec, backDir).normalize();
        const camRes = this.arena.resolveCameraPosition(focus, backDir, deathRight, _upVec, 2.3, 0.22);
        _deathTarget.copy(focus).addScaledVector(backDir, camRes.centerDist);
        _deathTarget.y = Math.max(p.pos.y + 0.35, _deathTarget.y);
        this.camera.position.lerp(_deathTarget, Math.min(1, dt * 6));
        this.arena.resolveSphere(this.camera.position, null, 0.16, 0, 1);
        this.camera.lookAt(focus);
      } else {
        _deathBack.set(p.pos.x + Math.sin(p.yaw) * 0.42, p.pos.y + 0.52, p.pos.z + Math.cos(p.yaw) * 0.42);
        this.arena.resolveSphere(_deathBack, null, 0.16, 0, 1);
        this.camera.position.lerp(_deathBack, Math.min(1, dt * 4));
        this.arena.resolveSphere(this.camera.position, null, 0.14, 0, 1);
        this.camera.rotation.z = THREE.MathUtils.lerp(this.camera.rotation.z, 0.38, Math.min(1, dt * 5));
      }
      if ((!this.isMultiplayer || this.isHost) && p.respawnTimer <= 0) {
        const sp = this._pickBestSpawn();
        p.spawnAt(sp.position, sp.yaw);
        if (p.charInst) p.charInst.root.visible = this.thirdPerson;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.wasPlayerGrounded = true;
        this.landDip = 0;
        this.tpsCamDist = 2.15;
        this.tpsAdsAlpha = 0;
        this.tpsRecoilZ = 0;
        this._tpsRightOff = 0.46;
        this._tpsUpOff = 0.18;
        this.camera.rotation.z = 0;
        this.weaponSystem.setActiveViewmodel(p.activeWeapon, !this.thirdPerson);
        this._lastCountdownSec = -1;
        this.callbacks.onHudEvent?.({ type: 'respawn' });
        if (this.isMultiplayer && this.isHost) {
          this._sendNet(
            { type: 'ev_respawn', id: p.id, ls: p.lifeSeq, pos: [sp.position.x, sp.position.y, sp.position.z], yaw: sp.yaw },
            'control'
          );
        }
      }
      return;
    }

    if (this.bloodEnabled && p.bleedRate > 0 && p.alive) {
      if (!this.isMultiplayer || this.isHost) {
        p.hp = Math.max(0, p.hp - p.bleedRate * dt);
      }
      p.bleedDripTimer += dt;
      if (p.bleedDripTimer > 0.28) {
        p.bleedDripTimer = 0;
        _bleedSpurtPos.set(p.pos.x, p.pos.y + 1.05 - p.getStanceDrop(), p.pos.z);
        this.ragdolls.spawnBloodBurst(_bleedSpurtPos, _bleedVel.copy(p.vel).multiplyScalar(0.3), 2, false);
        if (p.grounded && Math.random() < 0.34) {
          this.ragdolls.spawnBloodDecal(p.pos, 0.36);
        }
      }
      if ((!this.isMultiplayer || this.isHost) && p.hp <= 0) {
        p.alive = false;
        p.deaths += 1;
        p.respawnTimer = 3.0;
        p.isReloading = false;
        p.reloadTimer = 0;
        this.sound.stopReload();
        const killer = p.lastAttacker || p;
        const hitInfo = {
          point: new THREE.Vector3(p.pos.x, p.pos.y + 1.0 - p.getStanceDrop(), p.pos.z),
          dir: new THREE.Vector3(0, 0, -1),
          zone: 'chest',
          dist: 3,
          headshot: false,
        };
        this._handleKill(killer, p, hitInfo, WEAPON_STATS[killer.activeWeapon] || WEAPON_STATS.rifle);
        return;
      }
    }

    const blockInput = this.paused;
    let fwdInput = 0;
    let rightInput = 0;
    if (!blockInput) {
      if (this.keys['KeyW'] || this.keys['ArrowUp']) fwdInput += 1;
      if (this.keys['KeyS'] || this.keys['ArrowDown']) fwdInput -= 1;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) rightInput += 1;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) rightInput -= 1;
      if (this.isTouchMode) {
        fwdInput = THREE.MathUtils.clamp(fwdInput + this.touchMoveY, -1, 1);
        rightInput = THREE.MathUtils.clamp(rightInput + this.touchMoveX, -1, 1);
      }
    }

    const crippled = p.isLegCrippled();
    const bothLegsLost = p.hasBothLegsSevered();
    const shiftHeld = !blockInput && Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']);
    let wantCrouch = !blockInput && !crippled && (Boolean(this.keys['KeyC']) || (this.isTouchMode && this.touchCrouch));
    if (!crippled && !wantCrouch && p.crouchAlpha > 0.04) {
      _plCeilOrig.set(p.pos.x, p.pos.y + 0.9, p.pos.z);
      const ceilCheck = this.arena.raycast(_plCeilOrig, _upVec, 1.05, _rayHitScratch);
      if (ceilCheck && ceilCheck.distance < 0.96) wantCrouch = true;
    }
    p.isCrouching = wantCrouch;
    p.crouchAlpha = THREE.MathUtils.lerp(p.crouchAlpha, wantCrouch ? 1 : 0, 1 - Math.exp(-13 * dt));
    p.height = Math.max(0.75, THREE.MathUtils.lerp(1.76, 1.14, p.crouchAlpha) - p.getStanceDrop());

    const effectiveAds = !blockInput && this.adsDown && p.hasLeftArm() && p.hasRightArm();
    const wantSprint =
      ((shiftHeld && fwdInput > 0) || (this.isTouchMode && this.touchSprint && fwdInput > 0.45)) &&
      !effectiveAds &&
      !wantCrouch &&
      !crippled;
    p.isSprinting = wantSprint;

    const knifeBoost = p.activeWeapon === 'knife' ? 1.2 : 1.0;
    const baseSpeed = wantCrouch ? 3.9 : wantSprint ? 9.2 : effectiveAds ? 4.6 : 6.8;
    const legMult = bothLegsLost ? 0 : crippled ? 0.4 : 1.0;
    const maxSpeed = baseSpeed * knifeBoost * legMult;

    _plFwd.set(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
    _plRight.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    const wishDir = _plWish.set(0, 0, 0).addScaledVector(_plFwd, fwdInput).addScaledVector(_plRight, rightInput);
    if (this.isTouchMode) {
      const len = wishDir.length();
      if (len > 1) wishDir.divideScalar(len);
    } else if (wishDir.lengthSq() > 0) {
      wishDir.normalize();
    }

    this.coyoteTimer = p.grounded ? 0.11 : Math.max(0, this.coyoteTimer - dt);
    this.jumpBufferTimer = blockInput ? 0 : Math.max(0, this.jumpBufferTimer - dt);
    if (!blockInput && this.jumpBufferTimer > 0 && this.coyoteTimer > 0 && !crippled) {
      p.vel.y = 7.75;
      p.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
    }

    const accel = p.grounded ? 15.0 : 5.5;
    const velAlpha = 1 - Math.exp(-accel * dt);
    p.vel.x = THREE.MathUtils.lerp(p.vel.x, wishDir.x * maxSpeed, velAlpha);
    p.vel.z = THREE.MathUtils.lerp(p.vel.z, wishDir.z * maxSpeed, velAlpha);
    p.vel.y -= 20.5 * dt;

    const preFallVy = p.vel.y;
    const moveRes = this.arena.moveCharacter(p.pos, p.vel, p.radius, p.height, dt, p.grounded);
    p.grounded = moveRes.grounded;

    if (!this.wasPlayerGrounded && p.grounded && preFallVy < -3.2) {
      this.landDip = Math.min(0.1, Math.abs(preFallVy) * 0.008);
      this.sound.playFootstep(wantCrouch ? 0.8 : 1.3);
    }
    this.wasPlayerGrounded = p.grounded;
    const dampFast = 1 - Math.exp(-16 * dt);
    const dampRec = 1 - Math.exp(-12 * dt);
    this.landDip = THREE.MathUtils.lerp(this.landDip, 0, dampFast);

    const horizSpeed = Math.hypot(p.vel.x, p.vel.z);
    this._playerHorizSpeed = horizSpeed;
    if (p.grounded && horizSpeed > 1.2) {
      this.footstepTimer -= dt * (wantSprint ? 1.35 : wantCrouch ? 0.72 : 1.0);
      if (this.footstepTimer <= 0) {
        this.footstepTimer = 0.36;
        this.sound.playFootstep(wantCrouch ? 0.56 : 1.0);
      }
    }

    if (!blockInput && this.isTouchMode && (this.mouseDown || this.adsDown)) {
      this._applyTouchAimMagnetism(dt);
    }

    if (!this.isMultiplayer || this.isHost) {
      this._checkPickups(p);
    }

    this.camRecoilPitch = THREE.MathUtils.lerp(this.camRecoilPitch, 0, dampRec);
    this.camRecoilYaw = THREE.MathUtils.lerp(this.camRecoilYaw, 0, dampRec);
    this.camShake = Math.max(0, this.camShake - dt * 0.28);
    this.tpsRecoilZ = THREE.MathUtils.lerp(this.tpsRecoilZ, 0, 1 - Math.exp(-15 * dt));

    const shakeX = (Math.random() - 0.5) * this.camShake;
    const shakeY = (Math.random() - 0.5) * this.camShake;
    const bob = !this.thirdPerson && p.grounded && horizSpeed > 0.5 ? Math.sin(this.weaponSystem.bobPhase * 2) * (wantCrouch ? 0.012 : 0.022) : 0;
    const eyeHeight = Math.max(0.45, 1.60 - p.crouchAlpha * 0.58 - p.getStanceDrop());

    const camPitch = THREE.MathUtils.clamp(p.pitch + this.camRecoilPitch + shakeY, -1.52, 1.52);
    const camYaw = p.yaw + this.camRecoilYaw + shakeX;

    if (this.thirdPerson) {
      const targetTpsAds =
        effectiveAds && p.activeWeapon !== 'knife' && p.activeWeapon !== 'grenade' && !p.isReloading && !wantSprint ? 1 : 0;
      this.tpsAdsAlpha = THREE.MathUtils.lerp(this.tpsAdsAlpha, targetTpsAds, 1 - Math.exp(-14 * dt));

      const tpsPitch = THREE.MathUtils.clamp(camPitch, -1.28, 1.28);
      _tpsQCam.setFromEuler(_tpsEuler.set(tpsPitch, camYaw, 0, 'YXZ'));
      const camFwd = _tpsCamFwd.set(0, 0, -1).applyQuaternion(_tpsQCam);
      const camRight = _tpsCamRight.set(1, 0, 0).applyQuaternion(_tpsQCam);
      const camUp = _tpsCamUp.set(0, 1, 0).applyQuaternion(_tpsQCam);

      const pivot = _tpsPivot.set(p.pos.x, p.pos.y + eyeHeight + bob * 0.4 - this.landDip, p.pos.z);
      let targetRight = THREE.MathUtils.lerp(0.46, 0.38, this.tpsAdsAlpha);
      let targetUp = THREE.MathUtils.lerp(0.18, 0.10, this.tpsAdsAlpha);
      const desiredBack = THREE.MathUtils.lerp(2.15, 1.32, this.tpsAdsAlpha);

      const upWall = this.arena.raycast(pivot, camUp, targetUp + 0.24, _rayHitScratch);
      if (upWall && upWall.distance < targetUp + 0.24) {
        targetUp = Math.max(0.02, upWall.distance - 0.24);
      }

      const shoulderWallA = this.arena.raycast(pivot, camRight, targetRight + 0.26, _rayHitScratch);
      if (shoulderWallA && shoulderWallA.distance < targetRight + 0.26) {
        targetRight = Math.max(0.02, shoulderWallA.distance - 0.26);
      }
      _tpsUpProbeOrigin.copy(pivot).addScaledVector(camUp, targetUp);
      const shoulderWallB = this.arena.raycast(_tpsUpProbeOrigin, camRight, targetRight + 0.26, _rayHitScratch);
      if (shoulderWallB && shoulderWallB.distance < targetRight + 0.26) {
        targetRight = Math.max(0.02, shoulderWallB.distance - 0.26);
      }

      // Direct diagonal probe from head pivot to shoulder pivot so thin posts never trap shoulderPivot inside a mesh
      _tpsDiagDir.set(0, 0, 0).addScaledVector(camRight, targetRight).addScaledVector(camUp, targetUp);
      const diagLen = _tpsDiagDir.length();
      if (diagLen > 1e-4) {
        _tpsDiagDir.multiplyScalar(1 / diagLen);
        const diagWall = this.arena.raycast(pivot, _tpsDiagDir, diagLen + 0.24, _rayHitScratch);
        if (diagWall && diagWall.distance < diagLen + 0.24) {
          const scale = Math.max(0, (diagWall.distance - 0.24) / diagLen);
          targetRight = Math.max(0.02, targetRight * scale);
          targetUp = Math.max(0.02, targetUp * scale);
        }
      }

      // Hard-clamp large inward wall intrusions immediately, smooth tiny <8cm seam noise
      const offOutAlpha = 1 - Math.exp(-9 * dt);
      const offInAlpha = 1 - Math.exp(-36 * dt);
      this._tpsRightOff = targetRight < this._tpsRightOff
        ? (this._tpsRightOff - targetRight >= 0.08
            ? targetRight
            : THREE.MathUtils.lerp(this._tpsRightOff, targetRight, offInAlpha))
        : THREE.MathUtils.lerp(this._tpsRightOff, targetRight, offOutAlpha);
      this._tpsUpOff = targetUp < this._tpsUpOff
        ? (this._tpsUpOff - targetUp >= 0.08
            ? targetUp
            : THREE.MathUtils.lerp(this._tpsUpOff, targetUp, offInAlpha))
        : THREE.MathUtils.lerp(this._tpsUpOff, targetUp, offOutAlpha);

      const shoulderPivot = _tpsShoulderPivot
        .copy(pivot)
        .addScaledVector(camRight, this._tpsRightOff)
        .addScaledVector(camUp, this._tpsUpOff);

      const nearHalfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * this.camera.near;
      const nearHalfW = nearHalfH * Math.max(1.0, this.camera.aspect);
      const probeHalfW = THREE.MathUtils.clamp(nearHalfW + 0.10, 0.18, 0.28);
      const probeHalfH = THREE.MathUtils.clamp(nearHalfH + 0.08, 0.14, 0.22);

      const backDir = _tpsBackDir.copy(camFwd).negate();
      const camRes = this.arena.resolveCameraPosition(
        shoulderPivot,
        backDir,
        camRight,
        camUp,
        desiredBack,
        probeHalfW,
        probeHalfH
      );

      const distAlpha = camRes.smoothDist < this.tpsCamDist ? 1 - Math.exp(-24 * dt) : 1 - Math.exp(-7.5 * dt);
      this.tpsCamDist = THREE.MathUtils.lerp(this.tpsCamDist, camRes.smoothDist, distAlpha);
      this.tpsCamDist = Math.min(this.tpsCamDist, camRes.hardDist);
      const finalDist = Math.min(this.tpsCamDist + this.tpsRecoilZ, camRes.hardDist);
      this.tpsActualDist = finalDist;

      this.camera.position.copy(shoulderPivot).addScaledVector(backDir, finalDist);
      this.camera.position.y = Math.max(0.24, p.pos.y + 0.22, this.camera.position.y);
      this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, ARENA_BOUNDS.minX + 0.24, ARENA_BOUNDS.maxX - 0.24);
      this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, ARENA_BOUNDS.minZ + 0.24, ARENA_BOUNDS.maxZ - 0.24);
      this.camera.rotation.set(tpsPitch, camYaw, 0);
      this.camera.updateMatrixWorld();

      if (p.charInst) {
        p.charInst.root.visible = finalDist > 0.34;
        p.updateAnimation(dt);
      }

      if (!blockInput && this.mouseDown && (this.pointerLocked || this.isTouchMode) && p.canAttack()) {
        if (!p.isReloading && p.ammo[p.activeWeapon]?.mag > 0) {
          this.weaponSystem.fireHoldTimer = Math.max(this.weaponSystem.fireHoldTimer, 0.22);
        }
        this._tryPlayerFire(false);
      }

      this.weaponSystem.setActiveViewmodel(p.activeWeapon, false);
    } else {
      this.camera.position.set(p.pos.x, p.pos.y + eyeHeight + bob - this.landDip, p.pos.z);
      if (this.arena.resolveSphere(this.camera.position, null, 0.18, 0, 1)) {
        this.arena.resolveSphere(this.camera.position, null, 0.18, 0, 1);
      }
      this.camera.position.y = Math.max(0.24, p.pos.y + 0.24, this.camera.position.y);
      this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, ARENA_BOUNDS.minX + 0.22, ARENA_BOUNDS.maxX - 0.22);
      this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, ARENA_BOUNDS.minZ + 0.22, ARENA_BOUNDS.maxZ - 0.22);
      this.camera.rotation.set(camPitch, camYaw, 0);
      this.camera.updateMatrixWorld();
      if (p.charInst) {
        p.charInst.root.visible = false;
        p.updateAnimation(dt);
      }

      if (!blockInput && this.mouseDown && (this.pointerLocked || this.isTouchMode) && p.canAttack()) {
        if (!p.isReloading && p.ammo[p.activeWeapon]?.mag > 0) {
          this.weaponSystem.fireHoldTimer = Math.max(this.weaponSystem.fireHoldTimer, 0.22);
        }
        this._tryPlayerFire(false);
      }

      const st = WEAPON_STATS[p.activeWeapon];
      const reloadProg = p.isReloading && st.reloadTime > 0 ? 1 - p.reloadTimer / st.reloadTime : 0;
      const canShowVm = p.canAttack();
      this.weaponSystem.setActiveViewmodel(p.activeWeapon, canShowVm);
      if (canShowVm) {
        this.weaponSystem.updateViewmodel(
          dt,
          p.activeWeapon,
          horizSpeed,
          p.grounded,
          wantSprint,
          effectiveAds,
          p.isReloading,
          reloadProg,
          p.isLeftHandKnifeOnly()
        );
      }
    }

    this.fovKick = THREE.MathUtils.lerp(this.fovKick, 0, 1 - Math.exp(-11 * dt));
    const baseFov = this.thirdPerson ? (effectiveAds ? 60 : 72) : effectiveAds ? 54 : 76;
    const targetFov = baseFov + this.fovKick + (wantSprint && !this.thirdPerson ? 4 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-12 * dt));
      this.camera.updateProjectionMatrix();
    }

    if (this.multiKillTimer > 0) {
      this.multiKillTimer = Math.max(0, this.multiKillTimer - dt);
      if (this.multiKillTimer <= 0) this.multiKillCount = 0;
    }
  }

  _getCombatantAnimDt(c, slotIdx, dt) {
    this._cullSphere.center.set(c.pos.x, c.pos.y + 0.95, c.pos.z);
    if (!this._frustum.intersectsSphere(this._cullSphere)) {
      return 0;
    }
    if ((this.isMobilePerf || this.quality !== 'high') && this.player) {
      if (c.pos.distanceToSquared(this.player.pos) > 324) {
        return ((this._frameId + slotIdx) & 1) === 0 ? dt * 2 : 0;
      }
    }
    return dt;
  }

  _updateBots(dt) {
    for (let i = 0; i < this.botControllers.length; i += 1) {
      const bc = this.botControllers[i];
      const b = bc.bot;
      b.updateTimers(dt);

      if (!b.alive) {
        b.respawnTimer -= dt;
        if (b.respawnTimer <= 0) {
          const sp = this._pickBestSpawn();
          b.spawnAt(sp.position, sp.yaw);
          bc.onSpawn();
          if (this.isMultiplayer && this.isHost) {
            this._sendNet(
              { type: 'ev_respawn', id: b.id, ls: b.lifeSeq, pos: [sp.position.x, sp.position.y, sp.position.z], yaw: sp.yaw },
              'control'
            );
          }
        }
        continue;
      }

      if (this.bloodEnabled && b.bleedRate > 0 && b.alive) {
        b.hp = Math.max(0, b.hp - b.bleedRate * dt);
        b.bleedDripTimer += dt;
        if (b.bleedDripTimer > 0.28) {
          b.bleedDripTimer = 0;
          b._redrawNameplate();
          _bleedSpurtPos.set(b.pos.x, b.pos.y + 1.05 - b.getStanceDrop(), b.pos.z);
          this.ragdolls.spawnBloodBurst(_bleedSpurtPos, _bleedVel.copy(b.vel).multiplyScalar(0.3), 2, false);
          if (b.grounded && Math.random() < 0.34) this.ragdolls.spawnBloodDecal(b.pos, 0.36);
        }
        if (b.hp <= 0) {
          b.alive = false;
          b.deaths += 1;
          b.respawnTimer = 3.0;
          b.isReloading = false;
          b.reloadTimer = 0;
          if (b.nameSprite) {
            b.nameSprite.visible = false;
            b.nameSprite.parent?.remove(b.nameSprite);
          }
          const killer = b.lastAttacker || b;
          const hitInfo = {
            point: new THREE.Vector3(b.pos.x, b.pos.y + 1.0 - b.getStanceDrop(), b.pos.z),
            dir: new THREE.Vector3(0, 0, -1),
            zone: 'chest',
            dist: 3,
            headshot: false,
          };
          this._handleKill(killer, b, hitInfo, WEAPON_STATS[killer.activeWeapon] || WEAPON_STATS.rifle);
          continue;
        }
      }

      const action = bc.update(dt, this.combatants);
      b.vel.y -= 20.5 * dt;
      const moveRes = this.arena.moveCharacter(b.pos, b.vel, b.radius, b.height, dt, b.grounded);
      b.grounded = moveRes.grounded;

      this._checkPickups(b);
      const animDt = this._getCombatantAnimDt(b, i, dt);
      if (animDt > 0) {
        b.updateAnimation(animDt);
      } else {
        if (b.nameSprite) {
          b.nameSprite.position.y = 2.02 - b.crouchAlpha * 0.45 - b.getStanceDrop();
        }
        b.syncTransform();
      }
      this._updateNameplateLOS(b, dt);

      if (action?.action === 'reload') {
        const d2 = this.player ? b.pos.distanceToSquared(this.player.pos) : 900;
        if (d2 < 324) {
          const distGain = Math.max(0, 1 - Math.sqrt(d2) / 18) * 0.65;
          this.sound.playReload(distGain, false);
        }
      } else if (action?.action === 'grenade') {
        this._throwGrenade(b, action.origin, action.dir);
      } else if (action?.action === 'fire') {
        this._executeFire(b, action.origin, action.dir, false, action.dmgMult, action.cooldownMult);
      }
    }
  }

  _updateNameplateLOS(c, dt) {
    if (!c.nameSprite || !this.player) return;
    this._cullSphere.center.set(c.pos.x, c.pos.y + 1.0, c.pos.z);
    if (!this._frustum.intersectsSphere(this._cullSphere)) {
      c.nameSprite.visible = false;
      return;
    }
    c._nameplateLosTimer -= dt;
    if (c._nameplateLosTimer <= 0) {
      c._nameplateLosTimer = 0.18;
      const d2 = c.pos.distanceToSquared(this.player.pos);
      if (d2 < 576) {
        const camEye = this.camera.position;
        _losHead.set(c.pos.x, c.pos.y + 1.85 - c.getStanceDrop(), c.pos.z);
        _losDir.subVectors(_losHead, camEye);
        const len = _losDir.length();
        _losDir.divideScalar(Math.max(0.01, len));
        const wall = this.arena.raycast(camEye, _losDir, len, _rayHitScratch);
        c.nameSprite.visible = !wall || wall.distance >= len - 0.25;
      } else {
        c.nameSprite.visible = false;
      }
    }
  }

  _updateRemoteCombatants(dt) {
    for (let i = 0; i < this.combatants.length; i += 1) {
      const c = this.combatants[i];
      if (!c.isRemote) continue;
      if (!this.isHost) c.updateTimers(dt);
      if (!c.alive) continue;
      if (!this.isHost || c.isHuman) {
        const animDt = this._getCombatantAnimDt(c, i, dt);
        c.updateRemoteInterpolation(dt, animDt);
      }
      this._updateNameplateLOS(c, dt);
    }
  }

  _updateHostRemotePlayers(dt) {
    for (let i = 0; i < this.combatants.length; i += 1) {
      const c = this.combatants[i];
      if (!c.isRemote || !c.isHuman) continue;
      c.updateTimers(dt);

      if (!c.alive) {
        c.respawnTimer -= dt;
        if (c.respawnTimer <= 0) {
          const sp = this._pickBestSpawn();
          c.spawnAt(sp.position, sp.yaw);
          this._sendNet(
            { type: 'ev_respawn', id: c.id, ls: c.lifeSeq, pos: [sp.position.x, sp.position.y, sp.position.z], yaw: sp.yaw },
            'control'
          );
        }
        continue;
      }

      this._checkPickups(c);

      if (this.bloodEnabled && c.bleedRate > 0 && c.alive) {
        c.hp = Math.max(0, c.hp - c.bleedRate * dt);
        c.bleedDripTimer += dt;
        if (c.bleedDripTimer > 0.28) {
          c.bleedDripTimer = 0;
          c._redrawNameplate();
          _bleedSpurtPos.set(c.pos.x, c.pos.y + 1.05 - c.getStanceDrop(), c.pos.z);
          this.ragdolls.spawnBloodBurst(_bleedSpurtPos, _bleedVel.copy(c.vel).multiplyScalar(0.3), 2, false);
          if (c.grounded && Math.random() < 0.34) this.ragdolls.spawnBloodDecal(c.pos, 0.36);
        }
        if (c.hp <= 0) {
          c.alive = false;
          c.deaths += 1;
          c.respawnTimer = 3.0;
          c.isReloading = false;
          c.reloadTimer = 0;
          if (c.nameSprite) {
            c.nameSprite.visible = false;
            c.nameSprite.parent?.remove(c.nameSprite);
          }
          const killer = c.lastAttacker || c;
          const hitInfo = {
            point: new THREE.Vector3(c.pos.x, c.pos.y + 1.0 - c.getStanceDrop(), c.pos.z),
            dir: new THREE.Vector3(0, 0, -1),
            zone: 'chest',
            dist: 3,
            headshot: false,
          };
          this._handleKill(killer, c, hitInfo, WEAPON_STATS[killer.activeWeapon] || WEAPON_STATS.rifle);
        }
      }
    }
  }

  _sendLocalState() {
    const p = this.player;
    if (!p) return;
    const st = WEAPON_STATS[p.activeWeapon];
    const reloadProg = p.isReloading && st.reloadTime > 0 ? 1 - p.reloadTimer / st.reloadTime : 0;
    this._sendNet(
      {
        type: 'c_state',
        seq: ++this._netSeq,
        ls: p.lifeSeq,
        pos: [
          Math.round(p.pos.x * 1000) * 0.001,
          Math.round(p.pos.y * 1000) * 0.001,
          Math.round(p.pos.z * 1000) * 0.001,
        ],
        vel: [
          Math.round(p.vel.x * 100) * 0.01,
          Math.round(p.vel.y * 100) * 0.01,
          Math.round(p.vel.z * 100) * 0.01,
        ],
        yaw: Math.round(p.yaw * 1000) * 0.001,
        pitch: Math.round(p.pitch * 1000) * 0.001,
        crouch: Math.round(p.crouchAlpha * 100) * 0.01,
        grounded: Boolean(p.grounded),
        sprinting: Boolean(p.isSprinting),
        weapon: p.activeWeapon,
        reloading: Boolean(p.isReloading),
        reloadProg: Math.round(reloadProg * 100) * 0.01,
        rifleRes: p.ammo.rifle.reserve,
      },
      'state',
      this.options.hostId
    );
  }

  _sendHostSnapshot() {
    const list = this.combatants.map((c) => {
      const st = WEAPON_STATS[c.activeWeapon];
      const reloadProg = c.isReloading && st.reloadTime > 0 ? 1 - c.reloadTimer / st.reloadTime : 0;
      return {
        id: c.id,
        alive: c.alive,
        ls: c.lifeSeq,
        sm: this.bloodEnabled ? c.getSeverMask() : 0,
        nades: c.ammo.grenade.mag,
        pos: [
          Math.round(c.pos.x * 1000) * 0.001,
          Math.round(c.pos.y * 1000) * 0.001,
          Math.round(c.pos.z * 1000) * 0.001,
        ],
        vel: [
          Math.round(c.vel.x * 100) * 0.01,
          Math.round(c.vel.y * 100) * 0.01,
          Math.round(c.vel.z * 100) * 0.01,
        ],
        yaw: Math.round(c.yaw * 1000) * 0.001,
        pitch: Math.round(c.pitch * 1000) * 0.001,
        crouch: Math.round(c.crouchAlpha * 100) * 0.01,
        grounded: Boolean(c.grounded),
        sprinting: Boolean(c.isSprinting),
        weapon: c.activeWeapon,
        reloading: Boolean(c.isReloading),
        reloadProg: Math.round(reloadProg * 100) * 0.01,
        hp: Math.round(c.hp * 10) * 0.1,
        bleedRate: Math.round(c.bleedRate * 10) * 0.1,
        kills: c.kills,
        deaths: c.deaths,
        gibs: c.gibs,
        sp: Math.round(c.spawnProtectTimer * 100) * 0.01,
      };
    });
    const pickupMask = this.arena.pickups.map((pk) => (pk.active ? 1 : 0));
    this._sendNet(
      {
        type: 'h_state',
        seq: ++this._netSeq,
        matchTime: Math.round(this.matchTime * 100) * 0.01,
        pickupMask,
        combatants: list,
      },
      'state'
    );
  }

  handleNetworkPacket(fromPeerId, msg) {
    if (!this.isMultiplayer || !msg || this.state !== 'playing') return;
    if (this.matchId && msg.m && msg.m !== this.matchId) return;

    if (this.isHost) {
      const sender = this.combatantById.get(fromPeerId);
      if (!sender) return;

      if (msg.type === 'c_state') {
        if (!sender.alive) return;
        if (typeof msg.seq === 'number') {
          if (msg.seq <= sender.lastRemoteSeq) return;
          sender.lastRemoteSeq = msg.seq;
        }
        if (typeof msg.ls === 'number' && msg.ls !== sender.lifeSeq) return;
        sender.applyRemoteSnapshot(msg);
        if (typeof msg.rifleRes === 'number') {
          sender.ammo.rifle.reserve = Math.max(0, Math.min(WEAPON_STATS.rifle.reserveMax, msg.rifleRes));
        }
        return;
      }

      if (msg.type === 'c_fire') {
        const st = WEAPON_STATS[msg.weapon];
        if (!sender.alive || !st || st.id === 'grenade' || !sender.canUseWeapon(st.id)) return;
        if (sender.activeWeapon !== st.id) sender.switchWeapon(st.id);
        if (sender.spawnProtectTimer > 0) sender.spawnProtectTimer = 0;

        this._applyRemoteFireFX(sender, st, msg.muzzle, msg.dir, msg.tracers);
        for (const c of this.combatants) {
          if (c.isHuman && c.id !== fromPeerId && !c.isPlayer) {
            this._sendNet(
              {
                type: 'ev_fire',
                shooterId: sender.id,
                weapon: st.id,
                muzzle: msg.muzzle,
                dir: msg.dir,
                tracers: msg.tracers,
              },
              'control',
              c.id
            );
          }
        }

        if (Array.isArray(msg.hits) && msg.hits.length > 0) {
          const victimHits = new Map();
          const maxDmgCap = st.damage * st.headMult * 1.05;
          for (const h of msg.hits) {
            const victim = this.combatantById.get(h.victimId);
            if (!victim || victim === sender || !victim.alive) continue;
            const safeDmg = Math.max(0, Math.min(maxDmgCap, Number(h.dmg) || 0));
            if (safeDmg <= 0) continue;
            victimHits.set(victim, {
              dmg: safeDmg,
              zone: h.zone || 'chest',
              point: new THREE.Vector3(h.point?.[0] ?? victim.pos.x, h.point?.[1] ?? victim.pos.y + 1, h.point?.[2] ?? victim.pos.z),
              dir: new THREE.Vector3(h.dir?.[0] ?? 0, h.dir?.[1] ?? 0, h.dir?.[2] ?? -1).normalize(),
              dist: Number(h.dist) || 5,
              headshot: Boolean(h.headshot),
            });
          }
          if (victimHits.size > 0) {
            this._applyAuthoritativeHits(sender, st, victimHits);
          }
        }
        return;
      }

      if (msg.type === 'c_grenade') {
        if (!sender.alive || !sender.hasRightArm()) return;
        const am = sender.ammo.grenade;
        if (!am || am.mag <= 0) return;
        if (sender.spawnProtectTimer > 0) sender.spawnProtectTimer = 0;
        am.mag -= 1;

        const origin = new THREE.Vector3(msg.origin?.[0] ?? sender.pos.x, msg.origin?.[1] ?? sender.pos.y + 1.4, msg.origin?.[2] ?? sender.pos.z);
        const dir = new THREE.Vector3(msg.dir?.[0] ?? 0, msg.dir?.[1] ?? 0, msg.dir?.[2] ?? -1).normalize();
        const throwVel = new THREE.Vector3(msg.vel?.[0] ?? 0, msg.vel?.[1] ?? 0, msg.vel?.[2] ?? 0);

        const distToPlayer = this.player ? sender.pos.distanceTo(this.player.pos) : 30;
        this.sound.playGrenadePin(Math.max(0, 1.0 - distToPlayer / 30));
        if (sender.animator) sender.animator.triggerSlash();

        const nearWall = this.arena.raycast(origin, dir, 0.65, _rayHitScratch);
        const fwdOffset = nearWall ? Math.max(0.10, nearWall.distance - 0.16) : 0.52;
        const spawnPos = origin.clone().addScaledVector(dir, fwdOffset);
        spawnPos.y -= 0.06;
        const gid = this._nextGrenadeId++;
        this.weaponSystem.spawnGrenade(spawnPos, dir, sender, throwVel, gid);

        this._sendNet(
          {
            type: 'ev_grenade',
            gid,
            throwerId: sender.id,
            pos: [spawnPos.x, spawnPos.y, spawnPos.z],
            dir: [dir.x, dir.y, dir.z],
            vel: [throwVel.x, throwVel.y, throwVel.z],
          },
          'control'
        );
      }
      return;
    }

    // Client message handling
    if (msg.type === 'h_state') {
      if (typeof msg.seq === 'number') {
        if (msg.seq <= this._lastHostStateSeq) return;
        this._lastHostStateSeq = msg.seq;
      }
      if (typeof msg.matchTime === 'number') this.matchTime = msg.matchTime;
      if (Array.isArray(msg.pickupMask)) {
        msg.pickupMask.forEach((act, idx) => {
          const pk = this.arena.pickups[idx];
          if (pk) {
            pk.active = Boolean(act);
            pk.mesh.visible = pk.active;
            pk.respawnTimer = pk.active ? 0 : pk.respawnSec;
          }
        });
      }
      if (Array.isArray(msg.combatants)) {
        let statsChanged = false;
        for (const snap of msg.combatants) {
          const c = this.combatantById.get(snap.id);
          if (!c) continue;
          const prevK = c.kills;
          const prevD = c.deaths;
          const prevG = c.gibs;
          if (typeof snap.ls === 'number' && snap.ls > c.lifeSeq) {
            c.lifeSeq = snap.ls;
          }
          if (c.isPlayer) {
            if (typeof snap.hp === 'number') c.hp = snap.hp;
            if (typeof snap.bleedRate === 'number') c.bleedRate = snap.bleedRate;
            if (typeof snap.kills === 'number') c.kills = snap.kills;
            if (typeof snap.deaths === 'number') c.deaths = snap.deaths;
            if (typeof snap.gibs === 'number') c.gibs = snap.gibs;
            if (typeof snap.sp === 'number') c.spawnProtectTimer = snap.sp;
            if (typeof snap.nades === 'number') c.ammo.grenade.mag = snap.nades;
            if (typeof snap.sm === 'number') this._reconcileSeverMask(c, snap.sm);
          } else {
            c.applyRemoteSnapshot(snap);
            if (typeof snap.sm === 'number') this._reconcileSeverMask(c, snap.sm);
          }
          if (c.kills !== prevK || c.deaths !== prevD || c.gibs !== prevG) {
            statsChanged = true;
          }
        }
        if (statsChanged) this._standingsVersion += 1;
      }
      return;
    }

    if (msg.type === 'ev_fire') {
      const shooter = this.combatantById.get(msg.shooterId);
      const st = WEAPON_STATS[msg.weapon];
      if (!shooter || !st || shooter.isPlayer) return;
      if (shooter.spawnProtectTimer > 0) shooter.spawnProtectTimer = 0;
      if (shooter.activeWeapon !== st.id && shooter.alive && shooter.canUseWeapon(st.id)) {
        shooter.switchWeapon(st.id);
      }
      this._applyRemoteFireFX(shooter, st, msg.muzzle, msg.dir, msg.tracers);
      return;
    }

    if (msg.type === 'ev_grenade') {
      const thrower = this.combatantById.get(msg.throwerId);
      const pos = new THREE.Vector3(msg.pos[0], msg.pos[1], msg.pos[2]);
      const dir = new THREE.Vector3(msg.dir[0], msg.dir[1], msg.dir[2]);
      const vel = new THREE.Vector3(msg.vel[0], msg.vel[1], msg.vel[2]);
      if (thrower && !thrower.isPlayer) {
        const distToPlayer = this.player ? thrower.pos.distanceTo(this.player.pos) : 30;
        this.sound.playGrenadePin(Math.max(0, 1.0 - distToPlayer / 30));
        if (thrower.animator) thrower.animator.triggerSlash();
      }
      this.weaponSystem.spawnGrenade(pos, dir, thrower, vel, msg.gid);
      return;
    }

    if (msg.type === 'ev_explode') {
      if (this._explodedGids.has(msg.gid)) return;
      this._explodedGids.add(msg.gid);
      this.weaponSystem.removeGrenadeById(msg.gid);
      const pos = new THREE.Vector3(msg.pos[0], msg.pos[1], msg.pos[2]);
      this.weaponSystem.spawnExplosion(pos);
      const distToPlayer = this.player ? pos.distanceTo(this.player.pos) : 30;
      this.sound.playExplosion(Math.max(0, 1.0 - distToPlayer / 38));
      if (distToPlayer < 16) {
        this.camShake = Math.min(0.14, this.camShake + (1 - distToPlayer / 16) * 0.11);
      }
      return;
    }

    if (msg.type === 'ev_damage') {
      const shooter = msg.shooterId ? this.combatantById.get(msg.shooterId) : null;
      const victim = this.combatantById.get(msg.victimId);
      if (!victim) return;
      victim.hp = msg.hp;
      if (!victim.isPlayer) victim._redrawNameplate();
      if (victim.animator) victim.animator.triggerFlinch();

      const point = new THREE.Vector3(msg.point[0], msg.point[1], msg.point[2]);
      const dir = new THREE.Vector3(msg.dir[0], msg.dir[1], msg.dir[2]);
      const skipShooterFx = Boolean(shooter?.isPlayer && !msg.isBlast);
      if (this.bloodEnabled) {
        if (!skipShooterFx) {
          this.ragdolls.spawnBloodBurst(point, _bleedVel.copy(dir).multiplyScalar(3.4), 6, false);
        }
        if (!msg.isBlast) {
          const wallBehind = this.arena.raycast(point, dir, 2.4, _rayHitScratch);
          if (wallBehind && wallBehind.distance < 2.4) {
            this.ragdolls.spawnWallBloodSplatter(wallBehind.point, wallBehind.normal, 0.68);
          }
        }
      } else if (!skipShooterFx) {
        this.weaponSystem.spawnImpactSparks(point, _bleedVel.copy(dir).negate(), 5);
      }

      if (victim.isPlayer) {
        const kb = msg.knockback || 1.5;
        victim.vel.addScaledVector(dir, kb);
        this.sound.playHurt();
        this.camShake = Math.min(0.06, this.camShake + 0.025);
        const srcPos =
          msg.isBlast && msg.blastCenter
            ? { x: msg.blastCenter[0], z: msg.blastCenter[2] }
            : shooter
              ? { x: shooter.pos.x, z: shooter.pos.z }
              : { x: point.x, z: point.z };
        this.callbacks.onHudEvent?.({
          type: 'damage',
          attackerPos: srcPos,
          playerPos: { x: this.player.pos.x, z: this.player.pos.z },
          playerYaw: this.player.yaw,
        });
      }

      if (shooter?.isPlayer && victim !== shooter && (msg.isBlast || msg.weaponId === 'grenade')) {
        this.sound.playHitmarker(Boolean(msg.headshot), false);
        this.callbacks.onHudEvent?.({ type: 'hitmarker', isKill: false });
      }
      return;
    }

    if (msg.type === 'ev_sever') {
      if (!this.bloodEnabled) return;
      const victim = this.combatantById.get(msg.victimId);
      const shooter = msg.shooterId ? this.combatantById.get(msg.shooterId) : null;
      if (!victim) return;
      const point = new THREE.Vector3(msg.point[0], msg.point[1], msg.point[2]);
      const dir = new THREE.Vector3(msg.dir[0], msg.dir[1], msg.dir[2]);
      this._severCombatantLimb(victim, msg.zone, point, dir, msg.impulse, shooter, false);
      victim.bleedRate = msg.bleedRate ?? victim.bleedRate;
      if (shooter && shooter !== victim && typeof msg.shooterGibs === 'number') {
        shooter.gibs = msg.shooterGibs;
      }
      return;
    }

    if (msg.type === 'ev_kill') {
      const killer = msg.killerId ? this.combatantById.get(msg.killerId) : null;
      const victim = this.combatantById.get(msg.victimId);
      if (!victim) return;
      const st = WEAPON_STATS[msg.weaponId] || WEAPON_STATS.rifle;
      const isSelfKill = !killer || killer === victim;

      this._standingsVersion += 1;
      victim.alive = false;
      victim.hp = 0;
      victim.respawnTimer = 3.0;
      victim.isReloading = false;
      victim.reloadTimer = 0;
      victim.lifeSeq += 1;
      victim.deaths = msg.victimDeaths ?? victim.deaths + 1;
      if (victim.nameSprite) {
        victim.nameSprite.visible = false;
        victim.nameSprite.parent?.remove(victim.nameSprite);
      }

      if (!isSelfKill && killer) {
        killer.kills = msg.killerKills ?? killer.kills + 1;
        killer.gibs = msg.killerGibs ?? killer.gibs;
        if (typeof msg.killerHp === 'number') killer.hp = msg.killerHp;
        if (killer.isPlayer) {
          this.fovKick = Math.min(4.0, this.fovKick + 1.8);
          if (this.multiKillTimer > 0) this.multiKillCount += 1;
          else this.multiKillCount = 1;
          this.multiKillTimer = 4.5;
          if (this.multiKillCount >= 2) this.sound.playKillStreak(this.multiKillCount);
          this.sound.playHitmarker(Boolean(msg.headshot), true);
          this.callbacks.onHudEvent?.({ type: 'hitmarker', isKill: true });
        }
      }

      const hitPoint = new THREE.Vector3(msg.point[0], msg.point[1], msg.point[2]);
      const hitDir = new THREE.Vector3(msg.dir[0], msg.dir[1], msg.dir[2]);

      if (victim.charInst) {
        victim.charInst.root.visible = true;
        if (
          this.bloodEnabled &&
          msg.dismemberedZone &&
          LIMB_ZONES[msg.dismemberedZone] &&
          !victim.charInst.severedZones.has(msg.dismemberedZone)
        ) {
          const boneName = LIMB_ZONES[msg.dismemberedZone].rootBone;
          const limbWorldPos = new THREE.Vector3();
          const bone = victim.charInst.bones[boneName];
          if (bone) bone.getWorldPosition(limbWorldPos);
          else limbWorldPos.copy(hitPoint);
          if (this.charFactory.severLimbOnSkeleton(victim.charInst, msg.dismemberedZone)) {
            const launchVel = hitDir.clone().multiplyScalar(st.impulse * 0.65);
            this.ragdolls.spawnSeveredLimb(victim.charInst, msg.dismemberedZone, limbWorldPos, launchVel);
            this.sound.playGore(killer?.isPlayer || victim.isPlayer ? 1.0 : 0.5);
          }
        }
        const impulse = hitDir.clone().multiplyScalar(st.impulse);
        impulse.y += st.id === 'grenade' ? 2.1 : 1.05;
        const droppedWeapon = victim.canAttack()
          ? this.weaponSystem.createThirdPersonModel(victim.activeWeapon)
          : null;
        this.ragdolls.spawnRagdoll(victim.charInst, impulse, msg.zone, victim.vel, droppedWeapon);
        victim.charInst = null;
      }

      if (this.bloodEnabled) {
        this.ragdolls.spawnBloodBurst(hitPoint, hitDir.clone().multiplyScalar(3.2), 20, true);
        this.ragdolls.spawnBloodDecal(new THREE.Vector3(victim.pos.x, victim.pos.y, victim.pos.z), 1.1);
      } else {
        this.weaponSystem.spawnImpactSparks(hitPoint, _upVec, 12);
      }

      this.callbacks.onHudEvent?.({
        type: 'killfeed',
        killerName: killer ? killer.name : victim.name,
        killerColor: killer ? killer.palette.hex : victim.palette.hex,
        killerIsBot: Boolean(killer && !killer.isHuman),
        victimName: victim.name,
        victimColor: victim.palette.hex,
        victimIsBot: Boolean(!victim.isHuman),
        weaponLabel: st.label,
        isHeadshot: Boolean(msg.headshot),
        dismemberedZone: this.bloodEnabled ? msg.dismemberedZone : null,
      });

      if (killer?.isPlayer && !isSelfKill) {
        const tags = [];
        if (this.multiKillCount === 2) tags.push('DOUBLE KILL');
        else if (this.multiKillCount === 3) tags.push('TRIPLE KILL');
        else if (this.multiKillCount >= 4) tags.push('RAMPAGE');
        if (msg.headshot) tags.push('HEADSHOT');
        if (this.bloodEnabled && msg.dismemberedZone) tags.push('DISMEMBERED');
        const tagsText = tags.length ? tags.join(' · ') : '';
        this.callbacks.onHudEvent?.({
          type: 'banner',
          victimName: victim.name,
          victimIsBot: Boolean(!victim.isHuman),
          tagsText,
          text: `ELIMINATED ${victim.name}${tagsText ? ' · ' + tagsText : ''}`,
        });
      }

      if (victim.isPlayer) {
        this.multiKillCount = 0;
        this.multiKillTimer = 0;
        this.sound.stopReload();
        if (this.isTouchMode) {
          this.adsDown = false;
          this.touchCrouch = false;
          this.mouseDown = false;
        }
        this.weaponSystem.setActiveViewmodel(this.player.activeWeapon, false);
        this.callbacks.onHudEvent?.({
          type: 'death',
          killerName: isSelfKill ? 'YOURSELF' : killer?.name || 'ENEMY',
          killerIsBot: Boolean(!isSelfKill && killer && !killer.isHuman),
        });
      }
      return;
    }

    if (msg.type === 'ev_respawn') {
      const c = this.combatantById.get(msg.id);
      if (!c) return;
      if (typeof msg.ls === 'number') {
        c.lifeSeq = Math.max(c.lifeSeq, msg.ls);
      }
      const spPos = new THREE.Vector3(msg.pos[0], msg.pos[1], msg.pos[2]);
      c.spawnAt(spPos, msg.yaw);
      if (c.isPlayer) {
        if (c.charInst) c.charInst.root.visible = this.thirdPerson;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.wasPlayerGrounded = true;
        this.landDip = 0;
        this.tpsCamDist = 2.15;
        this.tpsAdsAlpha = 0;
        this.tpsRecoilZ = 0;
        this._tpsRightOff = 0.46;
        this._tpsUpOff = 0.18;
        this.camera.rotation.z = 0;
        this.weaponSystem.setActiveViewmodel(c.activeWeapon, !this.thirdPerson);
        this._lastCountdownSec = -1;
        this.callbacks.onHudEvent?.({ type: 'respawn' });
      }
      return;
    }

    if (msg.type === 'ev_pickup') {
      const pk = this.arena.pickups[msg.index];
      if (pk) {
        pk.active = false;
        pk.mesh.visible = false;
        pk.respawnTimer = pk.respawnSec;
      }
      const collector = this.combatantById.get(msg.collectorId);
      if (collector) {
        collector.hp = msg.hp ?? collector.hp;
        collector.bleedRate = msg.bleedRate ?? collector.bleedRate;
        if (!collector.isPlayer) collector._redrawNameplate();
        if (collector.isPlayer) {
          if (msg.kind === 'supply') {
            collector.ammo.rifle.reserve = Math.min(WEAPON_STATS.rifle.reserveMax, collector.ammo.rifle.reserve + 60);
            collector.ammo.grenade.mag = Math.min(WEAPON_STATS.grenade.magSize, collector.ammo.grenade.mag + 1);
          }
          this.sound.playPickup();
          this.callbacks.onHudEvent?.({ type: 'pickup' });
          this._emitHudState(true);
        }
      }
      return;
    }

    if (msg.type === 'ev_gameover') {
      if (Array.isArray(msg.standings)) {
        for (const row of msg.standings) {
          const c = this.combatantById.get(row.id);
          if (c) {
            c.kills = row.kills;
            c.deaths = row.deaths;
            c.gibs = row.gibs;
          }
        }
        this._standingsVersion += 1;
      }
      this._endMatch();
    }
  }

  _applyRemoteFireFX(shooter, st, muzzleArr, dirArr, tracers) {
    const distToPlayer = this.player ? shooter.pos.distanceTo(this.player.pos) : 30;
    const audioGain = Math.max(0, 1.0 - distToPlayer / 34);
    if (st.id === 'rifle') this.sound.playRifle(audioGain);
    else this.sound.playKnifeSlash(audioGain);

    if (shooter.animator) {
      if (st.id === 'knife') shooter.animator.triggerSlash();
      else shooter.animator.triggerFire(0.55);
    }

    const muzzle = muzzleArr ? new THREE.Vector3(muzzleArr[0], muzzleArr[1], muzzleArr[2]) : shooter.getEyePos();
    const dir = dirArr ? new THREE.Vector3(dirArr[0], dirArr[1], dirArr[2]) : new THREE.Vector3(0, 0, -1);

    if (st.id !== 'knife') {
      this.weaponSystem.triggerThirdPersonFlash(muzzle, dir);
    }
    if (Array.isArray(tracers)) {
      tracers.forEach((tr, idx) => {
        if (tr.end && st.id !== 'knife') {
          const endPt = new THREE.Vector3(tr.end[0], tr.end[1], tr.end[2]);
          this.weaponSystem.spawnTracer(muzzle, endPt, st.tracerColor);
          if (tr.wallNormal) {
            const wn = new THREE.Vector3(tr.wallNormal[0], tr.wallNormal[1], tr.wallNormal[2]);
            this.weaponSystem.spawnImpactSparks(endPt, wn, 5);
            if (idx === 0) this.sound.playImpact(audioGain * 0.7);
          }
        }
      });
    }
  }

  _emitHudState(force = false) {
    const p = this.player;
    if (!p) return;

    // High-frequency imperative frame metrics (zero React re-renders!)
    const st = WEAPON_STATS[p.activeWeapon];
    const effectiveAds = this.adsDown && p.hasLeftArm() && p.hasRightArm();
    let spreadPx = effectiveAds ? 5 : 13;
    if (p.activeWeapon === 'knife') spreadPx = 6;
    else if (p.activeWeapon === 'grenade') spreadPx = 10;
    else {
      const speedFactor = Math.min(1, this._playerHorizSpeed / 7.5);
      spreadPx += speedFactor * (effectiveAds ? 4 : 11) + this.camRecoilPitch * 110;
    }

    let nadeWarning = false;
    for (let i = 0; i < this.weaponSystem.grenades.length; i += 1) {
      if (this.weaponSystem.grenades[i].pos.distanceToSquared(p.pos) < 6.4 * 6.4) {
        nadeWarning = true;
        break;
      }
    }

    const reloadProg = p.isReloading && st.reloadTime > 0 ? Math.max(0, Math.min(1, 1 - p.reloadTimer / st.reloadTime)) : 0;

    const hf = this._hudFrameScratch;
    hf.spreadPx = spreadPx;
    hf.hideCrosshair = effectiveAds && !this.thirdPerson;
    hf.isReloading = p.isReloading;
    hf.reloadProg = reloadProg;
    hf.lowHp = p.alive && p.hp > 0 && p.hp <= 30;
    hf.nadeWarning = nadeWarning;
    this.callbacks.onHudFrame?.(hf);

    if (!force && this._hudThrottleTimer > 0) return;
    this._hudThrottleTimer = 0.08;

    const timerSec = Math.max(0, Math.ceil(this.matchTime));
    const hp = Math.ceil(p.hp);
    const bleeding = this.bloodEnabled && p.bleedRate > 0;
    const spawnShieldSec = p.spawnProtectTimer > 0 ? p.spawnProtectTimer.toFixed(1) : null;
    const canAttack = p.canAttack();
    const hasRightArm = p.hasRightArm();
    const hasLeftArm = p.hasLeftArm();
    const isLegCrippled = p.isLegCrippled();
    const leftArmLost = !hasLeftArm;
    const rightArmLost = !hasRightArm;
    const leftLegLost = Boolean(p.charInst?.severedZones.has('leftLeg'));
    const rightLegLost = Boolean(p.charInst?.severedZones.has('rightLeg'));
    const standings = this.getStandings();

    let standingsKey = '';
    for (let i = 0; i < standings.length; i += 1) {
      const row = standings[i];
      standingsKey += `${row.id}:${row.kills}:${row.deaths}:${row.gibs}|`;
    }

    const hudKey = `${timerSec}|${hp}|${bleeding ? 1 : 0}|${p.alive ? 1 : 0}|${spawnShieldSec || ''}|${p.activeWeapon}|${p.isReloading ? 1 : 0}|${p.ammo.rifle.mag}|${p.ammo.rifle.reserve}|${p.ammo.grenade.mag}|${canAttack ? 1 : 0}|${hasRightArm ? 1 : 0}|${hasLeftArm ? 1 : 0}|${p.isCrouching ? 1 : 0}|${isLegCrippled ? 1 : 0}|${effectiveAds ? 1 : 0}|${this.thirdPerson ? 1 : 0}|${leftArmLost ? 1 : 0}${rightArmLost ? 1 : 0}${leftLegLost ? 1 : 0}${rightLegLost ? 1 : 0}|${standingsKey}`;

    if (!force && hudKey === this._lastHudKey) return;
    this._lastHudKey = hudKey;

    this.callbacks.onHudState?.({
      timerSec,
      scoreLimit: this.scoreLimit,
      hp,
      bleeding,
      alive: p.alive,
      spawnShieldSec,
      activeWeapon: p.activeWeapon,
      isReloading: Boolean(p.isReloading),
      rifleMag: p.ammo.rifle.mag,
      rifleReserve: p.ammo.rifle.reserve,
      fragCount: p.ammo.grenade.mag,
      canAttack,
      hasRightArm,
      hasLeftArm,
      isCrouching: p.isCrouching,
      isLegCrippled,
      isAds: effectiveAds,
      thirdPerson: this.thirdPerson,
      severFlags: {
        leftArm: leftArmLost,
        rightArm: rightArmLost,
        leftLeg: leftLegLost,
        rightLeg: rightLegLost,
      },
      standings,
    });
  }

  _loop = () => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this._loop);
    this._frameId = (this._frameId + 1) | 0;

    const now = performance.now();
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) * 0.001));
    this.lastTime = now;
    if (rawDt > 0.045) {
      this._smoothedDt = rawDt;
    } else {
      this._smoothedDt = this._smoothedDt * 0.5 + rawDt * 0.5;
    }
    const dt = this._smoothedDt;

    const simPaused = this.paused && !this.isMultiplayer;
    if (this.state === 'playing' && !simPaused && !this._contextLost) {
      if (!this.isMultiplayer || this.isHost) {
        this.matchTime = Math.max(0, this.matchTime - dt);
      }
      this.matchClock += dt;
      this.arena.update(dt);
      this._updatePlayer(dt);

      // Update frustum once per frame after player/camera update for animation LOD
      if (!this.player?.alive) {
        this.camera.updateMatrixWorld();
      }
      this._projScreenMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
      this._frustum.setFromProjectionMatrix(this._projScreenMatrix);

      const simPaused = this.paused && !this.isMultiplayer;
    if (this.state === 'playing' && !simPaused && !this._contextLost) {
        if (!this.isMultiplayer) {
          this._updateBots(dt);
        } else {
          this._updateRemoteCombatants(dt);
          if (this.isHost) {
            this._updateHostRemotePlayers(dt);
            this._updateBots(dt);
            this.netSendTimer += dt;
            if (this.netSendTimer >= 0.05) {
              this.netSendTimer = 0;
              this._sendHostSnapshot();
            }
          } else {
            this.netSendTimer += dt;
            if (this.netSendTimer >= 0.05) {
              this.netSendTimer = 0;
              this._sendLocalState();
            }
          }
        }
      }

      this.ragdolls.update(dt);
      this.weaponSystem.updateFX(
        dt,
        this.arena,
        this._onGrenadeDetonate,
        this._onGrenadeBounce
      );

      this._hudThrottleTimer -= dt;
      this._emitHudState(false);

      // Adaptive Dynamic Resolution Scaling (DRS)
      this._drsFrames += 1;
      this._drsTime += dt;
      if (this._drsTime >= 1.2) {
        const avgFps = this._drsFrames / this._drsTime;
        this._drsFrames = 0;
        this._drsTime = 0;
        if (avgFps < 46 && this._currentDpr > this._minDpr) {
          this._currentDpr = Math.max(this._minDpr, this._currentDpr - 0.1);
          this._drsHighStreak = 0;
          this.renderer.setPixelRatio(this._currentDpr);
        } else if (avgFps > 57 && this._currentDpr < this._capDpr) {
          this._drsHighStreak += 1;
          if (this._drsHighStreak >= 2) {
            this._currentDpr = Math.min(this._capDpr, this._currentDpr + 0.08);
            this._drsHighStreak = 0;
            this.renderer.setPixelRatio(this._currentDpr);
          }
        } else {
          this._drsHighStreak = 0;
        }
      }

      if ((!this.isMultiplayer || this.isHost) && this.matchTime <= 0) {
        this._endMatch();
      }
    }

    if (this.state === 'gameover') {
      if (!this._gameoverRendered) {
        this.renderer.render(this.scene, this.camera);
        this._gameoverRendered = true;
      }
      return;
    }

    if (this._contextLost) return;

    if (this.renderer.shadowMap.enabled && !this.renderer.shadowMap.autoUpdate) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    this.disposed = true;
    if (this._grenadeSwitchTimer) {
      clearTimeout(this._grenadeSwitchTimer);
      this._grenadeSwitchTimer = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('blur', this._onWindowBlur);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    this.canvas.removeEventListener('contextmenu', this._onContextMenu);
    this.canvas.removeEventListener('webglcontextlost', this._onContextLost, false);
    this.canvas.removeEventListener('webglcontextrestored', this._onContextRestored, false);

    this.exitPointerLock();

    for (const c of this.combatants) {
      c.dispose();
    }
    this.combatants = [];
    this.botControllers = [];
    this.combatantById.clear();

    this.ragdolls?.dispose();
    this.weaponSystem?.dispose();
    this.charFactory?.dispose();
    this.arena?.dispose();
    this.sound?.dispose();

    if (typeof window !== 'undefined' && window.__PIXACITY_ARENA_PERF__) {
      delete window.__PIXACITY_ARENA_PERF__;
    }

    try {
      this.renderer.forceContextLoss?.();
    } catch {
      // Ignore context loss errors
    }
    this.renderer.dispose();
    if (this.canvas.parentNode === this.container) {
      this.container.removeChild(this.canvas);
    }
  }
}
