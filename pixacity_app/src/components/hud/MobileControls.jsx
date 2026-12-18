import React, { useEffect, useRef } from 'react';
import {
  Armchair,
  ArrowUp,
  Eye,
  Gamepad2,
  Lock,
  LogOut,
  Monitor,
} from 'lucide-react';

export const MobileControls = React.memo(function MobileControls({
  isLandscape,
  nearestSeat,
  nearestGame,
  gameTables,
  participants,
  nearPortal,
  isHost,
  seatedSeat,
  presentationFreeLook,
  onJoystickChange,
  onCameraDrag,
  onJump,
  onSit,
  onStand,
  onOpenGame,
  onOpenPortal,
  onToggleFreeLook,
}) {
  const joyOuterRef = useRef(null);
  const knobRef = useRef(null);
  const joyPointerId = useRef(null);
  const joyCenterRef = useRef({ cx: 0, cy: 0 });
  const sprintingRef = useRef(false);

  const camPointerId = useRef(null);
  const camLast = useRef({ x: 0, y: 0 });

  const joySize = isLandscape ? 124 : 132;
  const maxRadius = 50;
  const deadzone = 0.08;

  const onJoystickChangeRef = useRef(onJoystickChange);
  onJoystickChangeRef.current = onJoystickChange;

  const setSprintDomState = (active) => {
    const outer = joyOuterRef.current;
    const knob = knobRef.current;
    if (outer) {
      outer.classList.toggle('bg-[#fff9d6]/90', active);
      outer.classList.toggle('ring-4', active);
      outer.classList.toggle('ring-[#ffd500]/75', active);
      outer.classList.toggle('bg-white/82', !active);
    }
    if (knob) {
      knob.classList.toggle('bg-[#ffd500]', active);
      knob.classList.toggle('bg-white', !active);
    }
  };

  useEffect(() => {
    const clearInputs = () => {
      joyPointerId.current = null;
      camPointerId.current = null;
      if (knobRef.current) {
        knobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
      }
      if (sprintingRef.current) {
        sprintingRef.current = false;
        setSprintDomState(false);
      }
      onJoystickChangeRef.current?.(0, 0, false);
    };
    const onVisChange = () => {
      if (document.hidden) clearInputs();
    };
    window.addEventListener('blur', clearInputs);
    window.addEventListener('orientationchange', clearInputs);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('blur', clearInputs);
      window.removeEventListener('orientationchange', clearInputs);
      document.removeEventListener('visibilitychange', onVisChange);
      onJoystickChangeRef.current?.(0, 0, false);
    };
  }, []);

  const updateJoystickFromClient = (clientX, clientY) => {
    const { cx, cy } = joyCenterRef.current;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);

    if (dist > maxRadius && dist > 0.001) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }

    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    }

    const rawMag = Math.min(1, dist / maxRadius);
    let normX = 0;
    let normY = 0;
    let nextSprint = false;

    if (rawMag > deadzone && dist > 0.001) {
      const scaled = (rawMag - deadzone) / (1 - deadzone);
      normX = (dx / dist) * scaled;
      normY = (-dy / dist) * scaled;
      nextSprint = sprintingRef.current ? rawMag >= 0.58 : rawMag >= 0.74;
    }

    if (nextSprint !== sprintingRef.current) {
      sprintingRef.current = nextSprint;
      setSprintDomState(nextSprint);
    }

    onJoystickChange(normX, normY, nextSprint);
  };

  const resetJoystick = () => {
    joyPointerId.current = null;
    if (knobRef.current) {
      knobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
    if (sprintingRef.current) {
      sprintingRef.current = false;
      setSprintDomState(false);
    }
    onJoystickChange(0, 0, false);
  };

  return (
    <>
      {/* Full-viewport touch-drag camera rotation zone */}
      <div
        className="fixed inset-0 z-10 touch-none-strict"
        onPointerDown={(e) => {
          if (camPointerId.current !== null) return;
          camPointerId.current = e.pointerId;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          camLast.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (e.pointerId !== camPointerId.current) return;
          const dx = e.clientX - camLast.current.x;
          const dy = e.clientY - camLast.current.y;
          camLast.current = { x: e.clientX, y: e.clientY };
          onCameraDrag(dx * 1.35, dy * 1.35);
        }}
        onPointerUp={(e) => {
          if (e.pointerId === camPointerId.current) camPointerId.current = null;
        }}
        onPointerCancel={(e) => {
          if (e.pointerId === camPointerId.current) camPointerId.current = null;
        }}
        onLostPointerCapture={(e) => {
          if (e.pointerId === camPointerId.current) camPointerId.current = null;
        }}
      />

      {/* Bottom-Left: Forgiving Touch Capture Zone + Ergonomic Inset Thumbstick */}
      {!seatedSeat && (
        <div
          aria-label="Movement Joystick Area"
          style={{
            left: 'max(10px, env(safe-area-inset-left, 0px))',
            bottom: 'max(6px, env(safe-area-inset-bottom, 0px))',
            width: 176,
            height: 158,
            paddingLeft: 18,
            paddingBottom: 14,
          }}
          className="fixed z-20 flex items-end justify-start touch-none-strict"
          onPointerDown={(e) => {
            e.stopPropagation();
            const outer = joyOuterRef.current;
            if (!outer) return;
            const rect = outer.getBoundingClientRect();
            joyCenterRef.current = {
              cx: rect.left + rect.width / 2,
              cy: rect.top + rect.height / 2,
            };
            joyPointerId.current = e.pointerId;
            e.currentTarget.setPointerCapture?.(e.pointerId);
            updateJoystickFromClient(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (e.pointerId !== joyPointerId.current) return;
            e.stopPropagation();
            updateJoystickFromClient(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (e.pointerId !== joyPointerId.current) return;
            e.stopPropagation();
            resetJoystick();
          }}
          onPointerCancel={(e) => {
            if (e.pointerId === joyPointerId.current) {
              resetJoystick();
            }
          }}
          onLostPointerCapture={(e) => {
            if (e.pointerId === joyPointerId.current) {
              resetJoystick();
            }
          }}
        >
          <div
            ref={joyOuterRef}
            style={{ width: joySize, height: joySize }}
            className="relative rounded-full border-[2.5px] border-[#111111] shadow-[4px_4px_0_#111111] flex items-center justify-center transition-colors bg-white/82"
          >
            {/* Subtle directional rim ticks */}
            <span className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#111111]/35" />
            <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#111111]/35" />
            <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-[#111111]/35" />
            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-[#111111]/35" />

            {/* Tactile Center Knob */}
            <div
              ref={knobRef}
              style={{ willChange: 'transform', transform: 'translate3d(0px, 0px, 0)' }}
              className="w-[58px] h-[58px] rounded-full border-[2.5px] border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center transition-colors bg-white"
            >
              <span className="w-4 h-4 rounded-full border-2 border-[#111111]/35 bg-[#eaf5ff]" />
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Right: Mirrored Inset Jump & Contextual Seat Actions */}
      <div
        style={{
          right: 'max(28px, calc(env(safe-area-inset-right, 0px) + 20px))',
          bottom: 'max(14px, calc(env(safe-area-inset-bottom, 0px) + 10px))',
        }}
        className="fixed z-20 flex flex-col items-end gap-2 pointer-events-auto"
      >
        {seatedSeat ? (
          <>
            {seatedSeat.isPresentationSeat && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggleFreeLook();
                }}
                className="pix-btn h-11 px-4 rounded-full bg-white text-[#111111] text-xs font-extrabold flex items-center gap-1.5 touch-none-strict cursor-pointer"
              >
                {presentationFreeLook ? (
                  <>
                    <Monitor className="w-4 h-4 text-[#0662d1]" />
                    <span>Focus Screen</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-4 h-4 text-[#0662d1]" />
                    <span>Free Look</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onStand();
              }}
              className="pix-btn h-12 px-5 rounded-full bg-[#ffd500] text-[#111111] text-xs font-extrabold flex items-center gap-2 touch-none-strict cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Stand Up</span>
            </button>
          </>
        ) : (
          <>
            {nearPortal && isHost && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onOpenPortal?.();
                }}
                className="pix-btn h-11 px-4 rounded-full bg-[#ffd500] text-[#111111] text-xs font-extrabold flex items-center gap-1.5 touch-none-strict cursor-pointer"
              >
                <Gamepad2 className="w-4 h-4 text-[#ff6b1a]" />
                <span>Initiate Game Session</span>
              </button>
            )}

            {nearestGame && (() => {
              const table = gameTables?.[nearestGame.id] || { players: [], status: 'lobby' };
              const players = table.players || [];
              const isPlaying = nearestGame.mode === 'multiplayer' && table.status === 'playing';
              const isFull = players.length >= nearestGame.maxPlayers;
              const isWatchOnly = isPlaying || (isFull && nearestGame.allowSpectate);
              const isInUse = isFull && !nearestGame.allowSpectate;
              const getName = (pid) =>
                participants?.find((p) => p.peerId === pid)?.name || 'Player';
              let actionLabel = `Play ${nearestGame.label}`;
              if (nearestGame.mode === 'multiplayer') {
                if (isPlaying || isFull) actionLabel = `Watch ${nearestGame.label}`;
                else if (players.length > 0) {
                  actionLabel = `Join ${nearestGame.label} (${players.length}/${nearestGame.maxPlayers})`;
                }
              } else if (isInUse) {
                actionLabel = `In Use · ${getName(players[0])}`;
              }

              return (
                <button
                  type="button"
                  disabled={isInUse}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!isInUse) onOpenGame?.(nearestGame);
                  }}
                  className={`pix-btn h-11 px-4 rounded-full text-xs font-extrabold flex items-center gap-1.5 touch-none-strict cursor-pointer disabled:opacity-80 ${
                    isInUse
                      ? 'bg-[#fee2e2] text-[#b91c1c]'
                      : isWatchOnly
                        ? 'bg-white text-[#111111]'
                        : 'bg-[#ffd500] text-[#111111]'
                  }`}
                >
                  {isInUse ? (
                    <Lock className="w-4 h-4" />
                  ) : isWatchOnly ? (
                    <Eye className="w-4 h-4 text-[#0662d1]" />
                  ) : (
                    <Gamepad2 className="w-4 h-4" />
                  )}
                  <span>{actionLabel}</span>
                </button>
              );
            })()}

            {nearestSeat && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSit();
                }}
                className="pix-btn h-11 px-5 rounded-full bg-[#ffd500] text-[#111111] text-xs font-extrabold flex items-center gap-1.5 touch-none-strict cursor-pointer"
              >
                <Armchair className="w-4 h-4" />
                <span>Sit</span>
              </button>
            )}

            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onJump();
              }}
              aria-label="Jump"
              className="pix-btn w-[72px] h-[72px] rounded-full bg-white/95 active:scale-95 text-[#111111] flex flex-col items-center justify-center touch-none-strict cursor-pointer"
            >
              <ArrowUp className="w-5 h-5" />
              <span className="text-[11px] font-extrabold uppercase tracking-wider">Jump</span>
            </button>
          </>
        )}
      </div>
    </>
  );
});
