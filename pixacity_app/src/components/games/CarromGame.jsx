import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Crown, Play, RotateCcw, Users } from 'lucide-react';
import { useBoxFit } from '../../hooks/useBoxFit.js';
import { appSound } from '../../media/AppSoundEngine.js';

const BOARD_SIZE = 800;
const FRAME = 58;
const PLAY_MIN = FRAME;
const PLAY_MAX = BOARD_SIZE - FRAME;
const CENTER = BOARD_SIZE / 2;

const POCKET_INSET = 32;
const POCKETS = [
  { x: PLAY_MIN + POCKET_INSET, y: PLAY_MIN + POCKET_INSET },
  { x: PLAY_MAX - POCKET_INSET, y: PLAY_MIN + POCKET_INSET },
  { x: PLAY_MIN + POCKET_INSET, y: PLAY_MAX - POCKET_INSET },
  { x: PLAY_MAX - POCKET_INSET, y: PLAY_MAX - POCKET_INSET },
];
const POCKET_DRAW_R = 26;
const POCKET_CAPTURE_R = 23;

const COIN_R = 17;
const STRIKER_R = 23;
const COIN_MASS = 1.0;
const STRIKER_MASS = 2.6;
const MAX_SHOT_SPEED = 1560;
const MAX_PULL_PX = 165;
const MIN_PULL_PX = 14;

const BASELINE_INSET = 106; // 58 + 106 = 164; 742 - 106 = 636
const BASELINE_HALF_SPAN = 215;

const FIXED_DT = 1 / 120;
const SUBSTEP_FRICTION = 0.9885;
const STOP_SPEED = 14;
const WALL_RESTITUTION = 0.8;
const PIECE_RESTITUTION = 0.9;

const PLAYER_BADGES = [
  { label: 'South', color: '#ef4444' },
  { label: 'West', color: '#2563eb' },
  { label: 'North', color: '#eab308' },
  { label: 'East', color: '#10b981' },
];

function getAssignedSides(count) {
  if (count <= 2) return [0, 2]; // Opposite South / North
  if (count === 3) return [0, 1, 2];
  return [0, 1, 2, 3];
}

function getViewRotation(side) {
  if (side === 1) return -Math.PI / 2; // West -> Bottom
  if (side === 2) return Math.PI; // North -> Bottom
  if (side === 3) return Math.PI / 2; // East -> Bottom
  return 0;
}

function baselinePos(side, t) {
  const clamped = Math.max(-1, Math.min(1, t));
  const off = clamped * BASELINE_HALF_SPAN;
  if (side === 1) return { x: PLAY_MIN + BASELINE_INSET, y: CENTER + off };
  if (side === 2) return { x: CENTER - off, y: PLAY_MIN + BASELINE_INSET };
  if (side === 3) return { x: PLAY_MAX - BASELINE_INSET, y: CENTER - off };
  return { x: CENTER + off, y: PLAY_MAX - BASELINE_INSET };
}

function posToBaselineT(side, x, y) {
  let raw = 0;
  if (side === 1) raw = (y - CENTER) / BASELINE_HALF_SPAN;
  else if (side === 2) raw = (CENTER - x) / BASELINE_HALF_SPAN;
  else if (side === 3) raw = (CENTER - y) / BASELINE_HALF_SPAN;
  else raw = (x - CENTER) / BASELINE_HALF_SPAN;
  return Math.max(-1, Math.min(1, raw));
}

function isStrikerClear(x, y, pieces) {
  for (const p of pieces) {
    if (p.pocketed) continue;
    const dx = p.x - x;
    const dy = p.y - y;
    const minDist = STRIKER_R + COIN_R + 1.5;
    if (dx * dx + dy * dy < minDist * minDist) return false;
  }
  return true;
}

function findClearBaselineT(side, pieces, preferredT = 0) {
  const candidates = [preferredT];
  for (let step = 0.05; step <= 1.001; step += 0.05) {
    if (preferredT + step <= 1) candidates.push(preferredT + step);
    if (preferredT - step >= -1) candidates.push(preferredT - step);
  }
  for (const t of candidates) {
    const pos = baselinePos(side, t);
    if (isStrikerClear(pos.x, pos.y, pieces)) return Number(t.toFixed(3));
  }
  return 0;
}

function findClearCenterPos(pieces, radius = COIN_R) {
  const overlaps = (x, y) => {
    for (const p of pieces) {
      if (p.pocketed) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const d = radius + COIN_R + 2;
      if (dx * dx + dy * dy < d * d) return true;
    }
    return false;
  };
  if (!overlaps(CENTER, CENTER)) return { x: CENTER, y: CENTER };
  for (let r = 10; r <= 180; r += 10) {
    const steps = Math.max(8, Math.floor((2 * Math.PI * r) / 14));
    for (let i = 0; i < steps; i += 1) {
      const ang = (2 * Math.PI * i) / steps;
      const x = CENTER + Math.cos(ang) * r;
      const y = CENTER + Math.sin(ang) * r;
      if (!overlaps(x, y)) return { x, y };
    }
  }
  return { x: CENTER, y: CENTER };
}

function createInitialPieces() {
  const pieces = [{ id: 'queen', type: 'queen', x: CENTER, y: CENTER, vx: 0, vy: 0, pocketed: false }];
  let whiteCount = 0;
  let blackCount = 0;

  // Inner ring: 6 coins (alternating white/black)
  const r1 = COIN_R * 2 + 1.2;
  for (let i = 0; i < 6; i += 1) {
    const ang = (2 * Math.PI * i) / 6;
    const type = i % 2 === 0 ? 'white' : 'black';
    const id = type === 'white' ? `w_${whiteCount++}` : `b_${blackCount++}`;
    pieces.push({
      id,
      type,
      x: CENTER + Math.cos(ang) * r1,
      y: CENTER + Math.sin(ang) * r1,
      vx: 0,
      vy: 0,
      pocketed: false,
    });
  }

  // Outer ring: 12 coins (6 white, 6 black)
  const r2 = COIN_R * 4 + 2.4;
  for (let i = 0; i < 12; i += 1) {
    const ang = (2 * Math.PI * i) / 12 + Math.PI / 12;
    const type = i % 2 === 0 ? 'white' : 'black';
    const id = type === 'white' ? `w_${whiteCount++}` : `b_${blackCount++}`;
    pieces.push({
      id,
      type,
      x: CENTER + Math.cos(ang) * r2,
      y: CENTER + Math.sin(ang) * r2,
      vx: 0,
      vy: 0,
      pocketed: false,
    });
  }

  return pieces;
}

const LOBBY_PREVIEW_PIECES = createInitialPieces();

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCarromBoardBase(ctx) {
  // Layered Rosewood Frame + Brass Corner Inlays
  ctx.fillStyle = '#2d1409';
  ctx.fillRect(0, 0, BOARD_SIZE, BOARD_SIZE);

  drawRoundedRect(ctx, 8, 8, BOARD_SIZE - 16, BOARD_SIZE - 16, 28);
  ctx.fillStyle = '#5c2c16';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1b0c05';
  ctx.stroke();

  drawRoundedRect(ctx, 20, 20, BOARD_SIZE - 40, BOARD_SIZE - 40, 22);
  ctx.fillStyle = '#7b3e20';
  ctx.fill();

  // 4 subtle brass corner accents on the frame
  for (const [cx, cy] of [
    [22, 22],
    [BOARD_SIZE - 46, 22],
    [22, BOARD_SIZE - 46],
    [BOARD_SIZE - 46, BOARD_SIZE - 46],
  ]) {
    drawRoundedRect(ctx, cx, cy, 24, 24, 6);
    ctx.fillStyle = '#d4a656';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#5a3a14';
    ctx.stroke();
  }

  // Smooth Birch Playfield (high contrast for White, Black & Red coins)
  drawRoundedRect(ctx, PLAY_MIN, PLAY_MIN, PLAY_MAX - PLAY_MIN, PLAY_MAX - PLAY_MIN, 16);
  const woodGrad = ctx.createRadialGradient(CENTER, CENTER, 40, CENTER, CENTER, 460);
  woodGrad.addColorStop(0, '#fbf0d9');
  woodGrad.addColorStop(1, '#f0d8ad');
  ctx.fillStyle = woodGrad;
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#241208';
  ctx.stroke();

  // Inner playfield hairline border
  drawRoundedRect(ctx, PLAY_MIN + 8, PLAY_MIN + 8, PLAY_MAX - PLAY_MIN - 16, PLAY_MAX - PLAY_MIN - 16, 12);
  ctx.strokeStyle = 'rgba(139, 90, 43, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Corner pockets with recessed rim
  for (const pk of POCKETS) {
    ctx.beginPath();
    ctx.arc(pk.x, pk.y, POCKET_DRAW_R + 4, 0, Math.PI * 2);
    ctx.fillStyle = '#b98842';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(pk.x, pk.y, POCKET_DRAW_R + 1, 0, Math.PI * 2);
    ctx.fillStyle = '#2a180d';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(pk.x, pk.y, POCKET_DRAW_R - 1, 0, Math.PI * 2);
    ctx.fillStyle = '#0b0c10';
    ctx.fill();
  }

  // Center 8-point Carrom Compass Star & Rings
  ctx.save();
  ctx.translate(CENTER, CENTER);
  for (let i = 0; i < 8; i += 1) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 4);
    ctx.beginPath();
    ctx.moveTo(0, -70);
    ctx.lineTo(10, -24);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(200, 40, 56, 0.26)' : 'rgba(42, 34, 29, 0.20)';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, -70);
    ctx.lineTo(-10, -24);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(42, 34, 29, 0.16)' : 'rgba(200, 40, 56, 0.14)';
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(CENTER, CENTER, 88, 0, Math.PI * 2);
  ctx.strokeStyle = '#231a15';
  ctx.lineWidth = 2.8;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(CENTER, CENTER, 74, 0, Math.PI * 2);
  ctx.strokeStyle = '#c82838';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(CENTER, CENTER, 21, 0, Math.PI * 2);
  ctx.fillStyle = '#dc2646';
  ctx.fill();
  ctx.strokeStyle = '#231a15';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // 4 Double Baselines + Crimson/Cream End Circles
  for (let side = 0; side < 4; side += 1) {
    ctx.save();
    ctx.translate(CENTER, CENTER);
    ctx.rotate((side * Math.PI) / 2);
    ctx.translate(-CENTER, -CENTER);

    const yMain = PLAY_MAX - BASELINE_INSET;
    const x0 = CENTER - BASELINE_HALF_SPAN;
    const x1 = CENTER + BASELINE_HALF_SPAN;

    ctx.strokeStyle = '#231a15';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x0, yMain + 14);
    ctx.lineTo(x1, yMain + 14);
    ctx.stroke();

    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x0, yMain - 14);
    ctx.lineTo(x1, yMain - 14);
    ctx.stroke();

    for (const ex of [x0, x1]) {
      ctx.beginPath();
      ctx.arc(ex, yMain, 14, 0, Math.PI * 2);
      ctx.fillStyle = '#dc2626';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#231a15';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ex, yMain, 6.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#fef2f2';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4 Diagonal Foul Arrows with Arrowheads & Curved Arcs
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    const startX = CENTER + sx * 108;
    const startY = CENTER + sy * 108;
    const endX = CENTER + sx * 246;
    const endY = CENTER + sy * 246;

    ctx.strokeStyle = '#231a15';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    const ang = Math.atan2(sy, sx);
    // Arrowhead pointing toward pocket
    ctx.beginPath();
    ctx.moveTo(endX, endY);
    ctx.lineTo(endX - Math.cos(ang - 0.45) * 12, endY - Math.sin(ang - 0.45) * 12);
    ctx.moveTo(endX, endY);
    ctx.lineTo(endX - Math.cos(ang + 0.45) * 12, endY - Math.sin(ang + 0.45) * 12);
    ctx.stroke();

    // Decorative curved foul arc
    ctx.beginPath();
    ctx.arc(endX - sx * 10, endY - sy * 10, 24, ang + Math.PI - 1.05, ang + Math.PI + 1.05);
    ctx.stroke();
  }
}

function drawCoin(ctx, x, y, type) {
  // Grounded drop shadow
  ctx.beginPath();
  ctx.arc(x + 2, y + 3, COIN_R + 0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.fill();

  if (type === 'white') {
    ctx.beginPath();
    ctx.arc(x, y, COIN_R, 0, Math.PI * 2);
    ctx.fillStyle = '#fffcf2';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#6b4423';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, COIN_R * 0.66, 0, Math.PI * 2);
    ctx.strokeStyle = '#c4955c';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, COIN_R * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = '#d6ab72';
    ctx.fill();
    return;
  }

  if (type === 'black') {
    ctx.beginPath();
    ctx.arc(x, y, COIN_R, 0, Math.PI * 2);
    ctx.fillStyle = '#181b24';
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#090a0f';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, COIN_R * 0.66, 0, Math.PI * 2);
    ctx.strokeStyle = '#7c8aa0';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, COIN_R * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = '#475569';
    ctx.fill();
    return;
  }

  // Red Queen — unmistakable ruby + gold centerpiece
  ctx.beginPath();
  ctx.arc(x, y, COIN_R, 0, Math.PI * 2);
  ctx.fillStyle = '#e11d48';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#881337';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, COIN_R * 0.64, 0, Math.PI * 2);
  ctx.strokeStyle = '#fda4af';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, COIN_R * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = '#fde047';
  ctx.fill();
}

function drawStriker(ctx, x, y, isInvalid = false) {
  ctx.beginPath();
  ctx.arc(x + 2.5, y + 3.5, STRIKER_R + 0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x, y, STRIKER_R, 0, Math.PI * 2);
  ctx.fillStyle = isInvalid ? '#fecaca' : '#0ea5e9';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = isInvalid ? '#b91c1c' : '#0f172a';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, STRIKER_R * 0.68, 0, Math.PI * 2);
  ctx.fillStyle = isInvalid ? '#f87171' : '#ffffff';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = isInvalid ? '#dc2626' : '#0284c7';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, STRIKER_R * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = isInvalid ? '#b91c1c' : '#facc15';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#0f172a';
  ctx.stroke();
}

function computeAimHit(sx, sy, ux, uy, pieces) {
  let tMin = 680;
  let hitKind = 'wall';

  const minB = PLAY_MIN + STRIKER_R;
  const maxB = PLAY_MAX - STRIKER_R;
  if (ux > 1e-6) tMin = Math.min(tMin, (maxB - sx) / ux);
  else if (ux < -1e-6) tMin = Math.min(tMin, (minB - sx) / ux);
  if (uy > 1e-6) tMin = Math.min(tMin, (maxB - sy) / uy);
  else if (uy < -1e-6) tMin = Math.min(tMin, (minB - sy) / uy);

  const rSum = STRIKER_R + COIN_R;
  for (const p of pieces) {
    if (p.pocketed) continue;
    const ocx = sx - p.x;
    const ocy = sy - p.y;
    const b = ocx * ux + ocy * uy;
    const c = ocx * ocx + ocy * ocy - rSum * rSum;
    const disc = b * b - c;
    if (disc < 0) continue;
    const tHit = -b - Math.sqrt(disc);
    if (tHit > 1 && tHit < tMin) {
      tMin = tHit;
      hitKind = 'coin';
    }
  }

  return {
    x: sx + ux * tMin,
    y: sy + uy * tMin,
    hitKind,
  };
}

function StrikerTrack({ value, disabled, blocked, compact = false, onChange }) {
  const innerRef = useRef(null);
  const draggingRef = useRef(false);

  const emitFromClientX = (clientX) => {
    const el = innerRef.current;
    if (!el || disabled) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const norm = (clientX - rect.left) / rect.width;
    const clamped = Math.max(-1, Math.min(1, norm * 2 - 1));
    onChange?.(Number(clamped.toFixed(3)));
  };

  const pct = ((Math.max(-1, Math.min(1, value)) + 1) * 50).toFixed(2);

  return (
    <div
      style={{ touchAction: 'none' }}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (disabled) return;
        draggingRef.current = true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        emitFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current || disabled) return;
        e.stopPropagation();
        emitFromClientX(e.clientX);
      }}
      onPointerUp={(e) => {
        if (!draggingRef.current) return;
        e.stopPropagation();
        draggingRef.current = false;
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
      }}
      className={`relative w-full ${
        compact ? 'h-8' : 'h-10'
      } rounded-full border-2 border-[#111111] shadow-[2px_2px_0_#111111] px-4 flex items-center select-none touch-none-strict ${
        disabled
          ? 'bg-[#e2e8f0] opacity-55 cursor-not-allowed'
          : blocked
            ? 'bg-[#fee2e2] cursor-ew-resize'
            : 'bg-[#fef3c7] cursor-ew-resize'
      }`}
    >
      {/* Inner usable span */}
      <div ref={innerRef} className="relative w-full h-full flex items-center pointer-events-none">
        {/* Baseline groove + end dots + center tick */}
        <div className="w-full h-1.5 rounded-full bg-[#78350f]/25 relative flex items-center">
          <span className="absolute left-0 w-2.5 h-2.5 -translate-x-1/2 rounded-full bg-[#dc2626] border border-[#111111]" />
          <span className="absolute left-1/2 w-0.5 h-3.5 -translate-x-1/2 rounded-full bg-[#111111]/35" />
          <span className="absolute right-0 w-2.5 h-2.5 translate-x-1/2 rounded-full bg-[#dc2626] border border-[#111111]" />
        </div>

        {/* Tactile striker puck thumb */}
        <div
          style={{ left: `${pct}%` }}
          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 ${
            compact ? 'w-6 h-6' : 'w-8 h-8'
          } rounded-full border-[2.5px] border-[#111111] shadow-[1.5px_1.5px_0_#111111] flex items-center justify-center ${
            blocked ? 'bg-[#ef4444]' : 'bg-[#0ea5e9]'
          }`}
        >
          <span className="w-3.5 h-3.5 rounded-full bg-white border border-[#0284c7] flex items-center justify-center">
            <span className="w-1.5 h-1.5 rounded-full bg-[#facc15]" />
          </span>
        </div>
      </div>
    </div>
  );
}

export function CarromGame({
  stationId,
  localPeerId,
  playerSlot,
  players,
  participants,
  tableStatus,
  minPlayers = 2,
  maxPlayers = 4,
  isMobile = false,
  subscribeGamePackets,
  onSendPacket,
  onStartMatch,
  onResetTable,
}) {
  const canvasRef = useRef(null);
  const bgCanvasRef = useRef(null);
  const boardFit = useBoxFit(1, 500, 500);

  const isAuthority = players[0] === localPeerId;
  const isSpectator = playerSlot < 0;

  const getName = useCallback(
    (pid) => participants?.find((p) => p.peerId === pid)?.name || 'Player',
    [participants]
  );

  const [matchState, setMatchState] = useState(null);
  const [sliderT, setSliderT] = useState(0);
  const [pendingShot, setPendingShot] = useState(false);

  const stateRef = useRef(null);
  const playersRef = useRef(players);
  const participantsRef = useRef(participants);
  const tableStatusRef = useRef(tableStatus);
  const isAuthorityRef = useRef(isAuthority);
  const isMobileRef = useRef(isMobile);
  const pendingShotTimerRef = useRef(null);
  const evaluateShotRulesRef = useRef(null);

  useEffect(() => {
    return () => {
      if (pendingShotTimerRef.current) {
        clearTimeout(pendingShotTimerRef.current);
        pendingShotTimerRef.current = null;
      }
    };
  }, []);

  playersRef.current = players;
  participantsRef.current = participants;
  tableStatusRef.current = tableStatus;
  isAuthorityRef.current = isAuthority;
  isMobileRef.current = isMobile;

  // Live physics simulation state (runs in RAF, never drives React renders per frame)
  const simRef = useRef({
    active: false,
    pieces: [],
    striker: { x: CENTER, y: PLAY_MAX - BASELINE_INSET, vx: 0, vy: 0, pocketed: false },
    pocketedThisShot: [],
    strikerPocketed: false,
    accumulator: 0,
    lastTime: 0,
  });

  // Aiming & remote aim preview
  const dragRef = useRef({
    active: false,
    mode: null,
    anchorX: 0,
    anchorY: 0,
    currX: 0,
    currY: 0,
  });
  const remoteAimRef = useRef(null);
  const lastAimSentAtRef = useRef(0);

  // Build initial board canvas once
  useEffect(() => {
    const off = document.createElement('canvas');
    off.width = BOARD_SIZE;
    off.height = BOARD_SIZE;
    drawCarromBoardBase(off.getContext('2d'));
    bgCanvasRef.current = off;
  }, []);

  const buildFreshMatchState = useCallback((rosterIds) => {
    const sides = getAssignedSides(rosterIds.length);
    const roster = rosterIds.map((pid, idx) => ({
      peerId: pid,
      name: participantsRef.current?.find((p) => p.peerId === pid)?.name || 'Player',
      side: sides[idx] ?? idx,
      score: 0,
      pocketedWhite: 0,
      pocketedBlack: 0,
      hasQueen: false,
      left: false,
    }));
    const pieces = createInitialPieces();
    const firstSide = roster[0]?.side ?? 0;
    const t = findClearBaselineT(firstSide, pieces, 0);
    const spos = baselinePos(firstSide, t);

    return {
      matchId: Date.now(),
      seq: 1,
      roster,
      turnIdx: 0,
      subPhase: 'aiming',
      queenPendingBy: null,
      pieces,
      striker: { x: spos.x, y: spos.y, vx: 0, vy: 0, pocketed: false },
      statusText: `${roster[0]?.name}'s turn — slide striker & drag back to shoot`,
      winnerPeerIds: null,
    };
  }, []);

  const applyAuthoritativeState = useCallback(
    (nextState) => {
      if (pendingShotTimerRef.current) {
        clearTimeout(pendingShotTimerRef.current);
        pendingShotTimerRef.current = null;
      }
      const hadWinner = Boolean(stateRef.current?.winnerPeerIds?.length);
      stateRef.current = nextState;
      if (!hadWinner && nextState?.winnerPeerIds?.length) {
        appSound.playGameWin();
      }
      simRef.current.active = false;
      simRef.current.pieces = nextState.pieces.map((p) => ({ ...p }));
      simRef.current.striker = { ...nextState.striker };
      simRef.current.pocketedThisShot = [];
      simRef.current.strikerPocketed = false;
      remoteAimRef.current = null;
      setPendingShot(false);
      setMatchState(nextState);

      const active = nextState.roster[nextState.turnIdx];
      if (active && active.peerId === localPeerId) {
        setSliderT(posToBaselineT(active.side, nextState.striker.x, nextState.striker.y));
      }
    },
    [localPeerId]
  );

  // Start / reset when tableStatus changes
  useEffect(() => {
    if (tableStatus !== 'playing') {
      if (pendingShotTimerRef.current) {
        clearTimeout(pendingShotTimerRef.current);
        pendingShotTimerRef.current = null;
      }
      stateRef.current = null;
      simRef.current.active = false;
      remoteAimRef.current = null;
      setMatchState(null);
      setPendingShot(false);
      return;
    }

    if (isAuthority && !stateRef.current && players.length >= minPlayers) {
      const fresh = buildFreshMatchState(players);
      applyAuthoritativeState(fresh);
      onSendPacket({ kind: 'CARROM_STATE', state: fresh }, 'control');
    }
  }, [
    tableStatus,
    isAuthority,
    players,
    minPlayers,
    buildFreshMatchState,
    applyAuthoritativeState,
    onSendPacket,
  ]);

  // Late-joining spectators or non-authority players request state sync
  useEffect(() => {
    if (tableStatus !== 'playing' || isAuthority || matchState) return undefined;
    onSendPacket({ kind: 'CARROM_SYNC_REQ' }, 'control');
    const id = window.setInterval(() => {
      if (!stateRef.current && tableStatusRef.current === 'playing') {
        onSendPacket({ kind: 'CARROM_SYNC_REQ' }, 'control');
      }
    }, 1200);
    return () => clearInterval(id);
  }, [tableStatus, isAuthority, matchState, onSendPacket]);

  // Mid-match player departure handling
  useEffect(() => {
    if (tableStatus !== 'playing' || !isAuthority || !stateRef.current) return;
    const cur = stateRef.current;
    const activeSet = new Set(players);
    let changed = false;

    const nextRoster = cur.roster.map((entry) => {
      if (!entry.left && !activeSet.has(entry.peerId)) {
        changed = true;
        return { ...entry, left: true };
      }
      return entry;
    });

    if (!changed) return;

    const remaining = nextRoster.filter((r) => !r.left);
    if (cur.subPhase === 'moving' && remaining.length >= 2) {
      if (simRef.current.active && !nextRoster[cur.turnIdx]?.left) {
        const midShotUpdated = { ...cur, roster: nextRoster };
        stateRef.current = midShotUpdated;
        setMatchState(midShotUpdated);
        return;
      }
      if (!simRef.current.active) {
        stateRef.current = { ...cur, roster: nextRoster };
        evaluateShotRulesRef.current?.();
        return;
      }
    }

    let nextWinnerIds = cur.winnerPeerIds;
    let nextSubPhase = cur.subPhase;
    let nextTurnIdx = cur.turnIdx;
    let nextQueenPending = cur.queenPendingBy;
    let nextPieces = cur.pieces;
    let statusText = cur.statusText;

    if (nextQueenPending && !activeSet.has(nextQueenPending)) {
      const qSpot = findClearCenterPos(nextPieces);
      nextPieces = nextPieces.map((p) =>
        p.type === 'queen' ? { ...p, x: qSpot.x, y: qSpot.y, vx: 0, vy: 0, pocketed: false } : p
      );
      nextQueenPending = null;
    }

    if (!nextWinnerIds && remaining.length === 1) {
      nextWinnerIds = [remaining[0].peerId];
      nextSubPhase = 'finished';
      statusText = `${remaining[0].name} wins — opponents left the table!`;
    } else if (!nextWinnerIds && nextRoster[nextTurnIdx]?.left) {
      for (let step = 1; step <= nextRoster.length; step += 1) {
        const idx = (nextTurnIdx + step) % nextRoster.length;
        if (!nextRoster[idx].left) {
          nextTurnIdx = idx;
          break;
        }
      }
      nextSubPhase = 'aiming';
      statusText = `Player left — ${nextRoster[nextTurnIdx]?.name}'s turn`;
    }

    const activeSide = nextRoster[nextTurnIdx]?.side ?? 0;
    const clearT = findClearBaselineT(activeSide, nextPieces, 0);
    const spos = baselinePos(activeSide, clearT);

    const updated = {
      ...cur,
      seq: cur.seq + 1,
      roster: nextRoster,
      turnIdx: nextTurnIdx,
      subPhase: nextSubPhase,
      queenPendingBy: nextQueenPending,
      pieces: nextPieces,
      striker: { x: spos.x, y: spos.y, vx: 0, vy: 0, pocketed: false },
      statusText,
      winnerPeerIds: nextWinnerIds,
    };

    applyAuthoritativeState(updated);
    onSendPacket({ kind: 'CARROM_SETTLED', state: updated }, 'control');
  }, [players, tableStatus, isAuthority, applyAuthoritativeState, onSendPacket]);

  const startShotSimulation = useCallback(
    (strikerX, strikerY, vx, vy) => {
      const cur = stateRef.current;
      if (!cur) return;

      const piecesCopy = cur.pieces.map((p) => ({ ...p, vx: 0, vy: 0 }));
      simRef.current = {
        active: true,
        pieces: piecesCopy,
        striker: { x: strikerX, y: strikerY, vx, vy, pocketed: false },
        pocketedThisShot: [],
        strikerPocketed: false,
        accumulator: 0,
        lastTime: performance.now(),
      };
      remoteAimRef.current = null;
      dragRef.current.active = false;

      const movingState = {
        ...cur,
        subPhase: 'moving',
        striker: { x: strikerX, y: strikerY, vx, vy, pocketed: false },
      };
      stateRef.current = movingState;
      setMatchState(movingState);
      setPendingShot(false);
    },
    []
  );

  const evaluateShotRulesAsAuthority = useCallback(() => {
    const cur = stateRef.current;
    if (!cur || cur.subPhase !== 'moving') return;

    const sim = simRef.current;
    const active = cur.roster[cur.turnIdx];
    const activePeerId = active?.peerId;

    let nextPieces = sim.pieces.map((p) => ({ ...p, vx: 0, vy: 0 }));
    let nextRoster = cur.roster.map((r) => ({ ...r }));
    let nextQueenPending = cur.queenPendingBy;
    let nextTurnIdx = cur.turnIdx;
    let keepTurn = false;
    const notes = [];

    const pocketedIds = sim.pocketedThisShot;
    const pocketedCoins = pocketedIds.filter((id) => id !== 'queen');
    const queenPocketedThisShot = pocketedIds.includes('queen');

    const returnOneCoinToCenter = (preferTypes) => {
      for (const t of preferTypes) {
        const idx = nextPieces.findIndex((p) => p.pocketed && p.type === t);
        if (idx >= 0) {
          const pos = findClearCenterPos(nextPieces);
          nextPieces[idx] = { ...nextPieces[idx], x: pos.x, y: pos.y, vx: 0, vy: 0, pocketed: false };
          return t;
        }
      }
      return null;
    };

    const returnQueenToCenter = () => {
      const qIdx = nextPieces.findIndex((p) => p.type === 'queen');
      if (qIdx >= 0) {
        const pos = findClearCenterPos(nextPieces);
        nextPieces[qIdx] = { ...nextPieces[qIdx], x: pos.x, y: pos.y, vx: 0, vy: 0, pocketed: false };
      }
    };

    const pEntry = nextRoster[cur.turnIdx];

    if (sim.strikerPocketed) {
      // Striker Foul: -10 pts (min 0), return Queen if pocketed/pending, return 1 coin
      pEntry.score = Math.max(0, pEntry.score - 10);
      if (queenPocketedThisShot || nextQueenPending === activePeerId) {
        returnQueenToCenter();
        nextQueenPending = null;
      }

      // Return any coins pocketed on this foul shot back to center
      for (const cid of pocketedCoins) {
        const cIdx = nextPieces.findIndex((p) => p.id === cid);
        if (cIdx >= 0) {
          const pos = findClearCenterPos(nextPieces);
          nextPieces[cIdx] = { ...nextPieces[cIdx], x: pos.x, y: pos.y, vx: 0, vy: 0, pocketed: false };
        }
      }
      // Plus penalty coin if player had previously pocketed any coin
      if (pocketedCoins.length === 0 && (pEntry.pocketedWhite > 0 || pEntry.pocketedBlack > 0)) {
        const returnedType = returnOneCoinToCenter(
          pEntry.pocketedBlack > 0 ? ['black', 'white'] : ['white', 'black']
        );
        if (returnedType === 'white' && pEntry.pocketedWhite > 0) {
          pEntry.pocketedWhite -= 1;
          pEntry.score = Math.max(0, pEntry.score - 20);
        } else if (returnedType === 'black' && pEntry.pocketedBlack > 0) {
          pEntry.pocketedBlack -= 1;
          pEntry.score = Math.max(0, pEntry.score - 10);
        }
      }
      keepTurn = false;
      notes.push(`${pEntry.name} fouled (striker pocketed, -10 pts)`);
    } else {
      // Clean shot — score pocketed white/black coins
      let gainedPts = 0;
      for (const cid of pocketedCoins) {
        const piece = nextPieces.find((p) => p.id === cid);
        if (!piece) continue;
        if (piece.type === 'white') {
          pEntry.pocketedWhite += 1;
          pEntry.score += 20;
          gainedPts += 20;
        } else if (piece.type === 'black') {
          pEntry.pocketedBlack += 1;
          pEntry.score += 10;
          gainedPts += 10;
        }
      }

      if (queenPocketedThisShot) {
        if (pocketedCoins.length > 0) {
          pEntry.score += 50;
          pEntry.hasQueen = true;
          nextQueenPending = null;
          keepTurn = true;
          notes.push(`${pEntry.name} pocketed & covered the Queen (+50)!`);
        } else {
          const coinsRemaining = nextPieces.some((p) => p.type !== 'queen' && !p.pocketed);
          if (!coinsRemaining) {
            pEntry.score += 50;
            pEntry.hasQueen = true;
            nextQueenPending = null;
          } else {
            nextQueenPending = activePeerId;
            keepTurn = true;
            notes.push(`${pEntry.name} pocketed Queen — sink a coin next shot to cover!`);
          }
        }
      } else if (nextQueenPending === activePeerId) {
        if (pocketedCoins.length > 0) {
          pEntry.score += 50;
          pEntry.hasQueen = true;
          nextQueenPending = null;
          keepTurn = true;
          notes.push(`${pEntry.name} covered the Queen (+50)!`);
        } else {
          returnQueenToCenter();
          nextQueenPending = null;
          keepTurn = false;
          notes.push(`${pEntry.name} missed Queen cover — Queen returned to center.`);
        }
      } else if (pocketedCoins.length > 0) {
        keepTurn = true;
        notes.push(`${pEntry.name} scored +${gainedPts} pts!`);
      } else {
        keepTurn = false;
        notes.push(`${pEntry.name} missed.`);
      }
    }

    // Check if board is cleared (all 18 coins pocketed & Queen not on board & not pending)
    const anyCoinsLeft = nextPieces.some((p) => p.type !== 'queen' && !p.pocketed);
    const queenOnBoard = nextPieces.some((p) => p.type === 'queen' && !p.pocketed);
    let winnerPeerIds = null;
    let nextSubPhase = 'aiming';

    if (!anyCoinsLeft && !queenOnBoard && !nextQueenPending) {
      nextSubPhase = 'finished';
      const activePlayers = nextRoster.filter((r) => !r.left);
      const topScore = Math.max(...activePlayers.map((r) => r.score));
      winnerPeerIds = activePlayers.filter((r) => r.score === topScore).map((r) => r.peerId);
      const winNames = activePlayers
        .filter((r) => winnerPeerIds.includes(r.peerId))
        .map((r) => r.name)
        .join(' & ');
      notes.push(`Board cleared! ${winNames} wins with ${topScore} pts!`);
    } else if (!keepTurn) {
      for (let step = 1; step <= nextRoster.length; step += 1) {
        const idx = (cur.turnIdx + step) % nextRoster.length;
        if (!nextRoster[idx].left) {
          nextTurnIdx = idx;
          break;
        }
      }
    }

    const nextActive = nextRoster[nextTurnIdx];
    const nextSide = nextActive?.side ?? 0;
    const clearT = findClearBaselineT(nextSide, nextPieces, 0);
    const spos = baselinePos(nextSide, clearT);

    const settled = {
      ...cur,
      seq: cur.seq + 1,
      roster: nextRoster,
      turnIdx: nextTurnIdx,
      subPhase: nextSubPhase,
      queenPendingBy: nextQueenPending,
      pieces: nextPieces,
      striker: { x: spos.x, y: spos.y, vx: 0, vy: 0, pocketed: false },
      statusText:
        nextSubPhase === 'finished'
          ? notes[notes.length - 1]
          : `${notes[0] ? `${notes[0]} · ` : ''}${nextActive?.name}'s turn`,
      winnerPeerIds,
    };

    applyAuthoritativeState(settled);
    onSendPacket({ kind: 'CARROM_SETTLED', state: settled }, 'control');
  }, [applyAuthoritativeState, onSendPacket]);
  evaluateShotRulesRef.current = evaluateShotRulesAsAuthority;

  // Subscribe to Carrom multiplayer packets
  useEffect(() => {
    const unsub = subscribeGamePackets(stationId, (fromPeerId, payload) => {
      if (!payload) return;

      if (payload.kind === 'CARROM_SYNC_REQ') {
        if (isAuthorityRef.current && stateRef.current) {
          onSendPacket({ kind: 'CARROM_STATE', state: stateRef.current }, 'control');
        }
        return;
      }

      if (payload.kind === 'CARROM_AIM') {
        const cur = stateRef.current;
        if (
          cur &&
          cur.subPhase === 'aiming' &&
          cur.roster[cur.turnIdx]?.peerId === fromPeerId
        ) {
          remoteAimRef.current = {
            strikerX: payload.strikerX,
            strikerY: payload.strikerY,
            aimX: payload.aimX ?? null,
            aimY: payload.aimY ?? null,
          };
          simRef.current.striker.x = payload.strikerX;
          simRef.current.striker.y = payload.strikerY;
        }
        return;
      }

      if (payload.kind === 'CARROM_SHOT_REQ') {
        if (!isAuthorityRef.current) return;
        const cur = stateRef.current;
        if (!cur || cur.subPhase !== 'aiming') return;
        const active = cur.roster[cur.turnIdx];
        if (!active || active.peerId !== fromPeerId) return;
        if (Number.isInteger(payload.seq) && payload.seq !== cur.seq) return;

        // Clamp striker to active player's baseline & validate speed
        const t = posToBaselineT(active.side, payload.strikerX, payload.strikerY);
        const clampedPos = baselinePos(active.side, t);
        if (!isStrikerClear(clampedPos.x, clampedPos.y, cur.pieces)) return;

        let vx = Number(payload.vx) || 0;
        let vy = Number(payload.vy) || 0;
        const spd = Math.hypot(vx, vy);
        if (spd < 40) return;
        if (spd > MAX_SHOT_SPEED) {
          const s = MAX_SHOT_SPEED / spd;
          vx *= s;
          vy *= s;
        }

        startShotSimulation(clampedPos.x, clampedPos.y, vx, vy);
        onSendPacket(
          {
            kind: 'CARROM_SHOT',
            seq: cur.seq,
            strikerX: clampedPos.x,
            strikerY: clampedPos.y,
            vx,
            vy,
          },
          'control'
        );
        return;
      }

      if (payload.kind === 'CARROM_SHOT') {
        const cur = stateRef.current;
        if (!cur || cur.subPhase !== 'aiming') return;
        if (Number.isInteger(payload.seq) && payload.seq !== cur.seq) return;
        startShotSimulation(payload.strikerX, payload.strikerY, payload.vx, payload.vy);
        return;
      }

      if ((payload.kind === 'CARROM_SETTLED' || payload.kind === 'CARROM_STATE') && payload.state) {
        const incoming = payload.state;
        const cur = stateRef.current;
        if (!cur || incoming.matchId !== cur.matchId || incoming.seq > cur.seq) {
          applyAuthoritativeState(incoming);
        }
      }
    });

    return unsub;
  }, [stationId, subscribeGamePackets, onSendPacket, startShotSimulation, applyAuthoritativeState]);

  // Physics step helper
  const stepPhysics = (sim) => {
    const bodyList = sim.pieces
      .filter((p) => !p.pocketed)
      .map((p) => ({ obj: p, r: COIN_R, m: COIN_MASS, isStriker: false }));
    if (!sim.striker.pocketed) {
      bodyList.push({ obj: sim.striker, r: STRIKER_R, m: STRIKER_MASS, isStriker: true });
    }

    // Integrate positions & apply wall bounces + friction
    for (const b of bodyList) {
      const o = b.obj;
      o.x += o.vx * FIXED_DT;
      o.y += o.vy * FIXED_DT;

      const minB = PLAY_MIN + b.r;
      const maxB = PLAY_MAX - b.r;
      if (o.x < minB) {
        o.x = minB;
        o.vx = Math.abs(o.vx) * WALL_RESTITUTION;
      } else if (o.x > maxB) {
        o.x = maxB;
        o.vx = -Math.abs(o.vx) * WALL_RESTITUTION;
      }
      if (o.y < minB) {
        o.y = minB;
        o.vy = Math.abs(o.vy) * WALL_RESTITUTION;
      } else if (o.y > maxB) {
        o.y = maxB;
        o.vy = -Math.abs(o.vy) * WALL_RESTITUTION;
      }

      o.vx *= SUBSTEP_FRICTION;
      o.vy *= SUBSTEP_FRICTION;
    }

    // Elastic circle-circle collisions
    for (let i = 0; i < bodyList.length; i += 1) {
      for (let j = i + 1; j < bodyList.length; j += 1) {
        const A = bodyList[i];
        const B = bodyList[j];
        const dx = B.obj.x - A.obj.x;
        const dy = B.obj.y - A.obj.y;
        const minD = A.r + B.r;
        const distSq = dx * dx + dy * dy;
        if (distSq >= minD * minD || distSq < 1e-6) continue;

        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;

        // Positional overlap correction
        const overlap = minD - dist;
        const invMassSum = 1 / A.m + 1 / B.m;
        A.obj.x -= nx * overlap * (1 / A.m / invMassSum);
        A.obj.y -= ny * overlap * (1 / A.m / invMassSum);
        B.obj.x += nx * overlap * (1 / B.m / invMassSum);
        B.obj.y += ny * overlap * (1 / B.m / invMassSum);

        // Relative velocity along normal
        const rvx = B.obj.vx - A.obj.vx;
        const rvy = B.obj.vy - A.obj.vy;
        const velAlongNormal = rvx * nx + rvy * ny;
        if (velAlongNormal > 0) continue;

        const jImpulse = (-(1 + PIECE_RESTITUTION) * velAlongNormal) / invMassSum;
        if (Math.abs(velAlongNormal) > 35) {
          appSound.playCarromClack(Math.min(1, Math.abs(velAlongNormal) / 700));
        }
        const ix = jImpulse * nx;
        const iy = jImpulse * ny;
        A.obj.vx -= ix / A.m;
        A.obj.vy -= iy / A.m;
        B.obj.vx += ix / B.m;
        B.obj.vy += iy / B.m;
      }
    }

    // Pocket detection & stop-threshold clamping
    let anyMoving = false;
    for (const b of bodyList) {
      const o = b.obj;
      let pocketed = false;
      for (const pk of POCKETS) {
        const dx = o.x - pk.x;
        const dy = o.y - pk.y;
        if (dx * dx + dy * dy <= POCKET_CAPTURE_R * POCKET_CAPTURE_R) {
          o.pocketed = true;
          o.vx = 0;
          o.vy = 0;
          pocketed = true;
          if (b.isStriker) {
            sim.strikerPocketed = true;
            appSound.playCarromFoul();
          } else {
            if (!sim.pocketedThisShot.includes(o.id)) {
              sim.pocketedThisShot.push(o.id);
            }
            appSound.playCarromPocket();
          }
          break;
        }
      }
      if (!pocketed) {
        const spd = Math.hypot(o.vx, o.vy);
        if (spd < STOP_SPEED) {
          o.vx = 0;
          o.vy = 0;
        } else {
          anyMoving = true;
        }
      }
    }

    return anyMoving;
  };

  // Main 60fps canvas simulation + render loop
  useEffect(() => {
    let rafId = 0;

    const frame = (now) => {
      const sim = simRef.current;
      if (sim.active) {
        const dt = Math.min(0.05, Math.max(0, (now - sim.lastTime) / 1000));
        sim.lastTime = now;
        sim.accumulator += dt;
        let steps = 0;
        let stillMoving = true;
        while (sim.accumulator >= FIXED_DT && steps < 8) {
          stillMoving = stepPhysics(sim);
          sim.accumulator -= FIXED_DT;
          steps += 1;
          if (!stillMoving) break;
        }
        if (!stillMoving) {
          sim.active = false;
          if (isAuthorityRef.current) {
            evaluateShotRulesAsAuthority();
          }
        }
      }

      const canvas = canvasRef.current;
      const bg = bgCanvasRef.current;
      if (canvas && bg) {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, BOARD_SIZE, BOARD_SIZE);

        const cur = stateRef.current;
        const localEntry = cur?.roster?.find((r) => r.peerId === localPeerId);
        const viewRot = getViewRotation(localEntry?.side ?? 0);

        ctx.save();
        if (viewRot !== 0) {
          ctx.translate(CENTER, CENTER);
          ctx.rotate(viewRot);
          ctx.translate(-CENTER, -CENTER);
        }

        ctx.drawImage(bg, 0, 0);

        if (cur) {
          // Soft golden glow on the active player's baseline during aiming
          if (cur.subPhase === 'aiming') {
            const activeSide = cur.roster[cur.turnIdx]?.side ?? 0;
            const bA = baselinePos(activeSide, -1);
            const bB = baselinePos(activeSide, 1);
            ctx.save();
            ctx.strokeStyle = 'rgba(14, 165, 233, 0.26)';
            ctx.lineWidth = 30;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(bA.x, bA.y);
            ctx.lineTo(bB.x, bB.y);
            ctx.stroke();
            ctx.restore();
          }

          const piecesToDraw = sim.active ? sim.pieces : cur.pieces;
          for (const p of piecesToDraw) {
            if (!p.pocketed) drawCoin(ctx, p.x, p.y, p.type);
          }

          if (cur.subPhase !== 'finished') {
            const activePlayer = cur.roster[cur.turnIdx];
            const isLocalActive =
              cur.subPhase === 'aiming' && activePlayer?.peerId === localPeerId;
            const strikerObj = sim.active
              ? sim.striker
              : !isLocalActive && remoteAimRef.current
                ? {
                    x: remoteAimRef.current.strikerX,
                    y: remoteAimRef.current.strikerY,
                    pocketed: false,
                  }
                : sim.striker;

            if (!strikerObj.pocketed) {
              const invalidPos =
                cur.subPhase === 'aiming' && !isStrikerClear(strikerObj.x, strikerObj.y, piecesToDraw);

              // Compute local (direct or relative anywhere-on-board) or remote aim vector
              const maxPull = isMobileRef.current ? 125 : MAX_PULL_PX;
              let aimVec = null;
              if (isLocalActive && dragRef.current.active) {
                const d = dragRef.current;
                aimVec =
                  d.mode === 'direct'
                    ? { dx: strikerObj.x - d.currX, dy: strikerObj.y - d.currY }
                    : { dx: d.anchorX - d.currX, dy: d.anchorY - d.currY };
              } else if (!isLocalActive && remoteAimRef.current?.aimX != null) {
                aimVec = {
                  dx: strikerObj.x - remoteAimRef.current.aimX,
                  dy: strikerObj.y - remoteAimRef.current.aimY,
                };
              }

              if (cur.subPhase === 'aiming' && aimVec && !invalidPos) {
                const { dx, dy } = aimVec;
                const pullDist = Math.hypot(dx, dy);
                if (pullDist >= MIN_PULL_PX) {
                  const clampedPull = Math.min(maxPull, pullDist);
                  const ux = dx / pullDist;
                  const uy = dy / pullDist;
                  const powerRatio = clampedPull / maxPull;

                  // Power circle around striker
                  ctx.beginPath();
                  ctx.arc(strikerObj.x, strikerObj.y, STRIKER_R + 10 + powerRatio * 34, 0, Math.PI * 2);
                  ctx.strokeStyle = `rgba(14, 165, 233, ${0.45 + powerRatio * 0.45})`;
                  ctx.lineWidth = 3.5;
                  ctx.stroke();

                  // Pull handle behind striker
                  const pullEndX = strikerObj.x - ux * (clampedPull * 0.85);
                  const pullEndY = strikerObj.y - uy * (clampedPull * 0.85);
                  ctx.beginPath();
                  ctx.moveTo(strikerObj.x, strikerObj.y);
                  ctx.lineTo(pullEndX, pullEndY);
                  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
                  ctx.lineWidth = 3.5;
                  ctx.stroke();
                  ctx.beginPath();
                  ctx.arc(pullEndX, pullEndY, 7, 0, Math.PI * 2);
                  ctx.fillStyle = '#0ea5e9';
                  ctx.fill();

                  // Raycast forward aim line to first coin/wall contact
                  const hit = computeAimHit(strikerObj.x, strikerObj.y, ux, uy, piecesToDraw);
                  ctx.save();
                  ctx.setLineDash([9, 8]);
                  ctx.beginPath();
                  ctx.moveTo(strikerObj.x, strikerObj.y);
                  ctx.lineTo(hit.x, hit.y);
                  ctx.strokeStyle = hit.hitKind === 'coin' ? '#0284c7' : '#ef4444';
                  ctx.lineWidth = 3;
                  ctx.stroke();
                  ctx.restore();

                  ctx.beginPath();
                  ctx.arc(hit.x, hit.y, STRIKER_R, 0, Math.PI * 2);
                  ctx.strokeStyle =
                    hit.hitKind === 'coin'
                      ? 'rgba(2, 132, 199, 0.5)'
                      : 'rgba(239, 68, 68, 0.4)';
                  ctx.lineWidth = 2.2;
                  ctx.stroke();
                }
              }

              drawStriker(ctx, strikerObj.x, strikerObj.y, invalidPos);
            }
          }
        } else {
          // Lobby preview rack
          for (const p of LOBBY_PREVIEW_PIECES) {
            drawCoin(ctx, p.x, p.y, p.type);
          }
        }

        ctx.restore();

        // Upright power/cancel HUD badge while local player is aiming
        if (cur && cur.subPhase === 'aiming' && dragRef.current.active) {
          const activePlayer = cur.roster[cur.turnIdx];
          if (activePlayer?.peerId === localPeerId) {
            const d = dragRef.current;
            const dx =
              d.mode === 'direct' ? sim.striker.x - d.currX : d.anchorX - d.currX;
            const dy =
              d.mode === 'direct' ? sim.striker.y - d.currY : d.anchorY - d.currY;
            const pullDist = Math.hypot(dx, dy);
            const maxPull = isMobileRef.current ? 125 : MAX_PULL_PX;
            const pct = Math.round(Math.min(1, pullDist / maxPull) * 100);
            const label = pullDist < MIN_PULL_PX ? 'Pull back to aim · Release to cancel' : `Power ${pct}%`;

            ctx.save();
            ctx.font = '800 18px Outfit, Inter, sans-serif';
            const tw = ctx.measureText(label).width + 28;
            drawRoundedRect(ctx, CENTER - tw * 0.5, 14, tw, 30, 15);
            ctx.fillStyle = pullDist < MIN_PULL_PX ? 'rgba(15, 23, 42, 0.84)' : 'rgba(2, 132, 199, 0.92)';
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, CENTER, 29);
            ctx.restore();
          }
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [localPeerId, evaluateShotRulesAsAuthority]);

  // Convert client pointer position -> canonical board coordinates (accounting for local view rotation)
  const clientToBoard = useCallback(
    (clientX, clientY) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: CENTER, y: CENTER };
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return { x: CENTER, y: CENTER };
      const sx = ((clientX - rect.left) / rect.width) * BOARD_SIZE;
      const sy = ((clientY - rect.top) / rect.height) * BOARD_SIZE;

      const cur = stateRef.current;
      const localEntry = cur?.roster?.find((r) => r.peerId === localPeerId);
      const viewRot = getViewRotation(localEntry?.side ?? 0);
      if (viewRot === 0) return { x: sx, y: sy };

      const dx = sx - CENTER;
      const dy = sy - CENTER;
      const cos = Math.cos(-viewRot);
      const sin = Math.sin(-viewRot);
      return {
        x: CENTER + dx * cos - dy * sin,
        y: CENTER + dx * sin + dy * cos,
      };
    },
    [localPeerId]
  );

  const broadcastAimThrottled = useCallback(
    (strikerX, strikerY, aimX = null, aimY = null, force = false) => {
      const now = performance.now();
      if (!force && now - lastAimSentAtRef.current < 90) return;
      lastAimSentAtRef.current = now;
      onSendPacket({ kind: 'CARROM_AIM', strikerX, strikerY, aimX, aimY }, 'control');
    },
    [onSendPacket]
  );

  const handleSliderChange = (nextT) => {
    const cur = stateRef.current;
    if (!cur || cur.subPhase !== 'aiming' || isSpectator || pendingShot) return;
    const active = cur.roster[cur.turnIdx];
    if (!active || active.peerId !== localPeerId) return;

    const clamped = Math.max(-1, Math.min(1, Number(nextT)));
    setSliderT(clamped);
    const pos = baselinePos(active.side, clamped);
    simRef.current.striker.x = pos.x;
    simRef.current.striker.y = pos.y;
    broadcastAimThrottled(pos.x, pos.y, null, null, false);
  };

  const handlePointerDown = (e) => {
    e.stopPropagation();
    const cur = stateRef.current;
    if (!cur || cur.subPhase !== 'aiming' || isSpectator || pendingShot) return;
    const active = cur.roster[cur.turnIdx];
    if (!active || active.peerId !== localPeerId) return;

    const sx = simRef.current.striker.x;
    const sy = simRef.current.striker.y;
    if (!isStrikerClear(sx, sy, cur.pieces)) return;
    const pt = clientToBoard(e.clientX, e.clientY);
    const distToStriker = Math.hypot(pt.x - sx, pt.y - sy);

    e.currentTarget.setPointerCapture?.(e.pointerId);

    // Grab near striker for direct slingshot, or drag ANYWHERE on board for thumb-friendly relative pull-back
    if (distToStriker <= 95) {
      dragRef.current = {
        active: true,
        mode: 'direct',
        anchorX: sx,
        anchorY: sy,
        currX: pt.x,
        currY: pt.y,
      };
    } else {
      dragRef.current = {
        active: true,
        mode: 'relative',
        anchorX: pt.x,
        anchorY: pt.y,
        currX: pt.x,
        currY: pt.y,
      };
    }
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current.active) return;
    e.stopPropagation();
    const cur = stateRef.current;
    if (!cur || cur.subPhase !== 'aiming') return;
    const active = cur.roster[cur.turnIdx];
    if (!active || active.peerId !== localPeerId) return;

    const pt = clientToBoard(e.clientX, e.clientY);
    dragRef.current.currX = pt.x;
    dragRef.current.currY = pt.y;

    const sx = simRef.current.striker.x;
    const sy = simRef.current.striker.y;
    const dx = dragRef.current.mode === 'direct' ? sx - pt.x : dragRef.current.anchorX - pt.x;
    const dy = dragRef.current.mode === 'direct' ? sy - pt.y : dragRef.current.anchorY - pt.y;
    if (Math.hypot(dx, dy) >= MIN_PULL_PX) {
      broadcastAimThrottled(sx, sy, sx - dx, sy - dy);
    } else {
      broadcastAimThrottled(sx, sy, null, null);
    }
  };

  const handlePointerUp = (e) => {
    if (!dragRef.current.active) return;
    e.stopPropagation();
    const { mode, anchorX, anchorY } = dragRef.current;
    const pt = clientToBoard(e.clientX, e.clientY);
    dragRef.current.active = false;
    dragRef.current.mode = null;

    const cur = stateRef.current;
    if (!cur || cur.subPhase !== 'aiming') return;
    const active = cur.roster[cur.turnIdx];
    if (!active || active.peerId !== localPeerId) return;

    const sx = simRef.current.striker.x;
    const sy = simRef.current.striker.y;
    broadcastAimThrottled(sx, sy, null, null, true);

    if (!isStrikerClear(sx, sy, cur.pieces)) return;

    const dx = mode === 'direct' ? sx - pt.x : anchorX - pt.x;
    const dy = mode === 'direct' ? sy - pt.y : anchorY - pt.y;
    const pullDist = Math.hypot(dx, dy);
    if (!Number.isFinite(pullDist) || pullDist < MIN_PULL_PX) return;

    const maxPull = isMobile ? 125 : MAX_PULL_PX;
    const powerRatio = Math.min(1, pullDist / maxPull);
    const speed = Math.max(120, powerRatio * MAX_SHOT_SPEED);
    const vx = (dx / pullDist) * speed;
    const vy = (dy / pullDist) * speed;
    if (!Number.isFinite(vx) || !Number.isFinite(vy)) return;

    if (isAuthority) {
      appSound.playCarromStrike(powerRatio);
      startShotSimulation(sx, sy, vx, vy);
      onSendPacket(
        { kind: 'CARROM_SHOT', seq: cur.seq, strikerX: sx, strikerY: sy, vx, vy },
        'control'
      );
    } else {
      appSound.playCarromStrike(powerRatio);
      setPendingShot(true);
      onSendPacket(
        { kind: 'CARROM_SHOT_REQ', seq: cur.seq, strikerX: sx, strikerY: sy, vx, vy },
        'control'
      );
      if (pendingShotTimerRef.current) {
        clearTimeout(pendingShotTimerRef.current);
      }
      pendingShotTimerRef.current = window.setTimeout(() => {
        pendingShotTimerRef.current = null;
        setPendingShot(false);
      }, 2000);
    }
  };

  const handlePointerCancel = (e) => {
    if (!dragRef.current.active) return;
    e.stopPropagation();
    dragRef.current.active = false;
    dragRef.current.mode = null;
    const sx = simRef.current.striker.x;
    const sy = simRef.current.striker.y;
    broadcastAimThrottled(sx, sy, null, null, true);
  };

  const handlePlayAgain = () => {
    if (!isAuthority || players.length < minPlayers) return;
    const fresh = buildFreshMatchState(players);
    applyAuthoritativeState(fresh);
    onSendPacket({ kind: 'CARROM_STATE', state: fresh }, 'control');
  };

  const activePlayer = matchState?.roster?.[matchState?.turnIdx];
  const isMyTurn =
    tableStatus === 'playing' &&
    matchState?.subPhase === 'aiming' &&
    activePlayer?.peerId === localPeerId &&
    !pendingShot;

  const strikerBlocked =
    isMyTurn && !isStrikerClear(simRef.current.striker.x, simRef.current.striker.y, matchState?.pieces || []);

  const assignedSides = useMemo(() => getAssignedSides(players.length), [players.length]);

  const winnerNames = useMemo(() => {
    if (!matchState?.winnerPeerIds?.length) return '';
    return matchState.roster
      .filter((r) => matchState.winnerPeerIds.includes(r.peerId))
      .map((r) => (r.peerId === localPeerId ? 'You' : r.name))
      .join(' & ');
  }, [matchState, localPeerId]);

  const remainingCoins = useMemo(() => {
    const pieces = matchState?.pieces || [];
    return {
      white: pieces.filter((p) => p.type === 'white' && !p.pocketed).length,
      black: pieces.filter((p) => p.type === 'black' && !p.pocketed).length,
      queenOnBoard: pieces.some((p) => p.type === 'queen' && !p.pocketed),
    };
  }, [matchState]);

  return (
    <div
      className={`w-full h-full min-h-0 flex items-center justify-center overflow-hidden ${
        isMobile ? 'flex-row gap-2' : 'flex-col sm:flex-row gap-4'
      }`}
    >
      {/* Left: Exact Pixel-Fitted Carrom Board (+ Desktop Striker Track below) */}
      <div className="flex-1 min-w-0 h-full min-h-0 flex flex-col items-center justify-center gap-2">
        <div
          ref={boardFit.containerRef}
          className="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden"
        >
          <div
            style={{ width: boardFit.size.width, height: boardFit.size.height }}
            className="relative shrink-0"
          >
            <canvas
              ref={canvasRef}
              width={BOARD_SIZE}
              height={BOARD_SIZE}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              className="w-full h-full block rounded-2xl border-[3px] border-[#111111] shadow-[4px_4px_0_#111111] bg-[#2d1409] touch-none-strict cursor-crosshair"
            />

            {tableStatus !== 'playing' && (
              <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-full bg-[#111111]/85 border border-white/20 px-2.5 py-0.5 text-[10px] sm:text-[11px] font-extrabold text-[#ffd500] whitespace-nowrap">
                Table Lobby · {players.length}/{maxPlayers}
              </div>
            )}

            {/* Winner Overlay: slim crown pill on mobile (actions live in right panel), full card on desktop */}
            {tableStatus === 'playing' && matchState?.subPhase === 'finished' && (
              isMobile ? (
                <div className="pointer-events-none absolute inset-0 rounded-2xl bg-[#07264d]/45 flex items-center justify-center p-2">
                  <div className="pix-card rounded-full px-3 py-1.5 flex items-center gap-1.5">
                    <Crown className="w-4 h-4 text-[#eab308] shrink-0" />
                    <span className="text-xs font-extrabold text-[#111111] truncate max-w-[160px]">
                      {winnerNames ? `${winnerNames} Won!` : 'Match Over!'}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="absolute inset-0 rounded-2xl bg-[#07264d]/75 backdrop-blur-[2px] flex items-center justify-center p-2.5">
                  <div className="w-full max-w-xs pix-card rounded-2xl p-4 gap-3 flex flex-col items-center text-center">
                    <div className="w-12 h-12 rounded-2xl bg-[#ffd500] border-2 border-[#111111] flex items-center justify-center">
                      <Crown className="w-6 h-6 text-[#111111]" />
                    </div>
                    <div>
                      <div className="text-lg font-extrabold text-[#111111]">
                        {winnerNames ? `${winnerNames} Won!` : 'Match Complete!'}
                      </div>
                      <div className="text-xs font-bold text-[#0662d1]">
                        Carrom Freestyle · Final Scoreboard
                      </div>
                    </div>

                    {isAuthority ? (
                      <div className="w-full flex flex-col gap-1.5 pb-1 pr-1">
                        <button
                          type="button"
                          onClick={handlePlayAgain}
                          className="pix-btn w-full py-2 rounded-xl bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Play Again</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onResetTable?.()}
                          className="pix-btn w-full py-1.5 rounded-xl bg-white hover:bg-[#eaf5ff] text-[#111111] text-xs font-extrabold cursor-pointer"
                        >
                          Reopen Lobby
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11px] font-bold text-[#64748b]">
                        Waiting for {getName(players[0])}…
                      </p>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        </div>

        {/* Desktop Striker Track sits cleanly right below the board */}
        {!isMobile && (
          <div
            style={{ width: Math.max(260, boardFit.size.width) }}
            className="shrink-0 flex flex-col gap-1"
          >
            <StrikerTrack
              value={sliderT}
              disabled={!isMyTurn}
              blocked={strikerBlocked}
              onChange={handleSliderChange}
            />
            <div className="flex items-center justify-between px-1 text-[10px] font-bold text-[#64748b]">
              <span>Slide striker along baseline</span>
              {strikerBlocked ? (
                <span className="inline-flex items-center gap-1 text-[#b91c1c] font-extrabold">
                  <AlertTriangle className="w-3 h-3" /> Overlap — slide clear
                </span>
              ) : (
                <span>{isMyTurn ? 'Drag anywhere on board to aim & shoot' : 'Wait for your turn'}</span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right: Pre-Game Lobby OR Mobile Controls + Turn Banner & Scoreboard */}
      <div
        className={`min-h-0 flex flex-col overflow-y-auto pix-scroll pb-1.5 pr-1.5 ${
          isMobile
            ? 'w-[45%] min-w-[195px] max-w-[320px] h-full justify-between gap-1.5'
            : 'w-full sm:w-80 shrink-0 h-full justify-center gap-2.5'
        }`}
      >
        {tableStatus !== 'playing' ? (
          <div className="rounded-2xl border-2 border-[#111111] bg-[#f8fafc] p-2.5 sm:p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#0662d1]" />
                <span className="text-xs sm:text-sm font-extrabold text-[#111111]">
                  Carrom Lobby
                </span>
              </div>
              <span className="rounded-full bg-[#e0f2fe] border border-[#0284c7]/40 px-2 py-0.5 text-[10px] font-extrabold text-[#0369a1]">
                {players.length}/{maxPlayers} Seated
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {Array.from({ length: maxPlayers }).map((_, idx) => {
                const pid = players[idx];
                const sideIdx = idx < players.length ? assignedSides[idx] : idx;
                const badge = PLAYER_BADGES[sideIdx % 4];
                return (
                  <div
                    key={idx}
                    className={`rounded-xl border-2 px-2 py-1.5 flex items-center gap-1.5 ${
                      pid
                        ? 'border-[#111111] bg-white'
                        : 'border-dashed border-[#94a3b8] bg-white/60'
                    }`}
                  >
                    <span
                      style={{ backgroundColor: pid ? badge.color : '#cbd5e1' }}
                      className="w-3 h-3 rounded-full border border-[#111111] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-extrabold text-[#111111] truncate">
                        {pid ? getName(pid) : `Seat ${idx + 1}`}
                      </div>
                      <div className="text-[9px] font-bold text-[#64748b] truncate">
                        {pid ? `${badge.label}${idx === 0 ? ' · Leader' : ''}` : 'Open'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {players.length < minPlayers ? (
              <div className="rounded-xl bg-[#eff6ff] border border-[#bfdbfe] px-2.5 py-1.5 text-[11px] font-bold text-[#1d4ed8] text-center">
                Need at least {minPlayers} players ({players.length}/{minPlayers})
              </div>
            ) : isAuthority ? (
              <button
                type="button"
                onClick={() => onStartMatch?.()}
                className="pix-btn w-full py-2 sm:py-2.5 rounded-xl bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>Start Carrom ({players.length}P)</span>
              </button>
            ) : (
              <div className="rounded-xl bg-[#eff6ff] border border-[#bfdbfe] px-2.5 py-1.5 text-[11px] font-bold text-[#1d4ed8] text-center">
                Waiting for {getName(players[0])} to start…
              </div>
            )}

            <div className="text-[10px] font-semibold text-[#64748b] leading-snug">
              Table locks once started (latecomers can watch).
            </div>
          </div>
        ) : (
          <>
            {/* Status Banner (includes inline remaining coin dots on mobile to save vertical space) */}
            <div
              className={`rounded-xl sm:rounded-2xl border-2 border-[#111111] ${
                isMobile ? 'px-2 py-1' : 'p-2.5'
              } ${isMyTurn ? 'bg-[#fef9c3]' : 'bg-[#f8fafc]'}`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748b] truncate">
                  {matchState?.subPhase === 'finished'
                    ? 'Final Result'
                    : matchState?.subPhase === 'moving'
                      ? 'Shot In Progress'
                      : isMyTurn
                        ? 'Your Turn'
                        : `${activePlayer?.name || 'Player'}'s Turn`}
                </span>
                {isMobile ? (
                  <span className="inline-flex items-center gap-1.5 text-[9px] font-extrabold text-[#111111] shrink-0">
                    <span className="inline-flex items-center gap-0.5">
                      <span className="w-2 h-2 rounded-full bg-[#fffcf2] border border-[#6b4423]" />
                      {remainingCoins.white}
                    </span>
                    <span className="inline-flex items-center gap-0.5">
                      <span className="w-2 h-2 rounded-full bg-[#181b24] border border-black" />
                      {remainingCoins.black}
                    </span>
                    <span className="inline-flex items-center gap-0.5">
                      <span className="w-2 h-2 rounded-full bg-[#e11d48] border border-[#881337]" />
                      {remainingCoins.queenOnBoard ? '1' : '0'}
                    </span>
                  </span>
                ) : (
                  isMyTurn && (
                    <span className="rounded-full bg-[#111111] text-[#ffd500] px-1.5 py-0.5 text-[9px] font-extrabold shrink-0">
                      PULL BOARD TO SHOOT
                    </span>
                  )
                )}
              </div>
              <div
                className={`text-[11px] sm:text-xs font-extrabold text-[#111111] mt-0.5 leading-snug ${
                  isMobile ? 'truncate' : 'line-clamp-2'
                }`}
              >
                {matchState?.statusText || 'Syncing board…'}
              </div>
              {matchState?.queenPendingBy && (
                <div className="mt-0.5 inline-block rounded-full bg-[#ffe4e6] border border-[#be123c] px-1.5 py-0.5 text-[9px] sm:text-[10px] font-extrabold text-[#9f1239]">
                  Queen cover needed: {getName(matchState.queenPendingBy)}
                </div>
              )}
            </div>

            {/* Mobile: Winner Actions OR Fat Tactile Striker Track inside right panel */}
            {isMobile && matchState?.subPhase === 'finished' && (
              <div className="rounded-xl border-2 border-[#111111] bg-[#fef9c3] p-1.5 flex flex-col gap-1">
                {isAuthority ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handlePlayAgain}
                      className="pix-btn py-1.5 rounded-lg bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] text-[10px] font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Play Again</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onResetTable?.()}
                      className="pix-btn py-1.5 rounded-lg bg-white hover:bg-[#eaf5ff] text-[#111111] text-[10px] font-extrabold cursor-pointer"
                    >
                      Lobby
                    </button>
                  </div>
                ) : (
                  <div className="text-[10px] font-bold text-[#64748b] text-center py-1">
                    Waiting for {getName(players[0])}…
                  </div>
                )}
              </div>
            )}

            {isMobile && matchState?.subPhase !== 'finished' && (
              <div className="rounded-xl border-2 border-[#111111] bg-[#f8fafc] p-1 flex flex-col gap-0.5">
                <div className="flex items-center justify-between px-1 text-[9px] font-extrabold">
                  <span className="text-[#111111]">Striker</span>
                  {strikerBlocked ? (
                    <span className="inline-flex items-center gap-0.5 text-[#b91c1c]">
                      <AlertTriangle className="w-2.5 h-2.5" /> Slide clear
                    </span>
                  ) : (
                    <span className="text-[#0662d1]">
                      {isMyTurn ? 'Slide · Drag board to aim' : 'Wait turn'}
                    </span>
                  )}
                </div>
                <StrikerTrack
                  value={sliderT}
                  disabled={!isMyTurn}
                  blocked={strikerBlocked}
                  compact
                  onChange={handleSliderChange}
                />
              </div>
            )}

            {/* Scoreboard (2x2 compact grid on mobile 3-4P so all fit without scroll) */}
            <div
              className={`rounded-xl sm:rounded-2xl border-2 border-[#111111] bg-white p-1.5 sm:p-2 ${
                isMobile && (matchState?.roster?.length || 0) > 2
                  ? 'grid grid-cols-2 gap-1'
                  : 'flex flex-col gap-1'
              }`}
            >
              {(matchState?.roster || []).map((p) => {
                const badge = PLAYER_BADGES[p.side % 4];
                const isActive =
                  matchState?.subPhase !== 'finished' &&
                  activePlayer?.peerId === p.peerId;
                return (
                  <div
                    key={p.peerId}
                    className={`rounded-lg sm:rounded-xl px-1.5 sm:px-2 py-1 sm:py-1.5 flex items-center justify-between gap-1 border-2 ${
                      isActive
                        ? 'border-[#111111] bg-[#fef9c3]'
                        : 'border-transparent bg-[#f8fafc]'
                    } ${p.left ? 'opacity-45' : ''}`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        style={{ backgroundColor: badge.color }}
                        className="w-2.5 h-2.5 rounded-full border border-[#111111] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-[10px] sm:text-xs font-extrabold text-[#111111] truncate">
                          {p.name}
                          {p.peerId === localPeerId ? ' (You)' : ''}
                          {p.left ? ' · Left' : ''}
                        </div>
                        <div className="text-[9px] font-bold text-[#64748b] flex items-center gap-1">
                          <span>W:{p.pocketedWhite}</span>
                          <span>B:{p.pocketedBlack}</span>
                          {p.hasQueen && (
                            <span className="text-[#be123c] font-extrabold">· Q</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] sm:text-xs font-extrabold tabular-nums text-[#0662d1] shrink-0">
                      {p.score}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Remaining Coins (Desktop card; mobile shows inline in status banner) */}
            {!isMobile && (
              <div className="rounded-2xl border-2 border-[#111111] bg-[#f8fafc] px-2.5 py-1.5 flex flex-col gap-0.5 text-[10px] font-bold text-[#475569]">
                <div className="flex items-center justify-between text-[#111111] font-extrabold">
                  <span>Remaining</span>
                  <span className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#fffcf2] border border-[#6b4423]" />
                      {remainingCoins.white}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#181b24] border border-black" />
                      {remainingCoins.black}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#e11d48] border border-[#881337]" />
                      {remainingCoins.queenOnBoard ? '1' : '0'}
                    </span>
                  </span>
                </div>
                <div>White +20 · Black +10 · Queen (+cover) +50 · Foul -10</div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
