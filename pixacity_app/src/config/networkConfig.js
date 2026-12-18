export const MAX_ROOM_PARTICIPANTS = 15;
export const TRANSFORM_SEND_HZ = 20;
export const TRANSFORM_HEARTBEAT_MS = 1000;

export const PROXIMITY_VOICE_CONFIG = {
  refDistance: 2.2,
  maxDistance: 13.5,
  smoothingSeconds: 0.08,
};

function isPrivateOrLocalHost(hostname) {
  if (!hostname) return true;
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1') {
    return true;
  }
  if (host.endsWith('.local')) return true;
  if (/^192\.168\./.test(host) || /^10\./.test(host)) return true;
  const match172 = host.match(/^172\.(\d{1,3})\./);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function isServerlessSignalingMode() {
  if (typeof window !== 'undefined') {
    const param = new URLSearchParams(window.location.search).get('signaling');
    if (param === 'ws') return false;
    if (param === 'peerjs') return true;
  }

  if (import.meta.env?.VITE_SIGNALING_URL) return false;
  if (typeof window === 'undefined') return false;

  return !isPrivateOrLocalHost(window.location.hostname);
}

export function getSignalingUrl() {
  const configured = import.meta.env?.VITE_SIGNALING_URL;
  if (configured) return configured;

  if (typeof window === 'undefined') {
    return 'ws://localhost:3001/ws';
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function getIceServers() {
  const envIce = import.meta.env?.VITE_ICE_SERVERS;
  if (envIce) {
    try {
      const parsed = JSON.parse(envIce);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch {
      // Fallback to default STUN servers
    }
  }

  return [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];
}

export function buildInviteLink(roomId) {
  if (typeof window === 'undefined') return `?room=${roomId}`;
  const currentParams = new URLSearchParams(window.location.search);
  const signalingParam = currentParams.get('signaling');

  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('room', roomId);
  if (signalingParam === 'peerjs' || signalingParam === 'ws') {
    url.searchParams.set('signaling', signalingParam);
  }
  return url.toString();
}

export function extractRoomCode(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  try {
    if (raw.includes('://') || raw.includes('?room=')) {
      const parsed = new URL(raw.startsWith('http') ? raw : `https://pixacity.local/${raw.replace(/^\/+/, '')}`);
      const code = parsed.searchParams.get('room');
      if (code) return code.trim().toUpperCase();
    }
  } catch {
    // Fall through to plain code cleanup
  }
  return raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16);
}
