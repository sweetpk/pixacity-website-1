/**
 * Avatar Registry & Customization Palette Configuration
 *
 * Modular structure so new character models, clothing items, and color
 * categories can be added in future phases without rebuilding AvatarFactory.
 */

export const AVATAR_MODELS = [
  {
    id: 'boy',
    label: 'Boy',
    path: './models/boy.glb',
    accent: '#f28c52',
  },
  {
    id: 'girl',
    label: 'Girl',
    path: './models/girl.glb',
    accent: '#48c9d4',
  },
];

export const CUSTOMIZATION_SLOTS = [
  {
    key: 'hair',
    label: 'Hair',
    materialNames: ['Mat_Hair'],
    swatches: [
      { name: 'Chestnut', hex: '#60382b' },
      { name: 'Espresso', hex: '#261814' },
      { name: 'Golden Blonde', hex: '#d4a259' },
      { name: 'Auburn', hex: '#9e3f28' },
      { name: 'Ash Silver', hex: '#b6bec9' },
      { name: 'Midnight', hex: '#181a24' },
      { name: 'Rose Pink', hex: '#d66c85' },
      { name: 'Cobalt', hex: '#3a68c4' },
    ],
  },
  {
    key: 'overshirt',
    label: 'Overshirt',
    materialNames: ['Mat_RedShirt'],
    swatches: [
      { name: 'Crimson', hex: '#ac3230' },
      { name: 'Terracotta', hex: '#d96b43' },
      { name: 'Teal', hex: '#2a7f86' },
      { name: 'Indigo', hex: '#3b4fa8' },
      { name: 'Forest', hex: '#2f7048' },
      { name: 'Mustard', hex: '#d49a2a' },
      { name: 'Charcoal', hex: '#353842' },
      { name: 'Lavender', hex: '#8463b8' },
    ],
  },
  {
    key: 'undershirt',
    label: 'Undershirt',
    materialNames: ['Mat_WhiteShirt'],
    swatches: [
      { name: 'Warm Cream', hex: '#e6d4d2' },
      { name: 'Pure White', hex: '#f5f5f5' },
      { name: 'Slate', hex: '#4b515d' },
      { name: 'Sky Blue', hex: '#8cc3e8' },
      { name: 'Peach', hex: '#f0b199' },
      { name: 'Mint', hex: '#9bd4b8' },
      { name: 'Obsidian', hex: '#242428' },
      { name: 'Butter', hex: '#f2dc88' },
    ],
  },
  {
    key: 'pants',
    label: 'Pants',
    materialNames: ['Mat_Pants'],
    cuffMaterialNames: ['Mat_PantCuffs'],
    swatches: [
      { name: 'Taupe', hex: '#544244' },
      { name: 'Denim', hex: '#34527a' },
      { name: 'Charcoal', hex: '#2d3038' },
      { name: 'Khaki', hex: '#a8906c' },
      { name: 'Olive', hex: '#4a5c41' },
      { name: 'Burgundy', hex: '#662c38' },
      { name: 'Navy', hex: '#23304d' },
      { name: 'Stone', hex: '#8c857e' },
    ],
  },
  {
    key: 'shoes',
    label: 'Shoes',
    materialNames: ['Mat_Shoes'],
    swatches: [
      { name: 'Off-White', hex: '#e8d7d5' },
      { name: 'Core Black', hex: '#222328' },
      { name: 'Ruby Red', hex: '#c43c38' },
      { name: 'Navy', hex: '#2c4470' },
      { name: 'Tan Suede', hex: '#ba8a5c' },
      { name: 'Pine', hex: '#2d6346' },
      { name: 'Mustard', hex: '#d69e2e' },
      { name: 'Coral', hex: '#e06d5a' },
    ],
  },
];

export const DEFAULT_AVATAR_CONFIG = {
  modelId: 'boy',
  colors: {
    hair: '#60382b',
    overshirt: '#ac3230',
    undershirt: '#e6d4d2',
    pants: '#544244',
    shoes: '#e8d7d5',
  },
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function sanitizeHexColor(value, fallback) {
  if (typeof value === 'string' && HEX_COLOR_RE.test(value.trim())) {
    return value.trim().toLowerCase();
  }
  return fallback;
}

export function sanitizeAvatarConfig(raw) {
  const validModel = AVATAR_MODELS.some((m) => m.id === raw?.modelId)
    ? raw.modelId
    : DEFAULT_AVATAR_CONFIG.modelId;

  const colors = {};
  for (const slot of CUSTOMIZATION_SLOTS) {
    colors[slot.key] = sanitizeHexColor(
      raw?.colors?.[slot.key],
      DEFAULT_AVATAR_CONFIG.colors[slot.key]
    );
  }

  return { modelId: validModel, colors };
}

export function getAvatarModelConfig(modelId) {
  return AVATAR_MODELS.find((m) => m.id === modelId) || AVATAR_MODELS[0];
}
