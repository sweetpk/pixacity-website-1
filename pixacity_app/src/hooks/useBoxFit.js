import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Measures an outer flex container via ResizeObserver + visualViewport and
 * returns the largest integer { width, height } that preserves `aspect`
 * without ever overflowing or clipping on any phone, iPad, or desktop screen.
 */
export function useBoxFit(aspect = 1, maxWidth = Infinity, maxHeight = Infinity) {
  const containerRef = useRef(null);
  const [size, setSize] = useState(() => {
    const w = Math.min(260, maxWidth);
    return {
      width: Math.max(120, Math.floor(w)),
      height: Math.max(90, Math.floor(w / aspect)),
    };
  });

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const compute = () => {
      const rect = el.getBoundingClientRect();
      const availW = Math.max(0, rect.width - 2);
      const availH = Math.max(0, rect.height - 2);
      if (availW <= 0 || availH <= 0) return;

      const wMax = Math.min(availW, maxWidth);
      const hMax = Math.min(availH, maxHeight);

      let w;
      let h;
      if (wMax / aspect <= hMax) {
        w = wMax;
        h = wMax / aspect;
      } else {
        h = hMax;
        w = hMax * aspect;
      }

      const nextW = Math.max(120, Math.floor(w));
      const nextH = Math.max(90, Math.floor(h));
      setSize((prev) =>
        prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }
      );
    };

    compute();

    let ro;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(compute);
      ro.observe(el);
    }

    window.addEventListener('resize', compute);
    window.visualViewport?.addEventListener('resize', compute);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', compute);
      window.visualViewport?.removeEventListener('resize', compute);
    };
  }, [aspect, maxWidth, maxHeight]);

  return { containerRef, size };
}
