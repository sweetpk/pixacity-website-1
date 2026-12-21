import { DEFAULT_AVATAR_CONFIG } from '../../config/avatars.js';

/**
 * Obstacle Rush Configuration — Balanced chaotic pacing, fixed-timestep physics,
 * exact 165m Sky Stadium geometry, expanded dynamic hazards, and AI bot presets.
 *
 * Coordinate system: Three.js Y-up (X = Blender X, Y = Blender Z, Z = -Blender Y).
 */

export const OBSTACLE_PHYSICS = {
  FIXED_DT: 1 / 120,
  MAX_SUBSTEPS: 6,

  PLAYER_RADIUS: 0.32,
  PLAYER_HEIGHT: 1.62,

  // Deliberate chaotic party-race pacing so players can battle & shove rivals
  WALK_SPEED: 3.8,
  SPRINT_SPEED: 5.3,
  GROUND_ACCEL: 36.0,
  GROUND_DECEL: 30.0,
  AIR_ACCEL: 20.0,
  AIR_DRAG: 1.1,

  JUMP_VEL: 7.65,
  GRAVITY_RISE: 16.4,
  GRAVITY_FALL: 21.6,
  COYOTE_TIME: 0.13,
  JUMP_BUFFER_TIME: 0.14,
  STEP_UP_MAX: 0.32,
  RAMP_STICK_MAX: 0.42,

  PUSH_COOLDOWN: 1.35,
  PUSH_ANIM_DUR: 0.42,
  PUSH_HIT_WINDOW_START: 0.07,
  PUSH_HIT_WINDOW_END: 0.26,
  PUSH_RANGE: 2.15,
  PUSH_CONE_COS: 0.12,
  PUSH_IMPULSE_H: 9.8,
  PUSH_IMPULSE_V: 4.5,
  PUSH_LUNGE_SPEED: 2.8,

  TUMBLE_MIN_DUR: 0.85,
  TUMBLE_GROUND_SLIDE_DUR: 0.62,
  TUMBLE_MAX_DUR: 1.85,
  GETUP_DUR: 0.55,
  KNOCKBACK_IMMUNITY_DUR: 1.15,
  RESPAWN_GHOST_DUR: 1.25,

  VOID_Y: -8.5,
  COUNTDOWN_SEC: 3.2,
  FINISH_COUNTDOWN_SEC: 25,
  DEFAULT_ROUND_DURATION_SEC: 150,
  FINISH_Z: -153.2,
  START_Z: -0.6,
};

export const OBSTACLE_START_SLOTS = [
  { x: -1.1, y: 0.0, z: -0.6, yaw: Math.PI },
  { x: 1.1, y: 0.0, z: -0.6, yaw: Math.PI },
  { x: -3.3, y: 0.0, z: -0.6, yaw: Math.PI },
  { x: 3.3, y: 0.0, z: -0.6, yaw: Math.PI },
  { x: -5.5, y: 0.0, z: -0.6, yaw: Math.PI },
  { x: 5.5, y: 0.0, z: -0.6, yaw: Math.PI },
  { x: -1.1, y: 0.0, z: 2.6, yaw: Math.PI },
  { x: 1.1, y: 0.0, z: 2.6, yaw: Math.PI },
  { x: -3.3, y: 0.0, z: 2.6, yaw: Math.PI },
  { x: 3.3, y: 0.0, z: 2.6, yaw: Math.PI },
  { x: -5.5, y: 0.0, z: 2.6, yaw: Math.PI },
  { x: 5.5, y: 0.0, z: 2.6, yaw: Math.PI },
];

export const OBSTACLE_CHECKPOINTS = [
  { index: 0, label: 'Start Plaza', triggerZ: 999, respawnZ: 0.4, y: 0.0, halfW: 3.8, archName: null },
  { index: 1, label: 'Checkpoint 1', triggerZ: -31.3, respawnZ: -34.2, y: 0.80, halfW: 4.2, archName: 'Checkpoint_01' },
  { index: 2, label: 'Checkpoint 2', triggerZ: -61.5, respawnZ: -64.4, y: 0.80, halfW: 4.2, archName: 'Checkpoint_02' },
  { index: 3, label: 'Checkpoint 3', triggerZ: -102.1, respawnZ: -104.8, y: 0.80, halfW: 3.8, archName: 'Checkpoint_03' },
  { index: 4, label: 'Checkpoint 4', triggerZ: -127.7, respawnZ: -130.0, y: 1.60, halfW: 3.8, archName: 'Checkpoint_04' },
  { index: 5, label: 'Finish Plaza', triggerZ: -153.2, respawnZ: -156.2, y: 3.40, halfW: 4.6, archName: null },
];

export const OBSTACLE_PODIUM_SLOTS = [
  { rank: 1, x: 0.0, y: 4.65, z: -160.2, yaw: 0 },
  { rank: 2, x: -2.35, y: 4.25, z: -160.2, yaw: 0 },
  { rank: 3, x: 2.35, y: 3.95, z: -160.2, yaw: 0 },
];

// 17 Floating Stepping Stones (14 crumble-capable pads + 1 zigzagging solid anchor on rows 0, 2, 4)
export const STEPPING_STONES = [
  // Row 1 (z = -9.4)
  { id: 0, name: 'StepStone_01', row: 0, x: -4.5, z: -9.4, baseY: 0.05, r: 2.05, crumbleCapable: false, bobAmp: 0.06, bobPhase: 0.0 },
  { id: 1, name: 'StepStone_02', row: 0, x: 0.0, z: -9.4, baseY: 0.05, r: 2.05, crumbleCapable: true, bobAmp: 0.075, bobPhase: 1.3 },
  { id: 2, name: 'StepStone_03', row: 0, x: 4.5, z: -9.4, baseY: 0.05, r: 2.05, crumbleCapable: true, bobAmp: 0.075, bobPhase: 2.5 },
  // Row 2 (z = -13.9)
  { id: 3, name: 'StepStone_04', row: 1, x: -5.9, z: -13.9, baseY: 0.22, r: 1.78, crumbleCapable: true, bobAmp: 0.07, bobPhase: 0.7 },
  { id: 4, name: 'StepStone_05', row: 1, x: -2.0, z: -13.9, baseY: 0.22, r: 1.78, crumbleCapable: true, bobAmp: 0.07, bobPhase: 1.9 },
  { id: 5, name: 'StepStone_06', row: 1, x: 2.0, z: -13.9, baseY: 0.22, r: 1.78, crumbleCapable: true, bobAmp: 0.085, bobPhase: 3.1 },
  { id: 6, name: 'StepStone_07', row: 1, x: 5.9, z: -13.9, baseY: 0.22, r: 1.78, crumbleCapable: true, bobAmp: 0.07, bobPhase: 4.2 },
  // Row 3 (z = -18.5)
  { id: 7, name: 'StepStone_08', row: 2, x: -4.3, z: -18.5, baseY: 0.40, r: 1.95, crumbleCapable: true, bobAmp: 0.08, bobPhase: 0.9 },
  { id: 8, name: 'StepStone_09', row: 2, x: 0.0, z: -18.5, baseY: 0.40, r: 1.95, crumbleCapable: false, bobAmp: 0.06, bobPhase: 2.2 },
  { id: 9, name: 'StepStone_10', row: 2, x: 4.3, z: -18.5, baseY: 0.40, r: 1.95, crumbleCapable: true, bobAmp: 0.08, bobPhase: 3.6 },
  // Row 4 (z = -23.1)
  { id: 10, name: 'StepStone_11', row: 3, x: -5.4, z: -23.1, baseY: 0.58, r: 1.75, crumbleCapable: true, bobAmp: 0.075, bobPhase: 1.4 },
  { id: 11, name: 'StepStone_12', row: 3, x: -1.8, z: -23.1, baseY: 0.58, r: 1.75, crumbleCapable: true, bobAmp: 0.09, bobPhase: 2.8 },
  { id: 12, name: 'StepStone_13', row: 3, x: 1.8, z: -23.1, baseY: 0.58, r: 1.75, crumbleCapable: true, bobAmp: 0.075, bobPhase: 4.0 },
  { id: 13, name: 'StepStone_14', row: 3, x: 5.4, z: -23.1, baseY: 0.58, r: 1.75, crumbleCapable: true, bobAmp: 0.075, bobPhase: 5.1 },
  // Row 5 (z = -27.5)
  { id: 14, name: 'StepStone_15', row: 4, x: -3.9, z: -27.5, baseY: 0.74, r: 1.95, crumbleCapable: true, bobAmp: 0.08, bobPhase: 0.5 },
  { id: 15, name: 'StepStone_16', row: 4, x: 0.0, z: -27.5, baseY: 0.74, r: 1.95, crumbleCapable: true, bobAmp: 0.08, bobPhase: 1.8 },
  { id: 16, name: 'StepStone_17', row: 4, x: 3.9, z: -27.5, baseY: 0.74, r: 1.95, crumbleCapable: false, bobAmp: 0.06, bobPhase: 3.3 },
];

export const STONE_SHAKE_SEC = 0.38;
export const STONE_SHAKE_CHAOS_SEC = 0.29;
export const STONE_DROP_SEC = 3.15;

export const SWEEPERS = [
  {
    id: 0,
    name: 'Sweeper_01',
    x: 0.0,
    y: 1.38,
    z: -76.2,
    deckY: 0.80,
    arms: 2,
    armLen: 6.85,
    barRadius: 0.24,
    dir: 1,
    baseSpeed: 1.88,
    chaosSpeed: 2.42,
    surgeAmp: 0.42,
    surgeFreq: 0.95,
  },
  {
    id: 1,
    name: 'Sweeper_02',
    x: 0.0,
    y: 1.38,
    z: -92.6,
    deckY: 0.80,
    arms: 3,
    armLen: 6.85,
    barRadius: 0.24,
    dir: -1,
    baseSpeed: 1.72,
    chaosSpeed: 2.22,
    surgeAmp: 0.42,
    surgeFreq: 1.05,
  },
];

// 7 Procedural glossy candy-striped sliding pushers across Hurdles, SpinMid, and Final Stretch
export const SLIDING_BUMPERS = [
  {
    id: 0,
    z: -42.75,
    yBase: 0.80,
    size: [2.2, 1.04, 0.72],
    xCenter: 0.0,
    xAmp: 4.15,
    freq: 2.25,
    chaosFreq: 2.85,
    phase: 0.0,
  },
  {
    id: 1,
    z: -51.95,
    yBase: 0.80,
    size: [2.3, 1.04, 0.72],
    xCenter: 0.0,
    xAmp: 4.15,
    freq: 2.50,
    chaosFreq: 3.12,
    phase: Math.PI,
  },
  {
    id: 2,
    z: -56.25,
    yBase: 0.80,
    size: [2.2, 1.04, 0.72],
    xCenter: 0.0,
    xAmp: 4.15,
    freq: 2.68,
    chaosFreq: 3.32,
    phase: 1.2,
  },
  {
    id: 3,
    z: -84.40,
    yBase: 0.79,
    size: [1.7, 0.96, 0.64],
    xCenter: 0.0,
    xAmp: 1.20, // glides cleanly between SpinMid bumper posts at +-2.55 (inner edge +-2.21)
    freq: 2.62,
    chaosFreq: 3.22,
    phase: 0.5,
  },
  {
    id: 4,
    z: -135.45,
    yBase: 2.00,
    size: [1.85, 0.96, 0.66],
    xCenter: 0.0,
    xAmp: 3.35,
    freq: 2.68,
    chaosFreq: 3.30,
    phase: 0.8,
  },
  {
    id: 5,
    z: -144.75,
    yBase: 2.80,
    size: [2.0, 0.96, 0.66],
    xCenter: 0.0,
    xAmp: 3.45,
    freq: 2.85,
    chaosFreq: 3.48,
    phase: 2.4,
  },
  {
    id: 6,
    z: -60.05,
    yBase: 0.80,
    size: [2.3, 1.04, 0.68],
    xCenter: 0.0,
    xAmp: 4.15,
    freq: 2.72,
    chaosFreq: 3.30,
    phase: 2.1,
  },
];

// 12 Overhead swinging candy pendulums across Stepping Stones, Hurdles, Narrow Bridge, Final Stretch & Victory Ramp
export const PENDULUMS = [
  {
    id: 0,
    pivot: [0.0, 5.40, -13.9],
    deckY: 0.22,
    length: 4.10,
    bobRadius: 0.58,
    maxAngle: 0.82,
    freq: 2.22,
    chaosFreq: 2.80,
    phase: 0.0,
    frameWidth: 15.8,
  },
  {
    id: 1,
    pivot: [0.0, 5.75, -23.1],
    deckY: 0.58,
    length: 4.10,
    bobRadius: 0.58,
    maxAngle: 0.82,
    freq: 2.45,
    chaosFreq: 3.05,
    phase: 1.9,
    frameWidth: 15.0,
  },
  {
    id: 2,
    pivot: [0.0, 6.00, -47.0],
    deckY: 0.80,
    postBaseY: 1.66,
    length: 4.15,
    bobRadius: 0.56,
    maxAngle: 0.78,
    freq: 2.38,
    chaosFreq: 2.95,
    phase: 0.6,
    frameWidth: 12.04,
  },
  {
    id: 3,
    pivot: [0.0, 5.95, -110.9],
    deckY: 0.98,
    length: 4.15,
    bobRadius: 0.54,
    maxAngle: 0.70,
    freq: 2.50,
    chaosFreq: 3.10,
    phase: 0.0,
    frameWidth: 4.2,
  },
  {
    id: 4,
    pivot: [0.0, 6.15, -115.9],
    deckY: 1.15,
    length: 4.15,
    bobRadius: 0.55,
    maxAngle: 0.76,
    freq: 2.62,
    chaosFreq: 3.24,
    phase: 2.4,
    frameWidth: 4.4,
  },
  {
    id: 5,
    pivot: [1.75, 6.38, -122.4],
    deckY: 1.38,
    length: 4.18,
    bobRadius: 0.54,
    maxAngle: 0.74,
    freq: 2.72,
    chaosFreq: 3.34,
    phase: 1.1,
    frameWidth: 4.0,
  },
  {
    id: 6,
    pivot: [0.88, 6.54, -125.7],
    deckY: 1.52,
    length: 4.18,
    bobRadius: 0.52,
    maxAngle: 0.72,
    freq: 2.82,
    chaosFreq: 3.45,
    phase: 3.5,
    frameWidth: 4.2,
  },
  {
    id: 7,
    pivot: [0.0, 8.40, -151.0],
    deckY: 3.31,
    length: 4.15,
    bobRadius: 0.62,
    maxAngle: 0.86,
    freq: 2.68,
    chaosFreq: 3.32,
    phase: 1.4,
    frameWidth: 10.90,
  },
  {
    id: 8,
    pivot: [0.0, 5.58, -18.5],
    deckY: 0.40,
    length: 4.10,
    bobRadius: 0.58,
    maxAngle: 0.84,
    freq: 2.38,
    chaosFreq: 2.95,
    phase: 3.1,
    frameWidth: 15.4,
  },
  {
    id: 9,
    pivot: [0.0, 5.95, -38.7],
    deckY: 0.80,
    postBaseY: 1.66,
    length: 4.10,
    bobRadius: 0.56,
    maxAngle: 0.78,
    freq: 2.35,
    chaosFreq: 2.90,
    phase: 2.6,
    frameWidth: 12.04,
  },
  {
    id: 10,
    pivot: [0.88, 6.26, -119.1],
    deckY: 1.22,
    length: 4.12,
    bobRadius: 0.54,
    maxAngle: 0.72,
    freq: 2.58,
    chaosFreq: 3.18,
    phase: 4.4,
    frameWidth: 4.2,
  },
  {
    id: 11,
    pivot: [0.0, 7.65, -142.35],
    deckY: 2.60,
    length: 4.15,
    bobRadius: 0.56,
    maxAngle: 0.78,
    freq: 2.60,
    chaosFreq: 3.20,
    phase: 2.0,
    frameWidth: 10.6,
  },
];

// 6 Spring-loaded side wall puncher pistons along Hurdles & Final Stretch
export const WALL_PUSHERS = [
  { id: 0, side: -1, wallX: -5.78, z: -43.85, yBase: 0.80, stroke: 3.15, headSize: [1.1, 1.05, 0.72], freq: 1.55, chaosFreq: 2.00, phase: 0.0 },
  { id: 1, side: 1,  wallX: 5.78,  z: -50.55, yBase: 0.80, stroke: 3.00, headSize: [1.1, 1.05, 0.72], freq: 1.68, chaosFreq: 2.15, phase: 1.7 },
  { id: 2, side: -1, wallX: -5.78, z: -55.15, yBase: 0.80, stroke: 3.25, headSize: [1.1, 1.05, 0.72], freq: 1.78, chaosFreq: 2.25, phase: 3.1 },
  { id: 3, side: 1,  wallX: 5.78,  z: -57.35, yBase: 0.80, stroke: 3.25, headSize: [1.1, 1.05, 0.72], freq: 1.85, chaosFreq: 2.35, phase: 0.9 },
  { id: 4, side: -1, wallX: -4.24, z: -138.90, yBase: 2.40, stroke: 2.25, headSize: [0.95, 0.98, 0.68], freq: 1.85, chaosFreq: 2.35, phase: 0.5 },
  { id: 5, side: 1,  wallX: 4.24,  z: -141.15, yBase: 2.40, stroke: 2.25, headSize: [0.95, 0.98, 0.68], freq: 1.95, chaosFreq: 2.45, phase: 2.6 },
];

// 2 Staggered oncoming rolling candy logs down the Victory Ramp
export const ROLLING_LOGS = [
  { id: 0, zStart: -150.10, yStart: 3.164, zEnd: -147.75, yEnd: 2.80, halfW: 5.1, radius: 0.34, speed: 2.9, chaosSpeed: 3.7, phase: 0.0 },
  { id: 1, zStart: -150.10, yStart: 3.164, zEnd: -147.75, yEnd: 2.80, halfW: 5.1, radius: 0.34, speed: 2.9, chaosSpeed: 3.7, phase: 0.5 },
];

// 6 Glossy bouncy pinball bumpers on Hurdle Track & Sweeper Bridges
export const EXTRA_BUMPERS = [
  { id: 0, x: -2.90, z: -53.0, y: 0.80, r: 0.44, height: 1.15, bounceSpeed: 7.4 },
  { id: 1, x: 2.90,  z: -53.0, y: 0.80, r: 0.44, height: 1.15, bounceSpeed: 7.4 },
  { id: 2, x: -2.55, z: -68.2, y: 0.79, r: 0.40, height: 1.15, bounceSpeed: 7.4 },
  { id: 3, x: 2.55,  z: -68.2, y: 0.79, r: 0.40, height: 1.15, bounceSpeed: 7.4 },
  { id: 4, x: -2.55, z: -100.7, y: 0.79, r: 0.40, height: 1.15, bounceSpeed: 7.4 },
  { id: 5, x: 2.55,  z: -100.7, y: 0.79, r: 0.40, height: 1.15, bounceSpeed: 7.4 },
];

// Walkable surface definitions (rectangles, circles, ramps)
export const STATIC_BOX_SURFACES = [
  // 00. Start Plaza
  { x0: -8.04, x1: 8.04, z0: -6.04, z1: 6.04, y: 0.0, thickness: 0.90 },
  // 02. CP1, Hurdle Track, CP2
  { x0: -7.04, x1: 7.04, z0: -37.24, z1: -30.96, y: 0.80, thickness: 0.75 },
  { x0: -6.34, x1: 6.34, z0: -61.24, z1: -37.16, y: 0.80, thickness: 0.75 },
  { x0: -7.04, x1: 7.04, z0: -67.24, z1: -61.16, y: 0.80, thickness: 0.75 },
  // Hurdle top bolsters (thin vault tops — no thick slab wall)
  { x0: -5.60, x1: 5.60, z0: -40.68, z1: -40.32, y: 1.53, thickness: 0 },
  { x0: -5.50, x1: -2.30, z0: -45.18, z1: -44.82, y: 1.63, thickness: 0 },
  { x0: -1.50, x1: 1.50, z0: -45.18, z1: -44.82, y: 1.51, thickness: 0 },
  { x0: 2.30, x1: 5.50, z0: -45.18, z1: -44.82, y: 1.63, thickness: 0 },
  { x0: -5.50, x1: -2.10, z0: -49.08, z1: -48.72, y: 1.59, thickness: 0 },
  { x0: -1.80, x1: 1.80, z0: -50.38, z1: -50.02, y: 1.59, thickness: 0 },
  { x0: 2.10, x1: 5.50, z0: -49.08, z1: -48.72, y: 1.59, thickness: 0 },
  { x0: -5.60, x1: 5.60, z0: -54.18, z1: -53.82, y: 1.61, thickness: 0 },
  { x0: -5.50, x1: -0.90, z0: -58.68, z1: -58.32, y: 1.55, thickness: 0 },
  { x0: 0.90, x1: 5.50, z0: -58.68, z1: -58.32, y: 1.55, thickness: 0 },
  // 03. Sweeper Bridges & CP3
  { x0: -3.44, x1: 3.44, z0: -69.20, z1: -67.16, y: 0.79, thickness: 0.65 },
  { x0: -3.24, x1: 3.24, z0: -85.60, z1: -83.20, y: 0.79, thickness: 0.65 },
  { x0: -3.44, x1: 3.44, z0: -101.88, z1: -99.60, y: 0.79, thickness: 0.65 },
  { x0: -6.54, x1: 6.54, z0: -107.44, z1: -101.76, y: 0.80, thickness: 0.75 },
  // 04. Narrow Bridge Mid Island & CP4
  { x0: -1.90, x1: 1.90, z0: -117.46, z1: -114.34, y: 1.15, thickness: 0.65 },
  { x0: -6.54, x1: 6.54, z0: -132.46, z1: -127.36, y: 1.60, thickness: 0.75 },
  // 05. Final Stretch Steps, Last Hurdle, Finish Plaza & Podiums
  { x0: -4.64, x1: 4.64, z0: -137.04, z1: -133.86, y: 2.00, thickness: 0.72 },
  { x0: -4.24, x1: 4.24, z0: -141.64, z1: -138.46, y: 2.40, thickness: 0.72 },
  { x0: -3.80, x1: 3.80, z0: -140.23, z1: -139.87, y: 3.11, thickness: 0 },
  { x0: -4.84, x1: 4.84, z0: -146.44, z1: -143.06, y: 2.80, thickness: 0.72 },
  { x0: -8.44, x1: 8.44, z0: -165.04, z1: -151.56, y: 3.40, thickness: 0.95 },
  // Podium Tops
  { x0: -1.17, x1: 1.17, z0: -161.22, z1: -159.18, y: 4.65, thickness: 0 },
  { x0: -3.42, x1: -1.28, z0: -161.15, z1: -159.25, y: 4.25, thickness: 0 },
  { x0: 1.28, x1: 3.42, z0: -161.15, z1: -159.25, y: 3.95, thickness: 0 },
];

export const STATIC_CIRCLE_SURFACES = [
  { x: 0.0, z: -76.2, r: 7.26, y: 0.80, thickness: 0.75 },
  { x: 0.0, z: -92.6, r: 7.26, y: 0.80, thickness: 0.75 },
  { x: 1.75, z: -120.8, r: 1.09, y: 1.316, thickness: 0.50 },
  { x: 1.75, z: -124.0, r: 1.09, y: 1.466, thickness: 0.50 },
];

export const STATIC_RAMP_SURFACES = [
  { ax: 0.0, az: -107.4, bx: 0.0, bz: -114.4, halfW: 0.96, yA: 0.80, yB: 1.15, thickness: 0.52 },
  { ax: 0.0, az: -117.4, bx: 1.75, bz: -120.8, halfW: 0.86, yA: 1.15, yB: 1.30, thickness: 0.52 },
  { ax: 1.75, az: -120.8, bx: 1.75, bz: -124.0, halfW: 0.86, yA: 1.30, yB: 1.45, thickness: 0.52 },
  { ax: 1.75, az: -124.0, bx: 0.0, bz: -127.4, halfW: 0.86, yA: 1.45, yB: 1.60, thickness: 0.52 },
  { ax: 0.0, az: -147.8, bx: 0.0, bz: -151.6, halfW: 5.74, yA: 2.80, yB: 3.40, thickness: 0.72 },
].map((r) => {
  const dx = r.bx - r.ax;
  const dz = r.bz - r.az;
  const len = Math.hypot(dx, dz) || 1;
  return {
    ...r,
    dx,
    dz,
    len,
    ux: dx / len,
    uz: dz / len,
    zMin: Math.min(r.az, r.bz),
    zMax: Math.max(r.az, r.bz),
  };
});

export const STATIC_BOX_COLLIDERS = [
  { x0: -8.00, x1: 8.00, z0: 5.45, z1: 6.00, yMin: 0.0, yMax: 0.95 },
  { x0: -8.00, x1: -7.45, z0: -6.00, z1: 5.45, yMin: 0.0, yMax: 0.95 },
  { x0: 7.45, x1: 8.00, z0: -6.00, z1: 5.45, yMin: 0.0, yMax: 0.95 },
  { x0: -6.55, x1: 6.55, z0: -4.58, z1: -4.22, yMin: 0.35, yMax: 1.40, isGate: true },
  { x0: -6.26, x1: -5.78, z0: -61.20, z1: -37.20, yMin: 0.80, yMax: 1.70 },
  { x0: 5.78, x1: 6.26, z0: -61.20, z1: -37.20, yMin: 0.80, yMax: 1.70 },
  // Padded Hurdles
  { x0: -5.60, x1: 5.60, z0: -40.70, z1: -40.30, yMin: 0.80, yMax: 1.52 },
  { x0: -5.50, x1: -2.30, z0: -45.20, z1: -44.80, yMin: 0.80, yMax: 1.62 },
  { x0: -1.50, x1: 1.50, z0: -45.20, z1: -44.80, yMin: 0.80, yMax: 1.50 },
  { x0: 2.30, x1: 5.50, z0: -45.20, z1: -44.80, yMin: 0.80, yMax: 1.62 },
  { x0: -5.50, x1: -2.10, z0: -49.10, z1: -48.70, yMin: 0.80, yMax: 1.58 },
  { x0: -1.80, x1: 1.80, z0: -50.40, z1: -50.00, yMin: 0.80, yMax: 1.58 },
  { x0: 2.10, x1: 5.50, z0: -49.10, z1: -48.70, yMin: 0.80, yMax: 1.58 },
  { x0: -5.60, x1: 5.60, z0: -54.20, z1: -53.80, yMin: 0.80, yMax: 1.60 },
  { x0: -5.50, x1: -0.90, z0: -58.70, z1: -58.30, yMin: 0.80, yMax: 1.54 },
  { x0: 0.90, x1: 5.50, z0: -58.70, z1: -58.30, yMin: 0.80, yMax: 1.54 },
  { x0: -3.80, x1: 3.80, z0: -140.25, z1: -139.85, yMin: 2.40, yMax: 3.10 },
  { x0: -8.40, x1: -7.82, z0: -164.40, z1: -151.60, yMin: 3.40, yMax: 4.30 },
  { x0: 7.82, x1: 8.40, z0: -164.40, z1: -151.60, yMin: 3.40, yMax: 4.30 },
  { x0: -8.40, x1: 8.40, z0: -165.00, z1: -164.40, yMin: 3.40, yMax: 4.30 },
  { x0: -1.12, x1: 1.12, z0: -161.18, z1: -159.22, yMin: 3.40, yMax: 4.55 },
  { x0: -3.38, x1: -1.32, z0: -161.10, z1: -159.30, yMin: 3.40, yMax: 4.15 },
  { x0: 1.32, x1: 3.38, z0: -161.10, z1: -159.30, yMin: 3.40, yMax: 3.85 },
];

export const STATIC_CIRCLE_COLLIDERS = [
  { x: -7.05, z: -4.40, r: 0.68, yMin: 0.0, yMax: 6.0, bouncy: false },
  { x: 7.05, z: -4.40, r: 0.68, yMin: 0.0, yMax: 6.0, bouncy: false },
  { x: -6.25, z: -33.20, r: 0.45, yMin: 0.80, yMax: 5.0, bouncy: false },
  { x: 6.25, z: -33.20, r: 0.45, yMin: 0.80, yMax: 5.0, bouncy: false },
  { x: -6.25, z: -63.40, r: 0.45, yMin: 0.80, yMax: 5.0, bouncy: false },
  { x: 6.25, z: -63.40, r: 0.45, yMin: 0.80, yMax: 5.0, bouncy: false },
  { x: -5.75, z: -104.00, r: 0.45, yMin: 0.80, yMax: 5.0, bouncy: false },
  { x: 5.75, z: -104.00, r: 0.45, yMin: 0.80, yMax: 5.0, bouncy: false },
  { x: -5.75, z: -129.20, r: 0.45, yMin: 1.60, yMax: 5.8, bouncy: false },
  { x: 5.75, z: -129.20, r: 0.45, yMin: 1.60, yMax: 5.8, bouncy: false },
  { x: -1.90, z: -45.00, r: 0.34, yMin: 0.80, yMax: 2.2, bouncy: true, bounceSpeed: 6.8 },
  { x: 1.90, z: -45.00, r: 0.34, yMin: 0.80, yMax: 2.2, bouncy: true, bounceSpeed: 6.8 },
  { x: 0.00, z: -58.50, r: 0.34, yMin: 0.80, yMax: 2.2, bouncy: true, bounceSpeed: 7.0 },
  { x: 0.00, z: -76.20, r: 1.15, yMin: 0.80, yMax: 2.6, bouncy: true, bounceSpeed: 6.5 },
  { x: 0.00, z: -92.60, r: 1.15, yMin: 0.80, yMax: 2.6, bouncy: true, bounceSpeed: 6.5 },
  { x: -2.55, z: -84.40, r: 0.34, yMin: 0.79, yMax: 2.0, bouncy: true, bounceSpeed: 6.6 },
  { x: 2.55, z: -84.40, r: 0.34, yMin: 0.79, yMax: 2.0, bouncy: true, bounceSpeed: 6.6 },
  { x: -1.45, z: -115.90, r: 0.34, yMin: 1.15, yMax: 2.1, bouncy: true, bounceSpeed: 6.0 },
  { x: 1.45, z: -115.90, r: 0.34, yMin: 1.15, yMax: 2.1, bouncy: true, bounceSpeed: 6.0 },
  { x: -7.45, z: -153.20, r: 0.72, yMin: 3.40, yMax: 10.0, bouncy: false },
  { x: 7.45, z: -153.20, r: 0.72, yMin: 3.40, yMax: 10.0, bouncy: false },
  { x: -6.20, z: -162.40, r: 0.36, yMin: 3.40, yMax: 5.8, bouncy: false },
  { x: 6.20, z: -162.40, r: 0.36, yMin: 3.40, yMax: 5.8, bouncy: false },
];

export const RUSH_PALETTES = [
  '#ff5c7a',
  '#0ea5e9',
  '#ffd500',
  '#2ed4bf',
  '#9b6dff',
  '#ff8a3d',
  '#ec4899',
  '#22c55e',
  '#f97316',
  '#3b82f6',
  '#a855f7',
  '#eab308',
];

export const RUSH_BOT_PRESETS = [
  {
    name: 'Kabir',
    hex: '#ff5c7a',
    avatar: { modelId: 'boy', colors: { hair: '#261814', overshirt: '#ac3230', undershirt: '#f5f5f5', pants: '#23304d', shoes: '#e8d7d5' } },
  },
  {
    name: 'Ananya',
    hex: '#2ed4bf',
    avatar: { modelId: 'girl', colors: { hair: '#60382b', overshirt: '#2a7f86', undershirt: '#f2dc88', pants: '#34527a', shoes: '#e06d5a' } },
  },
  {
    name: 'Rohan',
    hex: '#ffd500',
    avatar: { modelId: 'boy', colors: { hair: '#181a24', overshirt: '#d49a2a', undershirt: '#242428', pants: '#2d3038', shoes: '#d69e2e' } },
  },
  {
    name: 'Meera',
    hex: '#9b6dff',
    avatar: { modelId: 'girl', colors: { hair: '#d4a259', overshirt: '#8463b8', undershirt: '#f5f5f5', pants: '#662c38', shoes: '#e8d7d5' } },
  },
  {
    name: 'Vikram',
    hex: '#ff8a3d',
    avatar: { modelId: 'boy', colors: { hair: '#9e3f28', overshirt: '#d96b43', undershirt: '#e6d4d2', pants: '#4a5c41', shoes: '#ba8a5c' } },
  },
  {
    name: 'Zara',
    hex: '#38a8f5',
    avatar: { modelId: 'girl', colors: { hair: '#d66c85', overshirt: '#3b4fa8', undershirt: '#8cc3e8', pants: '#23304d', shoes: '#f5f5f5' } },
  },
  {
    name: 'Dev',
    hex: '#22c55e',
    avatar: { modelId: 'boy', colors: { hair: '#b6bec9', overshirt: '#2f7048', undershirt: '#9bd4b8', pants: '#544244', shoes: '#222328' } },
  },
  {
    name: 'Tara',
    hex: '#ff8cc6',
    avatar: { modelId: 'girl', colors: { hair: '#261814', overshirt: '#ac3230', undershirt: '#f0b199', pants: '#2d3038', shoes: '#c43c38' } },
  },
  {
    name: 'Arjun',
    hex: '#3b82f6',
    avatar: { modelId: 'boy', colors: { hair: '#3a68c4', overshirt: '#353842', undershirt: '#f5f5f5', pants: '#34527a', shoes: '#2c4470' } },
  },
  {
    name: 'Naina',
    hex: '#f59e0b',
    avatar: { modelId: 'girl', colors: { hair: '#60382b', overshirt: '#d49a2a', undershirt: '#e6d4d2', pants: '#a8906c', shoes: '#2d6346' } },
  },
  {
    name: 'Samar',
    hex: '#ec4899',
    avatar: { modelId: 'boy', colors: { hair: DEFAULT_AVATAR_CONFIG.colors.hair, overshirt: '#8463b8', undershirt: '#f5f5f5', pants: '#23304d', shoes: '#e06d5a' } },
  },
];

export function getObstacleZoneLabel(z) {
  if (z > -6.5) return 'Start Plaza';
  if (z > -30.8) return 'Stepping Stones';
  if (z > -37.2) return 'Checkpoint 1';
  if (z > -61.2) return 'The Hurdles';
  if (z > -67.3) return 'Checkpoint 2';
  if (z > -84.4) return 'Sweeper Arena 1';
  if (z > -101.8) return 'Sweeper Arena 2';
  if (z > -107.4) return 'Checkpoint 3';
  if (z > -127.4) return 'Narrow Bridge';
  if (z > -132.8) return 'Checkpoint 4';
  if (z > -151.6) return 'Final Stretch';
  return 'Finish Plaza';
}

export function computeCourseProgress(z, finished = false) {
  if (finished) return 1.0;
  const span = OBSTACLE_PHYSICS.START_Z - OBSTACLE_PHYSICS.FINISH_Z;
  return Math.max(0, Math.min(0.995, (OBSTACLE_PHYSICS.START_Z - z) / span));
}
