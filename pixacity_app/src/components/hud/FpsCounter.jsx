// TEMPORARY: FPS counter for cross-device performance testing — remove later.
import React, { useEffect, useRef } from 'react';

export function FpsCounter() {
  const textRef = useRef(null);
  const dotRef = useRef(null);

  useEffect(() => {
    let rafId = 0;
    let frames = 0;
    let lastTime = performance.now();

    const tick = (now) => {
      frames += 1;
      const elapsed = now - lastTime;
      if (elapsed >= 500) {
        const fps = Math.round((frames * 1000) / elapsed);
        if (textRef.current) {
          textRef.current.textContent = `${fps} FPS`;
        }
        if (dotRef.current) {
          dotRef.current.style.backgroundColor =
            fps >= 50 ? '#22c55e' : fps >= 30 ? '#facc15' : '#ef4444';
        }
        frames = 0;
        lastTime = now;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div
      aria-hidden="true"
      style={{
        top: 'calc(max(12px, env(safe-area-inset-top, 0px)) + 52px)',
        left: 'max(12px, env(safe-area-inset-left, 0px))',
      }}
      className="fixed z-30 pointer-events-none select-none bg-black/70 text-white border border-white/15 rounded-full px-2.5 py-0.5 text-[11px] font-mono font-bold tabular-nums flex items-center gap-1.5"
    >
      <span ref={dotRef} className="w-2 h-2 rounded-full bg-[#94a3b8] shrink-0" />
      <span ref={textRef}>-- FPS</span>
    </div>
  );
}
