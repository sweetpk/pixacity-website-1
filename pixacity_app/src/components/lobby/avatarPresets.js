import {
  CUSTOMIZATION_SLOTS,
  DEFAULT_AVATAR_CONFIG,
  sanitizeAvatarConfig,
} from '../../config/avatars.js';

const STORAGE_KEY = 'pixacity_player_profile_v1';

export const OUTFIT_PRESETS = [
  {
    id: 'preset-1',
    colors: {
      hair: '#60382b',
      overshirt: '#d96b43',
      undershirt: '#e6d4d2',
      pants: '#34527a',
      shoes: '#e8d7d5',
    },
  },
  {
    id: 'preset-2',
    colors: {
      hair: '#181a24',
      overshirt: '#3b4fa8',
      undershirt: '#8cc3e8',
      pants: '#23304d',
      shoes: '#e8d7d5',
    },
  },
  {
    id: 'preset-3',
    colors: {
      hair: '#d4a259',
      overshirt: '#2a7f86',
      undershirt: '#9bd4b8',
      pants: '#2d3038',
      shoes: '#d69e2e',
    },
  },
  {
    id: 'preset-4',
    colors: {
      hair: '#d66c85',
      overshirt: '#8463b8',
      undershirt: '#f5f5f5',
      pants: '#34527a',
      shoes: '#e06d5a',
    },
  },
  {
    id: 'preset-5',
    colors: {
      hair: '#9e3f28',
      overshirt: '#2f7048',
      undershirt: '#f2dc88',
      pants: '#a8906c',
      shoes: '#ba8a5c',
    },
  },
  {
    id: 'preset-6',
    colors: {
      hair: '#b6bec9',
      overshirt: '#353842',
      undershirt: '#242428',
      pants: '#2d3038',
      shoes: '#c43c38',
    },
  },
];

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export function generateRandomAvatarColors() {
  const next = {};
  for (const slot of CUSTOMIZATION_SLOTS) {
    next[slot.key] = pickRandom(slot.swatches).hex;
  }

  // Ensure overshirt and undershirt keep clear visual contrast
  const undershirtSlot = CUSTOMIZATION_SLOTS.find((s) => s.key === 'undershirt');
  if (
    undershirtSlot &&
    next.undershirt &&
    next.overshirt &&
    next.undershirt.toLowerCase() === next.overshirt.toLowerCase()
  ) {
    const alternatives = undershirtSlot.swatches.filter(
      (sw) => sw.hex.toLowerCase() !== next.overshirt.toLowerCase()
    );
    if (alternatives.length > 0) {
      next.undershirt = pickRandom(alternatives).hex;
    }
  }

  return next;
}

export function loadSavedProfile() {
  const fallback = {
    name: '',
    avatar: {
      modelId: DEFAULT_AVATAR_CONFIG.modelId,
      colors: { ...DEFAULT_AVATAR_CONFIG.colors },
    },
  };

  if (typeof window === 'undefined' || !window.localStorage) return fallback;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const name = typeof parsed?.name === 'string' ? parsed.name.slice(0, 24) : '';
    const avatar = sanitizeAvatarConfig(parsed?.avatar);
    return { name, avatar };
  } catch {
    return fallback;
  }
}

export function savePlayerProfile({ name, avatar }) {
  if (typeof window === 'undefined' || !window.localStorage) return;

  try {
    const safeName = typeof name === 'string' ? name.trim().slice(0, 24) : '';
    const safeAvatar = sanitizeAvatarConfig(avatar);
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ name: safeName, avatar: safeAvatar })
    );
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}
