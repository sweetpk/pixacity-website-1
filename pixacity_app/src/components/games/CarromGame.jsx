import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Crown, Play, RotateCcw, Users } from 'lucide-react';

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
  // Rosewood frame
  ctx.fillStyle = '#4a2614';
  ctx.fillRect(0, 0, BOARD_SIZE, BOARD_SIZE);

  drawRoundedRect(ctx, 10, 10, BOARD_SIZE - 20, BOARD_SIZE - 20, 26);
  ctx.fillStyle = '#6b371e';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#1f120b';
  ctx.stroke();

  // Inner plywood bed
  drawRoundedRect(ctx, PLAY_MIN, PLAY_MIN, PLAY_MAX - PLAY_MIN, PLAY_MAX - PLAY_MIN, 16);
  ctx.fillStyle = '#f5deb3';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#2d180c';
  ctx.stroke();

  // Subtle wood grain lines
  ctx.save();
  ctx.strokeStyle = 'rgba(180, 130, 75, 0.14)';
  ctx.lineWidth = 1.5;
  for (let y = PLAY_MIN + 24; y < PLAY_MAX; y += 26) {
    ctx.beginPath();
    ctx.moveTo(PLAY_MIN + 8, y);
    ctx.lineTo(PLAY_MAX - 8, y);
    ctx.stroke();
  }
  ctx.restore();

  // Corner pockets
  for (const pk of POCKETS) {
    ctx.beginPath();
    ctx.arc(pk.x, pk.y, POCKET_DRAW_R + 3, 0, Math.PI * 2);
    ctx.fillStyle = '#c89b54';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(pk.x, pk.y, POCKET_DRAW_R, 0, Math.PI * 2);
    ctx.fillStyle = '#16161a';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#332419';
    ctx.stroke();
  }

  // Center decorative star/rings
  ctx.beginPath();
  ctx.arc(CENTER, CENTER, 86, 0, Math.PI * 2);
  ctx.strokeStyle = '#2a221d';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(CENTER, CENTER, 74, 0, Math.PI * 2);
  ctx.strokeStyle = '#c82838';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(CENTER, CENTER, 21, 0, Math.PI * 2);
  ctx.fillStyle = '#d4244a';
  ctx.fill();
  ctx.strokeStyle = '#2a221d';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 4 Double Baselines + Red End Circles
  for (let side = 0; side < 4; side += 1) {
    ctx.save();
    ctx.translate(CENTER, CENTER);
    ctx.rotate((side * Math.PI) / 2);
    ctx.translate(-CENTER, -CENTER);

    const yMain = PLAY_MAX - BASELINE_INSET;
    const x0 = CENTER - BASELINE_HALF_SPAN;
    const x1 = CENTER + BASELINE_HALF_SPAN;

    ctx.strokeStyle = '#2a221d';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x0, yMain - 14);
    ctx.lineTo(x1, yMain - 14);
    ctx.moveTo(x0, yMain + 14);
    ctx.lineTo(x1, yMain + 14);
    ctx.stroke();

    for (const ex of [x0, x1]) {
      ctx.beginPath();
      ctx.arc(ex, yMain, 14, 0, Math.PI * 2);
      ctx.fillStyle = '#dc2626';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#2a221d';
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4 Diagonal Foul Arrows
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

    ctx.strokeStyle = '#2a221d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    // Decorative small curved arc near corner pocket
    const ang = Math.atan2(sy, sx);
    ctx.beginPath();
    ctx.arc(endX, endY, 24, ang + Math.PI - 1.0, ang + Math.PI + 1.0);
    ctx.stroke();
  }
}

function drawCoin(ctx, x, y, type) {
  // Shadow
  ctx.beginPath();
  ctx.arc(x + 2, y + 3, COIN_R, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fill();

  const fill =
    type === 'queen' ? '#db2752' : type === 'white' ? '#faf3e0' : '#26272e';
  const rim =
    type === 'queen' ? '#9f1239' : type === 'white' ? '#d6c3a5' : '#111116';
  const ring =
    type === 'queen' ? '#fda4af' : type === 'white' ? '#cbb490' : '#4b4e5c';

  ctx.beginPath();
  ctx.arc(x, y, COIN_R, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = rim;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, COIN_R * 0.62, 0, Math.PI * 2);
  ctx.strokeStyle = ring;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, COIN_R * 0.24, 0, Math.PI * 2);
  ctx.fillStyle = ring;
  ctx.fill();
}

function drawStriker(ctx, x, y, isInvalid = false) {
  ctx.beginPath();
  ctx.arc(x + 2, y + 3, STRIKER_R, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x, y, STRIKER_R, 0, Math.PI * 2);
  ctx.fillStyle = isInvalid ? '#fca5a5' : '#facc15';
  ctx.fill();
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = isInvalid ? '#b91c1c' : '#111111';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, STRIKER_R * 0.64, 0, Math.PI * 2);
  ctx.strokeStyle = isInvalid ? '#dc2626' : '#ca8a04';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, STRIKER_R * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = isInvalid ? '#dc2626' : '#ef4444';
  ctx.fill();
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
  subscribeGamePackets,
  onSendPacket,
  onStartMatch,
  onResetTable,
}) {
  const canvasRef = useRef(null);
  const bgCanvasRef = useRef(null);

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

  playersRef.current = players;
  participantsRef.current = participants;
  tableStatusRef.current = tableStatus;
  isAuthorityRef.current = isAuthority;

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
  const dragRef = useRef({ active: false, mode: null, currX: 0, currY: 0 });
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
      stateRef.current = nextState;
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
        if (!cur || incoming.matchId !== cur.matchId || incoming.seq >= cur.seq) {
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
          } else if (!sim.pocketedThisShot.includes(o.id)) {
            sim.pocketedThisShot.push(o.id);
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

              // Draw local or remote aiming slingshot vector
              const aimTarget = isLocalActive && dragRef.current.active && dragRef.current.mode === 'aim'
                ? { x: dragRef.current.currX, y: dragRef.current.currY }
                : !isLocalActive && remoteAimRef.current?.aimX != null
                  ? { x: remoteAimRef.current.aimX, y: remoteAimRef.current.aimY }
                  : null;

              if (cur.subPhase === 'aiming' && aimTarget && !invalidPos) {
                const dx = strikerObj.x - aimTarget.x;
                const dy = strikerObj.y - aimTarget.y;
                const pullDist = Math.hypot(dx, dy);
                if (pullDist >= MIN_PULL_PX) {
                  const clampedPull = Math.min(MAX_PULL_PX, pullDist);
                  const ux = dx / pullDist;
                  const uy = dy / pullDist;
                  const powerRatio = clampedPull / MAX_PULL_PX;

                  // Power circle around striker
                  ctx.beginPath();
                  ctx.arc(strikerObj.x, strikerObj.y, STRIKER_R + 10 + powerRatio * 34, 0, Math.PI * 2);
                  ctx.strokeStyle = `rgba(239, 68, 68, ${0.35 + powerRatio * 0.45})`;
                  ctx.lineWidth = 3;
                  ctx.stroke();

                  // Pull line behind striker
                  ctx.beginPath();
                  ctx.moveTo(strikerObj.x, strikerObj.y);
                  ctx.lineTo(strikerObj.x - ux * clampedPull, strikerObj.y - uy * clampedPull);
                  ctx.strokeStyle = 'rgba(17, 17, 17, 0.55)';
                  ctx.lineWidth = 3;
                  ctx.stroke();

                  // Forward aim trajectory preview
                  const aimLen = 130 + powerRatio * 240;
                  ctx.save();
                  ctx.setLineDash([8, 8]);
                  ctx.beginPath();
                  ctx.moveTo(strikerObj.x, strikerObj.y);
                  ctx.lineTo(strikerObj.x + ux * aimLen, strikerObj.y + uy * aimLen);
                  ctx.strokeStyle = '#ef4444';
                  ctx.lineWidth = 3.2;
                  ctx.stroke();
                  ctx.restore();
                }
              }

              drawStriker(ctx, strikerObj.x, strikerObj.y, invalidPos);
            }
          }
        } else {
          // Lobby preview rack
          for (const p of createInitialPieces()) {
            drawCoin(ctx, p.x, p.y, p.type);
          }
        }

        ctx.restore();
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

    const pt = clientToBoard(e.clientX, e.clientY);
    const sx = simRef.current.striker.x;
    const sy = simRef.current.striker.y;
    const distToStriker = Math.hypot(pt.x - sx, pt.y - sy);

    e.currentTarget.setPointerCapture?.(e.pointerId);

    if (distToStriker <= 52) {
      dragRef.current = { active: true, mode: 'aim', currX: pt.x, currY: pt.y };
      return;
    }

    // Check if user tapped on their baseline to reposition striker directly
    const bStart = baselinePos(active.side, -1);
    const bEnd = baselinePos(active.side, 1);
    const onHorizontal = active.side === 0 || active.side === 2;
    const distToBaseline = onHorizontal
      ? Math.abs(pt.y - bStart.y)
      : Math.abs(pt.x - bStart.x);
    const withinSpan = onHorizontal
      ? pt.x >= Math.min(bStart.x, bEnd.x) - 24 && pt.x <= Math.max(bStart.x, bEnd.x) + 24
      : pt.y >= Math.min(bStart.y, bEnd.y) - 24 && pt.y <= Math.max(bStart.y, bEnd.y) + 24;

    if (distToBaseline <= 34 && withinSpan) {
      const nextT = posToBaselineT(active.side, pt.x, pt.y);
      handleSliderChange(nextT);
      dragRef.current = { active: true, mode: 'slide', currX: pt.x, currY: pt.y };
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

    if (dragRef.current.mode === 'slide') {
      handleSliderChange(posToBaselineT(active.side, pt.x, pt.y));
    } else if (dragRef.current.mode === 'aim') {
      broadcastAimThrottled(simRef.current.striker.x, simRef.current.striker.y, pt.x, pt.y);
    }
  };

  const handlePointerUp = (e) => {
    if (!dragRef.current.active) return;
    e.stopPropagation();
    const mode = dragRef.current.mode;
    const pt = clientToBoard(e.clientX, e.clientY);
    dragRef.current.active = false;
    dragRef.current.mode = null;

    if (mode !== 'aim') return;

    const cur = stateRef.current;
    if (!cur || cur.subPhase !== 'aiming') return;
    const active = cur.roster[cur.turnIdx];
    if (!active || active.peerId !== localPeerId) return;

    const sx = simRef.current.striker.x;
    const sy = simRef.current.striker.y;
    broadcastAimThrottled(sx, sy, null, null, true);

    if (!isStrikerClear(sx, sy, cur.pieces)) return;

    const dx = sx - pt.x;
    const dy = sy - pt.y;
    const pullDist = Math.hypot(dx, dy);
    if (pullDist < MIN_PULL_PX) return;

    const powerRatio = Math.min(1, pullDist / MAX_PULL_PX);
    const speed = Math.max(120, powerRatio * MAX_SHOT_SPEED);
    const vx = (dx / pullDist) * speed;
    const vy = (dy / pullDist) * speed;

    if (isAuthority) {
      startShotSimulation(sx, sy, vx, vy);
      onSendPacket(
        { kind: 'CARROM_SHOT', seq: cur.seq, strikerX: sx, strikerY: sy, vx, vy },
        'control'
      );
    } else {
      setPendingShot(true);
      onSendPacket(
        { kind: 'CARROM_SHOT_REQ', seq: cur.seq, strikerX: sx, strikerY: sy, vx, vy },
        'control'
      );
      window.setTimeout(() => setPendingShot(false), 2000);
    }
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
    <div className="w-full h-full flex flex-col md:flex-row items-center justify-center gap-3 overflow-hidden">
      {/* Left: Square Carrom Board + Striker Slider */}
      <div className="flex flex-col items-center gap-2 shrink-0">
        <div className="relative flex items-center justify-center">
          <canvas
            ref={canvasRef}
            width={BOARD_SIZE}
            height={BOARD_SIZE}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="w-[min(86vw,50vh)] sm:w-[min(74vw,62vh)] md:w-[min(54vw,68vh)] max-w-[500px] aspect-square rounded-2xl border-[3px] border-[#111111] shadow-[4px_4px_0_#111111] bg-[#4a2614] touch-none-strict cursor-crosshair"
          />

          {/* Pre-game Lobby Overlay */}
          {tableStatus !== 'playing' && (
            <div className="absolute inset-0 rounded-2xl bg-[#07264d]/78 backdrop-blur-[2px] flex items-center justify-center p-4">
              <div className="w-full max-w-sm pix-card rounded-2xl p-4 flex flex-col gap-3 text-center">
                <div className="flex items-center justify-center gap-2">
                  <Users className="w-5 h-5 text-[#0662d1]" />
                  <h3 className="text-base font-extrabold text-[#111111]">
                    Carrom Table Lobby ({players.length}/{maxPlayers})
                  </h3>
                </div>

                <div className="grid grid-cols-2 gap-2 text-left">
                  {Array.from({ length: maxPlayers }).map((_, idx) => {
                    const pid = players[idx];
                    const sideIdx = idx < players.length ? assignedSides[idx] : idx;
                    const badge = PLAYER_BADGES[sideIdx % 4];
                    return (
                      <div
                        key={idx}
                        className={`rounded-xl border-2 px-2.5 py-2 flex items-center gap-2 ${
                          pid
                            ? 'border-[#111111] bg-white'
                            : 'border-dashed border-[#94a3b8] bg-[#f8fafc]'
                        }`}
                      >
                        <span
                          style={{ backgroundColor: pid ? badge.color : '#cbd5e1' }}
                          className="w-3.5 h-3.5 rounded-full border border-[#111111] shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-extrabold text-[#111111] truncate">
                            {pid ? getName(pid) : `Seat ${idx + 1}`}
                          </div>
                          <div className="text-[10px] font-bold text-[#64748b]">
                            {pid
                              ? `${badge.label}${idx === 0 ? ' · Leader' : ''}`
                              : 'Open'}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {players.length < minPlayers ? (
                  <p className="text-xs font-bold text-[#0662d1]">
                    Waiting for at least {minPlayers} players to start ({players.length}/{minPlayers})…
                  </p>
                ) : isAuthority ? (
                  <button
                    type="button"
                    onClick={() => onStartMatch?.()}
                    className="pix-btn w-full py-2.5 rounded-xl bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    <span>Start Carrom ({players.length} Players)</span>
                  </button>
                ) : (
                  <p className="text-xs font-bold text-[#0662d1]">
                    Waiting for {getName(players[0])} to start the match…
                  </p>
                )}

                <p className="text-[11px] font-semibold text-[#64748b]">
                  Once started, the table locks to new players (latecomers can watch).
                </p>
              </div>
            </div>
          )}

          {/* Winner Overlay */}
          {tableStatus === 'playing' && matchState?.subPhase === 'finished' && (
            <div className="absolute inset-0 rounded-2xl bg-[#07264d]/75 backdrop-blur-[2px] flex items-center justify-center p-4">
              <div className="w-full max-w-xs pix-card rounded-2xl p-4 flex flex-col items-center gap-3 text-center">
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
                  <div className="w-full flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={handlePlayAgain}
                      className="pix-btn w-full py-2 rounded-xl bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Play Again (Same Players)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onResetTable?.()}
                      className="pix-btn w-full py-2 rounded-xl bg-white hover:bg-[#eaf5ff] text-[#111111] text-xs font-extrabold cursor-pointer"
                    >
                      Reopen Table Lobby
                    </button>
                  </div>
                ) : (
                  <p className="text-xs font-bold text-[#64748b]">
                    Waiting for {getName(players[0])} to rematch or reopen lobby…
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Tactile Striker Positioning Slider */}
        <div className="w-full max-w-[460px] rounded-xl border-2 border-[#111111] bg-[#f8fafc] px-3 py-1.5 flex items-center gap-3 touch-none-strict">
          <span className="text-[11px] font-extrabold text-[#111111] shrink-0">
            Striker
          </span>
          <input
            type="range"
            min={-1}
            max={1}
            step={0.01}
            value={sliderT}
            disabled={!isMyTurn}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => handleSliderChange(e.target.value)}
            className="flex-1 accent-[#eab308] cursor-pointer disabled:opacity-40"
          />
          {strikerBlocked ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#b91c1c] shrink-0">
              <AlertTriangle className="w-3 h-3" /> Slide clear
            </span>
          ) : (
            <span className="text-[10px] font-bold text-[#64748b] shrink-0">
              {isMyTurn ? 'Drag striker to shoot' : 'Wait turn'}
            </span>
          )}
        </div>
      </div>

      {/* Right: Turn Banner, Scoreboard & Rules Summary */}
      <div className="w-full md:w-72 flex flex-col gap-2.5 min-w-0 max-h-full">
        {/* Status Banner */}
        <div
          className={`rounded-2xl border-2 border-[#111111] p-3 ${
            isMyTurn ? 'bg-[#fef9c3]' : 'bg-[#f8fafc]'
          }`}
        >
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748b]">
            {tableStatus !== 'playing'
              ? 'Lobby'
              : matchState?.subPhase === 'finished'
                ? 'Final Result'
                : matchState?.subPhase === 'moving'
                  ? 'Shot In Progress'
                  : isMyTurn
                    ? 'Your Turn'
                    : `${activePlayer?.name || 'Player'}'s Turn`}
          </div>
          <div className="text-xs font-extrabold text-[#111111] mt-0.5 leading-snug">
            {tableStatus !== 'playing'
              ? `${players.length}/${maxPlayers} players seated`
              : matchState?.statusText || 'Syncing board…'}
          </div>
          {matchState?.queenPendingBy && (
            <div className="mt-1.5 inline-block rounded-full bg-[#ffe4e6] border border-[#be123c] px-2 py-0.5 text-[10px] font-extrabold text-[#9f1239]">
              Queen pending cover by {getName(matchState.queenPendingBy)}!
            </div>
          )}
        </div>

        {/* Scoreboard */}
        <div className="rounded-2xl border-2 border-[#111111] bg-white p-2.5 flex flex-col gap-1.5">
          {(matchState?.roster || players.map((pid, idx) => ({
            peerId: pid,
            name: getName(pid),
            side: assignedSides[idx] ?? idx,
            score: 0,
            pocketedWhite: 0,
            pocketedBlack: 0,
            hasQueen: false,
            left: false,
          }))).map((p) => {
            const badge = PLAYER_BADGES[p.side % 4];
            const isActive =
              tableStatus === 'playing' &&
              matchState?.subPhase !== 'finished' &&
              activePlayer?.peerId === p.peerId;
            return (
              <div
                key={p.peerId}
                className={`rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 border-2 ${
                  isActive
                    ? 'border-[#111111] bg-[#fef9c3]'
                    : 'border-transparent bg-[#f8fafc]'
                } ${p.left ? 'opacity-45' : ''}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    style={{ backgroundColor: badge.color }}
                    className="w-3 h-3 rounded-full border border-[#111111] shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[#111111] truncate">
                      {p.name}
                      {p.peerId === localPeerId ? ' (You)' : ''}
                      {p.left ? ' · Left' : ''}
                    </div>
                    <div className="text-[10px] font-bold text-[#64748b]">
                      W:{p.pocketedWhite} · B:{p.pocketedBlack}
                      {p.hasQueen ? ' · Queen' : ''}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-extrabold tabular-nums text-[#0662d1] shrink-0">
                  {p.score} pts
                </span>
              </div>
            );
          })}
        </div>

        {/* Remaining Coins & Scoring Legend */}
        <div className="hidden sm:flex rounded-2xl border-2 border-[#111111] bg-[#f8fafc] p-2.5 flex-col gap-1 text-[11px] font-bold text-[#475569]">
          <div className="flex items-center justify-between text-[#111111] font-extrabold">
            <span>Remaining</span>
            <span>
              White {remainingCoins.white} · Black {remainingCoins.black} ·{' '}
              {remainingCoins.queenOnBoard ? 'Queen' : 'Q Pocketed'}
            </span>
          </div>
          <div>White = +20 · Black = +10 · Queen (+cover) = +50 · Foul = -10</div>
        </div>
      </div>
    </div>
  );
}
