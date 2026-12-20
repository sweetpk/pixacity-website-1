/**
 * ============================================================================
 * FILE: src/config/sceneConfig.js
 * ROLE: Central Configuration & Theme Constants
 * ============================================================================
 * Edit this file to quickly customize:
 *   - Cel-shaded color palettes for the logo, sun, clouds, and outlines (COLORS)
 *   - 3D cloud shapes & sky placements (CLOUD_ARCHETYPES, CLOUD_DEFS)
 *   - Floating star sparkles & sunlit dust motes (SPARKLE_CONFIGS, MOTE_CONFIG)
 * ============================================================================
 */

// --- 1. Cel-Shaded Color Palette ---
export const COLORS = {
  inkOutline: 0x111111,

  logoOrange: {
    highlight: 0xff9a45,
    mid: 0xff6b14,
    shadow: 0xcf4100,
    rim: 0xffeb85
  },

  logoYellow: {
    highlight: 0xfff56e,
    mid: 0xffda00,
    shadow: 0xd49600,
    rim: 0xffffff
  },

  sun: {
    glow: 0xffe970,
    disc: 0xffe44d,
    haloRing: 0xffef8f,
    outline: 0x111111
  },

  clouds: {
    far: {
      highlight: 0xeaf5ff,
      shadow: 0xc2e3ff,
      outline: 0x1359ba,
      outlineWidth: 1.8
    },
    mid: {
      highlight: 0xffffff,
      shadow: 0xcbe8ff,
      outline: 0x0f4ea8,
      outlineWidth: 2.2
    },
    near: {
      highlight: 0xffffff,
      shadow: 0xd4edff,
      outline: 0x0c4291,
      outlineWidth: 2.5
    }
  },

  motes: {
    color: 0xffe97d
  }
};

// --- 3. Sculptural Cloud Puff Archetypes ---
// Each archetype defines overlapping sphere puffs { x, y, z, rx, ry, rz }
// that form organic, flat-bottomed Ghibli-style cumulus silhouettes.
export const CLOUD_ARCHETYPES = [
  // Archetype 0: Classic Wide Cumulus
  [
    { x: 0.0, y: 0.25, z: 0.0, rx: 1.05, ry: 0.78, rz: 0.85 },
    { x: -0.9, y: 0.05, z: 0.08, rx: 0.85, ry: 0.62, rz: 0.72 },
    { x: 0.95, y: 0.1, z: -0.05, rx: 0.88, ry: 0.64, rz: 0.74 },
    { x: -1.65, y: -0.18, z: 0.0, rx: 0.65, ry: 0.44, rz: 0.58 },
    { x: 1.75, y: -0.15, z: 0.05, rx: 0.68, ry: 0.45, rz: 0.58 },
    { x: -0.45, y: 0.48, z: 0.12, rx: 0.72, ry: 0.58, rz: 0.68 },
    { x: 0.48, y: 0.42, z: -0.08, rx: 0.68, ry: 0.56, rz: 0.66 },
    { x: 0.0, y: -0.22, z: 0.18, rx: 1.4, ry: 0.36, rz: 0.75 }
  ],
  // Archetype 1: Tall Asymmetric Billow
  [
    { x: -0.2, y: 0.42, z: 0.0, rx: 0.95, ry: 0.85, rz: 0.85 },
    { x: 0.65, y: 0.2, z: 0.1, rx: 0.82, ry: 0.68, rz: 0.75 },
    { x: -1.05, y: 0.02, z: -0.05, rx: 0.75, ry: 0.55, rz: 0.7 },
    { x: 1.38, y: -0.12, z: 0.0, rx: 0.62, ry: 0.44, rz: 0.55 },
    { x: -1.65, y: -0.22, z: 0.05, rx: 0.52, ry: 0.38, rz: 0.5 },
    { x: 0.25, y: 0.68, z: -0.06, rx: 0.62, ry: 0.55, rz: 0.6 },
    { x: 0.0, y: -0.24, z: 0.12, rx: 1.35, ry: 0.34, rz: 0.7 }
  ],
  // Archetype 2: Sleek Horizontal Drift Cloud
  [
    { x: 0.0, y: 0.12, z: 0.0, rx: 1.25, ry: 0.55, rz: 0.8 },
    { x: -1.1, y: -0.02, z: 0.05, rx: 0.9, ry: 0.44, rz: 0.7 },
    { x: 1.15, y: -0.02, z: -0.05, rx: 0.92, ry: 0.45, rz: 0.7 },
    { x: -1.9, y: -0.16, z: 0.0, rx: 0.58, ry: 0.32, rz: 0.5 },
    { x: 1.95, y: -0.14, z: 0.02, rx: 0.62, ry: 0.34, rz: 0.52 },
    { x: 0.35, y: 0.32, z: 0.08, rx: 0.75, ry: 0.44, rz: 0.65 },
    { x: -0.45, y: 0.28, z: -0.06, rx: 0.7, ry: 0.42, rz: 0.62 }
  ],
  // Archetype 3: Soft Puff Trio
  [
    { x: 0.0, y: 0.22, z: 0.0, rx: 0.85, ry: 0.68, rz: 0.78 },
    { x: -0.78, y: -0.04, z: 0.06, rx: 0.66, ry: 0.48, rz: 0.62 },
    { x: 0.82, y: -0.02, z: -0.04, rx: 0.68, ry: 0.5, rz: 0.64 },
    { x: -0.28, y: 0.36, z: -0.08, rx: 0.56, ry: 0.46, rz: 0.56 },
    { x: 0.0, y: -0.2, z: 0.1, rx: 1.05, ry: 0.32, rz: 0.62 }
  ]
];

// --- 4. Cloud Placements Across 3 Depth Layers ---
// `nx` is normalized horizontal position (-1.0 to +1.0 of frustum half-width at depth `z`).
export const CLOUD_DEFS = [
  // Far horizon atmospheric clouds (kept clear of the upper-right sun disc)
  { nx: -0.76, y: 3.1, z: -18, scale: 1.42, speed: 0.14, arch: 2, layer: 'far', phase: 0.2 },
  { nx: 0.34, y: 1.15, z: -17, scale: 1.28, speed: 0.12, arch: 0, layer: 'far', phase: 2.8 },

  // Midground sculptural clouds (balanced frame flanking the 3D emblem)
  { nx: -0.5, y: 1.45, z: -11, scale: 1.12, speed: 0.19, arch: 1, layer: 'mid', phase: 2.1 },
  { nx: 0.84, y: 0.65, z: -8.5, scale: 1.24, speed: 0.22, arch: 1, layer: 'mid', phase: 1.2 },
  { nx: -0.82, y: -0.75, z: -9, scale: 1.22, speed: 0.21, arch: 2, layer: 'mid', phase: 4.5 },

  // Subtle foreground accent cloud
  { nx: 0.72, y: -2.05, z: -4, scale: 1.15, speed: 0.27, arch: 3, layer: 'near', phase: 5.2 }
];

// --- 5. Floating Star Sparkles & Dust Motes ---
export const SPARKLE_CONFIGS = [
  { maxX: -2.9, nx: -0.44, y: 1.65, z: -0.6, scale: 0.88, phase: 0.0 },
  { maxX: 2.95, nx: 0.45, y: 1.15, z: -1.1, scale: 0.74, phase: 2.1 },
  { maxX: 2.35, nx: 0.38, y: -0.95, z: -0.5, scale: 0.6, phase: 4.0 },
  { maxX: -2.25, nx: -0.35, y: -1.15, z: -0.9, scale: 0.56, phase: 1.3 }
];

export const MOTE_CONFIG = {
  count: 26,
  size: 0.075,
  opacity: 0.65,
  spreadX: 18,
  spreadY: 9,
  minZ: -6,
  rangeZ: 7
};
