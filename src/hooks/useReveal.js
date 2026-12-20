/**
 * ============================================================================
 * FILE: src/hooks/useReveal.js
 * ROLE: Lightweight Scroll-Reveal Hook via IntersectionObserver + Scroll Fallback
 * ============================================================================
 */

import { useEffect, useRef, useState } from 'react';

export function useReveal() {
  const ref = useRef(null);
  const [isVisible, setIsVisible] = useState(() => {
    if (typeof window === 'undefined') return true;
    return (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      typeof IntersectionObserver === 'undefined'
    );
  });

  useEffect(() => {
    const el = ref.current;
    if (isVisible || !el) return undefined;

    const checkVisible = () => {
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.98) {
        setIsVisible(true);
        return true;
      }
      return false;
    };

    if (checkVisible()) return undefined;

    let rafId = null;
    const onScrollOrHash = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        if (checkVisible()) {
          cleanup();
        }
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting || checkVisible()) {
          setIsVisible(true);
          cleanup();
        }
      },
      { threshold: 0.02 }
    );

    const cleanup = () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScrollOrHash);
      window.removeEventListener('hashchange', onScrollOrHash);
      window.removeEventListener('resize', onScrollOrHash);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    observer.observe(el);
    window.addEventListener('scroll', onScrollOrHash, { passive: true });
    window.addEventListener('hashchange', onScrollOrHash);
    window.addEventListener('resize', onScrollOrHash, { passive: true });

    return cleanup;
  }, [isVisible]);

  return [ref, isVisible];
}
