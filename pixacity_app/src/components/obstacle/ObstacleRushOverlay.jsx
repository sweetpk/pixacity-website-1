import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronUp,
  Crown,
  Eye,
  EyeOff,
  Hand,
  Headphones,
  Maximize2,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ObstacleEngine } from '../../engine/obstacle/ObstacleEngine.js';
import {
  exitAppFullscreen,
  lockLandscapeOrientation,
  requestAppFullscreen,
} from '../../utils/fullscreen.js';
import '../../styles/obstacle.css';

function formatRank(rank) {
  if (rank === 1) return '1ST';
  if (rank === 2) return '2ND';
  if (rank === 3) return '3RD';
  return `${rank}TH`;
}

export const ObstacleRushOverlay = React.memo(function ObstacleRushOverlay({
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
  const isPostMatch = partySession?.phase === 'post_match';
  const matchRacers = partySession?.matchPayload?.racers;
  const isSpectatingLateJoin = Boolean(
    partySession?.matchPayload &&
      !isPostMatch &&
      Array.isArray(matchRacers) &&
      localPeerId &&
      !matchRacers.some((r) => r.id === localPeerId)
  );

  const mountRef = useRef(null);
  const engineRef = useRef(null);

  // 60fps imperative DOM refs (zero React re-renders per frame)
  const progressFillRef = useRef(null);
  const pushDeskPillRef = useRef(null);
  const pushDeskFillRef = useRef(null);
  const mobPushBtnRef = useRef(null);
  const mobPushFillRef = useRef(null);
  const vignetteRef = useRef(null);

  // Mobile touch refs
  const joyZoneRef = useRef(null);
  const joyBaseRef = useRef(null);
  const joyKnobRef = useRef(null);
  const sprintBadgeRef = useRef(null);
  const lookZoneRef = useRef(null);
  const btnJumpRef = useRef(null);
  const clearActiveTouchesRef = useRef(null);
  const lastHudTapAtRef = useRef(0);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [paused, setPaused] = useState(false);
  const [scoreboardOpen, setScoreboardOpen] = useState(false);
  const [podiumUiHidden, setPodiumUiHidden] = useState(false);
  const [bannerInfo, setBannerInfo] = useState(null);
  const [feed, setFeed] = useState([]);
  const bannerTimerRef = useRef(null);
  const pendingTimeoutsRef = useRef(new Set());

  const [hud, setHud] = useState({
    phase: 'countdown',
    timerSec: partySession?.matchPayload?.rushDurationSec || 150,
    isFinishCountdown: false,
    countdownSec: 3,
    rank: 1,
    totalRacers: matchRacers?.length || 1,
    progressPct: 0,
    checkpointIdx: 0,
    zoneLabel: 'Start Plaza',
    finished: false,
    finishOrder: 999,
    pushEnabled: partySession?.matchPayload?.rushPushEnabled !== false,
    canPush: false,
    spectatingName: null,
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

  const handleTogglePause = useCallback(
    (nextPaused) => {
      const eng = engineRef.current;
      if (!eng || isPostMatchRef.current) return;
      const target = typeof nextPaused === 'boolean' ? nextPaused : !pausedRef.current;
      if (target) setScoreboardOpen(false);
      setPaused(target);
      eng.setPaused(target);
      if (!target && !isTouchMode) {
        eng.requestPointerLock();
      }
    },
    [isTouchMode]
  );

  const matchPayloadRef = useRef(partySession?.matchPayload || null);
  matchPayloadRef.current = partySession?.matchPayload || null;
  const matchKey =
    partySession?.matchPayload?.matchId || (partySession?.matchPayload ? 'active_rush' : null);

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
    setScoreboardOpen(false);
    setPodiumUiHidden(false);
    setBannerInfo(null);
    setFeed([]);

    const engine = new ObstacleEngine(container, {
      isTouchMode,
      isMobilePerf: Boolean(device.isMobileDevice || device.isTouchDevice || device.isMobileLayout),
      quality,
      sensitivity,
      isHost,
      hostId: roomState?.hostId,
      localPeerId,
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
        onScoreboardToggle: (open) => {
          if (!disposed) setScoreboardOpen(Boolean(open));
        },
        onMatchEnded: (standings) => {
          if (!disposed && isHost) {
            onFinishMatchAsHost?.(standings);
          }
        },
        onHudFrame: (frame) => {
          if (progressFillRef.current) {
            progressFillRef.current.style.transform = `scaleX(${frame.progress.toFixed(3)})`;
          }
          if (pushDeskPillRef.current) {
            pushDeskPillRef.current.setAttribute('data-ready', frame.canPush ? '1' : '0');
          }
          if (pushDeskFillRef.current) {
            pushDeskFillRef.current.style.transform = `scaleX(${frame.pushReadyPct.toFixed(3)})`;
          }
          if (mobPushBtnRef.current) {
            mobPushBtnRef.current.setAttribute('data-ready', frame.canPush ? '1' : '0');
          }
          if (mobPushFillRef.current) {
            mobPushFillRef.current.style.transform = `scaleY(${frame.pushReadyPct.toFixed(3)})`;
          }
          if (vignetteRef.current) {
            vignetteRef.current.style.opacity = frame.isTumbling ? '1' : '0';
          }
        },
        onHudState: (next) => {
          if (!disposed) setHud(next);
        },
        onHudEvent: (ev) => {
          if (disposed || !ev) return;
          if (ev.type === 'banner') {
            setBannerInfo({ text: ev.text, tone: ev.tone || 'info', key: Date.now() + Math.random() });
            window.clearTimeout(bannerTimerRef.current);
            const dur = ev.tone === 'count' ? 900 : ev.tone === 'go' ? 1100 : 1850;
            bannerTimerRef.current = window.setTimeout(() => setBannerInfo(null), dur);
          } else if (ev.type === 'feed') {
            const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            setFeed((prev) => [{ ...ev, id }, ...prev].slice(0, isTouchMode ? 2 : 3));
            scheduleManagedTimeout(() => {
              if (!disposed) {
                setFeed((prev) => prev.filter((item) => item.id !== id));
              }
            }, 3800);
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
      console.error('Obstacle Rush failed to initialize:', err);
      if (!disposed) {
        setLoading(false);
        setLoadError(err?.message || 'Failed to load Sky Stadium course.');
      }
    });

    return () => {
      disposed = true;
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
      setBannerInfo(null);
      engineRef.current?.forceGameOver();
    }
  }, [isPostMatch]);

  // Clear active touch inputs cleanly on pause, scoreboard, post-match, blur, or orientation change
  useEffect(() => {
    const clearTouchVisuals = () => {
      clearActiveTouchesRef.current?.();
      if (joyKnobRef.current) joyKnobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
      joyBaseRef.current?.removeAttribute('data-sprinting');
      sprintBadgeRef.current?.removeAttribute('data-active');
      btnJumpRef.current?.removeAttribute('data-active');
      mobPushBtnRef.current?.removeAttribute('data-active');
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

  // Multi-touch controller for mobile (independent touch IDs for Joystick, Look, Jump, Push)
  useEffect(() => {
    if (!isTouchMode || loading || isPostMatch) return undefined;

    const joyZone = joyZoneRef.current;
    const joyBase = joyBaseRef.current;
    const joyKnob = joyKnobRef.current;
    const sprintBadge = sprintBadgeRef.current;
    const lookZone = lookZoneRef.current;
    const btnJump = btnJumpRef.current;
    const btnPush = mobPushBtnRef.current;

    let joyTouchId = null;
    let joyOriginX = 0;
    let joyOriginY = 0;
    let joyMaxRadius = 52;
    let joySprinting = false;
    let lookTouchId = null;
    let lookLastX = 0;
    let lookLastY = 0;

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
        sprinting = joySprinting ? dist >= joyMaxRadius * 0.56 : dist >= joyMaxRadius * 0.68;
        joySprinting = sprinting;
      }

      engineRef.current?.setTouchJoystick(moveX, moveY, sprinting);
      if (sprinting) {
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
      if (joyTouchId !== null && !hasActiveTouch(e.touches, joyTouchId)) resetJoystick();
      if (joyTouchId !== null) return;
      engineRef.current?.sound.init();
      const t = e.changedTouches?.[0];
      if (!t) return;
      joyTouchId = t.identifier;
      const rect = (joyBase || joyZone).getBoundingClientRect();
      joyOriginX = rect.left + rect.width * 0.5;
      joyOriginY = rect.top + rect.height * 0.5;
      joyMaxRadius = Math.max(40, rect.width * 0.38);
      updateJoystick(t);
    };

    const onLookStart = (e) => {
      e.preventDefault();
      if (pausedRef.current || isPostMatchRef.current) return;
      if (lookTouchId !== null && !hasActiveTouch(e.touches, lookTouchId)) lookTouchId = null;
      if (lookTouchId !== null) return;
      engineRef.current?.sound.init();
      const t = e.changedTouches?.[0];
      if (!t) return;
      lookTouchId = t.identifier;
      lookLastX = t.clientX;
      lookLastY = t.clientY;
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
        }
      }
    };

    const onWindowTouchEnd = (e) => {
      if (!e.changedTouches) return;
      for (let i = 0; i < e.changedTouches.length; i += 1) {
        const id = e.changedTouches[i].identifier;
        if (id === joyTouchId) resetJoystick();
        else if (id === lookTouchId) lookTouchId = null;
      }
    };

    const bindActionBtn = (el, fn) => {
      if (!el) return () => {};
      let lastTouchAt = 0;
      const onTouchStart = (e) => {
        e.preventDefault();
        e.stopPropagation();
        lastTouchAt = performance.now();
        el.setAttribute('data-active', '1');
        engineRef.current?.sound.init();
        fn();
      };
      const onTouchEnd = () => el.removeAttribute('data-active');
      const onClickFallback = (e) => {
        if (performance.now() - lastTouchAt < 400) return;
        e.preventDefault();
        e.stopPropagation();
        engineRef.current?.sound.init();
        fn();
      };
      el.addEventListener('touchstart', onTouchStart, { passive: false });
      el.addEventListener('touchend', onTouchEnd);
      el.addEventListener('touchcancel', onTouchEnd);
      el.addEventListener('click', onClickFallback);
      return () => {
        el.removeEventListener('touchstart', onTouchStart);
        el.removeEventListener('touchend', onTouchEnd);
        el.removeEventListener('touchcancel', onTouchEnd);
        el.removeEventListener('click', onClickFallback);
      };
    };

    joyZone?.addEventListener('touchstart', onJoyStart, { passive: false });
    lookZone?.addEventListener('touchstart', onLookStart, { passive: false });
    window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
    window.addEventListener('touchend', onWindowTouchEnd, { passive: false });
    window.addEventListener('touchcancel', onWindowTouchEnd, { passive: false });

    const unbindJump = bindActionBtn(btnJump, () => engineRef.current?.triggerTouchJump());
    const unbindPush = bindActionBtn(btnPush, () => engineRef.current?.triggerTouchPush());

    clearActiveTouchesRef.current = () => {
      resetJoystick();
      lookTouchId = null;
      btnJump?.removeAttribute('data-active');
      btnPush?.removeAttribute('data-active');
    };

    return () => {
      clearActiveTouchesRef.current = null;
      joyZone?.removeEventListener('touchstart', onJoyStart);
      lookZone?.removeEventListener('touchstart', onLookStart);
      window.removeEventListener('touchmove', onWindowTouchMove);
      window.removeEventListener('touchend', onWindowTouchEnd);
      window.removeEventListener('touchcancel', onWindowTouchEnd);
      unbindJump();
      unbindPush();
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

  // Checkpoint markers on 0-100% progress bar (mapped from Z positions -31.3, -61.5, -102.1, -127.7)
  const cpPositionsPct = [20, 40, 66.5, 83.5];

  return (
    <div className="fixed inset-0 z-40 overflow-hidden bg-[#70c6ff]">
      {/* 3D Obstacle Rush Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Tumble Vignette Flash */}
      <div ref={vignetteRef} className="rush-vignette" />

      {/* Loading Screen */}
      {loading && !isSpectatingLateJoin && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-[#bae6ff]/95">
          <div className="w-10 h-10 rounded-full border-4 border-[#111111]/20 border-t-[#ff5c7a] animate-spin" />
          <div className="text-sm font-extrabold text-[#111111]">
            Loading Sky Stadium Obstacle Course...
          </div>
        </div>
      )}

      {/* Load Error Recovery */}
      {!loading && Boolean(loadError) && !isSpectatingLateJoin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 safe-px safe-pt safe-pb pix-sky-bg">
          <div className="pix-card rounded-3xl w-full max-w-md max-h-[92dvh] overflow-y-auto pix-scroll p-6 text-center flex flex-col items-center gap-3">
            <h3 className="font-display text-lg font-extrabold text-[#111111]">
              Could Not Load Obstacle Rush
            </h3>
            <p className="text-xs font-bold text-[#475569] leading-relaxed">{loadError}</p>
            {isHost ? (
              <div className="flex flex-wrap items-center justify-center gap-2 w-full">
                <button
                  type="button"
                  onClick={onReturnToLobbyAsHost}
                  className="pix-btn px-4 py-2 rounded-full bg-[#ffd500] text-xs font-extrabold text-[#111111] cursor-pointer"
                >
                  Back to Race Lobby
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
              Obstacle Rush in Progress
            </h3>
            <p className="text-xs font-bold text-[#475569] leading-relaxed">
              The party is currently racing across the Sky Stadium. You&apos;ll drop into the starting grid next round!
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

      {/* Live Race HUD */}
      {!loading && !loadError && !isPostMatch && !isSpectatingLateJoin && (
        <div className={`rush-hud ${isTouchMode ? 'touch-mode' : ''}`}>
          {/* Top Center Rank, Timer & Progress Track */}
          <div className="rush-top-bar">
            <div
              className="rush-match-card"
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
              <span className="rush-rank-pill">
                {formatRank(hud.rank)} / {hud.totalRacers}
              </span>
              <span className={`rush-timer ${hud.isFinishCountdown ? 'urgent' : ''}`}>
                {hud.isFinishCountdown ? `${hud.timerSec}s` : `${mins}:${secs}`}
              </span>
              <span className="rush-zone-pill">{hud.zoneLabel}</span>
            </div>

            <div className="rush-progress-wrap">
              <div className="rush-progress-track">
                <div ref={progressFillRef} className="rush-progress-fill" />
                {cpPositionsPct.map((pct, i) => (
                  <span
                    key={pct}
                    className={`rush-cp-dot ${hud.checkpointIdx > i ? 'reached' : ''}`}
                    style={{ left: `${pct}%` }}
                  />
                ))}
                {hud.standings.map((r) => (
                  <span
                    key={r.id}
                    className={`rush-racer-pip ${r.isPlayer ? 'is-player' : ''}`}
                    style={{ left: `${r.progressPct}%`, background: r.hex }}
                  />
                ))}
              </div>
              <span className="rush-progress-pct">{hud.progressPct}%</span>
            </div>
          </div>

          {/* Desktop Quick Util Bar */}
          <div className="rush-desk-util">
            <button type="button" onClick={() => handleTogglePause(true)} className="rush-util-btn">
              <Pause className="w-3.5 h-3.5" />
              <span>ESC · Menu</span>
            </button>
            <button
              type="button"
              onClick={onToggleMic}
              className={`rush-util-btn ${effectiveMicOn ? 'mic-on' : 'muted'}`}
            >
              {effectiveMicOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
              <span>
                {roomState?.localMutedByHost ? 'Host Muted' : `M · ${effectiveMicOn ? 'Mic On' : 'Muted'}`}
              </span>
            </button>
          </div>

          {/* Top-Right Event Feed */}
          <div className="rush-feed">
            {feed.map((item) => (
              <div
                key={item.id}
                className="rush-feed-item"
                style={{ borderRightColor: item.actorColor }}
              >
                <span className="rush-feed-dot" style={{ background: item.actorColor }} />
                <span className="rush-feed-name">{item.actorName}</span>
                <span className="text-[#64748b] font-bold">{item.action}</span>
                <span className="rush-feed-name">{item.targetName}</span>
              </div>
            ))}
          </div>

          {/* Center Pop Banner */}
          {bannerInfo && (
            <div key={bannerInfo.key} className={`rush-banner tone-${bannerInfo.tone}`}>
              {bannerInfo.text}
            </div>
          )}

          {/* Finished Spectate Pill */}
          {hud.finished && hud.phase !== 'podium' && (
            <div className="rush-spectate-bar">
              <span className="text-xs font-extrabold text-[#111111]">
                Finished #{hud.finishOrder}!
                {hud.spectatingName ? ` Watching ${hud.spectatingName}` : ''}
              </span>
              <button
                type="button"
                onClick={() => engineRef.current?.cycleSpectate()}
                className="px-2.5 py-0.5 rounded-full bg-[#ffd500] border border-[#111111] text-[10.5px] font-extrabold cursor-pointer"
              >
                {isTouchMode ? 'Next' : 'C · Next'}
              </button>
            </div>
          )}

          {/* Desktop Bottom-Right Push Readiness Pill (no permanent controls legend) */}
          {hud.pushEnabled && !hud.finished && (
            <div className="rush-bottom-desk">
              <div ref={pushDeskPillRef} className="rush-push-pill" data-ready="1">
                <Hand className="w-3.5 h-3.5 text-[#ff5c7a]" />
                <span className="text-[11px] font-black tracking-wide">SHOVE</span>
                <div className="rush-push-bar-bg">
                  <div ref={pushDeskFillRef} className="rush-push-bar-fill" />
                </div>
                <span className="text-[10px] font-extrabold text-[#475569]">F / CLICK</span>
              </div>
            </div>
          )}

          {/* MOBILE TOUCH LAYER */}
          {isTouchMode && (
            <div className="rush-mobile-layer" aria-label="Mobile Obstacle Controls">
              <div className="rush-mob-util-bar">
                <button
                  type="button"
                  aria-label="Pause Menu"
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
                  className="rush-mob-util-btn"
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
                  className={`rush-mob-util-btn ${scoreboardOpen ? 'active' : ''}`}
                >
                  RANK
                </button>
                <button
                  type="button"
                  aria-label={effectiveMicOn ? 'Mute Mic' : 'Unmute Mic'}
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
                  className={`rush-mob-util-btn ${effectiveMicOn ? 'mic-on' : 'muted'}`}
                >
                  {effectiveMicOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                </button>
              </div>

              <div
                ref={joyZoneRef}
                className="rush-joy-zone"
                style={{ display: hud.finished ? 'none' : undefined }}
              >
                <div ref={joyBaseRef} className="rush-joy-base">
                  <div ref={sprintBadgeRef} className="rush-sprint-badge">
                    SPRINT
                  </div>
                  <div className="rush-joy-ring" />
                  <div ref={joyKnobRef} className="rush-joy-knob" />
                </div>
              </div>

              <div ref={lookZoneRef} className="rush-look-zone" />

              <div
                className="rush-action-cluster"
                style={{ display: hud.finished ? 'none' : undefined }}
              >
                <button
                  ref={mobPushBtnRef}
                  type="button"
                  data-ready="1"
                  className={`rush-mob-action-btn rush-mob-push ${!hud.pushEnabled ? 'disabled' : ''}`}
                >
                  <div ref={mobPushFillRef} className="rush-mob-push-fill" />
                  <Hand className="w-5 h-5 relative z-10" strokeWidth={2.5} />
                  <span className="relative z-10">SHOVE</span>
                </button>
                <button ref={btnJumpRef} type="button" className="rush-mob-action-btn rush-mob-jump">
                  <ChevronUp className="w-7 h-7" strokeWidth={3} />
                  <span>JUMP</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Standings Modal (TAB / RANK) */}
      {!loading && !isPostMatch && !isSpectatingLateJoin && scoreboardOpen && !paused && (
        <div
          className="fixed inset-0 z-46 flex items-center justify-center p-2.5 sm:p-4 safe-px safe-pt safe-pb bg-black/45 backdrop-blur-sm"
          onClick={() => isTouchMode && setScoreboardOpen(false)}
        >
          <div
            className="pix-card rounded-3xl w-full max-w-lg max-h-[88dvh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 flex items-center justify-between gap-2 px-4 pt-3 pb-2.5 border-b-2 border-[#111111]/12">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-xl bg-[#ffd500] border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center">
                  <Trophy className="w-3.5 h-3.5 text-[#111111]" />
                </div>
                <h3 className="font-display text-base font-black text-[#111111]">RACE STANDINGS</h3>
              </div>
              <button
                type="button"
                aria-label="Close Standings"
                onClick={() => setScoreboardOpen(false)}
                className="w-7 h-7 rounded-full bg-[#f1f5f9] border-2 border-[#111111] flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto pix-scroll px-4 py-2">
              <table className="w-full text-xs text-[#111111]">
                <thead>
                  <tr className="text-left text-[10px] font-extrabold text-[#475569] uppercase border-b-2 border-[#111111]/15">
                    <th className="py-1 px-1">#</th>
                    <th className="py-1 px-1">RUNNER</th>
                    <th className="py-1 px-1">PROGRESS</th>
                    <th className="py-1 px-1">SHOVES</th>
                    <th className="py-1 px-1 text-right">VOICE</th>
                  </tr>
                </thead>
                <tbody>
                  {hud.standings.map((row) => {
                    const isRemoteHuman = row.isHuman && row.id !== localPeerId;
                    const isLocallyMuted = localMutedSet.has(row.id);
                    return (
                      <tr
                        key={row.id}
                        className={`border-b border-[#111111]/10 ${
                          row.isPlayer ? 'bg-[#fff9d6] font-extrabold' : 'font-bold'
                        }`}
                      >
                        <td className="py-1.5 px-1 text-[#475569]">#{row.rank}</td>
                        <td className="py-1.5 px-1">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-[#111111] shrink-0"
                              style={{ background: row.hex }}
                            />
                            <span className="truncate max-w-[120px]">{row.name}</span>
                            {!row.isHuman && (
                              <span className="px-1 rounded bg-slate-200 text-[8px] font-black text-slate-600">
                                BOT
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="py-1.5 px-1">
                          {row.finished && row.finishTime !== null
                            ? `${row.finishTime.toFixed(1)}s`
                            : `${row.progressPct}%`}
                        </td>
                        <td className="py-1.5 px-1">{row.shovesLanded}</td>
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

      {/* Pause Menu */}
      {!loading && !isPostMatch && !isSpectatingLateJoin && paused && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 safe-px safe-pt safe-pb bg-black/55 backdrop-blur-sm">
          <div className="pix-card rounded-3xl w-full max-w-2xl max-h-[92dvh] overflow-hidden flex flex-col">
            <div className="shrink-0 flex items-center justify-between gap-2 px-4 pt-3 pb-2 border-b-2 border-[#111111]/12">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="font-display text-base sm:text-lg font-extrabold text-[#111111] truncate">
                  Obstacle Rush Menu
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
                      Game SFX ({Math.round(arenaGameVolume * 100)}%)
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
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
                              <span className="text-[11px] font-extrabold text-[#111111] truncate">
                                {p.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => onToggleLocalMutePeer?.(p.peerId)}
                                className={`px-2 py-0.5 rounded-full border border-[#111111] text-[10px] font-extrabold cursor-pointer ${
                                  isLocallyMuted ? 'bg-[#fee2e2] text-[#b91c1c]' : 'bg-[#eaf5ff] text-[#0662d1]'
                                }`}
                              >
                                {isLocallyMuted ? 'Unmute' : 'Mute'}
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

                <div className="rounded-2xl bg-[#eaf5ff] border-2 border-[#111111] p-2.5 flex flex-col gap-2">
                  <label className="flex items-center justify-between gap-2 text-xs font-bold text-[#111111]">
                    <span>Look Sens ({sensitivity.toFixed(1)}x)</span>
                    <input
                      type="range"
                      min={0.3}
                      max={2.4}
                      step={0.1}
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
                      WASD Move · Shift Sprint · Space Jump · F / Click Shove · TAB Standings
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="shrink-0 px-4 pb-3.5 pt-2 pr-5 border-t border-[#111111]/10">
              {isHost ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onReturnToLobbyAsHost}
                    className="pix-btn flex-1 py-1.5 rounded-full bg-white text-xs font-extrabold text-[#111111] cursor-pointer"
                  >
                    Race Lobby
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
                  Only the host can return the party to Lobby or Hangout Space.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Post-Match Split-Stage Podium Overlay (unobstructed 3D podium on left/top stage!) */}
      {isPostMatch && (
        <div className="rush-podium-stage">
          {/* Top-Left Winner Callout + Toggle Hide UI */}
          <div className="rush-podium-topleft">
            <div className="rush-podium-winner-badge">
              <Crown className="w-4 h-4 text-[#111111] shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] font-black tracking-wider uppercase text-[#475569] leading-none">
                  {didWin ? 'VICTORY!' : 'CROWN WINNER'}
                </div>
                <div className="text-xs sm:text-sm font-black text-[#111111] truncate leading-tight">
                  {winner ? `${winner.name}${!winner.isHuman ? ' (BOT)' : ''}` : 'Finish'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPodiumUiHidden((h) => !h)}
              className="rush-podium-toggle-btn"
            >
              {podiumUiHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{podiumUiHidden ? 'Show Results' : 'View Podium'}</span>
            </button>
          </div>

          {/* Right-Docked (Landscape/Desktop) or Bottom-Docked (Portrait) Compact Leaderboard */}
          {!podiumUiHidden && (
            <div className="pix-card rush-podium-panel">
              <div className="shrink-0 px-3 sm:px-3.5 pt-2.5 pb-2 border-b-2 border-[#111111]/12 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-xl bg-[#ffd500] border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0">
                    <Trophy className="w-3.5 h-3.5 text-[#111111]" />
                  </div>
                  <h2 className="font-display text-sm sm:text-base font-black text-[#111111] truncate">
                    PODIUM RESULTS
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onToggleMic}
                  className={`pix-btn px-2.5 py-1 rounded-full text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                    effectiveMicOn ? 'bg-[#bae6fd] text-[#111111]' : 'bg-[#fee2e2] text-[#b91c1c]'
                  }`}
                >
                  {effectiveMicOn ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
                  <span>
                    {roomState?.localMutedByHost ? 'Host Muted' : effectiveMicOn ? 'Mic' : 'Muted'}
                  </span>
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto pix-scroll px-2.5 sm:px-3 py-2 flex flex-col gap-1">
                {postStandings.map((row) => (
                  <div
                    key={row.id}
                    className={`flex items-center justify-between gap-1.5 px-2.5 py-1 rounded-xl border-2 border-[#111111] ${
                      row.id === localPeerId ? 'bg-[#fff9d6]' : 'bg-[#f8fafc]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`text-[11px] font-black w-5 shrink-0 ${
                          row.rank === 1
                            ? 'text-[#d97706]'
                            : row.rank === 2
                              ? 'text-[#0284c7]'
                              : row.rank === 3
                                ? 'text-[#e11d48]'
                                : 'text-[#64748b]'
                        }`}
                      >
                        #{row.rank}
                      </span>
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-[#111111] shrink-0"
                        style={{ background: row.hex }}
                      />
                      <span className="text-[11px] font-extrabold text-[#111111] truncate">
                        {row.name}
                      </span>
                      {!row.isHuman && (
                        <span className="px-1 rounded bg-slate-200 text-[7.5px] font-black text-slate-600 shrink-0">
                          BOT
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] font-extrabold text-[#334155] shrink-0 tabular-nums">
                      {row.finished && row.finishTime !== null
                        ? `${row.finishTime.toFixed(1)}s`
                        : `${row.progressPct}%`}{' '}
                      · {row.shovesLanded}S
                    </div>
                  </div>
                ))}
              </div>

              <div className="shrink-0 px-2.5 sm:px-3 pb-3.5 pt-2 pr-3.5 sm:pr-4 border-t border-[#111111]/10">
                {isHost ? (
                  <div className="flex flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={() => onLaunchAnotherMatchAsHost?.()}
                      className="pix-btn w-full py-1.5 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-xs font-extrabold text-[#111111] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Play Again</span>
                    </button>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={onReturnToLobbyAsHost}
                        className="pix-btn py-1.5 rounded-full bg-white text-[11px] font-extrabold text-[#111111] cursor-pointer"
                      >
                        Race Lobby
                      </button>
                      <button
                        type="button"
                        onClick={onReturnToHangoutAsHost}
                        className="pix-btn py-1.5 rounded-full bg-[#eaf5ff] text-[11px] font-extrabold text-[#0662d1] cursor-pointer"
                      >
                        Hangout
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-center text-[11px] font-extrabold text-[#0662d1] py-0.5">
                    Waiting for host...
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
});
