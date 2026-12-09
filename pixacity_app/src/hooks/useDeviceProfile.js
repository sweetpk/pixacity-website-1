import { useEffect, useState } from 'react';
import { canUseFullscreen, isDocumentFullscreen } from '../utils/fullscreen.js';

function readProfile() {
  if (typeof window === 'undefined') {
    return {
      isTouchDevice: false,
      isMobileLayout: false,
      isCompactLandscape: false,
      isMobileDevice: false,
      isLandscape: true,
      isIPhone: false,
      isIPad: false,
      isIOS: false,
      isAndroid: false,
      deviceType: 'desktop',
      deviceLabel: 'Desktop',
      isFullscreen: false,
      supportsFullscreen: true,
      width: 1280,
      height: 720,
    };
  }

  const ua = navigator.userAgent || '';
  const width = window.innerWidth;
  const height = window.innerHeight;
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const hasTouch = coarse || (navigator.maxTouchPoints ?? 0) > 0;

  const isIPhone = /iPhone|iPod/i.test(ua);
  const isIPad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1);
  const isIOS = isIPhone || isIPad;
  const isAndroid = /Android/i.test(ua);
  const compactLandscape = width > height && height <= 560;

  const isMobileDevice =
    isAndroid ||
    isIPhone ||
    isIPad ||
    (hasTouch && Math.min(width, height) < 900) ||
    width < 768;

  const isMobileLayout = hasTouch || isMobileDevice || compactLandscape;

  let deviceType = 'desktop';
  let deviceLabel = 'Desktop';
  if (isIPad || (isAndroid && !/Mobile/i.test(ua) && Math.min(width, height) >= 600)) {
    deviceType = 'tablet';
    deviceLabel = isIPad ? 'iPad' : 'Android Tablet';
  } else if (isMobileDevice) {
    deviceType = 'mobile';
    deviceLabel = isIPhone ? 'iPhone' : isAndroid ? 'Android' : 'Mobile';
  }

  return {
    isTouchDevice: hasTouch,
    isMobileLayout,
    isCompactLandscape: compactLandscape,
    isMobileDevice,
    isLandscape: width > height,
    isIPhone,
    isIPad,
    isIOS,
    isAndroid,
    deviceType,
    deviceLabel,
    isFullscreen: isDocumentFullscreen(),
    supportsFullscreen: canUseFullscreen(isIPhone),
    width,
    height,
  };
}

export function useDeviceProfile() {
  const [profile, setProfile] = useState(readProfile);

  useEffect(() => {
    const update = () => setProfile(readProfile());
    const mql = window.matchMedia?.('(pointer: coarse)');
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    document.addEventListener('fullscreenchange', update);
    document.addEventListener('webkitfullscreenchange', update);
    mql?.addEventListener?.('change', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      document.removeEventListener('fullscreenchange', update);
      document.removeEventListener('webkitfullscreenchange', update);
      mql?.removeEventListener?.('change', update);
    };
  }, []);

  return profile;
}
