import * as THREE from 'three';
import {
  computeCourseProgress,
  getObstacleZoneLabel,
  OBSTACLE_CHECKPOINTS,
  OBSTACLE_PHYSICS,
  OBSTACLE_PODIUM_SLOTS,
  OBSTACLE_START_SLOTS,
  RUSH_BOT_PRESETS,
  RUSH_PALETTES,
} from './obstacleConfig.js';
import { ObstacleWorld } from './ObstacleWorld.js';
import { ObstacleRacer } from './ObstacleRacer.js';
import { ObstacleBotController } from './ObstacleBotController.js';
import { ObstacleVfxSystem } from './ObstacleVfxSystem.js';
import { ObstacleSoundEngine } from './ObstacleSoundEngine.js';
import {
  resolveRacerBodyCollisions,
  resolveStaticColliders,
  stepRacerPhysics,
} from './ObstaclePhysics.js';

const P = OBSTACLE_PHYSICS;
const _camTargetPos = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();
const _camFocusPos = new THREE.Vector3();
const _camPivot = new THREE.Vector3();
const _camBackDir = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _camResScratch = { hardDist: 4.6, smoothDist: 4.6 };

function rankComparator(a, b) {
  if (a.finished && b.finished) {
    if (a.finishOrder !== b.finishOrder) return a.finishOrder - b.finishOrder;
    return (a.finishTime ?? 9999) - (b.finishTime ?? 9999);
  }
  if (a.finished !== b.finished) return a.finished ? -1 : 1;
  if (Math.abs(a.bestZ - b.bestZ) > 0.25) return a.bestZ - b.bestZ; // lower Z = further down course
  return b.progress - a.progress;
}

/**
 * Self-contained 3D Obstacle Rush Party Game Engine for Pixacity.
 * Bright sunny PBR Sky Stadium, fixed-timestep platformer physics,
 * Hangout avatars with cartoony push/tumble/getup animations,
 * mean AI bots, mobile touch controls, and host-authoritative P2P sync.
 */
export class ObstacleEngine {
  static buildMatchPayload(participants = [], settings = {}) {
    const rushDifficulty = settings.rushDifficulty === 'chaos' ? 'chaos' : 'standard';
    const rushPushEnabled = settings.rushPushEnabled !== false;
    const rushFillBots = settings.rushFillBots !== false;
    const rushBotDifficulty = ['casual', 'spicy', 'ruthless'].includes(settings.rushBotDifficulty)
      ? settings.rushBotDifficulty
      : 'spicy';
    const rushDurationSec = Number(settings.rushDurationSec) || P.DEFAULT_ROUND_DURATION_SEC;

    const racers = [];
    const usedNames = new Set();

    participants.slice(0, 12).forEach((p, idx) => {
      const cleanName = p.name || `Runner ${idx + 1}`;
      usedNames.add(cleanName.toLowerCase());
      racers.push({
        id: p.peerId,
        name: cleanName,
        isBot: false,
        isHost: Boolean(p.isHost),
        avatar: p.avatar,
        hex: RUSH_PALETTES[idx % RUSH_PALETTES.length],
        slotIndex: idx,
      });
    });

    if (rushFillBots && racers.length < 12) {
      const targetCount = Math.min(12, Math.max(6, racers.length + 2));
      let presetCursor = 0;
      while (racers.length < targetCount && presetCursor < RUSH_BOT_PRESETS.length * 2) {
        const preset = RUSH_BOT_PRESETS[presetCursor % RUSH_BOT_PRESETS.length];
        presetCursor += 1;
        if (usedNames.has(preset.name.toLowerCase())) continue;
        usedNames.add(preset.name.toLowerCase());
        const idx = racers.length;
        racers.push({
          id: `bot_${idx}_${preset.name.toLowerCase()}`,
          name: preset.name,
          isBot: true,
          isHost: false,
          avatar: preset.avatar,
          hex: preset.hex || RUSH_PALETTES[idx % RUSH_PALETTES.length],
          slotIndex: idx,
        });
      }
    }

    return {
      gameId: 'obstacle_rush',
      matchId: `rush_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      isMultiplayer: participants.length > 1,
      rushDifficulty,
      rushPushEnabled,
      rushFillBots,
      rushBotDifficulty,
      rushDurationSec,
      racers,
    };
  }

  constructor(container, options = {}) {
    this.container = container;
    this.isTouchMode = Boolean(options.isTouchMode);
    this.isMobilePerf = Boolean(options.isMobilePerf);
    this.quality = options.quality || (this.isMobilePerf ? 'medium' : 'high');
    this.sensitivity = Number(options.sensitivity) || 1.0;
    this.isHost = Boolean(options.isHost);
    this.hostId = options.hostId || null;
    this.localPeerId = options.localPeerId || 'local';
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
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.className = 'block w-full h-full touch-none-strict outline-none cursor-grab';
    container.appendChild(this.renderer.domElement);
    this.canvas = this.renderer.domElement;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      62,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      420
    );
    this.scene.add(this.camera);

    this._frustum = new THREE.Frustum();
    this._projScreenMatrix = new THREE.Matrix4();
    this._cullSphere = new THREE.Sphere(new THREE.Vector3(), 1.35);
    this._frameId = 0;
    this._racersAnimated = 0;

    this.world = null;
    this.vfx = new ObstacleVfxSystem(this.scene, this.isMobilePerf);
    this.sound = new ObstacleSoundEngine();

    this.state = 'loading'; // 'loading' | 'countdown' | 'racing' | 'finish_countdown' | 'podium'
    this.paused = false;
    this.disposed = false;
    this.rafId = null;
    this.lastTime = performance.now();
    this._physicsAccum = 0;
    this._smoothedDt = 1 / 60;

    // Match config & clocks
    this.matchId = null;
    this.isMultiplayer = false;
    this.difficulty = 'standard';
    this.pushEnabled = true;
    this.botDifficulty = 'spicy';
    this.roundDurationSec = P.DEFAULT_ROUND_DURATION_SEC;

    this.countdownTimer = P.COUNTDOWN_SEC;
    this._lastCountdownBeep = -1;
    this.gateOpenProgress = 0;
    this.raceTime = 0;
    this.finishCountdownEnd = null;
    this._finishCounter = 0;
    this._matchEndedSent = false;
    this._podiumRevealTimer = 0;
    this._podiumCamTime = 0;
    this._podiumStandings = null;

    // Racers
    this.racers = [];
    this.racerById = new Map();
    this.botControllers = [];
    this.player = null;
    this.spectateIndex = 0;

    // Networking
    this._netSeq = 0;
    this._lastHostSnapshotSeq = -1;
    this._netSendTimer = 0;

    // Inputs & Camera
    this.keys = {};
    this.pointerLocked = false;
    this._isDraggingLook = false;
    this._dragLastX = 0;
    this._dragLastY = 0;
    this._lastUnlockAt = 0;
    this.jumpQueued = false;
    this.pushQueued = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchSprint = false;

    this.camYaw = 0.0;
    this.camPitch = 0.28;
    this.camDist = 4.6;
    this.camActualDist = 4.6;
    this.camShake = 0;
    this.fovKick = 0;
    this.camPosCurr = new THREE.Vector3(0, 3.0, 4.5);
    this.camLookCurr = new THREE.Vector3(0, 1.2, -0.6);
    this._camInit = false;

    this._prevStoneStates = [];
    this._localInputScratch = { moveX: 0, moveZ: 0, sprint: false, jumpPressed: false };
    this._simRacersScratch = [];
    this._onBotPush = (b, dx, dz) => this._executePush(b, dx, dz);

    // HUD throttling
    this._hudTimer = 0;
    this._lastHudKey = '';
    this._hudFrameScratch = {
      progress: 0,
      pushReadyPct: 1,
      canPush: true,
      isTumbling: false,
      isSprinting: false,
    };

    // Reusable physics callbacks (zero per-frame closures)
    this._physicsCallbacks = {
      onJump: (r) => {
        if (r === this.player) this.sound.playJump();
        this.vfx.spawnDust(r.x, r.y, r.z, 4, 0xf8fafc, 0.9);
      },
      onLand: (r, impactVy) => {
        if (r === this.player && impactVy > 3.6) {
          this.sound.playLand(Math.min(1, impactVy / 14));
        }
        if (r.state === 'tumble') {
          this.vfx.spawnDust(r.x, r.y, r.z, 6, 0xffe4b5, 1.15);
        } else if (impactVy > 4.2) {
          this.vfx.spawnDust(r.x, r.y, r.z, 3, 0xf8fafc, 0.8);
        }
      },
      onBouncyHit: (r) => {
        if (r === this.player) {
          this.sound.playBouncyBoing();
          this.camShake = Math.max(this.camShake, 0.14);
        }
        this.vfx.spawnImpactBurst(r.x, r.y + 0.8, r.z, 0xff5c7a, 2.2);
      },
      onHazardHit: (r, kind) => {
        if (r === this.player) {
          this.sound.playHazardBonk();
          this.camShake = Math.max(this.camShake, 0.34);
          const bannerText =
            kind === 'sweeper'
              ? 'SWEEPED!'
              : kind === 'pendulum'
                ? 'BONKED!'
                : kind === 'piston'
                  ? 'PUNCHED!'
                  : kind === 'log'
                    ? 'ROLLED!'
                    : 'BUMPED!';
          this.callbacks.onHudEvent?.({
            type: 'banner',
            text: bannerText,
            tone: 'danger',
          });
        }
        this.vfx.spawnImpactBurst(r.x, r.y + 0.9, r.z, 0xff5c7a, 3.0);
      },
      onGetupStart: (r) => {
        if (r === this.player) {
          this.sound.playGetupPop();
        }
      },
      onStoneStepped: (r, stoneId) => {
        this._handleStoneStepped(r, stoneId);
      },
    };

    if (typeof window !== 'undefined') {
      window.__PIXACITY_OBSTACLE_PERF__ = () => ({
        drawCalls: this.renderer?.info?.render?.calls ?? 0,
        triangles: this.renderer?.info?.render?.triangles ?? 0,
        geometries: this.renderer?.info?.memory?.geometries ?? 0,
        textures: this.renderer?.info?.memory?.textures ?? 0,
        envDrawCalls: this.world?.drawCallsCount ?? 0,
        racersAnimated: this._racersAnimated ?? 0,
        dpr: Number((this._currentDpr || 1).toFixed(2)),
        quality: this.quality,
        state: this.state,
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
      if (this.world?.sunLight) {
        this.world.sunLight.castShadow = quality !== 'low';
      }
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  setTouchMode(enabled) {
    const next = Boolean(enabled);
    if (this.isTouchMode === next) return;
    this.isTouchMode = next;
    if (!next) this.resetTouchInputs();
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
    if (next) {
      this.keys = {};
      this.jumpQueued = false;
      this.pushQueued = false;
      this._isDraggingLook = false;
      this.resetTouchInputs();
      this.exitPointerLock();
      this.sound?.pause?.();
    } else {
      this.lastTime = performance.now();
      if (!this._pageHidden) {
        this.sound?.resume?.();
      }
    }
  }

  requestPointerLock() {
    if (this.disposed || this.isTouchMode || this.paused || this.state === 'podium') return;
    if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
      try {
        const res = this.canvas.requestPointerLock();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // Ignore if denied
      }
    }
  }

  exitPointerLock() {
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
  }

  // Mobile / HUD control hooks
  setTouchJoystick(x, y, sprint) {
    this.touchMoveX = Math.max(-1, Math.min(1, Number(x) || 0));
    this.touchMoveY = Math.max(-1, Math.min(1, Number(y) || 0));
    this.touchSprint = Boolean(sprint);
  }

  applyTouchLook(dx, dy) {
    if (Math.abs(dx) > 250 || Math.abs(dy) > 250) return;
    const scale = 0.0044 * this.sensitivity;
    this.camYaw -= dx * scale;
    this.camPitch = Math.max(-0.15, Math.min(1.05, this.camPitch + dy * scale));
  }

  triggerTouchJump() {
    this.sound.init();
    this.jumpQueued = true;
  }

  triggerTouchPush() {
    this.sound.init();
    this.pushQueued = true;
  }

  cycleSpectate() {
    if (this.racers.length <= 1) return;
    const unfinished = this.racers.filter((r) => !r.finished && r !== this.player);
    if (unfinished.length === 0) {
      this.spectateIndex = (this.spectateIndex + 1) % this.racers.length;
    } else {
      this.spectateIndex = (this.spectateIndex + 1) % unfinished.length;
    }
  }

  resetTouchInputs() {
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchSprint = false;
    this.jumpQueued = false;
    this.pushQueued = false;
  }

  _sendNet(payload, channel = 'control', targetId = null) {
    if (!this.callbacks.sendPacket) return;
    if (this.matchId && payload.m === undefined) payload.m = this.matchId;
    this.callbacks.sendPacket(payload, channel, targetId);
  }

  async startMatch(matchConfig) {
    this.matchId = matchConfig.matchId || null;
    this.isMultiplayer = Boolean(matchConfig.isMultiplayer);
    this.difficulty = matchConfig.rushDifficulty === 'chaos' ? 'chaos' : 'standard';
    this.pushEnabled = matchConfig.rushPushEnabled !== false;
    this.botDifficulty = ['casual', 'spicy', 'ruthless'].includes(matchConfig.rushBotDifficulty)
      ? matchConfig.rushBotDifficulty
      : 'spicy';
    this.roundDurationSec = Number(matchConfig.rushDurationSec) || P.DEFAULT_ROUND_DURATION_SEC;

    this.world = new ObstacleWorld(
      this.scene,
      this.quality,
      this.isMobilePerf,
      this.renderer,
      this.difficulty
    );
    await this.world.load();
    if (this.disposed) return;

    this.racers = [];
    this.racerById.clear();
    this.botControllers = [];
    this.player = null;

    const entries = matchConfig.racers || [];
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const isLocal = entry.id === this.localPeerId;
      const isBot = Boolean(entry.isBot);
      const r = new ObstacleRacer({
        id: entry.id,
        name: entry.name,
        isPlayer: isLocal,
        isRemote: !isLocal && (isBot ? !this.isHost : true),
        isHuman: !isBot,
        isHost: Boolean(entry.isHost),
        hex: entry.hex || RUSH_PALETTES[i % RUSH_PALETTES.length],
        avatarConfig: entry.avatar,
        scene: this.scene,
        slotIndex: entry.slotIndex ?? i,
      });
      await r.init(this.quality);
      if (this.disposed) {
        r.dispose();
        return;
      }
      const slot = OBSTACLE_START_SLOTS[(entry.slotIndex ?? i) % OBSTACLE_START_SLOTS.length];
      r.spawnAtSlot(slot);

      this.racers.push(r);
      this.racerById.set(r.id, r);
      if (isLocal) this.player = r;
      if (isBot && this.isHost) {
        this.botControllers.push(new ObstacleBotController(r, this.botDifficulty));
      }
    }

    this.state = 'countdown';
    this.countdownTimer = P.COUNTDOWN_SEC;
    this._lastCountdownBeep = -1;
    this.gateOpenProgress = 0;
    this.raceTime = 0;
    this.finishCountdownEnd = null;
    this._finishCounter = 0;
    this._matchEndedSent = false;
    this._podiumStandings = null;
    this._netSeq = 0;
    this._lastHostSnapshotSeq = -1;

    this.camYaw = 0.0;
    this.camPitch = 0.28;
    this.camDist = 4.6;
    this._camInit = false;

    this.world.resetCheckpoints();
    this.world.resetAllStones();
    this.vfx.stopConfetti();
    this._updateCamera(0.016, true);
    this._emitHudState(true);

    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.callbacks.onReady?.();
    this.lastTime = performance.now();
    this._loop();
  }

  _handleStoneStepped(racer, stoneId) {
    const st = this.world?.liveStones[stoneId];
    if (!st || !st.crumbleCapable || st.state !== 'intact') return;
    if (this.isHost) {
      if (this.world.triggerStoneCrumble(stoneId)) {
        if (racer === this.player || Math.abs(racer.z - (this.player?.z || 0)) < 14) {
          this.sound.playStoneWarn();
        }
        if (this.isMultiplayer) {
          this._sendNet({ t: 'OR_STONE_EVT', sId: stoneId, act: 'shake' }, 'control');
        }
      }
    } else if (racer === this.player) {
      // Trigger visual warning locally immediately for snappy feedback & notify host
      if (this.world.triggerStoneCrumble(stoneId)) {
        this.sound.playStoneWarn();
      }
      this._sendNet({ t: 'OR_STONE_STEP', sId: stoneId }, 'control', this.hostId);
    }
  }

  _executePush(attacker, dirX, dirZ) {
    if (!this.pushEnabled || !attacker) return;
    if (!attacker.startPush(dirX, dirZ)) return;

    if (attacker === this.player || (this.player && Math.hypot(attacker.x - this.player.x, attacker.z - this.player.z) < 16)) {
      this.sound.playPushWhoosh();
    }

    if (!this.isHost && attacker === this.player && this.isMultiplayer) {
      this._sendNet(
        {
          t: 'OR_PUSH_REQ',
          dx: attacker.pushDirX,
          dz: attacker.pushDirZ,
          x: Number(attacker.x.toFixed(2)),
          y: Number(attacker.y.toFixed(2)),
          z: Number(attacker.z.toFixed(2)),
        },
        'control',
        this.hostId
      );
    }
  }

  _resolveHostPushHitWindow(attacker) {
    if (!this.isHost || !this.pushEnabled) return;
    if (attacker.state !== 'pushing' || attacker.pushHitConsumed) return;
    if (attacker.stateTimer < P.PUSH_HIT_WINDOW_START || attacker.stateTimer > P.PUSH_HIT_WINDOW_END) {
      return;
    }

    // Find closest valid rival inside front shove cone
    let bestVictim = null;
    let bestDist = P.PUSH_RANGE;
    let bestNx = attacker.pushDirX;
    let bestNz = attacker.pushDirZ;

    for (let i = 0; i < this.racers.length; i += 1) {
      const v = this.racers[i];
      if (v === attacker || v.finished) continue;
      if (v.state === 'tumble' || v.state === 'getup') continue;
      if (v.immunityTimer > 0 || v.respawnGhostTimer > 0) continue;
      if (Math.abs(v.y - attacker.y) > 1.25) continue;

      const dx = v.x - attacker.x;
      const dz = v.z - attacker.z;
      const dist = Math.hypot(dx, dz);
      if (dist > P.PUSH_RANGE) continue;

      const nx = dist > 0.05 ? dx / dist : attacker.pushDirX;
      const nz = dist > 0.05 ? dz / dist : attacker.pushDirZ;
      const dot = nx * attacker.pushDirX + nz * attacker.pushDirZ;
      if (dot < P.PUSH_CONE_COS) continue;

      if (dist < bestDist) {
        bestDist = dist;
        bestVictim = v;
        bestNx = nx;
        bestNz = nz;
      }
    }

    if (!bestVictim) return;
    attacker.pushHitConsumed = true;
    attacker.shovesLanded += 1;

    // Blend facing direction and radial direction for crisp knockback
    const kx = bestNx * 0.65 + attacker.pushDirX * 0.35;
    const kz = bestNz * 0.65 + attacker.pushDirZ * 0.35;
    const kLen = Math.hypot(kx, kz) || 1;
    const hitVx = (kx / kLen) * P.PUSH_IMPULSE_H + attacker.vx * 0.25;
    const hitVz = (kz / kLen) * P.PUSH_IMPULSE_H + attacker.vz * 0.25;
    const hitVy = P.PUSH_IMPULSE_V;

    const hx = (attacker.x + bestVictim.x) * 0.5;
    const hy = bestVictim.y + 0.95;
    const hz = (attacker.z + bestVictim.z) * 0.5;

    this._applyValidatedPushHit(attacker.id, bestVictim.id, hitVx, hitVy, hitVz, hx, hy, hz, false);

    if (this.isMultiplayer) {
      this._sendNet(
        {
          t: 'OR_PUSH_HIT',
          aId: attacker.id,
          vId: bestVictim.id,
          vx: Number(hitVx.toFixed(2)),
          vy: Number(hitVy.toFixed(2)),
          vz: Number(hitVz.toFixed(2)),
          hx: Number(hx.toFixed(2)),
          hy: Number(hy.toFixed(2)),
          hz: Number(hz.toFixed(2)),
        },
        'control'
      );
    }
  }

  _applyValidatedPushHit(attackerId, victimId, vx, vy, vz, hx, hy, hz, incAttacker = true) {
    const attacker = this.racerById.get(attackerId);
    const victim = this.racerById.get(victimId);
    if (incAttacker && attacker) {
      attacker.shovesLanded += 1;
      if (attacker !== this.player && attacker.state !== 'pushing') {
        attacker.state = 'pushing';
        attacker.stateTimer = P.PUSH_HIT_WINDOW_START;
      }
    }

    if (victim && (!victim.isRemote || victim === this.player)) {
      victim.applyKnockback(vx, vy, vz, 'push');
    }

    this.vfx.spawnImpactBurst(hx, hy, hz, 0xffd23f, 3.4);

    if (attacker === this.player || victim === this.player) {
      this.sound.playPushHit();
    }
    if (victim === this.player) {
      this.camShake = Math.max(this.camShake, 0.30);
      this.callbacks.onHudEvent?.({
        type: 'banner',
        text: `SHOVED BY ${attacker?.name || 'RIVAL'}!`,
        tone: 'warn',
      });
    } else if (attacker === this.player) {
      this.callbacks.onHudEvent?.({
        type: 'feed',
        actorName: attacker.name,
        actorColor: attacker.hex,
        actorIsBot: !attacker.isHuman,
        action: 'shoved',
        targetName: victim?.name || 'Rival',
        targetColor: victim?.hex || '#64748b',
        targetIsBot: victim ? !victim.isHuman : false,
      });
    }
  }

  _onRacerCrossedFinish(racer) {
    if (!this.isHost) return;
    if (!racer.finished) {
      racer.finished = true;
      racer.finishTime = this.raceTime;
      racer.checkpointIdx = 5;
      racer.progress = 1;
      racer.celebrating = true;
    }
    if (racer.finishOrder >= 999) {
      this._finishCounter += 1;
      racer.finishOrder = this._finishCounter;
    }

    if (this.isMultiplayer) {
      this._sendNet(
        {
          t: 'OR_FINISH_ACK',
          id: racer.id,
          fo: racer.finishOrder,
          ft: Number((racer.finishTime || this.raceTime).toFixed(2)),
        },
        'control'
      );
    }

    this._emitFinishEvent(racer);

    // Start 25s finish countdown once 1st place crosses
    if (this.state === 'racing') {
      this.state = 'finish_countdown';
      this.finishCountdownEnd = this.raceTime + P.FINISH_COUNTDOWN_SEC;
      if (this.isMultiplayer) {
        this._sendNet(
          {
            t: 'OR_PHASE',
            ph: 'finish_countdown',
            rt: this.raceTime,
            fce: this.finishCountdownEnd,
            go: this.gateOpenProgress,
          },
          'control'
        );
      }
    }

    // If all human racers have finished, advance cleanly to podium!
    const allHumansFinished = this.racers.filter((r) => r.isHuman).every((r) => r.finished);
    if (allHumansFinished && this.state !== 'podium') {
      this._enterPodiumAsHost();
    }
  }

  _emitFinishEvent(racer) {
    if (racer.finishOrder === 1) {
      this.vfx.startConfetti();
    }
    if (racer === this.player) {
      this.sound.playFinishFanfare(racer.finishOrder === 1);
      this.callbacks.onHudEvent?.({
        type: 'banner',
        text: racer.finishOrder === 1 ? '1ST PLACE! CROWN WINNER!' : `FINISHED #${racer.finishOrder}!`,
        tone: 'success',
      });
    }
    this.callbacks.onHudEvent?.({
      type: 'feed',
      actorName: racer.name,
      actorColor: racer.hex,
      actorIsBot: !racer.isHuman,
      action: `finished #${racer.finishOrder}`,
      targetName: `${(racer.finishTime || this.raceTime).toFixed(1)}s`,
      targetColor: '#ffd500',
      targetIsBot: false,
    });
  }

  _buildSortedStandings() {
    const sorted = [...this.racers].sort(rankComparator);
    return sorted.map((r, idx) => ({
      rank: idx + 1,
      id: r.id,
      name: r.name,
      hex: r.hex,
      isPlayer: r === this.player,
      isHuman: r.isHuman,
      finished: r.finished,
      finishTime: r.finishTime,
      progressPct: Math.round(r.progress * 100),
      checkpointIdx: r.checkpointIdx,
      shovesLanded: r.shovesLanded,
      falls: r.falls,
    }));
  }

  _enterPodiumAsHost() {
    if (!this.isHost || this.state === 'podium') return;
    const standings = this._buildSortedStandings();
    this._applyPodiumState(standings);
    if (this.isMultiplayer) {
      this._sendNet(
        {
          t: 'OR_PHASE',
          ph: 'podium',
          rt: this.raceTime,
          go: 1,
          st: standings,
        },
        'control'
      );
    }
  }

  _applyPodiumState(standings) {
    this.state = 'podium';
    this._podiumStandings = standings;
    this._podiumRevealTimer = 1.65;
    this._podiumCamTime = 0;
    this.vfx.startConfetti();
    this.exitPointerLock();

    for (let i = 0; i < this.racers.length; i += 1) {
      const r = this.racers[i];
      r.state = 'normal';
      r.vx = 0;
      r.vy = 0;
      r.vz = 0;
      r.grounded = true;
      r.podiumRank = 0;
      r.celebrating = false;
      r.capturePrevPose();
      r.updateRenderPose(1);
    }

    // Place Top 3 onto the 3D Winners' Podium!
    for (let i = 0; i < Math.min(3, standings.length); i += 1) {
      const row = standings[i];
      const racer = this.racerById.get(row.id);
      const slot = OBSTACLE_PODIUM_SLOTS[i];
      if (racer && slot) {
        racer.x = slot.x;
        racer.y = slot.y;
        racer.z = slot.z;
        racer.yaw = slot.yaw;
        racer.netX = slot.x;
        racer.netY = slot.y;
        racer.netZ = slot.z;
        racer.netYaw = slot.yaw;
        racer.podiumRank = slot.rank;
        racer.celebrating = true;
        racer.capturePrevPose();
        racer.updateRenderPose(1);
      }
    }

    if (this.player) {
      this.sound.playFinishFanfare(standings[0]?.id === this.player.id);
    }
    this._emitHudState(true);
  }

  forceGameOver() {
    this.keys = {};
    this.jumpQueued = false;
    this.pushQueued = false;
    this._isDraggingLook = false;
    this.exitPointerLock();
    this.resetTouchInputs();
  }

  removeRemotePeer(peerId) {
    const r = this.racerById.get(peerId);
    if (!r) return;
    r.dispose();
    this.racerById.delete(peerId);
    this.racers = this.racers.filter((item) => item.id !== peerId);
    this.botControllers = this.botControllers.filter((bc) => bc.racer.id !== peerId);

    if (this.isHost && (this.state === 'racing' || this.state === 'finish_countdown')) {
      const allHumansFinished = this.racers.filter((item) => item.isHuman).every((item) => item.finished);
      if (allHumansFinished) {
        this._enterPodiumAsHost();
      }
    }
    this._emitHudState(true);
  }

  handleNetworkPacket(fromPeerId, payload) {
    if (this.disposed || !payload || typeof payload !== 'object') return;
    if (payload.m && this.matchId && payload.m !== this.matchId) return;

    switch (payload.t) {
      case 'OR_PHASE': {
        if (this.isHost) break;
        if (typeof payload.rt === 'number') this.raceTime = payload.rt;
        if (typeof payload.go === 'number') this.gateOpenProgress = payload.go;
        if (payload.fce !== undefined) this.finishCountdownEnd = payload.fce;

        if (payload.ph && payload.ph !== this.state && this.state !== 'podium') {
          if (payload.ph === 'racing' && this.state === 'countdown') {
            this.state = 'racing';
            this.sound.playCountdownBeep(true);
            this.callbacks.onHudEvent?.({ type: 'banner', text: 'GO!', tone: 'go' });
          } else if (payload.ph === 'finish_countdown') {
            if (this.state === 'countdown') {
              this.sound.playCountdownBeep(true);
            }
            this.state = 'finish_countdown';
          }
        }

        if (payload.ph === 'racing' && this.state === 'countdown') {
          this.state = 'racing';
          this.sound.playCountdownBeep(true);
          this.callbacks.onHudEvent?.({ type: 'banner', text: 'GO!', tone: 'go' });
        } else if (payload.ph === 'finish_countdown' && this.state !== 'podium') {
          this.state = 'finish_countdown';
        } else if (payload.ph === 'podium' && Array.isArray(payload.st)) {
          this._applyPodiumState(payload.st);
        }
        break;
      }

      case 'OR_PSTATE': {
        if (!this.isHost) break;
        const r = this.racerById.get(fromPeerId);
        if (!r || r === this.player) break;
        r.applyNetworkTarget(payload);
        // Keep bestZ & checkpoints synced
        if (r.z < r.bestZ) r.bestZ = r.z;
        break;
      }

      case 'OR_SNAPSHOT': {
        if (this.isHost) break;
        if (typeof payload.seq === 'number' && payload.seq <= this._lastHostSnapshotSeq) break;
        this._lastHostSnapshotSeq = payload.seq ?? this._lastHostSnapshotSeq;

        if (typeof payload.rt === 'number') {
          const drift = payload.rt - this.raceTime;
          if (Math.abs(drift) > 0.35) this.raceTime = payload.rt;
          else this.raceTime += drift * 0.35;
        }
        if (typeof payload.go === 'number') this.gateOpenProgress = payload.go;
        if (payload.fce !== undefined) this.finishCountdownEnd = payload.fce;

        if (payload.ph && payload.ph !== this.state && this.state !== 'podium') {
          if (payload.ph === 'racing' && this.state === 'countdown') {
            this.state = 'racing';
            this.sound.playCountdownBeep(true);
            this.callbacks.onHudEvent?.({ type: 'banner', text: 'GO!', tone: 'go' });
          } else if (payload.ph === 'finish_countdown') {
            if (this.state === 'countdown') {
              this.sound.playCountdownBeep(true);
            }
            this.state = 'finish_countdown';
          }
        }

        const list = payload.r;
        if (Array.isArray(list)) {
          for (let i = 0; i < list.length; i += 1) {
            const item = list[i];
            const racer = this.racerById.get(item.id);
            if (!racer) continue;
            if (racer === this.player) {
              racer.shovesLanded = item.sh ?? racer.shovesLanded;
              racer.finishOrder = item.fo ?? racer.finishOrder;
              if (item.fn && !racer.finished) {
                racer.finished = true;
                racer.finishTime = item.ft ?? this.raceTime;
                racer.celebrating = true;
              }
            } else {
              racer.applyNetworkTarget(item);
            }
          }
        }
        break;
      }

      case 'OR_PUSH_REQ': {
        if (!this.isHost) break;
        const attacker = this.racerById.get(fromPeerId);
        if (!attacker || attacker.finished) break;
        if (
          typeof payload.x === 'number' &&
          typeof payload.z === 'number' &&
          Math.hypot(payload.x - attacker.x, payload.z - attacker.z) < 2.6
        ) {
          attacker.x = payload.x;
          if (typeof payload.y === 'number') attacker.y = payload.y;
          attacker.z = payload.z;
        }
        attacker.pushDirX = Number(payload.dx) || 0;
        attacker.pushDirZ = Number(payload.dz) || -1;
        attacker.state = 'pushing';
        attacker.stateTimer = P.PUSH_HIT_WINDOW_START + 0.01;
        attacker.pushHitConsumed = false;
        this._resolveHostPushHitWindow(attacker);
        break;
      }

      case 'OR_PUSH_HIT': {
        if (this.isHost) break;
        this._applyValidatedPushHit(
          payload.aId,
          payload.vId,
          payload.vx,
          payload.vy,
          payload.vz,
          payload.hx,
          payload.hy,
          payload.hz,
          true
        );
        break;
      }

      case 'OR_STONE_STEP': {
        if (!this.isHost) break;
        const r = this.racerById.get(fromPeerId);
        if (r && typeof payload.sId === 'number') {
          this._handleStoneStepped(r, payload.sId);
        }
        break;
      }

      case 'OR_STONE_EVT': {
        if (this.isHost) break;
        if (payload.act === 'shake') {
          this.world?.triggerStoneCrumble(payload.sId);
        } else if (payload.act === 'restore') {
          this.world?.restoreStone(payload.sId);
        }
        break;
      }

      case 'OR_FINISH': {
        if (!this.isHost) break;
        const r = this.racerById.get(fromPeerId);
        if (!r || r.finished) break;
        if (r.z <= P.FINISH_Z + 1.5) {
          r.finishTime = Number(payload.ft) || this.raceTime;
          this._onRacerCrossedFinish(r);
        }
        break;
      }

      case 'OR_FINISH_ACK': {
        if (this.isHost) break;
        const r = this.racerById.get(payload.id);
        if (!r) break;
        r.finished = true;
        r.finishOrder = payload.fo;
        r.finishTime = payload.ft;
        r.progress = 1;
        r.celebrating = true;
        this._emitFinishEvent(r);
        break;
      }

      default:
        break;
    }
  }

  _getLocalMoveInput(out) {
    let inFwd = 0;
    let inRight = 0;
    if (this.keys.KeyW || this.keys.ArrowUp) inFwd += 1;
    if (this.keys.KeyS || this.keys.ArrowDown) inFwd -= 1;
    if (this.keys.KeyD || this.keys.ArrowRight) inRight += 1;
    if (this.keys.KeyA || this.keys.ArrowLeft) inRight -= 1;

    if (this.isTouchMode) {
      inFwd += this.touchMoveY;
      inRight += this.touchMoveX;
    }

    const fwdX = -Math.sin(this.camYaw);
    const fwdZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    let mx = fwdX * inFwd + rightX * inRight;
    let mz = fwdZ * inFwd + rightZ * inRight;
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }

    out.moveX = mx;
    out.moveZ = mz;
    out.sprint = Boolean(this.keys.ShiftLeft || this.keys.ShiftRight || this.touchSprint);
    out.jumpPressed = this.jumpQueued;
    this.jumpQueued = false;
    return out;
  }

  _stepSimulation(dt) {
    // 1. Countdown gate logic
    if (this.state === 'countdown') {
      this.countdownTimer -= dt;
      const ceilSec = Math.ceil(this.countdownTimer);
      if (ceilSec >= 1 && ceilSec <= 3 && ceilSec !== this._lastCountdownBeep) {
        this._lastCountdownBeep = ceilSec;
        this.sound.playCountdownBeep(false);
        this.callbacks.onHudEvent?.({
          type: 'banner',
          text: String(ceilSec),
          tone: 'count',
        });
      }
      if (this.countdownTimer <= 0) {
        if (this.isHost || !this.isMultiplayer) {
          this.state = 'racing';
          this.sound.playCountdownBeep(true);
          this.callbacks.onHudEvent?.({ type: 'banner', text: 'GO!', tone: 'go' });
          if (this.isMultiplayer) {
            this._sendNet({ t: 'OR_PHASE', ph: 'racing', rt: 0, go: 0 }, 'control');
          }
        } else {
          this.countdownTimer = 0;
        }
      }
    }

    if (this.state === 'racing' || this.state === 'finish_countdown') {
      this.raceTime += dt;
      this.gateOpenProgress = Math.min(1, this.gateOpenProgress + dt * 2.6);
    }

    const gateClosed = this.state === 'countdown' || this.gateOpenProgress < 0.55;

    // Synchronize dynamic hazard positions for this exact substep raceTime
    this.world.syncHazardsForTime(this.raceTime);

    // 2. Step crumble stone timers (sync restore events from host without per-step array alloc)
    const stones = this.world.liveStones;
    if (this.isHost) {
      for (let i = 0; i < stones.length; i += 1) {
        this._prevStoneStates[i] = stones[i].state;
      }
    }
    this.world.stepStones(dt, this.isHost);
    if (this.isHost) {
      for (let i = 0; i < stones.length; i += 1) {
        const cur = stones[i];
        const prev = this._prevStoneStates[i];
        if (prev === 'shaking' && cur.state === 'dropped') {
          if (this.player && Math.abs(this.player.z - cur.z) < 16) {
            this.sound.playStoneDrop();
          }
        } else if (prev === 'dropped' && cur.state === 'intact' && this.isMultiplayer) {
          this._sendNet({ t: 'OR_STONE_EVT', sId: cur.id, act: 'restore' }, 'control');
        }
      }
    }

    if (this.state === 'podium') {
      this._podiumRevealTimer -= dt;
      if (this._podiumRevealTimer <= 0 && !this._matchEndedSent && this.isHost) {
        this._matchEndedSent = true;
        this.callbacks.onMatchEnded?.(this._podiumStandings || this._buildSortedStandings());
      }
      return;
    }

    // 3. Gather local input first so pushes can follow any 360-degree direction
    const localInput = this._localInputScratch;
    localInput.moveX = 0;
    localInput.moveZ = 0;
    localInput.sprint = false;
    localInput.jumpPressed = false;
    if (this.player) {
      if (this.state === 'countdown' || this.paused) {
        this.jumpQueued = false;
      } else if (!this.player.finished) {
        this._getLocalMoveInput(localInput);
      }
    }

    // 4. Process local push request (wish movement direction, or current facing yaw)
    if (this.pushQueued) {
      this.pushQueued = false;
      if (this.state !== 'countdown' && this.player && !this.player.finished && !this.paused) {
        const wishLen = Math.hypot(localInput.moveX, localInput.moveZ);
        const dirX = wishLen > 0.05 ? localInput.moveX : Math.sin(this.player.yaw);
        const dirZ = wishLen > 0.05 ? localInput.moveZ : Math.cos(this.player.yaw);
        this._executePush(this.player, dirX, dirZ);
      }
    }

    // 5. Step local player physics (zero-alloc scratch input)
    if (this.player) {
      if (this.state !== 'countdown') {
        this.player.capturePrevPose();
        stepRacerPhysics(this.player, localInput, dt, this.world, gateClosed, this._physicsCallbacks);
        // Smoothly rotate character toward wish movement direction while normal
        if (this.player.state === 'normal') {
          const wishLen = Math.hypot(localInput.moveX, localInput.moveZ);
          if (wishLen > 0.05) {
            this.player.yaw = Math.atan2(localInput.moveX, localInput.moveZ);
          }
          const hSpeed = Math.hypot(this.player.vx, this.player.vz);
          if (this.player.grounded && hSpeed > 1.2) {
            const stepCadence = localInput.sprint ? 0.24 : 0.34;
            this._footstepTimer = (this._footstepTimer || 0) - dt;
            if (this._footstepTimer <= 0) {
              this._footstepTimer = stepCadence;
              this.sound.playFootstep(Boolean(localInput.sprint));
            }
          } else {
            this._footstepTimer = 0.06;
          }
        }
        if (this.isHost) {
          this._resolveHostPushHitWindow(this.player);
        }

        // Void fall respawn
        if (this.player.y < P.VOID_Y) {
          this.sound.playVoidFall();
          this.player.respawnAtCheckpoint();
          this.sound.playRespawnPop();
          this.vfx.spawnImpactBurst(this.player.x, this.player.y + 0.4, this.player.z, 0x48e5ff, 2.8);
          this.callbacks.onHudEvent?.({
            type: 'banner',
            text: `RESPAWNED AT ${OBSTACLE_CHECKPOINTS[this.player.checkpointIdx]?.label.toUpperCase() || 'START'}`,
            tone: 'info',
          });
        }

        // Checkpoint & finish checks
        const { newCheckpoint, justFinished } = this.player.updateCheckpointsAndProgress(this.raceTime);
        if (newCheckpoint > 0) {
          this.world.markCheckpointActivated(newCheckpoint);
          this.sound.playCheckpoint();
          const cp = OBSTACLE_CHECKPOINTS[newCheckpoint];
          this.vfx.spawnCheckpointBurst(this.player.x, cp.y, cp.triggerZ);
          this.callbacks.onHudEvent?.({
            type: 'banner',
            text: `${cp.label.toUpperCase()}!`,
            tone: 'checkpoint',
          });
        }
        if (justFinished) {
          if (this.isHost) {
            this._onRacerCrossedFinish(this.player);
          } else {
            this._sendNet({ t: 'OR_FINISH', ft: Number(this.raceTime.toFixed(2)) }, 'control', this.hostId);
          }
        }
      }
    }

    // 5. Host steps AI bots
    if (this.isHost && this.state !== 'countdown') {
      for (let i = 0; i < this.botControllers.length; i += 1) {
        const bc = this.botControllers[i];
        const bot = bc.racer;
        bot.capturePrevPose();
        const botIn = bc.update(dt, this.world, this.racers, this.pushEnabled, this._onBotPush);
        stepRacerPhysics(bot, botIn, dt, this.world, gateClosed, this._physicsCallbacks);
        if (bot.state === 'normal') {
          const wLen = Math.hypot(botIn.moveX, botIn.moveZ);
          if (wLen > 0.05) {
            bot.yaw = Math.atan2(botIn.moveX, botIn.moveZ);
          }
        }
        this._resolveHostPushHitWindow(bot);

        if (bot.y < P.VOID_Y) {
          bot.respawnAtCheckpoint();
        }
        const { justFinished } = bot.updateCheckpointsAndProgress(this.raceTime);
        if (justFinished) {
          this._onRacerCrossedFinish(bot);
        }
      }
    }

    // 6. Soft-solid body collisions among simulated racers (zero-alloc)
    if (this.state !== 'countdown') {
      const simRacers = this._simRacersScratch;
      simRacers.length = 0;
      if (this.isHost) {
        for (let i = 0; i < this.racers.length; i += 1) {
          const r = this.racers[i];
          if (!r.isRemote || r === this.player) simRacers.push(r);
        }
      } else if (this.player) {
        simRacers.push(this.player);
      }

      if (simRacers.length > 1) {
        resolveRacerBodyCollisions(simRacers, this.world, gateClosed);
      } else if (!this.isHost && this.player && !this.player.finished && this.player.respawnGhostTimer <= 0) {
        // Gentle local push-out against remote racers for responsive crowd jostle
        const minD = P.PLAYER_RADIUS * 1.9;
        for (let i = 0; i < this.racers.length; i += 1) {
          const other = this.racers[i];
          if (other === this.player || other.finished || other.respawnGhostTimer > 0) continue;
          if (Math.abs(other.y - this.player.y) > 1.35) continue;
          const dx = this.player.x - other.x;
          const dz = this.player.z - other.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < minD * minD && d2 > 1e-6) {
            const d = Math.sqrt(d2);
            const push = (minD - d) * 0.5;
            this.player.x += (dx / d) * push;
            this.player.z += (dz / d) * push;
          }
        }
        resolveStaticColliders(this.player, gateClosed, this.world, null);
      }
    }

    // 7. Host round timer / finish countdown end checks
    if (this.isHost) {
      if (this.state === 'finish_countdown' && this.finishCountdownEnd !== null && this.raceTime >= this.finishCountdownEnd) {
        this._enterPodiumAsHost();
      } else if (this.state === 'racing' && this.raceTime >= this.roundDurationSec) {
        this._enterPodiumAsHost();
      }
    }
  }

  _sendNetworkSync(dt) {
    if (!this.isMultiplayer) return;
    this._netSendTimer += dt;
    if (this._netSendTimer < 0.05) return; // 20Hz
    this._netSendTimer = 0;

    if (this.isHost) {
      this._netSeq += 1;
      const rList = new Array(this.racers.length);
      for (let i = 0; i < this.racers.length; i += 1) {
        const r = this.racers[i];
        rList[i] = {
          id: r.id,
          x: Number(r.x.toFixed(2)),
          y: Number(r.y.toFixed(2)),
          z: Number(r.z.toFixed(2)),
          vx: Number(r.vx.toFixed(2)),
          vy: Number(r.vy.toFixed(2)),
          vz: Number(r.vz.toFixed(2)),
          yaw: Number(r.yaw.toFixed(2)),
          st: r.state,
          sp: Number(r.getStateProgress().toFixed(2)),
          gr: r.grounded,
          cp: r.checkpointIdx,
          pr: Number(r.progress.toFixed(3)),
          fn: r.finished,
          ft: r.finishTime !== null ? Number(r.finishTime.toFixed(2)) : null,
          fo: r.finishOrder,
          sh: r.shovesLanded,
          fl: r.falls,
          im: Number(r.immunityTimer.toFixed(2)),
          gh: Number(r.respawnGhostTimer.toFixed(2)),
        };
      }
      this._sendNet(
        {
          t: 'OR_SNAPSHOT',
          seq: this._netSeq,
          rt: Number(this.raceTime.toFixed(3)),
          ph: this.state,
          fce: this.finishCountdownEnd !== null ? Number(this.finishCountdownEnd.toFixed(2)) : null,
          go: Number(this.gateOpenProgress.toFixed(2)),
          r: rList,
        },
        'state'
      );
    } else if (this.player) {
      const p = this.player;
      this._sendNet(
        {
          t: 'OR_PSTATE',
          x: Number(p.x.toFixed(2)),
          y: Number(p.y.toFixed(2)),
          z: Number(p.z.toFixed(2)),
          vx: Number(p.vx.toFixed(2)),
          vy: Number(p.vy.toFixed(2)),
          vz: Number(p.vz.toFixed(2)),
          yaw: Number(p.yaw.toFixed(2)),
          st: p.state,
          sp: Number(p.getStateProgress().toFixed(2)),
          gr: p.grounded,
          cp: p.checkpointIdx,
          pr: Number(p.progress.toFixed(3)),
          fn: p.finished,
          ft: p.finishTime !== null ? Number(p.finishTime.toFixed(2)) : null,
          sh: p.shovesLanded,
          fl: p.falls,
          im: Number(p.immunityTimer.toFixed(2)),
          gh: Number(p.respawnGhostTimer.toFixed(2)),
        },
        'state',
        this.hostId
      );
    }
  }

  _getSpectateTarget() {
    if (!this.player || !this.player.finished) return this.player;
    let unfinishedCount = 0;
    for (let i = 0; i < this.racers.length; i += 1) {
      if (!this.racers[i].finished) unfinishedCount += 1;
    }
    if (unfinishedCount === 0) return this.player;
    const pick = ((this.spectateIndex % unfinishedCount) + unfinishedCount) % unfinishedCount;
    let seen = 0;
    for (let i = 0; i < this.racers.length; i += 1) {
      const r = this.racers[i];
      if (!r.finished) {
        if (seen === pick) return r;
        seen += 1;
      }
    }
    return this.player;
  }

  _updateCamera(dt, snap = false) {
    if (this.state === 'podium') {
      this._podiumCamTime += dt;
      const aspect = this.camera.aspect || 1.6;
      const targetPodiumFov = aspect >= 1.15 ? 44 : 56;
      if (Math.abs(this.camera.fov - targetPodiumFov) > 0.05) {
        this.camera.fov += (targetPodiumFov - this.camera.fov) * Math.min(1, dt * 6);
        this.camera.updateProjectionMatrix();
      }

      const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
      const swayX = Math.sin(this._podiumCamTime * 0.5) * 0.22;
      const swayY = Math.cos(this._podiumCamTime * 0.42) * 0.08;

      if (aspect >= 1.15) {
        // Widescreen (Desktop & Mobile Landscape): close, tight low-angle 3/4 hero framing
        // on the left stage, keeping the right leaderboard panel clear.
        const minHalfW = this.isTouchMode ? 5.15 : 4.75;
        const dist = Math.max(5.9, Math.min(9.2, minHalfW / Math.max(0.35, tanHalfFov * aspect)));
        const halfW = dist * tanHalfFov * aspect;
        const shiftX = halfW * (this.isTouchMode ? 0.35 : 0.28);
        _camTargetPos.set(shiftX + 0.95 + swayX, 4.85 + swayY, -160.2 + dist);
        _camLookAt.set(shiftX, 5.32, -160.2);
      } else {
        // Portrait fallback: pull back so all 3 podium blocks fit horizontally above bottom panel
        _camTargetPos.set(swayX, 5.8 + swayY, -146.2);
        _camLookAt.set(0, 3.65, -160.2);
      }

      if (snap || !this._camInit) {
        this.camPosCurr.copy(_camTargetPos);
        this.camLookCurr.copy(_camLookAt);
        this._camInit = true;
      } else {
        const k = Math.min(1, dt * 3.8);
        this.camPosCurr.lerp(_camTargetPos, k);
        this.camLookCurr.lerp(_camLookAt, k);
      }
      this.camera.position.copy(this.camPosCurr);
      this.camera.lookAt(this.camLookCurr);
      _camFocusPos.set(0, 4.0, -160.2);
      return;
    }

    const target = this._getSpectateTarget();
    if (!target) return;

    this.camShake = Math.max(0, this.camShake - dt * 2.4);
    const shakeScale = Math.min(1, this.camActualDist / 2.2);
    const sx = this.camShake > 0.005 ? (Math.random() - 0.5) * this.camShake * 0.25 * shakeScale : 0;
    const sy = this.camShake > 0.005 ? (Math.random() - 0.5) * this.camShake * 0.25 * shakeScale : 0;

    const focusY = target.renderY + (target.state === 'tumble' ? 0.65 : 1.28);
    _camPivot.set(target.renderX, focusY, target.renderZ);

    // Arena-grade 9-ray frustum bundle + sphere clearance camera boom collision
    const cosPitch = Math.cos(this.camPitch);
    _camBackDir
      .set(Math.sin(this.camYaw) * cosPitch, Math.sin(this.camPitch), Math.cos(this.camYaw) * cosPitch)
      .normalize();
    _camRight.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
    _camUp.crossVectors(_camBackDir, _camRight).normalize();

    const nearHalfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * this.camera.near;
    const nearHalfW = nearHalfH * Math.max(1.0, this.camera.aspect);
    const probeHalfW = THREE.MathUtils.clamp(nearHalfW + 0.10, 0.18, 0.28);
    const probeHalfH = THREE.MathUtils.clamp(nearHalfH + 0.08, 0.14, 0.22);

    const camRes = this.world
      ? this.world.resolveCameraPosition(
          _camPivot,
          _camBackDir,
          _camRight,
          _camUp,
          this.camDist,
          probeHalfW,
          probeHalfH,
          _camResScratch
        )
      : _camResScratch;

    if (snap || !this._camInit) {
      this.camActualDist = camRes.hardDist;
      this.camLookCurr.copy(_camPivot);
      this._camInit = true;
    } else {
      const distAlpha =
        camRes.smoothDist < this.camActualDist ? 1 - Math.exp(-26 * dt) : 1 - Math.exp(-7.5 * dt);
      this.camActualDist += (camRes.smoothDist - this.camActualDist) * distAlpha;
      this.camActualDist = Math.min(this.camActualDist, camRes.hardDist);
      this.camLookCurr.copy(_camPivot);
    }

    _camTargetPos.copy(_camPivot).addScaledVector(_camBackDir, this.camActualDist);
    _camTargetPos.x += sx;
    _camTargetPos.y += sy;
    this.camPosCurr.copy(_camTargetPos);

    this.camera.position.copy(this.camPosCurr);
    this.camera.lookAt(this.camLookCurr);

    // Subtle sprint FOV punch (update projection matrix only on meaningful delta)
    const spd = Math.hypot(target.vx, target.vz);
    const targetFov = spd > 4.5 && target.state === 'normal' ? 66 : 62;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
    }

    _camFocusPos.set(target.renderX, target.renderY, target.renderZ);
  }

  _emitHudFrame() {
    const p = this.player;
    if (!p) return;
    const f = this._hudFrameScratch;
    f.progress = p.progress;
    f.pushReadyPct = this.pushEnabled ? Math.max(0, Math.min(1, 1 - p.pushCooldown / P.PUSH_COOLDOWN)) : 0;
    f.canPush = this.pushEnabled && p.pushCooldown <= 0 && p.state === 'normal' && !p.finished && this.state !== 'countdown';
    f.isTumbling = p.state === 'tumble' || p.state === 'getup';
    f.isSprinting = Math.hypot(p.vx, p.vz) > 4.25;
    this.callbacks.onHudFrame?.(f);
  }

  _emitHudState(force = false) {
    const standings = this._buildSortedStandings();
    const localRow = standings.find((s) => s.isPlayer) || standings[0];
    const remainingSec =
      this.state === 'finish_countdown' && this.finishCountdownEnd !== null
        ? Math.max(0, Math.ceil(this.finishCountdownEnd - this.raceTime))
        : Math.max(0, Math.ceil(this.roundDurationSec - this.raceTime));

    const zoneLabel = this.player ? getObstacleZoneLabel(this.player.z) : 'Start Plaza';
    const spectateTarget = this._getSpectateTarget();
    const payload = {
      phase: this.state,
      timerSec: remainingSec,
      isFinishCountdown: this.state === 'finish_countdown',
      countdownSec: Math.max(0, Math.ceil(this.countdownTimer)),
      rank: localRow?.rank || 1,
      totalRacers: standings.length,
      progressPct: localRow?.progressPct || 0,
      checkpointIdx: this.player?.checkpointIdx || 0,
      zoneLabel,
      finished: Boolean(this.player?.finished),
      finishOrder: this.player?.finishOrder || 999,
      pushEnabled: this.pushEnabled,
      canPush: this.pushEnabled && (this.player?.pushCooldown || 0) <= 0 && this.player?.state === 'normal',
      spectatingName: this.player?.finished && spectateTarget && spectateTarget !== this.player ? spectateTarget.name : null,
      standings,
    };

    const key = `${payload.phase}|${payload.timerSec}|${payload.countdownSec}|${payload.rank}|${payload.progressPct}|${payload.checkpointIdx}|${payload.zoneLabel}|${payload.finished}|${payload.canPush}|${payload.spectatingName}|${standings.map((s) => `${s.id}:${s.rank}:${s.finished}`).join(',')}`;
    if (!force && key === this._lastHudKey) return;
    this._lastHudKey = key;
    this.callbacks.onHudState?.(payload);
  }

  _updateDRS(dt) {
    this._drsFrames += 1;
    this._drsTime += dt;
    if (this._drsTime < 1.2) return;
    const avgFps = this._drsFrames / this._drsTime;
    this._drsFrames = 0;
    this._drsTime = 0;

    if (avgFps < 46 && this._currentDpr > this._minDpr) {
      this._currentDpr = Math.max(this._minDpr, Number((this._currentDpr - 0.1).toFixed(2)));
      this.renderer.setPixelRatio(this._currentDpr);
      this._drsHighStreak = 0;
    } else if (avgFps > 57 && this._currentDpr < this._capDpr) {
      this._drsHighStreak += 1;
      if (this._drsHighStreak >= 2) {
        this._currentDpr = Math.min(this._capDpr, Number((this._currentDpr + 0.08).toFixed(2)));
        this.renderer.setPixelRatio(this._currentDpr);
        this._drsHighStreak = 0;
      }
    } else {
      this._drsHighStreak = 0;
    }
  }

  _loop = (now = performance.now()) => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this._loop);
    this._frameId = (this._frameId + 1) | 0;

    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    if (rawDt > 0.045) {
      this._smoothedDt = rawDt;
    } else {
      this._smoothedDt = this._smoothedDt * 0.5 + rawDt * 0.5;
    }
    const dt = this._smoothedDt;

    this._updateDRS(rawDt);

    const simPaused = this.paused && !this.isMultiplayer && this.state !== 'podium';
    if (!simPaused && !this._contextLost) {
      // Fixed-timestep physics sub-stepping (120Hz)
      this._physicsAccum += rawDt;
      let steps = 0;
      while (this._physicsAccum >= P.FIXED_DT && steps < P.MAX_SUBSTEPS) {
        this._stepSimulation(P.FIXED_DT);
        this._physicsAccum -= P.FIXED_DT;
        steps += 1;
      }
      if (steps === P.MAX_SUBSTEPS) this._physicsAccum = 0;
    } else {
      this._physicsAccum = 0;
    }

    const isPodium = this.state === 'podium';
    const renderAlpha = isPodium ? 1 : Math.max(0, Math.min(1, this._physicsAccum / P.FIXED_DT));
    for (let i = 0; i < this.racers.length; i += 1) {
      const r = this.racers[i];
      if (r.isRemote && !isPodium) {
        r.updateRemote(dt);
      }
      r.updateRenderPose(r.isRemote || isPodium ? 1 : renderAlpha);
    }

    // Update camera & frustum BEFORE racer visuals for frustum culling + anim LOD
    this._updateCamera(dt, false);
    this.camera.updateMatrixWorld();
    this._projScreenMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._projScreenMatrix);

    const camFollowTarget = !isPodium ? this._getSpectateTarget() : null;
    const camX = this.camera.position.x;
    const camY = this.camera.position.y;
    const camZ = this.camera.position.z;
    const staggerThreshSq = this.isMobilePerf || this.quality !== 'high' ? 324 : 625;
    let animatedCount = 0;

    // Distance/frustum-culled racer visuals & animations
    for (let i = 0; i < this.racers.length; i += 1) {
      const r = this.racers[i];
      const hideFollow = camFollowTarget === r && this.camActualDist < 0.50;
      let skipAnim = false;
      let animDt = dt;
      let skipFootIK = false;
      let hideNametag = false;

      if (!isPodium) {
        this._cullSphere.center.set(r.renderX, r.renderY + 0.95, r.renderZ);
        if (!this._frustum.intersectsSphere(this._cullSphere)) {
          skipAnim = true;
          hideNametag = true;
        } else {
          const dx = r.renderX - camX;
          const dy = r.renderY - camY;
          const dz = r.renderZ - camZ;
          const dSq = dx * dx + dy * dy + dz * dz;
          skipFootIK = dSq > 225;
          hideNametag = dSq > 1296;
          if (dSq > staggerThreshSq) {
            if (((this._frameId + r.slotIndex) & 1) !== 0) {
              skipAnim = true;
            } else {
              animDt = dt * 2;
            }
          }
        }
      }

      if (!hideFollow && !skipAnim) animatedCount += 1;
      r.updateVisuals(animDt, hideFollow, skipAnim, skipFootIK, hideNametag);
    }
    this._racersAnimated = animatedCount;

    this.world.update(
      this.raceTime,
      dt,
      _camFocusPos,
      this.camera.position,
      this.state,
      this.countdownTimer,
      this.gateOpenProgress
    );
    this.vfx.update(dt);

    this._sendNetworkSync(rawDt);
    this._emitHudFrame();
    this._hudTimer += rawDt;
    if (this._hudTimer >= 0.12) {
      this._hudTimer = 0;
      this._emitHudState(false);
    }

    if (this.renderer.shadowMap.enabled) {
      const hidden = typeof document !== 'undefined' && document.hidden;
      const pauseFrozen = this.paused && !this.isMultiplayer;
      if (!hidden && !pauseFrozen) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
    this.renderer.render(this.scene, this.camera);
  };

  _bindDesktopEvents() {
    this._onKeyDown = (e) => {
      if (this.disposed) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        if (!e.repeat && !this.pointerLocked && performance.now() - this._lastUnlockAt > 180) {
          this.callbacks.onPauseToggle?.();
        }
        return;
      }
      if (e.code === 'Tab') {
        e.preventDefault();
        if (!this.paused && !e.repeat) this.callbacks.onScoreboardToggle?.(true);
        return;
      }
      if (this.paused) return;

      this.keys[e.code] = true;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          this.sound.init();
          this.jumpQueued = true;
        }
      } else if ((e.code === 'KeyF' || e.code === 'KeyE') && !e.repeat) {
        this.sound.init();
        this.pushQueued = true;
      } else if (e.code === 'KeyC' && !e.repeat && this.player?.finished) {
        this.cycleSpectate();
      }
    };

    this._onKeyUp = (e) => {
      this.keys[e.code] = false;
      if (e.code === 'Tab') {
        this.callbacks.onScoreboardToggle?.(false);
      }
    };

    this._onBlur = () => {
      this.keys = {};
      this._isDraggingLook = false;
      this.resetTouchInputs();
    };

    this._onPointerLockChange = () => {
      const locked = document.pointerLockElement === this.canvas;
      this.pointerLocked = locked;
      if (!locked && !this.paused && !this.isTouchMode && this.state !== 'podium' && this.state !== 'loading') {
        this._lastUnlockAt = performance.now();
        this.keys = {};
        this._isDraggingLook = false;
        this.callbacks.onPauseRequested?.();
      }
    };

    this._onMouseMove = (e) => {
      if (this.paused || this.isTouchMode || this.state === 'podium') return;
      if (this.pointerLocked) {
        const dx = e.movementX || 0;
        const dy = e.movementY || 0;
        if (Math.abs(dx) > 250 || Math.abs(dy) > 250) return;
        const scale = 0.0024 * this.sensitivity;
        this.camYaw -= dx * scale;
        this.camPitch = Math.max(-0.15, Math.min(1.05, this.camPitch + dy * scale));
      } else if (this._isDraggingLook) {
        const dx = e.clientX - this._dragLastX;
        const dy = e.clientY - this._dragLastY;
        this._dragLastX = e.clientX;
        this._dragLastY = e.clientY;
        const scale = 0.0038 * this.sensitivity;
        this.camYaw -= dx * scale;
        this.camPitch = Math.max(-0.15, Math.min(1.05, this.camPitch + dy * scale));
      }
    };

    this._onMouseDown = (e) => {
      if (this.disposed || this.paused || this.isTouchMode || this.state === 'podium') return;
      if (e.button !== 0) return;
      this.sound.init();
      if (this.pointerLocked) {
        this.pushQueued = true;
      } else {
        this._isDraggingLook = true;
        this._dragLastX = e.clientX;
        this._dragLastY = e.clientY;
        this.requestPointerLock();
      }
    };

    this._onMouseUp = () => {
      this._isDraggingLook = false;
    };

    this._onWheel = (e) => {
      if (this.paused || this.state === 'podium') return;
      this.camDist = Math.max(2.4, Math.min(7.8, this.camDist + e.deltaY * 0.0025));
    };

    this._onResize = () => {
      if (this.disposed || !this.container) return;
      const w = Math.max(1, this.container.clientWidth);
      const h = Math.max(1, this.container.clientHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    this._onVisibilityChange = () => {
      const hidden = typeof document !== 'undefined' && document.hidden;
      this._pageHidden = hidden;
      if (hidden) {
        this.sound?.pause?.();
        this._onBlur();
      } else {
        this.lastTime = performance.now();
        if (!this.paused) this.sound?.resume?.();
      }
    };

    this._onContextLost = (e) => {
      e.preventDefault();
      this._contextLost = true;
    };

    this._onContextRestored = () => {
      this._contextLost = false;
      this.lastTime = performance.now();
      if (this.renderer?.shadowMap) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('resize', this._onResize);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
    this.canvas.addEventListener('mousedown', this._onMouseDown);
    this.canvas.addEventListener('wheel', this._onWheel, { passive: true });
    this.canvas.addEventListener('webglcontextlost', this._onContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this._onContextRestored, false);
  }

  dispose() {
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.exitPointerLock();

    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('resize', this._onResize);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    this.canvas?.removeEventListener('mousedown', this._onMouseDown);
    this.canvas?.removeEventListener('wheel', this._onWheel);
    this.canvas?.removeEventListener('webglcontextlost', this._onContextLost, false);
    this.canvas?.removeEventListener('webglcontextrestored', this._onContextRestored, false);

    for (let i = 0; i < this.racers.length; i += 1) {
      this.racers[i].dispose();
    }
    this.racers = [];
    this.racerById.clear();
    this.botControllers = [];

    this.vfx?.dispose();
    this.world?.dispose();
    this.sound?.dispose();

    try {
      this.renderer?.forceContextLoss?.();
    } catch {
      // Ignore context loss errors
    }
    this.renderer?.dispose();
    if (this.canvas?.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
    if (typeof window !== 'undefined' && window.__PIXACITY_OBSTACLE_PERF__) {
      delete window.__PIXACITY_OBSTACLE_PERF__;
    }
  }
}
