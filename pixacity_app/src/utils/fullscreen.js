export function isDocumentFullscreen() {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement
  );
}

export function canUseFullscreen(isIPhone = false) {
  if (typeof document === 'undefined' || isIPhone) return false;
  const el = document.documentElement;
  return Boolean(
    el &&
      (typeof el.requestFullscreen === 'function' ||
        typeof el.webkitRequestFullscreen === 'function')
  );
}

export async function requestAppFullscreen() {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement;
  if (!el) return false;

  try {
    if (typeof el.requestFullscreen === 'function') {
      await el.requestFullscreen();
      return true;
    }
    if (typeof el.webkitRequestFullscreen === 'function') {
      el.webkitRequestFullscreen();
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export async function exitAppFullscreen() {
  if (typeof document === 'undefined') return false;
  try {
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      await document.exitFullscreen();
      return true;
    }
    if (document.webkitFullscreenElement && typeof document.webkitExitFullscreen === 'function') {
      document.webkitExitFullscreen();
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export async function lockLandscapeOrientation() {
  try {
    if (typeof screen !== 'undefined' && screen.orientation?.lock) {
      await screen.orientation.lock('landscape');
      return true;
    }
  } catch {
    // Orientation lock is optional (e.g. unsupported on desktop/iOS Safari)
  }
  return false;
}
