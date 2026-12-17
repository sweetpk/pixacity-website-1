/**
 * Hangout Space Environment, Collision, Spawn, Screen, Podium & Zero-Clipping Seat Config
 *
 * Coordinate convention:
 *   Blender (X, Y, Z) -> Three.js Y-up (X, Z, -Y)
 *   Avatar yaw = 0 faces +Z (toward balcony), Math.PI faces -Z (toward Screen_Display).
 */

export const PLAYER_RADIUS = 0.28;

export const ROOM_BOUNDS = {
  minX: -9.68,
  maxX: 9.68,
  minZ: -7.18,
  maxZ: 7.08,
};

// South panoramic glass wall divider at z = +2.80 with wide central opening x in [-3.62, +3.62]
export const GLASS_DIVIDER_WALLS = [
  { id: 'GlassWall_West', minX: -10.05, maxX: -3.95, minZ: 2.66, maxZ: 2.88, maxY: 5.0 },
  { id: 'GlassWall_East', minX: 3.95, maxX: 10.05, minZ: 2.66, maxZ: 2.88, maxY: 5.0 },
];

export const ELEVATED_ZONES = [
  {
    id: 'stage_deck',
    minX: -4.8,
    maxX: 4.8,
    minZ: -7.49,
    maxZ: -5.95,
    floorY: 0.2,
  },
];

export const COLLISION_BOXES = [
  // Stage furniture (credenza, speakers, podium)
  { id: 'Credenza', minX: -2.6, maxX: 2.6, minZ: -7.38, maxZ: -6.76, maxY: 1.0 },
  { id: 'Speaker_Left', minX: -3.72, maxX: -3.18, minZ: -7.18, maxZ: -6.66, maxY: 1.7 },
  { id: 'Speaker_Right', minX: 3.18, maxX: 3.72, minZ: -7.18, maxZ: -6.66, maxY: 1.7 },
  { id: 'Podium', minX: 3.88, maxX: 4.44, minZ: -6.42, maxZ: -5.96, maxY: 1.4 },

  // Main U-Shaped Teal Sectional Sofa
  { id: 'Sofa_Back', minX: -3.56, maxX: 3.56, minZ: -1.94, maxZ: -0.94, maxY: 0.9 },
  { id: 'Sofa_LeftWing', minX: -3.56, maxX: -2.35, minZ: -3.26, maxZ: -1.94, maxY: 0.7 },
  { id: 'Sofa_RightWing', minX: 2.35, maxX: 3.56, minZ: -3.26, maxZ: -1.94, maxY: 0.7 },

  // Coffee Table (leaves open walkway in front of sofa)
  { id: 'CoffeeTable', minX: -1.24, maxX: 1.24, minZ: -3.55, maxZ: -2.67, maxY: 0.5 },

  // NW Cafe / Boba Bar + Barstools
  { id: 'Cafe_BackCounter', minX: -10.0, maxX: -9.16, minZ: -6.04, maxZ: -1.96, maxY: 1.6 },
  { id: 'Cafe_FrontCounter', minX: -8.24, maxX: -7.36, minZ: -5.48, maxZ: -2.08, maxY: 1.2 },
  { id: 'Cafe_Stool_0', minX: -7.12, maxX: -6.72, minZ: -2.75, maxZ: -2.35, maxY: 0.9 },
  { id: 'Cafe_Stool_1', minX: -7.12, maxX: -6.72, minZ: -3.6, maxZ: -3.2, maxY: 0.9 },
  { id: 'Cafe_Stool_2', minX: -7.12, maxX: -6.72, minZ: -4.45, maxZ: -4.05, maxY: 0.9 },
  { id: 'Cafe_Stool_3', minX: -7.12, maxX: -6.72, minZ: -5.3, maxZ: -4.9, maxY: 0.9 },

  // SW Carrom Lounge & Corner Decor
  { id: 'CarromTable', minX: -7.76, maxX: -6.54, minZ: -0.06, maxZ: 1.16, maxY: 0.9 },
  { id: 'SW_CornerDecor', minX: -10.0, maxX: -8.52, minZ: 1.12, maxZ: 2.68, maxY: 1.8 },

  // East Wing Games & Vinyl Corner
  { id: 'SnakesLaddersTable', minX: 6.41, maxX: 7.69, minZ: -0.89, maxZ: 0.39, maxY: 0.9 },
  { id: 'VinylConsole', minX: 9.32, maxX: 10.0, minZ: -2.38, maxZ: -0.62, maxY: 1.2 },
  { id: 'ArcadeCabinets', minX: 9.12, maxX: 10.0, minZ: 0.86, maxZ: 2.48, maxY: 1.8 },

  // Sunset Balcony West Pod
  { id: 'Balc_Bench_W', minX: -9.68, maxX: -8.8, minZ: 4.18, maxZ: 7.18, maxY: 0.85 },
  { id: 'Balc_Bench_S', minX: -8.8, maxX: -5.6, minZ: 6.3, maxZ: 7.18, maxY: 0.85 },
  { id: 'Balc_LanternTable', minX: -7.68, maxX: -6.82, minZ: 4.92, maxZ: 5.78, maxY: 0.7 },
  { id: 'Balc_Plant_W', minX: -9.75, maxX: -8.95, minZ: 3.05, maxZ: 3.85, maxY: 1.4 },

  // Sunset Balcony Center Railing Bar & Stools
  { id: 'Balc_ViewShelf', minX: -2.82, maxX: 2.82, minZ: 6.94, maxZ: 7.42, maxY: 1.1 },
  { id: 'Balc_Stool_0', minX: -2.15, maxX: -1.75, minZ: 6.28, maxZ: 6.68, maxY: 0.8 },
  { id: 'Balc_Stool_1', minX: -0.85, maxX: -0.45, minZ: 6.28, maxZ: 6.68, maxY: 0.8 },
  { id: 'Balc_Stool_2', minX: 0.45, maxX: 0.85, minZ: 6.28, maxZ: 6.68, maxY: 0.8 },
  { id: 'Balc_Stool_3', minX: 1.75, maxX: 2.15, minZ: 6.28, maxZ: 6.68, maxY: 0.8 },

  // Sunset Balcony East Fire-Bowl & Chairs
  { id: 'Balc_FireBowl', minX: 6.64, maxX: 7.66, minZ: 4.94, maxZ: 5.96, maxY: 0.7 },
  { id: 'Balc_Chair_0', minX: 5.52, maxX: 6.38, minZ: 4.02, maxZ: 4.88, maxY: 0.75 },
  { id: 'Balc_Chair_1', minX: 7.82, maxX: 8.68, minZ: 4.12, maxZ: 4.98, maxY: 0.75 },
  { id: 'Balc_Chair_2', minX: 6.82, maxX: 7.68, minZ: 6.15, maxZ: 7.01, maxY: 0.75 },
  { id: 'Balc_Plant_E1', minX: 8.95, maxX: 9.75, minZ: 3.05, maxZ: 3.85, maxY: 1.4 },
  { id: 'Balc_Plant_E2', minX: 8.95, maxX: 9.75, minZ: 6.55, maxZ: 7.35, maxY: 1.4 },
];

export const SCREEN_CONFIG = {
  meshName: 'Screen_Display',
  center: [0, 3.0, -7.265],
  width: 5.33,
  height: 3.0,
};

// Screen sharing is triggered from the Presenter Podium on the stage
export const PODIUM_CONFIG = {
  pos: [4.15, 0.2, -6.18],
  interactRadius: 1.95,
  label: 'Presenter Podium',
};

// NE Games Space Portal archway (host-only game session trigger)
export const GAMES_PORTAL_CONFIG = {
  id: 'games_portal',
  pos: [9.35, 0, -4.8],
  interactRadius: 2.45,
  label: 'Games Space',
};

// 15 clear, well-spaced spawn locations across the main social promenade
export const SPAWN_POINTS = [
  { x: 0.0, y: 0, z: 0.65, yaw: Math.PI },
  { x: -1.45, y: 0, z: 0.55, yaw: Math.PI },
  { x: 1.45, y: 0, z: 0.55, yaw: Math.PI },
  { x: -2.9, y: 0, z: 0.7, yaw: Math.PI },
  { x: 2.9, y: 0, z: 0.7, yaw: Math.PI },
  { x: 0.0, y: 0, z: 1.85, yaw: Math.PI },
  { x: -1.6, y: 0, z: 1.8, yaw: Math.PI },
  { x: 1.6, y: 0, z: 1.8, yaw: Math.PI },
  { x: -4.25, y: 0, z: -0.45, yaw: Math.PI },
  { x: 4.25, y: 0, z: -0.45, yaw: Math.PI },
  { x: -4.9, y: 0, z: -2.3, yaw: Math.PI * 0.85 },
  { x: 4.9, y: 0, z: -2.3, yaw: -Math.PI * 0.85 },
  { x: -0.9, y: 0, z: 3.9, yaw: Math.PI },
  { x: 0.9, y: 0, z: 3.9, yaw: Math.PI },
  { x: -4.8, y: 0, z: 1.35, yaw: Math.PI },
];

/**
 * Modular Interactive Seat Registry (27 calibrated zero-clipping seats)
 *
 * Every seat's horizontal offset is calibrated so knees/shins sit ~6-8cm clear
 * outside cushion front edges and away from adjacent sectional wings/tables.
 */
export const SEATS = [
  // 6 Presentation Sofa Cushions strictly inside open bay [-2.35 .. +2.35] (clear of side wings!)
  ...[-1.95, -1.17, -0.39, 0.39, 1.17, 1.95].map((x, idx) => ({
    id: `sofa_pres_${idx}`,
    label: 'Presentation Couch',
    zone: 'Viewing Lounge',
    seatPos: [x, 0.0, -1.68],
    surfaceY: 0.44,
    facingYaw: Math.PI,
    exitPos: [x, 0, -2.3],
    seatStyle: 'sofa',
    approachSide: 'front',
    ignoreColliderIds: ['Sofa_Back'],
    isPresentationSeat: true,
  })),

  // 2 Sofa Side Wings (shifted forward so knees clear inner edge x = +-2.35)
  {
    id: 'sofa_wing_l',
    label: 'Lounge Sofa Wing',
    zone: 'Viewing Lounge',
    seatPos: [-2.63, 0.0, -2.62],
    surfaceY: 0.44,
    facingYaw: Math.PI / 2,
    exitPos: [-1.92, 0, -2.62],
    seatStyle: 'sofa',
    approachSide: 'front',
    ignoreColliderIds: ['Sofa_LeftWing', 'Sofa_Back'],
    isPresentationSeat: false,
  },
  {
    id: 'sofa_wing_r',
    label: 'Lounge Sofa Wing',
    zone: 'Viewing Lounge',
    seatPos: [2.63, 0.0, -2.62],
    surfaceY: 0.44,
    facingYaw: -Math.PI / 2,
    exitPos: [1.92, 0, -2.62],
    seatStyle: 'sofa',
    approachSide: 'front',
    ignoreColliderIds: ['Sofa_RightWing', 'Sofa_Back'],
    isPresentationSeat: false,
  },

  // 4 Café Barstools (approach from open aisle on the East/+X side, never over counter)
  ...[2.55, 3.4, 4.25, 5.1].map((blenderY, idx) => ({
    id: `cafe_stool_${idx}`,
    label: 'Café Barstool',
    zone: 'Café & Boba Bar',
    seatPos: [-6.94, 0.235, -blenderY],
    surfaceY: 0.745,
    facingYaw: -Math.PI / 2,
    exitPos: [-6.18, 0, -blenderY],
    seatStyle: 'barstool',
    approachSide: 'back_or_side',
    ignoreColliderIds: [`Cafe_Stool_${idx}`],
    isPresentationSeat: false,
  })),

  // 4 Balcony West L-Bench Spots (clear of L-corner & shifted to cushion front edge)
  {
    id: 'balc_bench_w0',
    label: 'Sunset L-Bench',
    zone: 'Sunset Balcony',
    seatPos: [-9.08, 0.0, 4.75],
    surfaceY: 0.44,
    facingYaw: Math.PI / 2,
    exitPos: [-8.32, 0, 4.75],
    seatStyle: 'sofa',
    approachSide: 'front',
    ignoreColliderIds: ['Balc_Bench_W', 'Balc_Bench_S'],
    isPresentationSeat: false,
  },
  {
    id: 'balc_bench_w1',
    label: 'Sunset L-Bench',
    zone: 'Sunset Balcony',
    seatPos: [-9.08, 0.0, 5.75],
    surfaceY: 0.44,
    facingYaw: Math.PI / 2,
    exitPos: [-8.32, 0, 5.75],
    seatStyle: 'sofa',
    approachSide: 'front',
    ignoreColliderIds: ['Balc_Bench_W', 'Balc_Bench_S'],
    isPresentationSeat: false,
  },
  {
    id: 'balc_bench_s0',
    label: 'Sunset L-Bench',
    zone: 'Sunset Balcony',
    seatPos: [-7.75, 0.0, 6.56],
    surfaceY: 0.44,
    facingYaw: Math.PI,
    exitPos: [-7.75, 0, 5.82],
    seatStyle: 'sofa',
    approachSide: 'front',
    ignoreColliderIds: ['Balc_Bench_S', 'Balc_Bench_W'],
    isPresentationSeat: false,
  },
  {
    id: 'balc_bench_s1',
    label: 'Sunset L-Bench',
    zone: 'Sunset Balcony',
    seatPos: [-6.45, 0.0, 6.56],
    surfaceY: 0.44,
    facingYaw: Math.PI,
    exitPos: [-6.45, 0, 5.82],
    seatStyle: 'sofa',
    approachSide: 'front',
    ignoreColliderIds: ['Balc_Bench_S', 'Balc_Bench_W'],
    isPresentationSeat: false,
  },

  // 4 Balcony Center Viewpoint Barstools (approach from North/-Z walkway)
  ...[-1.95, -0.65, 0.65, 1.95].map((x, idx) => ({
    id: `balc_stool_${idx}`,
    label: 'Sunset Barstool',
    zone: 'Sunset Balcony',
    seatPos: [x, 0.235, 6.46],
    surfaceY: 0.745,
    facingYaw: 0,
    exitPos: [x, 0, 5.72],
    seatStyle: 'barstool',
    approachSide: 'back_or_side',
    ignoreColliderIds: [`Balc_Stool_${idx}`],
    isPresentationSeat: false,
  })),

  // 3 Balcony East Fire-Bowl Lounge Chairs (offset slightly forward toward fire-bowl so knees clear frame)
  ...[
    { id: 'balc_chair_0', cx: 5.95, cz: 4.45, exit: [6.42, 0, 4.86], col: 'Balc_Chair_0' },
    { id: 'balc_chair_1', cx: 8.25, cz: 4.55, exit: [7.78, 0, 4.94], col: 'Balc_Chair_1' },
    { id: 'balc_chair_2', cx: 7.25, cz: 6.58, exit: [7.2, 0, 6.02], col: 'Balc_Chair_2' },
  ].map((c) => {
    const yaw = Math.atan2(7.15 - c.cx, 5.45 - c.cz);
    return {
      id: c.id,
      label: 'Fire-Bowl Chair',
      zone: 'Sunset Balcony',
      seatPos: [
        Number((c.cx + Math.sin(yaw) * 0.08).toFixed(3)),
        -0.03,
        Number((c.cz + Math.cos(yaw) * 0.08).toFixed(3)),
      ],
      surfaceY: 0.41,
      facingYaw: yaw,
      exitPos: c.exit,
      seatStyle: 'chair',
      approachSide: 'front',
      ignoreColliderIds: [c.col],
      isPresentationSeat: false,
    };
  }),
];

export const SEAT_MAP = Object.fromEntries(SEATS.map((s) => [s.id, s]));

export const GAME_STATIONS = [
  {
    id: 'carrom',
    type: 'carrom',
    label: 'Carrom',
    mode: 'multiplayer',
    minPlayers: 2,
    maxPlayers: 4,
    allowSpectate: true,
    pos: [-7.15, 0, 0.55],
    interactRadius: 2.15,
    badgePos: [-7.15, 1.85, 0.55],
    playerSpots: [
      { x: -7.15, y: 0, z: 1.57, yaw: Math.PI },
      { x: -7.15, y: 0, z: -0.47, yaw: 0 },
      { x: -6.13, y: 0, z: 0.55, yaw: -Math.PI / 2 },
      { x: -8.17, y: 0, z: 0.55, yaw: Math.PI / 2 },
    ],
    spectateSpot: { x: -5.75, y: 0, z: 0.55 },
  },
  {
    id: 'snakes_ladders',
    type: 'snakes_ladders',
    label: 'Snakes & Ladders',
    mode: 'multiplayer',
    minPlayers: 2,
    maxPlayers: 4,
    allowSpectate: true,
    pos: [7.05, 0, -0.25],
    interactRadius: 2.2,
    badgePos: [7.05, 1.85, -0.25],
    playerSpots: [
      { x: 7.05, y: 0, z: 0.8, yaw: Math.PI },
      { x: 7.05, y: 0, z: -1.3, yaw: 0 },
      { x: 6.0, y: 0, z: -0.25, yaw: Math.PI / 2 },
      { x: 8.1, y: 0, z: -0.25, yaw: -Math.PI / 2 },
    ],
    spectateSpot: { x: 5.55, y: 0, z: -0.25 },
  },
  {
    id: 'arcade_invaders',
    type: 'invaders',
    label: 'Space Invaders',
    mode: 'singleplayer',
    maxPlayers: 1,
    allowSpectate: false,
    pos: [9.48, 0, 2.1],
    interactRadius: 1.65,
    badgePos: [9.32, 2.22, 2.1],
    playerSpots: [{ x: 8.65, y: 0, z: 2.1, yaw: Math.PI / 2 }],
  },
  {
    id: 'arcade_breaker',
    type: 'breaker',
    label: 'Brick Breaker',
    mode: 'singleplayer',
    maxPlayers: 1,
    allowSpectate: false,
    pos: [9.48, 0, 1.22],
    interactRadius: 1.65,
    badgePos: [9.32, 2.22, 1.22],
    playerSpots: [{ x: 8.65, y: 0, z: 1.22, yaw: Math.PI / 2 }],
  },
];

export const GAME_STATION_MAP = Object.fromEntries(GAME_STATIONS.map((g) => [g.id, g]));

export function getZoneAt(x, z) {
  if (z > 2.8) return 'Sunset Balcony';
  if (z < -5.8 && x > -5.2 && x < 5.2) return 'Presentation Stage';
  if (x < -5.1 && z < -1.8) return 'Café & Boba Bar';
  if (x < -5.1 && z >= -1.8) return 'Carrom Lounge';
  if (x > 5.1) return 'Games & Vinyl Corner';
  return 'Viewing Lounge';
}
