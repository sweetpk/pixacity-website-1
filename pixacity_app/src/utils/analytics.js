/**
 * ============================================================================
 * FILE: pixacity_app/src/utils/analytics.js
 * ROLE: Lightweight Umami Analytics Event Helper
 * ============================================================================
 * No-ops safely in development, when blocked by ad blockers, or before the
 * Umami script finishes loading. Never send private room codes or user names.
 * ============================================================================
 */

export function trackEvent(name, data) {
  if (!import.meta.env.PROD || typeof window === 'undefined') return;
  try {
    if (typeof window.umami?.track === 'function') {
      if (data && Object.keys(data).length > 0) {
        window.umami.track(name, data);
      } else {
        window.umami.track(name);
      }
    }
  } catch {
    // Never let analytics errors interrupt gameplay or room sessions.
  }
}
