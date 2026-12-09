import React, { useRef, useState } from 'react';
import {
  Armchair,
  ArrowUp,
  Eye,
  LogOut,
  Monitor,
} from 'lucide-react';

export function MobileControls({
  isLandscape,
  nearestSeat,
  seatedSeat,
  presentationFreeLook,
  onJoystickChange,
  onCameraDrag,
  onJump,
  onSit,
  onStand,
  onToggleFreeLook,
}) {
  const joyOuterRef = useRef(null);
  const joyPointerId = useRef(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [isSprinting, setIsSprinting] = useState(false);

  const camPointerId = useRef(null);
  const camLast = useRef({ x: 0, y: 0 });

  const joySize = isLandscape ? 102 : 114;
  const maxRadius = joySize * 0.38;

  const updateJoystickFromClient = (clientX, clientY) => {
    const el = joyOuterRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);

    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }

    const normX = dx / maxRadius;
    const normY = -dy / maxRadius;
    setKnobOffset({ x: dx, y: dy });
    setIsSprinting(Math.hypot(normX, normY) > 0.86);
    onJoystickChange(normX, normY);
  };

  const resetJoystick = () => {
    joyPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    setIsSprinting(false);
    onJoystickChange(0, 0);
  };

  return (
    <>
      {/* Full-viewport touch-drag camera rotation zone */}
      <div
        className="fixed inset-0 z-10 touch-none-strict"
        onPointerDown={(e) => {
          if (camPointerId.current !== null) return;
          camPointerId.current = e.pointerId;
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
      />

      {/* Bottom-Left: Ergonomic Virtual Thumbstick */}
      {!seatedSeat && (
        <div
          ref={joyOuterRef}
          style={{ width: joySize, height: joySize }}
          className="fixed bottom-5 left-5 z-20 rounded-full bg-white/70 backdrop-blur-sm border-2 border-[#111111] shadow-[3px_3px_0_#111111] flex items-center justify-center touch-none-strict"
          onPointerDown={(e) => {
            e.stopPropagation();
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
        >
          <div
            className={`w-11 h-11 rounded-full border-2 border-[#111111] shadow-[2px_2px_0_#111111] transition-colors ${
              isSprinting ? 'bg-[#ffd500]' : 'bg-white'
            }`}
            style={{
              transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
            }}
          />
        </div>
      )}

      {/* Bottom-Right: Dedicated Jump & Contextual Seat Actions (Screen sharing is desktop-only) */}
      <div className="fixed bottom-5 right-5 z-20 flex flex-col items-end gap-2.5 pointer-events-auto">
        {seatedSeat ? (
          <>
            {seatedSeat.isPresentationSeat && (
              <button
                type="button"
                onClick={onToggleFreeLook}
                className="pix-btn h-11 px-4 rounded-full bg-white text-[#111111] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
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
              onClick={onStand}
              className="pix-btn h-12 px-5 rounded-full bg-[#ffd500] text-[#111111] text-xs font-extrabold flex items-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Stand Up</span>
            </button>
          </>
        ) : (
          <>
            {nearestSeat && (
              <button
                type="button"
                onClick={onSit}
                className="pix-btn h-11 px-4 rounded-full bg-[#ffd500] text-[#111111] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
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
              className="pix-btn w-16 h-16 rounded-full bg-white/95 active:scale-95 text-[#111111] flex flex-col items-center justify-center touch-none-strict cursor-pointer"
            >
              <ArrowUp className="w-5 h-5" />
              <span className="text-[10px] font-extrabold uppercase tracking-wider">Jump</span>
            </button>
          </>
        )}
      </div>
    </>
  );
}
