import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  Crown,
  Headphones,
  Maximize2,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ArenaEngine } from '../../engine/arena/ArenaEngine.js';
import { ARENA_SPAWN_POINTS } from '../../engine/arena/arenaConfig.js';
import {
  exitAppFullscreen,
  lockLandscapeOrientation,
  requestAppFullscreen,
} from '../../utils/fullscreen.js';
import '../../styles/arena.css';

const ZONE_LABELS = {
  head: 'DECAPITATED',
  leftArm: 'L.ARM',
  rightArm: 'R.ARM',
  leftLeg: 'L.LEG',
  rightLeg: 'R.LEG',
};

export const ArenaShooterOverlay = React.memo(function ArenaShooterOverlay({
  partySession,
  roomState,
  device,
  micEnabled,
  speakerMuted,
  masterVolume,
  arenaGameVolume = 0.8,
  quality,
  sensitivity,
  localMutedPeers,
  subscribePartyGamePackets,
  sendPartyGamePacket,
  onRegisterPeerLeftHandler,
  onToggleMic,
  onToggleSpeaker,
  onMasterVolumeChange,
  onArenaGameVolumeChange,
  onQualityChange,
  onSensitivityChange,
  onToggleLocalMutePeer,
  onHostMutePeer,
  onFinishMatchAsHost,
  onReturnToLobbyAsHost,
  onReturnToHangoutAsHost,
  onLaunchAnotherMatchAsHost,
}) {
  const isTouchMode = Boolean(device.isTouchDevice || device.isMobileLayout);
  const isHost = Boolean(roomState?.isHost);
  const localPeerId = roomState?.localPeerId;
  const participants = roomState?.participants || [];
  const bloodEnabled =
    partySession?.matchPayload?.bloodEnabled ?? partySession?.settings?.bloodEnabled ?? true;
  const isPostMatch = partySession?.phase === 'post_match';
  const matchCombatants = partySession?.matchPayload?.combatants;
  const isSpectatingLateJoin = Boolean(
    partySession?.matchPayload &&
      !isPostMatch &&
      Array.isArray(matchCombatants) &&
      localPeerId &&
      !matchCombatants.some((c) => c.id === localPeerId)
  );

  const mountRef = useRef(null);
  const engineRef = useRef(null);

  // 60fps imperative HUD refs (zero React re-renders per frame)
  const crosshairRef = useRef(null);
  const hitmarkerRef = useRef(null);
  const hitmarkerTimerRef = useRef(null);
  const vignetteRef = useRef(null);
  const pickupFlashRef = useRef(null);
  const dmgIndicatorsRef = useRef(null);
  const reloadPromptRef = useRef(null);
  const reloadFillRef = useRef(null);
  const nadeWarnRef = useRef(null);

  // Mobile touch DOM refs
  const joyZoneRef = useRef(null);
  const joyBaseRef = useRef(null);
  const joyKnobRef = useRef(null);
  const sprintBadgeRef = useRef(null);
  const lookZoneRef = useRef(null);
  const btnFireRef = useRef(null);
  const btnFireLeftRef = useRef(null);
  const btnAdsRef = useRef(null);
  const btnJumpRef = useRef(null);
  const btnCrouchRef = useRef(null);
  const btnReloadRef = useRef(null);
  const btnFragRef = useRef(null);
  const btnCamRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [paused, setPaused] = useState(false);
  const [scoreboardOpen, setScoreboardOpen] = useState(false);
  const [deathInfo, setDeathInfo] = useState(null);
  const [bannerInfo, setBannerInfo] = useState(null);
  const bannerTimerRef = useRef(null);
  const pendingTimeoutsRef = useRef(new Set());
  const dmgPoolRef = useRef([]);
  const dmgCursorRef = useRef(0);
  const frameCacheRef = useRef({
    spread: '',
    hideCrosshair: null,
    isReloading: null,
    reloadScale: '',
    lowHp: null,
    nadeWarning: null,
  });
  const clearActiveTouchesRef = useRef(null);
  const lastWeaponTapAtRef = useRef(0);
  const lastHudTapAtRef = useRef(0);
  const [killFeed, setKillFeed] = useState([]);
  const [hud, setHud] = useState({
    timerSec: partySession?.settings?.matchDurationSec || 300,
    scoreLimit: partySession?.settings?.scoreLimit || 20,
    hp: 100,
    bleeding: false,
    alive: true,
    spawnShieldSec: null,
    activeWeapon: 'rifle',
    rifleMag: 30,
    rifleReserve: 120,
    fragCount: 3,
    canAttack: true,
    hasRightArm: true,
    hasLeftArm: true,
    isCrouching: false,
    isLegCrippled: false,
    isAds: false,
    thirdPerson: false,
    severFlags: { leftArm: false, rightArm: false, leftLeg: false, rightLeg: false },
    standings: [],
  });

  const isPostMatchRef = useRef(isPostMatch);
  isPostMatchRef.current = isPostMatch;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const scheduleManagedTimeout = useCallback((fn, ms) => {
    const tid = window.setTimeout(() => {
      pendingTimeoutsRef.current.delete(tid);
      fn();
    }, ms);
    pendingTimeoutsRef.current.add(tid);
    return tid;
  }, []);

  const showHitmarker = useCallback((isKill) => {
    const el = hitmarkerRef.current;
    if (!el) return;
    el.classList.add('show');
    el.classList.toggle('kill', Boolean(isKill));
    window.clearTimeout(hitmarkerTimerRef.current);
    hitmarkerTimerRef.current = window.setTimeout(() => {
      el.classList.remove('show', 'kill');
    }, 120);
  }, []);

  const showDamageDirection = useCallback((attackerPos, playerPos, playerYaw) => {
    if (vignetteRef.current) {
      vignetteRef.current.style.opacity = '1';
      scheduleManagedTimeout(() => {
        if (vignetteRef.current) vignetteRef.current.style.opacity = '0';
      }, 170);
    }
    const container = dmgIndicatorsRef.current;
    if (!container || !attackerPos || !playerPos) return;
    const dx = attackerPos.x - playerPos.x;
    const dz = attackerPos.z - playerPos.z;
    const angleToAttacker = Math.atan2(-dx, -dz);
    const relAngle = playerYaw - angleToAttacker;

    const pool = dmgPoolRef.current;
    if (pool.length === 0) {
      for (let i = 0; i < 6; i += 1) {
        const el = document.createElement('div');
        el.className = 'arena-dmg-arc';
        container.appendChild(el);
        pool.push(el);
      }
    }
    const idx = dmgCursorRef.current % pool.length;
    dmgCursorRef.current += 1;
    const arc = pool[idx];
    arc.style.setProperty('--dmg-rot', `${relAngle.toFixed(3)}rad`);
    arc.classList.remove('active');
    window.requestAnimationFrame(() => {
      if (arc.isConnected) arc.classList.add('active');
    });
  }, [scheduleManagedTimeout]);

  const handleTogglePause = useCallback((nextPaused) => {
    const eng = engineRef.current;
    if (!eng || isPostMatchRef.current) return;
    const target = typeof nextPaused === 'boolean' ? nextPaused : !pausedRef.current;
    if (target) setScoreboardOpen(false);
    setPaused(target);
    eng.setPaused(target);
    if (!target && !isTouchMode) {
      eng.requestPointerLock();
    }
  }, [isTouchMode]);

  const matchPayloadRef = useRef(partySession?.matchPayload || null);
  matchPayloadRef.current = partySession?.matchPayload || null;
  const matchKey = partySession?.matchPayload?.matchId || (partySession?.matchPayload ? 'active_match' : null);

  // Mount & run ArenaEngine for this match
  useEffect(() => {
    const container = mountRef.current;
    const matchPayload = matchPayloadRef.current;
    if (!container || !matchKey || !matchPayload || isSpectatingLateJoin) {
      if (isSpectatingLateJoin) setLoading(false);
      return undefined;
    }

    let disposed = false;
    setLoading(true);
    setLoadError('');
    setPaused(false);
    setDeathInfo(null);
    setKillFeed([]);
    setBannerInfo(null);
    dmgPoolRef.current = [];
    dmgCursorRef.current = 0;
    frameCacheRef.current = {
      spread: '',
      hideCrosshair: null,
      isReloading: null,
      reloadScale: '',
      lowHp: null,
      nadeWarning: null,
    };

    const engine = new ArenaEngine(container, {
      isTouchMode,
      isMobilePerf: Boolean(device.isMobileDevice || device.isTouchDevice || device.isMobileLayout),
      quality,
      sensitivity,
      bloodEnabled: matchPayload.bloodEnabled !== false,
      isHost,
      hostId: roomState?.hostId,
      localPeerId,
      scoreLimit: matchPayload.scoreLimit,
      matchDurationSec: matchPayload.matchDurationSec,
      callbacks: {
        sendPacket: (payload, channelType, targetPeerId) => {
          sendPartyGamePacket?.(payload, channelType, targetPeerId);
        },
        onReady: () => {
          if (!disposed) {
            setLoading(false);
            if (!isTouchMode && !isPostMatchRef.current && !pausedRef.current) {
              engine.requestPointerLock();
            }
          }
        },
        onPauseRequested: () => {
          if (!disposed && !isPostMatchRef.current) {
            setScoreboardOpen(false);
            setPaused(true);
            engine.setPaused(true);
          }
        },
        onPauseToggle: () => {
          if (!disposed && !isPostMatchRef.current) {
            const next = !pausedRef.current;
            if (next) setScoreboardOpen(false);
            setPaused(next);
            engine.setPaused(next);
            if (!next && !engine.isTouchMode) {
              engine.requestPointerLock();
            }
          }
        },
        onToggleMicRequested: () => onToggleMic?.(),
        onScoreboardToggle: (open) => {
          if (!disposed) setScoreboardOpen(Boolean(open));
        },
        onMatchEnded: (standings) => {
          if (!disposed && isHost) {
            onFinishMatchAsHost?.(standings);
          }
        },
        onHudFrame: (frame) => {
          const fc = frameCacheRef.current;
          const spreadStr = `${frame.spreadPx.toFixed(1)}px`;
          if (crosshairRef.current) {
            if (fc.spread !== spreadStr) {
              fc.spread = spreadStr;
              crosshairRef.current.style.setProperty('--spread', spreadStr);
            }
            if (fc.hideCrosshair !== frame.hideCrosshair) {
              fc.hideCrosshair = frame.hideCrosshair;
              crosshairRef.current.style.opacity = frame.hideCrosshair ? '0' : '1';
            }
          }
          if (reloadPromptRef.current && fc.isReloading !== frame.isReloading) {
            fc.isReloading = frame.isReloading;
            reloadPromptRef.current.classList.toggle('hidden', !frame.isReloading);
          }
          if (reloadFillRef.current && frame.isReloading) {
            const scaleStr = frame.reloadProg.toFixed(3);
            if (fc.reloadScale !== scaleStr) {
              fc.reloadScale = scaleStr;
              reloadFillRef.current.style.transform = `scaleX(${scaleStr})`;
            }
          } else {
            fc.reloadScale = '';
          }
          if (vignetteRef.current) {
            const low = Boolean(frame.lowHp);
            if (fc.lowHp !== low) {
              fc.lowHp = low;
              vignetteRef.current.classList.toggle('low-hp', low);
            }
          }
          if (nadeWarnRef.current) {
            const nw = Boolean(frame.nadeWarning);
            if (fc.nadeWarning !== nw) {
              fc.nadeWarning = nw;
              nadeWarnRef.current.classList.toggle('hidden', !nw);
            }
          }
        },
        onHudState: (next) => {
          if (!disposed) setHud(next);
        },
        onHudEvent: (ev) => {
          if (disposed || !ev) return;
          if (ev.type === 'hitmarker') {
            showHitmarker(ev.isKill);
          } else if (ev.type === 'pickup' && pickupFlashRef.current) {
            pickupFlashRef.current.style.opacity = '1';
            scheduleManagedTimeout(() => {
              if (pickupFlashRef.current) pickupFlashRef.current.style.opacity = '0';
            }, 160);
          } else if (ev.type === 'damage') {
            showDamageDirection(ev.attackerPos, ev.playerPos, ev.playerYaw);
          } else if (ev.type === 'banner') {
            setBannerInfo(
              ev.victimName
                ? {
                    victimName: ev.victimName,
                    victimIsBot: Boolean(ev.victimIsBot),
                    tagsText: ev.tagsText || '',
                    text: ev.text || '',
                  }
                : ev.text
                  ? { text: ev.text }
                  : null
            );
            window.clearTimeout(bannerTimerRef.current);
            bannerTimerRef.current = window.setTimeout(() => setBannerInfo(null), 1900);
          } else if (ev.type === 'death') {
            setDeathInfo({
              killerName: ev.killerName,
              killerIsBot: Boolean(ev.killerIsBot),
              sec: 3,
            });
          } else if (ev.type === 'respawn_countdown') {
            setDeathInfo((prev) => (prev ? { ...prev, sec: ev.sec } : prev));
          } else if (ev.type === 'respawn') {
            setDeathInfo(null);
          } else if (ev.type === 'killfeed') {
            const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            const entry = { ...ev, id };
            setKillFeed((prev) => [entry, ...prev].slice(0, isTouchMode ? 2 : 3));
            scheduleManagedTimeout(() => {
              if (!disposed) {
                setKillFeed((prev) => prev.filter((item) => item.id !== id));
              }
            }, 4400);
          }
        },
      },
    });
    engineRef.current = engine;
    engine.setSoundMuted(speakerMuted);
    engine.setSoundVolume(arenaGameVolume);

    const unsubPackets = subscribePartyGamePackets?.((fromPeerId, payload) => {
      engine.handleNetworkPacket(fromPeerId, payload);
    });
    const unsubPeerLeft = onRegisterPeerLeftHandler?.((peerId) => {
      engine.removeRemotePeer(peerId);
    });

    engine.startMatch(matchPayload).catch((err) => {
      console.error('Arena Shooter failed to initialize:', err);
      if (!disposed) {
        setLoading(false);
        setLoadError(err?.message || 'Failed to load Chowk Arena.');
      }
    });

    return () => {
      disposed = true;
      window.clearTimeout(hitmarkerTimerRef.current);
      window.clearTimeout(bannerTimerRef.current);
      for (const tid of pendingTimeoutsRef.current) {
        window.clearTimeout(tid);
      }
      pendingTimeoutsRef.current.clear();
      unsubPackets?.();
      unsubPeerLeft?.();
      engine.dispose();
      engineRef.current = null;
    };
  }, [matchKey, isSpectatingLateJoin]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync runtime quality, sensitivity & audio into ArenaEngine
  useEffect(() => {
    engineRef.current?.setQuality(quality);
  }, [quality]);

  useEffect(() => {
    engineRef.current?.setSensitivity(sensitivity);
  }, [sensitivity]);

  useEffect(() => {
    engineRef.current?.setSoundMuted(speakerMuted);
  }, [speakerMuted]);

  useEffect(() => {
    engineRef.current?.setSoundVolume(arenaGameVolume);
  }, [arenaGameVolume]);

  useEffect(() => {
    engineRef.current?.setTouchMode(isTouchMode);
  }, [isTouchMode]);

  useEffect(() => {
    if (isPostMatch) {
      setLoading(false);
      setPaused(false);
      setScoreboardOpen(false);
      setDeathInfo(null);
      setBannerInfo(null);
      engineRef.current?.forceGameOver();
      if (document.pointerLockElement) {
        try {
          document.exitPointerLock?.();
        } catch {
          // ignore
        }
      }
    }
  }, [isPostMatch]);

  // Reset mobile touch visual states & stuck buttons on pause, scoreboard, post-match, blur, orient, or visibility loss
  useEffect(() => {
    const clearTouchVisuals = () => {
      clearActiveTouchesRef.current?.();
      if (joyKnobRef.current) joyKnobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
      joyBaseRef.current?.removeAttribute('data-active');
      joyBaseRef.current?.removeAttribute('data-sprinting');
      sprintBadgeRef.current?.removeAttribute('data-active');
      btnFireRef.current?.removeAttribute('data-active');
      btnFireLeftRef.current?.removeAttribute('data-active');
      engineRef.current?.resetTouchInputs();
    };
    if (paused || scoreboardOpen || isPostMatch) {
      clearTouchVisuals();
    }
    const onVisChange = () => {
      if (document.hidden) clearTouchVisuals();
    };
    window.addEventListener('blur', clearTouchVisuals);
    window.addEventListener('orientationchange', clearTouchVisuals);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('blur', clearTouchVisuals);
      window.removeEventListener('orientationchange', clearTouchVisuals);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [paused, scoreboardOpen, isPostMatch]);

  // Bind window-tracked multi-touch listeners (passive: false, independent touch IDs immune to React re-renders)
  useEffect(() => {
    if (!isTouchMode || loading || isPostMatch) return undefined;

    const joyZone = joyZoneRef.current;
    const joyBase = joyBaseRef.current;
    const joyKnob = joyKnobRef.current;
    const sprintBadge = sprintBadgeRef.current;
    const lookZone = lookZoneRef.current;
    const btnFire = btnFireRef.current;
    const btnFireLeft = btnFireLeftRef.current;
    const btnAds = btnAdsRef.current;
    const btnJump = btnJumpRef.current;
    const btnCrouch = btnCrouchRef.current;
    const btnReload = btnReloadRef.current;
    const btnFrag = btnFragRef.current;
    const btnCam = btnCamRef.current;

    let joyTouchId = null;
    let joyOriginX = 0;
    let joyOriginY = 0;
    let joyMaxRadius = 52;
    let joySprinting = false;
    let lookTouchId = null;
    let lookLastX = 0;
    let lookLastY = 0;
    let fireTouchId = null;
    let fireLastX = 0;
    let fireLastY = 0;
    let fireLeftTouchId = null;

    const hasActiveTouch = (touchList, id) => {
      if (id === null || !touchList) return false;
      for (let i = 0; i < touchList.length; i += 1) {
        if (touchList[i].identifier === id) return true;
      }
      return false;
    };

    const resetJoystick = () => {
      joyTouchId = null;
      joySprinting = false;
      if (joyKnob) joyKnob.style.transform = 'translate3d(0px, 0px, 0px)';
      joyBase?.removeAttribute('data-active');
      joyBase?.removeAttribute('data-sprinting');
      sprintBadge?.removeAttribute('data-active');
      engineRef.current?.setTouchJoystick(0, 0, false);
    };

    const updateJoystick = (t) => {
      const dx = t.clientX - joyOriginX;
      const dy = t.clientY - joyOriginY;
      const dist = Math.hypot(dx, dy);
      const deadzone = 5;
      let moveX = 0;
      let moveY = 0;
      let sprinting = false;

      if (dist <= deadzone) {
        joySprinting = false;
        if (joyKnob) joyKnob.style.transform = 'translate3d(0px, 0px, 0px)';
      } else {
        const clamped = Math.min(joyMaxRadius, dist);
        const angle = Math.atan2(dy, dx);
        const kx = Math.cos(angle) * clamped;
        const ky = Math.sin(angle) * clamped;
        if (joyKnob) joyKnob.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0px)`;
        const norm = Math.min(1, (dist - deadzone) / (joyMaxRadius - deadzone));
        moveX = Math.cos(angle) * norm;
        moveY = -Math.sin(angle) * norm;
        sprinting = joySprinting
          ? dist >= joyMaxRadius * 0.72 && moveY > 0.38
          : dist >= joyMaxRadius * 0.82 && moveY > 0.45;
        joySprinting = sprinting;
      }

      engineRef.current?.setTouchJoystick(moveX, moveY, sprinting);
      const showSprint = sprinting && !engineRef.current?.adsDown && !engineRef.current?.player?.isLegCrippled();
      if (showSprint) {
        joyBase?.setAttribute('data-sprinting', '1');
        sprintBadge?.setAttribute('data-active', '1');
      } else {
        joyBase?.removeAttribute('data-sprinting');
        sprintBadge?.removeAttribute('data-active');
      }
    };

    const onJoyStart = (e) => {
      e.preventDefault();
      if (pausedRef.current || isPostMatchRef.current) return;
      if (joyTouchId !== null && !hasActiveTouch(e.touches, joyTouchId)) {
        resetJoystick();
      }
      if (joyTouchId !== null) return;
      engineRef.current?.sound.init();
      const t = e.changedTouches?.[0];
      if (!t) return;
      joyTouchId = t.identifier;
      const rect = (joyBase || joyZone).getBoundingClientRect();
      joyOriginX = rect.left + rect.width * 0.5;
      joyOriginY = rect.top + rect.height * 0.5;
      joyMaxRadius = Math.max(40, rect.width * 0.38);
      joyBase?.setAttribute('data-active', '1');
      updateJoystick(t);
    };

    const onLookStart = (e) => {
      e.preventDefault();
      if (pausedRef.current || isPostMatchRef.current) return;
      if (lookTouchId !== null && !hasActiveTouch(e.touches, lookTouchId)) {
        lookTouchId = null;
      }
      if (lookTouchId !== null) return;
      engineRef.current?.sound.init();
      const t = e.changedTouches?.[0];
      if (!t) return;
      lookTouchId = t.identifier;
      lookLastX = t.clientX;
      lookLastY = t.clientY;
      engineRef.current?.setTouchLooking(true);
    };

    let lastFireTouchAt = 0;
    let mouseFireActive = false;

    const onFireStart = (e) => {
      e.preventDefault();
      e.stopPropagation();
      lastFireTouchAt = performance.now();
      if (pausedRef.current || isPostMatchRef.current) return;
      if (fireTouchId !== null && !hasActiveTouch(e.touches, fireTouchId)) {
        fireTouchId = null;
      }
      const t = e.changedTouches?.[0];
      if (t && fireTouchId === null) {
        fireTouchId = t.identifier;
        fireLastX = t.clientX;
        fireLastY = t.clientY;
      }
      btnFire?.setAttribute('data-active', '1');
      engineRef.current?.setTouchLooking(true);
      engineRef.current?.setTouchFire(true, true);
    };

    const onFireLeftStart = (e) => {
      e.preventDefault();
      e.stopPropagation();
      lastFireTouchAt = performance.now();
      if (pausedRef.current || isPostMatchRef.current) return;
      if (fireLeftTouchId !== null && !hasActiveTouch(e.touches, fireLeftTouchId)) {
        fireLeftTouchId = null;
      }
      const t = e.changedTouches?.[0];
      if (t && fireLeftTouchId === null) {
        fireLeftTouchId = t.identifier;
      }
      btnFireLeft?.setAttribute('data-active', '1');
      engineRef.current?.setTouchFire(true, true);
    };

    const onFireMouseDown = (e) => {
      if (e.button !== 0 || performance.now() - lastFireTouchAt < 400) return;
      if (pausedRef.current || isPostMatchRef.current) return;
      e.stopPropagation();
      mouseFireActive = true;
      e.currentTarget?.setAttribute('data-active', '1');
      engineRef.current?.sound.init();
      engineRef.current?.setTouchFire(true, true);
    };

    const onWindowFireMouseUp = () => {
      if (!mouseFireActive) return;
      mouseFireActive = false;
      btnFire?.removeAttribute('data-active');
      btnFireLeft?.removeAttribute('data-active');
      if (fireTouchId === null && fireLeftTouchId === null) {
        engineRef.current?.setTouchFire(false, false);
      }
    };

    const onWindowTouchMove = (e) => {
      if (pausedRef.current || isPostMatchRef.current || !e.changedTouches) return;
      for (let i = 0; i < e.changedTouches.length; i += 1) {
        const t = e.changedTouches[i];
        if (t.identifier === joyTouchId) {
          e.preventDefault();
          updateJoystick(t);
        } else if (t.identifier === lookTouchId) {
          e.preventDefault();
          const dx = t.clientX - lookLastX;
          const dy = t.clientY - lookLastY;
          lookLastX = t.clientX;
          lookLastY = t.clientY;
          engineRef.current?.applyTouchLook(dx, dy);
        } else if (t.identifier === fireTouchId) {
          e.preventDefault();
          const dx = t.clientX - fireLastX;
          const dy = t.clientY - fireLastY;
          fireLastX = t.clientX;
          fireLastY = t.clientY;
          engineRef.current?.applyTouchLook(dx, dy);
        } else if (t.identifier === fireLeftTouchId) {
          e.preventDefault();
        }
      }
    };

    const onWindowTouchEnd = (e) => {
      if (!e.changedTouches) return;
      for (let i = 0; i < e.changedTouches.length; i += 1) {
        const id = e.changedTouches[i].identifier;
        if (id === joyTouchId) {
          resetJoystick();
        } else if (id === lookTouchId) {
          lookTouchId = null;
          engineRef.current?.setTouchLooking(fireTouchId !== null);
        } else if (id === fireTouchId) {
          fireTouchId = null;
          btnFire?.removeAttribute('data-active');
          engineRef.current?.setTouchLooking(lookTouchId !== null);
          engineRef.current?.setTouchFire(fireLeftTouchId !== null, false);
        } else if (id === fireLeftTouchId) {
          fireLeftTouchId = null;
          btnFireLeft?.removeAttribute('data-active');
          engineRef.current?.setTouchFire(fireTouchId !== null, false);
        }
      }
    };

    const bindTap = (el, fn) => {
      if (!el) return () => {};
      let lastTouchAt = 0;
      const onTouch = (e) => {
        e.preventDefault();
        e.stopPropagation();
        lastTouchAt = performance.now();
        engineRef.current?.sound.init();
        fn();
      };
      const onClickFallback = (e) => {
        if (performance.now() - lastTouchAt < 400) return;
        e.preventDefault();
        e.stopPropagation();
        engineRef.current?.sound.init();
        fn();
      };
      el.addEventListener('touchstart', onTouch, { passive: false });
      el.addEventListener('click', onClickFallback);
      return () => {
        el.removeEventListener('touchstart', onTouch);
        el.removeEventListener('click', onClickFallback);
      };
    };

    joyZone?.addEventListener('touchstart', onJoyStart, { passive: false });
    lookZone?.addEventListener('touchstart', onLookStart, { passive: false });
    btnFire?.addEventListener('touchstart', onFireStart, { passive: false });
    btnFireLeft?.addEventListener('touchstart', onFireLeftStart, { passive: false });
    btnFire?.addEventListener('mousedown', onFireMouseDown);
    btnFireLeft?.addEventListener('mousedown', onFireMouseDown);

    window.addEventListener('mouseup', onWindowFireMouseUp);
    window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
    window.addEventListener('touchend', onWindowTouchEnd, { passive: false });
    window.addEventListener('touchcancel', onWindowTouchEnd, { passive: false });

    const resetAllTouches = () => {
      resetJoystick();
      lookTouchId = null;
      fireTouchId = null;
      fireLeftTouchId = null;
      mouseFireActive = false;
      btnFire?.removeAttribute('data-active');
      btnFireLeft?.removeAttribute('data-active');
      engineRef.current?.resetTouchInputs();
    };
    clearActiveTouchesRef.current = resetAllTouches;

    const unlockAudioOnEnd = () => {
      engineRef.current?.sound.init();
    };

    const unbindTaps = [
      bindTap(btnAds, () => engineRef.current?.toggleTouchAds()),
      bindTap(btnJump, () => engineRef.current?.triggerTouchJump()),
      bindTap(btnCrouch, () => engineRef.current?.toggleTouchCrouch()),
      bindTap(btnReload, () => engineRef.current?.triggerTouchReload()),
      bindTap(btnFrag, () => engineRef.current?.triggerTouchFrag()),
      bindTap(btnCam, () => engineRef.current?.toggleCameraView()),
    ];

    window.addEventListener('touchend', unlockAudioOnEnd, { passive: true });

    return () => {
      clearActiveTouchesRef.current = null;
      window.removeEventListener('touchend', unlockAudioOnEnd);
      joyZone?.removeEventListener('touchstart', onJoyStart);
      lookZone?.removeEventListener('touchstart', onLookStart);
      btnFire?.removeEventListener('touchstart', onFireStart);
      btnFireLeft?.removeEventListener('touchstart', onFireLeftStart);
      btnFire?.removeEventListener('mousedown', onFireMouseDown);
      btnFireLeft?.removeEventListener('mousedown', onFireMouseDown);
      window.removeEventListener('mouseup', onWindowFireMouseUp);
      window.removeEventListener('touchmove', onWindowTouchMove);
      window.removeEventListener('touchend', onWindowTouchEnd);
      window.removeEventListener('touchcancel', onWindowTouchEnd);
      for (const u of unbindTaps) u();
    };
  }, [isTouchMode, loading, isPostMatch]);

  const mins = String(Math.floor(hud.timerSec / 60)).padStart(2, '0');
  const secs = String(hud.timerSec % 60).padStart(2, '0');
  const postStandings = partySession?.standings || hud.standings || [];
  const winner = postStandings[0] || null;
  const didWin = winner?.id === localPeerId;
  const remoteHumans = participants.filter((p) => p.peerId !== localPeerId);
  const localMutedSet = new Set(localMutedPeers || []);
  const effectiveMicOn = micEnabled && !roomState?.localMutedByHost;

  const limbChips = [];
  if (bloodEnabled) {
    if (hud.severFlags.leftArm) limbChips.push('L. ARM LOST');
    if (hud.severFlags.rightArm) limbChips.push('R. ARM LOST');
    if (hud.severFlags.leftLeg) limbChips.push('L. LEG LOST');
    if (hud.severFlags.rightLeg) limbChips.push('R. LEG LOST');
    if (hud.bleeding) limbChips.push('BLEEDING');
  }

  return (
    <div className="fixed inset-0 z-40 overflow-hidden bg-[#ffe7a3]">
      {/* 3D Arena WebGL Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Screen FX */}
      <div ref={vignetteRef} className="arena-vignette" />
      <div ref={pickupFlashRef} className="arena-pickup-flash" />
      <div ref={dmgIndicatorsRef} className="arena-damage-indicators" />

      {/* Loading Screen */}
      {loading && !isSpectatingLateJoin && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-[#ffe7a3]/95">
          <div className="w-10 h-10 rounded-full border-4 border-[#111111]/20 border-t-[#ff6b1a] animate-spin" />
          <div className="text-sm font-extrabold text-[#111111]">
            Deploying into Chowk Arena...
          </div>
        </div>
      )}

      {/* Load Error Recovery */}
      {!loading && Boolean(loadError) && !isSpectatingLateJoin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 safe-px safe-pt safe-pb pix-sky-bg">
          <div className="pix-card rounded-3xl w-full max-w-md max-h-[92dvh] overflow-y-auto pix-scroll p-6 text-center flex flex-col items-center gap-3">
            <h3 className="font-display text-lg font-extrabold text-[#111111]">
              Could Not Load Arena Shooter
            </h3>
            <p className="text-xs font-bold text-[#475569] leading-relaxed">{loadError}</p>
            {isHost ? (
              <div className="flex flex-wrap items-center justify-center gap-2 w-full">
                <button
                  type="button"
                  onClick={onReturnToLobbyAsHost}
                  className="pix-btn px-4 py-2 rounded-full bg-[#ffd500] text-xs font-extrabold text-[#111111] cursor-pointer"
                >
                  Back to Match Lobby
                </button>
                <button
                  type="button"
                  onClick={onReturnToHangoutAsHost}
                  className="pix-btn px-4 py-2 rounded-full bg-white text-xs font-extrabold text-[#111111] cursor-pointer"
                >
                  Return to Hangout
                </button>
              </div>
            ) : (
              <p className="text-[11px] font-bold text-[#0662d1]">
                Ask the host to return the party to the lobby or Hangout Space.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Late Joiner Spectator Guard */}
      {isSpectatingLateJoin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 safe-px safe-pt safe-pb pix-sky-bg">
          <div className="pix-card rounded-3xl w-full max-w-md max-h-[92dvh] overflow-y-auto pix-scroll p-6 text-center flex flex-col items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#ffd500] border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center">
              <Trophy className="w-5 h-5 text-[#111111]" />
            </div>
            <h3 className="font-display text-lg font-extrabold text-[#111111]">
              Arena Match in Progress
            </h3>
            <p className="text-xs font-bold text-[#475569] leading-relaxed">
              The party is currently battling in Chowk Arena. You&apos;ll join automatically when the next round starts.
            </p>
            <button
              type="button"
              onClick={onToggleMic}
              className={`pix-btn px-4 py-2 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                effectiveMicOn ? 'bg-[#bae6fd] text-[#111111]' : 'bg-[#fee2e2] text-[#b91c1c]'
              }`}
            >
              {effectiveMicOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
              <span>
                {roomState?.localMutedByHost
                  ? 'Muted by Host'
                  : effectiveMicOn
                    ? 'Mic On (Global Voice)'
                    : 'Mic Muted'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Live Match HUD */}
      {!loading && !loadError && !isPostMatch && !isSpectatingLateJoin && (
        <div className={`arena-hud ${isTouchMode ? 'touch-mode' : ''}`}>
          {/* Top Center Match Info */}
          <div className="arena-top-bar">
            <div
              className="arena-match-card"
              onTouchStart={
                isTouchMode
                  ? (e) => {
                      e.stopPropagation();
                      lastHudTapAtRef.current = performance.now();
                      setScoreboardOpen((s) => !s);
                    }
                  : undefined
              }
              onClick={
                isTouchMode
                  ? (e) => {
                      if (performance.now() - lastHudTapAtRef.current < 380) return;
                      e.stopPropagation();
                      setScoreboardOpen((s) => !s);
                    }
                  : undefined
              }
            >
              <span className="arena-mode-tag">FFA</span>
              <span className="arena-timer">{mins}:{secs}</span>
              <span className="arena-target">FIRST TO {hud.scoreLimit}</span>
            </div>
            <div className="arena-mini-standings">
              {hud.standings.slice(0, isTouchMode ? 3 : 5).map((s) => (
                <div key={s.id} className={`arena-mini-pill ${s.isPlayer ? 'is-player' : ''}`}>
                  <span className="arena-mini-dot" style={{ background: s.hex }} />
                  <span className="arena-mini-name">{s.name}</span>
                  {s.isHuman === false && <span className="arena-bot-tag mini">BOT</span>}
                  <span>{s.kills}</span>
                </div>
              ))}
            </div>
            {hud.spawnShieldSec && (
              <div className="arena-spawn-shield">SPAWN SHIELD {hud.spawnShieldSec}s</div>
            )}
          </div>

          {/* Desktop Quick Util Bar */}
          <div className="arena-desk-util">
            <button
              type="button"
              onClick={() => handleTogglePause(true)}
              className="arena-util-btn"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>ESC · Menu</span>
            </button>
            <button
              type="button"
              onClick={onToggleMic}
              className={`arena-util-btn ${effectiveMicOn ? 'mic-on' : 'muted'}`}
            >
              {effectiveMicOn ? <Mic className="w-3.5 h-3.5 text-[#111111]" /> : <MicOff className="w-3.5 h-3.5" />}
              <span>
                {roomState?.localMutedByHost ? 'Host Muted' : `M · ${effectiveMicOn ? 'Mic On' : 'Muted'}`}
              </span>
            </button>
          </div>

          {/* Top-Right Kill Feed */}
          <div className="arena-kill-feed">
            {killFeed.map((kf) => (
              <div key={kf.id} className="arena-kf-item" style={{ borderRightColor: kf.killerColor }}>
                <span className="arena-kf-dot" style={{ background: kf.killerColor }} />
                <span className="arena-kf-name">{kf.killerName}</span>
                {kf.killerIsBot && <span className="arena-bot-tag kf">BOT</span>}
                <span className="arena-kf-weapon">{kf.weaponLabel}</span>
                {kf.isHeadshot && <span className="arena-kf-tag">HS</span>}
                {kf.dismemberedZone && (
                  <span className="arena-kf-tag">
                    {kf.dismemberedZone === 'head' && isTouchMode
                      ? 'DECAP'
                      : ZONE_LABELS[kf.dismemberedZone] || 'GIB'}
                  </span>
                )}
                <span className="arena-kf-dot" style={{ background: kf.victimColor }} />
                <span className="arena-kf-name">{kf.victimName}</span>
                {kf.victimIsBot && <span className="arena-bot-tag kf">BOT</span>}
              </div>
            ))}
          </div>

          {/* Center Crosshair & Hitmarker */}
          <div ref={crosshairRef} className="arena-crosshair">
            <div className="arena-ch-line arena-ch-top" />
            <div className="arena-ch-line arena-ch-bottom" />
            <div className="arena-ch-line arena-ch-left" />
            <div className="arena-ch-line arena-ch-right" />
            <div className="arena-ch-dot" />
          </div>

          <div ref={hitmarkerRef} className="arena-hitmarker">
            <span className="arena-hm-seg arena-hm-tl" />
            <span className="arena-hm-seg arena-hm-tr" />
            <span className="arena-hm-seg arena-hm-bl" />
            <span className="arena-hm-seg arena-hm-br" />
          </div>

          <div ref={nadeWarnRef} className="arena-grenade-warning hidden">
            FRAG GRENADE NEARBY
          </div>

          <div ref={reloadPromptRef} className="arena-reload-prompt hidden">
            <span>RELOADING</span>
            <div className="arena-reload-bar">
              <div ref={reloadFillRef} className="arena-reload-fill" />
            </div>
          </div>

          {bannerInfo && (
            <div className="arena-kill-banner">
              {bannerInfo.victimName ? (
                <>
                  <span>ELIMINATED {bannerInfo.victimName}</span>
                  {bannerInfo.victimIsBot && <span className="arena-bot-tag banner">BOT</span>}
                  {bannerInfo.tagsText ? <span> · {bannerInfo.tagsText}</span> : null}
                </>
              ) : (
                bannerInfo.text
              )}
            </div>
          )}

          {/* Bottom-Left Health & Stance (No Armor) */}
          <div className="arena-vitals-wrap">
            {limbChips.length > 0 && (
              <div className="arena-limb-status">
                {limbChips.map((lbl) => (
                  <span key={lbl} className="arena-limb-chip">
                    {lbl}
                  </span>
                ))}
              </div>
            )}
            <div className="arena-stance-row">
              <div
                onTouchStart={
                  isTouchMode
                    ? (e) => {
                        e.stopPropagation();
                        lastHudTapAtRef.current = performance.now();
                        engineRef.current?.sound.init();
                        engineRef.current?.toggleTouchCrouch();
                      }
                    : undefined
                }
                onClick={
                  isTouchMode
                    ? (e) => {
                        if (performance.now() - lastHudTapAtRef.current < 380) return;
                        e.stopPropagation();
                        engineRef.current?.sound.init();
                        engineRef.current?.toggleTouchCrouch();
                      }
                    : undefined
                }
                className={`arena-stance-pill ${
                  hud.isLegCrippled ? 'crippled' : hud.isCrouching ? 'crouched' : ''
                }`}
              >
                {hud.isLegCrippled ? 'CRIPPLED' : hud.isCrouching ? 'CROUCH' : 'STAND'}
              </div>
              <div className="arena-cam-pill">{hud.thirdPerson ? '3P [V]' : '1P [V]'}</div>
            </div>
            <div className={`arena-vitals ${hud.hp <= 30 ? 'low' : ''}`}>
              <div className="arena-vital-row">
                <span className="arena-hp-tag">HEALTH</span>
                <div className="arena-vital-bar-bg">
                  <div
                    className={`arena-hp-bar ${hud.hp <= 30 ? 'low' : ''}`}
                    style={{ width: `${Math.max(0, Math.min(100, hud.hp))}%` }}
                  />
                </div>
                <span className="arena-vital-num">{hud.hp}</span>
              </div>
            </div>
          </div>

          {/* Bottom-Right 3 Weapons (Knife, Rifle, Frag) & Ammo */}
          <div className="arena-weapons">
            <div className="arena-weapon-slots">
              {[
                { id: 'knife', key: '1', label: 'KNIFE' },
                { id: 'rifle', key: '2', label: 'RIFLE' },
                { id: 'grenade', key: '3', label: 'FRAG', badge: hud.fragCount },
              ].map((w) => {
                const disabled = !hud.hasRightArm && !(w.id === 'knife' && hud.hasLeftArm);
                return (
                  <button
                    key={w.id}
                    type="button"
                    disabled={disabled}
                    onTouchStart={(e) => {
                      e.stopPropagation();
                      if (disabled) return;
                      lastWeaponTapAtRef.current = performance.now();
                      engineRef.current?.sound.init();
                      engineRef.current?.switchWeapon(w.id);
                    }}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      if (disabled || performance.now() - lastWeaponTapAtRef.current < 350) return;
                      lastWeaponTapAtRef.current = performance.now();
                      engineRef.current?.sound.init();
                      engineRef.current?.switchWeapon(w.id);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (disabled || performance.now() - lastWeaponTapAtRef.current < 350) return;
                      lastWeaponTapAtRef.current = performance.now();
                      engineRef.current?.sound.init();
                      engineRef.current?.switchWeapon(w.id);
                    }}
                    className={`arena-w-slot ${hud.activeWeapon === w.id ? 'active' : ''} ${
                      disabled ? 'disabled' : ''
                    }`}
                  >
                    <span className="arena-w-key">{w.key}</span>
                    <span>
                      {w.label}
                      {typeof w.badge === 'number' && (
                        <b className="arena-nade-pill">{w.badge}</b>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              onTouchStart={
                isTouchMode
                  ? (e) => {
                      e.stopPropagation();
                      lastHudTapAtRef.current = performance.now();
                      engineRef.current?.sound.init();
                      engineRef.current?.triggerTouchReload();
                    }
                  : undefined
              }
              onClick={
                isTouchMode
                  ? (e) => {
                      if (performance.now() - lastHudTapAtRef.current < 380) return;
                      e.stopPropagation();
                      engineRef.current?.sound.init();
                      engineRef.current?.triggerTouchReload();
                    }
                  : undefined
              }
              className={`arena-ammo-readout ${
                hud.activeWeapon === 'rifle' && hud.rifleMag <= 6 ? 'low' : ''
              }`}
            >
              {hud.activeWeapon === 'rifle' ? (
                <>
                  <span className="arena-ammo-mag">{hud.rifleMag}</span>
                  <span className="arena-ammo-sep">/</span>
                  <span className="arena-ammo-reserve">{hud.rifleReserve}</span>
                </>
              ) : hud.activeWeapon === 'grenade' ? (
                <>
                  <span className="arena-ammo-mag">{hud.fragCount}</span>
                  <span className="arena-ammo-reserve">FRAG</span>
                </>
              ) : (
                <span className="arena-ammo-mag text-base">MELEE</span>
              )}
            </div>
          </div>

          {/* MOBILE TOUCH LAYER */}
          {isTouchMode && (
            <div className="arena-mobile-layer" aria-label="Mobile Combat Controls">
              <div className="mob-util-bar">
                <button
                  type="button"
                  aria-label="Match Menu"
                  onTouchStart={(e) => {
                    e.stopPropagation();
                    lastHudTapAtRef.current = performance.now();
                    handleTogglePause(true);
                  }}
                  onClick={(e) => {
                    if (performance.now() - lastHudTapAtRef.current < 380) return;
                    e.stopPropagation();
                    handleTogglePause(true);
                  }}
                  className="mob-util-btn mob-util-icon"
                >
                  <Pause className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onTouchStart={(e) => {
                    e.stopPropagation();
                    lastHudTapAtRef.current = performance.now();
                    setScoreboardOpen((s) => !s);
                  }}
                  onClick={(e) => {
                    if (performance.now() - lastHudTapAtRef.current < 380) return;
                    e.stopPropagation();
                    setScoreboardOpen((s) => !s);
                  }}
                  className={`mob-util-btn ${scoreboardOpen ? 'active' : ''}`}
                >
                  SCORE
                </button>
                <button
                  type="button"
                  aria-label={effectiveMicOn ? 'Mute Microphone' : 'Unmute Microphone'}
                  onTouchStart={(e) => {
                    e.stopPropagation();
                    lastHudTapAtRef.current = performance.now();
                    onToggleMic?.();
                  }}
                  onClick={(e) => {
                    if (performance.now() - lastHudTapAtRef.current < 380) return;
                    e.stopPropagation();
                    onToggleMic?.();
                  }}
                  className={`mob-util-btn mob-util-icon ${effectiveMicOn ? 'mic-on' : 'muted'}`}
                >
                  {effectiveMicOn ? <Mic className="w-3.5 h-3.5 text-[#111111]" /> : <MicOff className="w-3.5 h-3.5" />}
                </button>
                <button ref={btnCamRef} type="button" className="mob-util-btn">
                  {hud.thirdPerson ? '3P' : '1P'}
                </button>
              </div>

              <button
                ref={btnFireLeftRef}
                type="button"
                className={`mob-btn mob-btn-fire mob-btn-fire-left ${!hud.canAttack ? 'disabled' : ''}`}
              >
                <span className="mob-fire-reticle" />
                <span className="mob-btn-lbl">FIRE</span>
              </button>

              <div ref={joyZoneRef} className="mob-joy-zone">
                <div ref={joyBaseRef} className="mob-joy-base">
                  <div ref={sprintBadgeRef} className="mob-sprint-badge">
                    SPRINT
                  </div>
                  <div className="mob-joy-ring" />
                  <div ref={joyKnobRef} className="mob-joy-knob" />
                </div>
              </div>

              <div ref={lookZoneRef} className="mob-look-zone" />

              <div className="mob-action-cluster">
                <button
                  ref={btnFireRef}
                  type="button"
                  className={`mob-btn mob-btn-fire ${!hud.canAttack ? 'disabled' : ''}`}
                >
                  <span className="mob-fire-reticle" />
                  <span className="mob-btn-lbl">FIRE</span>
                </button>
                <button
                  ref={btnAdsRef}
                  type="button"
                  className={`mob-btn mob-btn-ads ${hud.isAds ? 'active' : ''} ${
                    hud.activeWeapon !== 'rifle' || !hud.hasLeftArm || !hud.hasRightArm ? 'disabled' : ''
                  }`}
                >
                  <Crosshair className="mob-btn-svg" strokeWidth={2.5} />
                  <span className="mob-btn-lbl">ADS</span>
                </button>
                <button
                  ref={btnJumpRef}
                  type="button"
                  className={`mob-btn mob-btn-jump ${hud.isLegCrippled ? 'disabled' : ''}`}
                >
                  <ChevronUp className="mob-btn-svg" strokeWidth={3} />
                  <span className="mob-btn-lbl">JUMP</span>
                </button>
                <button
                  ref={btnCrouchRef}
                  type="button"
                  className={`mob-btn mob-btn-crouch ${hud.isCrouching ? 'active' : ''} ${
                    hud.isLegCrippled ? 'disabled' : ''
                  }`}
                >
                  <ChevronDown className="mob-btn-svg" strokeWidth={3} />
                  <span className="mob-btn-lbl">CROUCH</span>
                </button>
                <button
                  ref={btnReloadRef}
                  type="button"
                  className={`mob-btn mob-btn-reload ${hud.isReloading ? 'reloading' : ''} ${
                    hud.activeWeapon !== 'rifle' || !hud.hasRightArm ? 'disabled' : ''
                  }`}
                >
                  <RotateCw className="mob-btn-svg" strokeWidth={2.5} />
                  <span className="mob-btn-lbl">RELOAD</span>
                </button>
                <button
                  ref={btnFragRef}
                  type="button"
                  className={`mob-btn mob-btn-frag ${hud.fragCount <= 0 ? 'empty' : ''} ${
                    !hud.hasRightArm ? 'disabled' : ''
                  }`}
                >
                  <svg viewBox="0 0 24 24" className="mob-btn-svg" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9 5h5l1 2H8z" />
                    <path d="M14 5c1.5 0 3 .8 3 2.5" />
                    <rect x="6.5" y="7.5" width="11" height="12.5" rx="5.5" />
                    <path d="M7.5 13h9" />
                    <path d="M12 8v11.5" />
                  </svg>
                  <span className="mob-btn-lbl">FRAG</span>
                  <b className="mob-frag-badge">{hud.fragCount}</b>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Death / Respawn Overlay (Pixacity Card) */}
      {!loading && !isPostMatch && !isSpectatingLateJoin && deathInfo && (
        <div className="fixed inset-0 z-45 pointer-events-none flex items-center justify-center bg-red-950/20">
          <div className="pix-card px-6 py-4 sm:px-7 sm:py-5 rounded-3xl text-center flex flex-col items-center gap-2 max-w-[90vw]">
            <span className="px-3.5 py-1 rounded-full bg-[#fee2e2] border-2 border-[#111111] font-display text-lg sm:text-xl font-black tracking-wide text-[#b91c1c]">
              ELIMINATED
            </span>
            <div className="text-xs font-extrabold text-[#111111] inline-flex items-center justify-center gap-1.5">
              <span>BY {deathInfo.killerName}</span>
              {deathInfo.killerIsBot && <span className="arena-bot-tag">BOT</span>}
            </div>
            <span className="px-3.5 py-1 rounded-full bg-[#ffd500] border-2 border-[#111111] shadow-[2px_2px_0_#111111] text-xs font-extrabold text-[#111111]">
              RESPAWNING IN {deathInfo.sec}s
            </span>
          </div>
        </div>
      )}

      {/* Scoreboard Overlay (TAB / SCORE — Pixacity Card) */}
      {!loading && !isPostMatch && !isSpectatingLateJoin && scoreboardOpen && !paused && (
        <div
          className="fixed inset-0 z-46 flex items-center justify-center p-2.5 sm:p-4 safe-px safe-pt safe-pb bg-black/45 backdrop-blur-sm"
          onClick={() => isTouchMode && setScoreboardOpen(false)}
        >
          <div
            className="pix-card rounded-3xl w-full max-w-lg max-h-[90dvh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 flex items-center justify-between gap-2 px-4 pt-3 pb-2.5 border-b-2 border-[#111111]/12">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-xl bg-[#ffd500] border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0">
                  <Trophy className="w-3.5 h-3.5 text-[#111111]" />
                </div>
                <h3 className="font-display text-base font-black text-[#111111] tracking-wide">
                  SCOREBOARD
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-[#dbeafe] border border-[#111111] text-[10px] font-extrabold text-[#0662d1]">
                  {hud.standings.length} FIGHTERS
                </span>
                <button
                  type="button"
                  aria-label="Close Scoreboard"
                  onClick={() => setScoreboardOpen(false)}
                  className="w-7 h-7 rounded-full bg-[#f1f5f9] hover:bg-[#e2e8f0] border-2 border-[#111111] flex items-center justify-center text-[#111111] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto pix-scroll px-4 py-2">
              <table className="w-full text-xs text-[#111111]">
                <thead>
                  <tr className="text-left text-[10px] font-extrabold text-[#475569] uppercase border-b-2 border-[#111111]/15">
                    <th className="py-1 px-1">#</th>
                    <th className="py-1 px-1">PLAYER</th>
                    <th className="py-1 px-1">K</th>
                    <th className="py-1 px-1">D</th>
                    <th className="py-1 px-1">K/D</th>
                    {bloodEnabled && <th className="py-1 px-1">GIBS</th>}
                    <th className="py-1 px-1 text-right">VOICE</th>
                  </tr>
                </thead>
                <tbody>
                  {hud.standings.map((row, idx) => {
                    const kd = row.deaths === 0 ? row.kills.toFixed(1) : (row.kills / row.deaths).toFixed(2);
                    const isRemoteHuman = row.isHuman && row.id !== localPeerId;
                    const isLocallyMuted = localMutedSet.has(row.id);
                    return (
                      <tr
                        key={row.id}
                        className={`border-b border-[#111111]/10 ${
                          row.isPlayer ? 'bg-[#fff9d6] font-extrabold' : 'font-bold'
                        }`}
                      >
                        <td className="py-1.5 px-1 text-[#475569]">#{idx + 1}</td>
                        <td className="py-1.5 px-1">
                          <span className="inline-flex items-center gap-1.5 text-[#111111]">
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-[#111111] shrink-0"
                              style={{ background: row.hex }}
                            />
                            <span className="truncate max-w-[120px] sm:max-w-[160px]">{row.name}</span>
                            {row.isHuman === false && <span className="arena-bot-tag">BOT</span>}
                          </span>
                        </td>
                        <td className="py-1.5 px-1">{row.kills}</td>
                        <td className="py-1.5 px-1">{row.deaths}</td>
                        <td className="py-1.5 px-1">{kd}</td>
                        {bloodEnabled && <td className="py-1.5 px-1">{row.gibs}</td>}
                        <td className="py-1.5 px-1 text-right">
                          {isRemoteHuman && (
                            <button
                              type="button"
                              onClick={() => onToggleLocalMutePeer?.(row.id)}
                              className={`px-2 py-0.5 rounded-full border border-[#111111] text-[10px] font-extrabold cursor-pointer ${
                                isLocallyMuted
                                  ? 'bg-[#fee2e2] text-[#b91c1c]'
                                  : 'bg-[#eaf5ff] text-[#0662d1]'
                              }`}
                            >
                              {isLocallyMuted ? 'Unmute' : 'Mute'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* In-Match Pause, Voice & Individual Mute Modal */}
      {!loading && !isPostMatch && !isSpectatingLateJoin && paused && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 safe-px safe-pt safe-pb bg-black/55 backdrop-blur-sm">
          <div className="pix-card rounded-3xl w-full max-w-2xl max-h-[92dvh] overflow-hidden flex flex-col">
            <div className="shrink-0 flex items-center justify-between gap-2 px-4 pt-3 pb-2 border-b-2 border-[#111111]/12">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="font-display text-base sm:text-lg font-extrabold text-[#111111] truncate">
                  Arena Match Menu
                </h3>
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#dbeafe] text-[#0662d1] shrink-0">
                  Global Voice
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleTogglePause(false)}
                className="pix-btn px-3.5 py-1.5 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-xs font-extrabold text-[#111111] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Resume</span>
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pix-scroll px-4 py-2.5 flex flex-col gap-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-start">
                {/* Audio, Game SFX & Voice Chat Controls */}
                <div className="rounded-2xl bg-[#f8fafc] border-2 border-[#111111] p-2.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={onToggleMic}
                      className={`pix-btn flex-1 py-1.5 rounded-full text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        effectiveMicOn ? 'bg-[#dcfce7] text-[#15803d]' : 'bg-[#fee2e2] text-[#b91c1c]'
                      }`}
                    >
                      {effectiveMicOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                      <span>
                        {roomState?.localMutedByHost ? 'Host Muted' : effectiveMicOn ? 'Mic On' : 'Mic Muted'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={onToggleSpeaker}
                      className={`pix-btn flex-1 py-1.5 rounded-full text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        !speakerMuted ? 'bg-white text-[#111111]' : 'bg-[#fee2e2] text-[#b91c1c]'
                      }`}
                    >
                      {speakerMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Headphones className="w-3.5 h-3.5" />}
                      <span>{speakerMuted ? 'Deafened' : 'Audio On'}</span>
                    </button>
                  </div>

                  <label className="flex items-center justify-between gap-2 text-xs font-bold text-[#334155]">
                    <span className="inline-flex items-center gap-1.5 shrink-0">
                      <Volume2 className="w-3.5 h-3.5 text-[#0662d1]" />
                      Game Audio ({Math.round(arenaGameVolume * 100)}%)
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      aria-label="Game Audio Volume"
                      value={arenaGameVolume}
                      onChange={(e) => onArenaGameVolumeChange?.(Number(e.target.value))}
                      className="pix-slider w-28"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 text-xs font-bold text-[#334155]">
                    <span className="inline-flex items-center gap-1.5 shrink-0">
                      <Headphones className="w-3.5 h-3.5 text-[#16a34a]" />
                      Voice Chat ({Math.round(masterVolume * 100)}%)
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      aria-label="Voice Chat Volume"
                      value={masterVolume}
                      onChange={(e) => onMasterVolumeChange?.(Number(e.target.value))}
                      className="pix-slider w-28"
                    />
                  </label>

                  {remoteHumans.length > 0 && (
                    <div className="pt-1.5 border-t border-[#111111]/15 flex flex-col gap-1">
                      <div className="text-[10px] font-extrabold text-[#475569] uppercase tracking-wide">
                        Player Voice Controls
                      </div>
                      {remoteHumans.map((p) => {
                        const isLocallyMuted = localMutedSet.has(p.peerId);
                        return (
                          <div
                            key={p.peerId}
                            className="flex items-center justify-between gap-2 px-2 py-1 rounded-xl bg-white border border-[#111111]/20"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              {p.isHost && <Crown className="w-3 h-3 text-[#f59e0b] shrink-0" />}
                              <span className="text-[11px] font-extrabold text-[#111111] truncate">{p.name}</span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => onToggleLocalMutePeer?.(p.peerId)}
                                className={`px-2 py-0.5 rounded-full border border-[#111111] text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${
                                  isLocallyMuted ? 'bg-[#fee2e2] text-[#b91c1c]' : 'bg-[#eaf5ff] text-[#0662d1]'
                                }`}
                                title="Mute for me"
                              >
                                {isLocallyMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                                <span>{isLocallyMuted ? 'Unmute' : 'Mute'}</span>
                              </button>
                              {isHost && (
                                <button
                                  type="button"
                                  onClick={() => onHostMutePeer?.(p.peerId, !p.mutedByHost)}
                                  className={`px-2 py-0.5 rounded-full border border-[#111111] text-[10px] font-extrabold cursor-pointer ${
                                    p.mutedByHost ? 'bg-[#111111] text-white' : 'bg-white text-[#111111]'
                                  }`}
                                >
                                  {p.mutedByHost ? 'Host Unmute' : 'Server Mute'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Sensitivity & Quality */}
                <div className="rounded-2xl bg-[#eaf5ff] border-2 border-[#111111] p-2.5 flex flex-col gap-2">
                  <label className="flex items-center justify-between gap-2 text-xs font-bold text-[#111111]">
                    <span>Aim Sens ({sensitivity.toFixed(1)}x)</span>
                    <input
                      type="range"
                      min={0.3}
                      max={2.4}
                      step={0.1}
                      aria-label="Aim Sensitivity"
                      value={sensitivity}
                      onChange={(e) => onSensitivityChange?.(Number(e.target.value))}
                      className="pix-slider w-28"
                    />
                  </label>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#111111]">Graphics</span>
                    <div className="flex items-center gap-1">
                      {['low', 'medium', 'high'].map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => onQualityChange?.(q)}
                          className={`px-2.5 py-1 rounded-full border border-[#111111] text-[10.5px] font-extrabold capitalize cursor-pointer ${
                            quality === q ? 'bg-[#111111] text-white' : 'bg-white text-[#111111]'
                          }`}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                  {device.supportsFullscreen && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (device.isFullscreen) {
                          await exitAppFullscreen();
                        } else {
                          await requestAppFullscreen();
                          if (device.isMobileDevice) await lockLandscapeOrientation();
                        }
                      }}
                      className="pix-btn w-full py-1.5 rounded-full bg-white text-xs font-extrabold text-[#111111] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>{device.isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}</span>
                    </button>
                  )}
                  {!isTouchMode && (
                    <div className="text-[10.5px] font-bold text-[#475569] leading-snug pt-0.5 border-t border-[#111111]/12">
                      WASD Move · Shift Sprint · C Crouch · V 1P/3P · 1/2/3 Weapons · R Reload · G Frag · TAB Score
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="shrink-0 px-4 pb-3 pt-1.5 border-t border-[#111111]/10">
              {isHost ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onReturnToLobbyAsHost}
                    className="pix-btn flex-1 py-1.5 rounded-full bg-white text-xs font-extrabold text-[#111111] cursor-pointer"
                  >
                    Match Lobby
                  </button>
                  <button
                    type="button"
                    onClick={onReturnToHangoutAsHost}
                    className="pix-btn flex-1 py-1.5 rounded-full bg-[#fee2e2] text-xs font-extrabold text-[#b91c1c] cursor-pointer"
                  >
                    Exit to Hangout
                  </button>
                </div>
              ) : (
                <p className="text-[11px] font-bold text-[#475569] text-center">
                  Only the host can end the match and return the party to Hangout Space.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Post-Match Results Overlay */}
      {isPostMatch && (
        <div className="fixed inset-0 z-50 pointer-events-auto flex items-center justify-center p-2.5 sm:p-4 safe-px safe-pt safe-pb bg-black/60 backdrop-blur-sm">
          <div className="pix-card rounded-3xl w-full max-w-lg max-h-[92dvh] overflow-hidden flex flex-col">
            <div className="shrink-0 px-4 pt-3.5 pb-2.5 border-b-2 border-[#111111]/12 flex items-center gap-3">
              <div className="inline-flex items-center justify-center w-10 h-10 rounded-2xl bg-[#ffd500] border-2 border-[#111111] shadow-[2px_2px_0_#111111] shrink-0">
                <Trophy className="w-5 h-5 text-[#111111]" />
              </div>
              <div className="min-w-0">
                <h2
                  className={`font-display text-xl sm:text-2xl font-black leading-tight ${
                    didWin ? 'text-[#0ea5e9]' : 'text-[#ef4444]'
                  }`}
                >
                  {didWin ? 'VICTORY!' : 'MATCH COMPLETE'}
                </h2>
                <p className="text-[11px] font-bold text-[#475569] truncate inline-flex items-center gap-1.5">
                  {winner ? (
                    <>
                      <span>{winner.name}</span>
                      {winner.isHuman === false && <span className="arena-bot-tag">BOT</span>}
                      <span>topped the Chowk with {winner.kills} kills</span>
                    </>
                  ) : (
                    'Final Standings'
                  )}
                </p>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pix-scroll px-4 py-2.5 flex flex-col gap-1.5">
              {postStandings.map((row, idx) => (
                <div
                  key={row.id}
                  className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border-2 border-[#111111] ${
                    row.id === localPeerId ? 'bg-[#fff9d6]' : 'bg-[#f8fafc]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-black text-[#475569]">#{idx + 1}</span>
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ background: row.hex }}
                    />
                    <span className="text-xs font-extrabold text-[#111111] truncate">
                      {row.name}
                    </span>
                    {row.isHuman === false && <span className="arena-bot-tag">BOT</span>}
                  </div>
                  <div className="text-xs font-extrabold text-[#334155] shrink-0">
                    {row.kills}K / {row.deaths}D
                    {bloodEnabled ? ` · ${row.gibs} Gibs` : ''}
                  </div>
                </div>
              ))}
            </div>

            <div className="shrink-0 px-4 pb-3.5 pt-2 border-t border-[#111111]/10">
              {isHost ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onLaunchAnotherMatchAsHost?.(ARENA_SPAWN_POINTS)}
                    className="pix-btn py-2 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-xs font-extrabold text-[#111111] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Play Again</span>
                  </button>
                  <button
                    type="button"
                    onClick={onReturnToLobbyAsHost}
                    className="pix-btn py-2 rounded-full bg-white text-xs font-extrabold text-[#111111] cursor-pointer"
                  >
                    Match Lobby
                  </button>
                  <button
                    type="button"
                    onClick={onReturnToHangoutAsHost}
                    className="pix-btn py-2 rounded-full bg-[#eaf5ff] text-xs font-extrabold text-[#0662d1] cursor-pointer"
                  >
                    Back to Hangout
                  </button>
                </div>
              ) : (
                <div className="text-center text-xs font-extrabold text-[#0662d1] py-1">
                  Waiting for host to play again or return to Hangout Space...
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
