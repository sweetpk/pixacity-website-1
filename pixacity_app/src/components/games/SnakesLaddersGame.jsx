import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Dices, Play, RotateCcw, Users } from 'lucide-react';
import { useBoxFit } from '../../hooks/useBoxFit.js';
import { appSound } from '../../media/AppSoundEngine.js';

const BOARD_SIZE = 600;
const MARGIN = 18;
const CELL = (BOARD_SIZE - MARGIN * 2) / 10;

// 8 Ladders (bottom -> top) & 8 Snakes (head -> tail), 32 unique squares
const LADDERS = {
  4: 25,
  13: 46,
  20: 38,
  33: 49,
  42: 63,
  50: 69,
  62: 81,
  74: 92,
};

const SNAKES = {
  27: 5,
  40: 3,
  43: 18,
  54: 31,
  66: 45,
  76: 58,
  89: 53,
  99: 41,
};

const PLAYER_COLORS = [
  { name: 'Crimson', fill: '#ef4444', dark: '#991b1b', light: '#fecaca' },
  { name: 'Cobalt', fill: '#2563eb', dark: '#1e3a8a', light: '#bfdbfe' },
  { name: 'Saffron', fill: '#eab308', dark: '#854d0e', light: '#fef08a' },
  { name: 'Emerald', fill: '#10b981', dark: '#065f46', light: '#a7f3d0' },
];

const TILE_PALETTE = ['#fef7e2', '#fde08d', '#a7e3d8', '#fbb4a5'];

function tileToRC(tile) {
  const clamped = Math.max(1, Math.min(100, Math.round(tile)));
  const idx = clamped - 1;
  const rowFromBottom = Math.floor(idx / 10);
  const col = rowFromBottom % 2 === 0 ? idx % 10 : 9 - (idx % 10);
  return { rowFromBottom, col };
}

function tileCenter(tile) {
  if (tile <= 0) {
    return { x: MARGIN + CELL * 0.5, y: BOARD_SIZE - MARGIN * 0.5 };
  }
  const { rowFromBottom, col } = tileToRC(tile);
  return {
    x: MARGIN + (col + 0.5) * CELL,
    y: MARGIN + (9 - rowFromBottom + 0.5) * CELL,
  };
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

function drawBoardBackground(ctx) {
  // Warm rosewood outer border
  ctx.fillStyle = '#5c341f';
  ctx.fillRect(0, 0, BOARD_SIZE, BOARD_SIZE);

  drawRoundedRect(ctx, 8, 8, BOARD_SIZE - 16, BOARD_SIZE - 16, 12);
  ctx.fillStyle = '#7c4a2d';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1f140e';
  ctx.stroke();

  // 100 Tiles (1 bottom-left -> 100 top-left)
  for (let n = 1; n <= 100; n += 1) {
    const { rowFromBottom, col } = tileToRC(n);
    const x = MARGIN + col * CELL;
    const y = MARGIN + (9 - rowFromBottom) * CELL;
    const colorIdx = (rowFromBottom * 3 + col) % 4;

    ctx.fillStyle = n === 100 ? '#ffd500' : n === 1 ? '#d9f99d' : TILE_PALETTE[colorIdx];
    ctx.fillRect(x, y, CELL, CELL);
    ctx.strokeStyle = 'rgba(31, 20, 14, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, CELL, CELL);

    // Tile number
    ctx.fillStyle = n === 100 ? '#78350f' : 'rgba(31, 20, 14, 0.72)';
    ctx.font = n === 100 || n === 1 ? '800 12px Outfit, Inter, sans-serif' : '700 11px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(String(n), x + 4, y + 3);

    if (n === 100) {
      ctx.font = '800 10px Outfit, Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#92400e';
      ctx.fillText('WIN', x + CELL * 0.5, y + CELL - 4);
    } else if (n === 1) {
      ctx.font = '800 9px Outfit, Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#365314';
      ctx.fillText('START', x + CELL * 0.5, y + CELL - 4);
    }
  }

  // Ladders
  for (const [fromStr, toTile] of Object.entries(LADDERS)) {
    const a = tileCenter(Number(fromStr));
    const b = tileCenter(toTile);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const nx = (-dy / len) * 9.5;
    const ny = (dx / len) * 9.5;

    ctx.save();
    ctx.lineCap = 'round';

    // Shadow
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(a.x + nx + 2, a.y + ny + 3);
    ctx.lineTo(b.x + nx + 2, b.y + ny + 3);
    ctx.moveTo(a.x - nx + 2, a.y - ny + 3);
    ctx.lineTo(b.x - nx + 2, b.y - ny + 3);
    ctx.stroke();

    // Rungs
    const rungs = Math.max(4, Math.floor(len / 22));
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 4.2;
    for (let i = 1; i < rungs; i += 1) {
      const t = i / rungs;
      const rx = a.x + dx * t;
      const ry = a.y + dy * t;
      ctx.beginPath();
      ctx.moveTo(rx + nx, ry + ny);
      ctx.lineTo(rx - nx, ry - ny);
      ctx.stroke();
    }

    // Rails
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(a.x + nx, a.y + ny);
    ctx.lineTo(b.x + nx, b.y + ny);
    ctx.moveTo(a.x - nx, a.y - ny);
    ctx.lineTo(b.x - nx, b.y - ny);
    ctx.stroke();

    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(a.x + nx, a.y + ny);
    ctx.lineTo(b.x + nx, b.y + ny);
    ctx.moveTo(a.x - nx, a.y - ny);
    ctx.lineTo(b.x - nx, b.y - ny);
    ctx.stroke();
    ctx.restore();
  }

  // Snakes
  const snakeThemes = [
    { body: '#16a34a', stripe: '#bbf7d0' },
    { body: '#dc2626', stripe: '#fecaca' },
    { body: '#9333ea', stripe: '#e9d5ff' },
    { body: '#0d9488', stripe: '#99f6e4' },
  ];

  Object.entries(SNAKES).forEach(([headStr, tailTile], idx) => {
    const head = tileCenter(Number(headStr));
    const tail = tileCenter(tailTile);
    const dx = tail.x - head.x;
    const dy = tail.y - head.y;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len;
    const ny = dx / len;
    const theme = snakeThemes[idx % snakeThemes.length];

    const pts = [];
    const steps = 28;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const amp = Math.sin(t * Math.PI * 3.0) * 18 * (1 - 0.35 * t);
      pts.push({
        x: head.x + dx * t + nx * amp,
        y: head.y + dy * t + ny * amp,
      });
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Shadow
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 11;
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x + 2, p.y + 3) : ctx.lineTo(p.x + 2, p.y + 3)));
    ctx.stroke();

    // Dark outline + colored body
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 11.5;
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();

    ctx.strokeStyle = theme.body;
    ctx.lineWidth = 8;
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();

    // Dashed belly pattern
    ctx.strokeStyle = theme.stripe;
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
    ctx.setLineDash([]);

    // Snake head + eyes + tongue
    const angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
    ctx.translate(head.x, head.y);
    ctx.rotate(angle + Math.PI);

    // Forked tongue
    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(15, 0);
    ctx.lineTo(19, -3.5);
    ctx.moveTo(15, 0);
    ctx.lineTo(19, 3.5);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 7.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = theme.body;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#1f2937';
    ctx.stroke();

    // Eyes
    for (const ey of [-3.2, 3.2]) {
      ctx.beginPath();
      ctx.arc(3, ey, 2.3, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(3.6, ey, 1.1, 0, Math.PI * 2);
      ctx.fillStyle = '#111827';
      ctx.fill();
    }
    ctx.restore();
  });
}

function DiceFace({ value, rolling, compact = false }) {
  const pipsMap = {
    1: [[50, 50]],
    2: [[28, 28], [72, 72]],
    3: [[28, 28], [50, 50], [72, 72]],
    4: [[28, 28], [72, 28], [28, 72], [72, 72]],
    5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
    6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
  };
  const pips = pipsMap[value] || pipsMap[1];

  return (
    <div
      className={`relative shrink-0 ${
        compact ? 'w-11 h-11 rounded-xl' : 'w-14 h-14 rounded-2xl'
      } bg-white border-[2.5px] border-[#111111] shadow-[3px_3px_0_#111111] transition-transform ${
        rolling ? 'animate-bounce scale-105' : ''
      }`}
    >
      {pips.map(([x, y], i) => (
        <span
          key={i}
          style={{ left: `${x}%`, top: `${y}%` }}
          className={`absolute -translate-x-1/2 -translate-y-1/2 ${
            compact ? 'w-2 h-2' : 'w-2.5 h-2.5'
          } rounded-full ${value === 1 ? 'bg-[#ef4444]' : 'bg-[#111111]'}`}
        />
      ))}
    </div>
  );
}

export function SnakesLaddersGame({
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
  const boardFit = useBoxFit(1, 540, 540);

  const isAuthority = players[0] === localPeerId;
  const isSpectator = playerSlot < 0;

  const getName = useCallback(
    (pid) => participants?.find((p) => p.peerId === pid)?.name || 'Player',
    [participants]
  );

  const [matchState, setMatchState] = useState(null);
  const [displayDice, setDisplayDice] = useState(1);
  const [isAnimating, setIsAnimating] = useState(false);
  const [pendingRoll, setPendingRoll] = useState(false);

  const stateRef = useRef(null);
  const playersRef = useRef(players);
  const participantsRef = useRef(participants);
  const tableStatusRef = useRef(tableStatus);
  const isAuthorityRef = useRef(isAuthority);
  const animBusyRef = useRef(false);

  playersRef.current = players;
  participantsRef.current = participants;
  tableStatusRef.current = tableStatus;
  isAuthorityRef.current = isAuthority;

  // Visual pawn coordinates per peerId for smooth animation
  const visualTilesRef = useRef(new Map());
  const activeAnimRef = useRef(null);
  const lastMatchIdRef = useRef(0);
  const lastAnimatedSeqRef = useRef(0);
  const lastMoveAcceptedAtRef = useRef(0);
  const pendingRollTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (pendingRollTimerRef.current) {
        clearTimeout(pendingRollTimerRef.current);
        pendingRollTimerRef.current = null;
      }
    };
  }, []);

  const buildFreshMatchState = useCallback((rosterIds) => {
    const roster = rosterIds.map((pid, idx) => ({
      peerId: pid,
      name: participantsRef.current?.find((p) => p.peerId === pid)?.name || 'Player',
      colorIdx: idx,
      pos: 0,
      left: false,
    }));
    return {
      matchId: Date.now(),
      seq: 1,
      roster,
      turnIdx: 0,
      consecutiveSixes: 0,
      lastRoll: null,
      lastMove: null,
      winnerPeerId: null,
      log: [`Match started with ${roster.length} players! ${roster[0]?.name}'s turn.`],
    };
  }, []);

  const applyNewState = useCallback((nextState) => {
    if (pendingRollTimerRef.current) {
      clearTimeout(pendingRollTimerRef.current);
      pendingRollTimerRef.current = null;
    }
    stateRef.current = nextState;
    setMatchState(nextState);
    setPendingRoll(false);
  }, []);

  // Initialize board background offscreen canvas once
  useEffect(() => {
    const off = document.createElement('canvas');
    off.width = BOARD_SIZE;
    off.height = BOARD_SIZE;
    const octx = off.getContext('2d');
    drawBoardBackground(octx);
    bgCanvasRef.current = off;
  }, []);

  // Authority starts match when tableStatus transitions to 'playing'
  useEffect(() => {
    if (tableStatus !== 'playing') {
      if (pendingRollTimerRef.current) {
        clearTimeout(pendingRollTimerRef.current);
        pendingRollTimerRef.current = null;
      }
      stateRef.current = null;
      visualTilesRef.current.clear();
      activeAnimRef.current = null;
      lastMatchIdRef.current = 0;
      lastAnimatedSeqRef.current = 0;
      setMatchState(null);
      setIsAnimating(false);
      setPendingRoll(false);
      return;
    }

    if (isAuthority && !stateRef.current && players.length >= minPlayers) {
      const fresh = buildFreshMatchState(players);
      for (const p of fresh.roster) {
        visualTilesRef.current.set(p.peerId, { x: tileCenter(0).x, y: tileCenter(0).y, tile: 0 });
      }
      applyNewState(fresh);
      onSendPacket({ kind: 'SL_STATE', state: fresh }, 'control');
    }
  }, [tableStatus, isAuthority, players, minPlayers, buildFreshMatchState, applyNewState, onSendPacket]);

  // Non-authority & spectators request sync if match is live without local state
  useEffect(() => {
    if (tableStatus !== 'playing' || isAuthority || matchState) return undefined;
    onSendPacket({ kind: 'SL_SYNC_REQ' }, 'control');
    const id = window.setInterval(() => {
      if (!stateRef.current && tableStatusRef.current === 'playing') {
        onSendPacket({ kind: 'SL_SYNC_REQ' }, 'control');
      }
    }, 1200);
    return () => clearInterval(id);
  }, [tableStatus, isAuthority, matchState, onSendPacket]);

  // Handle mid-match player departures authoritatively (including host migration to new players[0])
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
    let nextWinner = cur.winnerPeerId;
    let nextTurnIdx = cur.turnIdx;
    let nextSixes = cur.consecutiveSixes;
    const notes = [];

    const leavers = cur.roster.filter((r) => !r.left && !activeSet.has(r.peerId));
    for (const l of leavers) {
      notes.push(`${l.name} left the table.`);
    }

    if (!nextWinner && remaining.length === 1) {
      nextWinner = remaining[0].peerId;
      notes.push(`${remaining[0].name} wins by forfeit!`);
    } else if (!nextWinner && nextRoster[nextTurnIdx]?.left) {
      for (let step = 1; step <= nextRoster.length; step += 1) {
        const idx = (nextTurnIdx + step) % nextRoster.length;
        if (!nextRoster[idx].left) {
          nextTurnIdx = idx;
          break;
        }
      }
      nextSixes = 0;
      if (nextRoster[nextTurnIdx]) {
        notes.push(`Turn passed to ${nextRoster[nextTurnIdx].name}.`);
      }
    }

    const updated = {
      ...cur,
      seq: cur.seq + 1,
      roster: nextRoster,
      turnIdx: nextTurnIdx,
      consecutiveSixes: nextSixes,
      winnerPeerId: nextWinner,
      log: [...notes, ...cur.log].slice(0, 8),
    };
    applyNewState(updated);
    onSendPacket({ kind: 'SL_STATE', state: updated }, 'control');
  }, [players, tableStatus, isAuthority, applyNewState, onSendPacket]);

  const executeRollAsAuthority = useCallback(
    (requesterPeerId, reqSeq) => {
      const cur = stateRef.current;
      if (!cur || cur.winnerPeerId || tableStatusRef.current !== 'playing') return;
      const active = cur.roster[cur.turnIdx];
      if (!active || active.left || active.peerId !== requesterPeerId) return;
      if (Number.isInteger(reqSeq) && reqSeq !== cur.seq) return;
      if (performance.now() - lastMoveAcceptedAtRef.current < 550) return;

      lastMoveAcceptedAtRef.current = performance.now();
      const roll = Math.floor(Math.random() * 6) + 1;
      const fromPos = active.pos;
      let landed = fromPos;
      let finalPos = fromPos;
      let moveKind = 'normal';
      let nextTurnIdx = cur.turnIdx;
      let nextSixes = cur.consecutiveSixes;
      let winnerPeerId = null;
      let logLine = '';

      const findNextActiveIdx = (startIdx) => {
        for (let step = 1; step <= cur.roster.length; step += 1) {
          const idx = (startIdx + step) % cur.roster.length;
          if (!cur.roster[idx].left) return idx;
        }
        return startIdx;
      };

      if (roll === 6 && cur.consecutiveSixes >= 2) {
        moveKind = 'triple6';
        nextSixes = 0;
        nextTurnIdx = findNextActiveIdx(cur.turnIdx);
        logLine = `${active.name} rolled a 3rd 6 — turn forfeited!`;
      } else if (fromPos + roll > 100) {
        moveKind = 'overshoot';
        nextSixes = 0;
        nextTurnIdx = findNextActiveIdx(cur.turnIdx);
        logLine = `${active.name} rolled ${roll} (needs ${100 - fromPos} to finish).`;
      } else {
        landed = fromPos + roll;
        finalPos = landed;
        if (LADDERS[landed]) {
          finalPos = LADDERS[landed];
          moveKind = 'ladder';
          logLine = `${active.name} rolled ${roll} -> climbed ladder ${landed} to ${finalPos}!`;
        } else if (SNAKES[landed]) {
          finalPos = SNAKES[landed];
          moveKind = 'snake';
          logLine = `${active.name} rolled ${roll} -> bitten at ${landed}, slid to ${finalPos}!`;
        } else {
          logLine = `${active.name} rolled ${roll} -> moved to ${finalPos}.`;
        }

        if (finalPos === 100) {
          winnerPeerId = active.peerId;
          nextSixes = 0;
          logLine = `${active.name} reached 100 and WON!`;
        } else if (roll === 6) {
          nextSixes = cur.consecutiveSixes + 1;
          logLine += ' Extra turn!';
        } else {
          nextSixes = 0;
          nextTurnIdx = findNextActiveIdx(cur.turnIdx);
        }
      }

      const nextRoster = cur.roster.map((p, idx) =>
        idx === cur.turnIdx ? { ...p, pos: finalPos } : p
      );

      const moveSeq = (cur.lastMove?.moveSeq || 0) + 1;
      const updated = {
        ...cur,
        seq: cur.seq + 1,
        roster: nextRoster,
        turnIdx: nextTurnIdx,
        consecutiveSixes: nextSixes,
        lastRoll: roll,
        lastMove: {
          peerId: active.peerId,
          roll,
          from: fromPos,
          landed,
          finalPos,
          kind: moveKind,
          moveSeq,
        },
        winnerPeerId,
        log: [logLine, ...cur.log].slice(0, 8),
      };

      applyNewState(updated);
      onSendPacket({ kind: 'SL_STATE', state: updated }, 'control');
    },
    [applyNewState, onSendPacket]
  );

  // Subscribe to game packets
  useEffect(() => {
    const unsub = subscribeGamePackets(stationId, (fromPeerId, payload) => {
      if (!payload) return;
      if (payload.kind === 'SL_SYNC_REQ') {
        if (isAuthorityRef.current && stateRef.current) {
          onSendPacket({ kind: 'SL_STATE', state: stateRef.current }, 'control');
        }
        return;
      }
      if (payload.kind === 'SL_ROLL_REQ') {
        if (isAuthorityRef.current) {
          executeRollAsAuthority(fromPeerId, payload.seq);
        }
        return;
      }
      if (payload.kind === 'SL_STATE' && payload.state) {
        const incoming = payload.state;
        const cur = stateRef.current;
        if (
          !cur ||
          incoming.matchId !== cur.matchId ||
          incoming.seq > cur.seq
        ) {
          applyNewState(incoming);
        }
      }
    });
    return unsub;
  }, [stationId, subscribeGamePackets, onSendPacket, executeRollAsAuthority, applyNewState]);

  // Trigger pawn/dice animation when a new move arrives
  useEffect(() => {
    const curState = stateRef.current || matchState;
    if (!curState) return;
    if (curState.matchId !== lastMatchIdRef.current) {
      lastMatchIdRef.current = curState.matchId;
      lastAnimatedSeqRef.current = 0;
      activeAnimRef.current = null;
      animBusyRef.current = false;
      setIsAnimating(false);
      setDisplayDice(1);
      visualTilesRef.current.clear();
    }
    for (const p of curState.roster) {
      if (!visualTilesRef.current.has(p.peerId)) {
        const pt = tileCenter(p.pos);
        visualTilesRef.current.set(p.peerId, { x: pt.x, y: pt.y, tile: p.pos });
      }
    }

    const mv = curState.lastMove;
    if (!mv || mv.moveSeq <= lastAnimatedSeqRef.current) {
      activeAnimRef.current = null;
      animBusyRef.current = false;
      setIsAnimating(false);
      for (const p of curState.roster) {
        const pt = tileCenter(p.pos);
        visualTilesRef.current.set(p.peerId, { x: pt.x, y: pt.y, tile: p.pos });
      }
      return;
    }

    lastAnimatedSeqRef.current = mv.moveSeq;
    const now = performance.now();
    const tumbleMs = 420;
    const hops = Math.max(0, mv.landed - mv.from);
    const hopMs = hops * 115;
    const slideMs = mv.kind === 'ladder' || mv.kind === 'snake' ? 480 : 0;
    const totalMs = tumbleMs + hopMs + slideMs;

    activeAnimRef.current = {
      ...mv,
      startAt: now,
      tumbleMs,
      hopMs,
      slideMs,
      totalMs,
      lastHopBeepIdx: -1,
      slidePlayed: false,
    };
    animBusyRef.current = true;
    setIsAnimating(true);
    appSound.playDiceRoll();

    const tumbleTimer = window.setInterval(() => {
      const elapsed = performance.now() - now;
      if (elapsed < tumbleMs) {
        setDisplayDice(Math.floor(Math.random() * 6) + 1);
      } else {
        setDisplayDice(mv.roll);
        window.clearInterval(tumbleTimer);
      }
    }, 65);

    const endTimer = window.setTimeout(() => {
      activeAnimRef.current = null;
      animBusyRef.current = false;
      setDisplayDice(mv.roll);
      setIsAnimating(false);
      if (stateRef.current?.winnerPeerId) {
        appSound.playGameWin();
      }
      for (const p of stateRef.current?.roster || []) {
        const pt = tileCenter(p.pos);
        visualTilesRef.current.set(p.peerId, { x: pt.x, y: pt.y, tile: p.pos });
      }
    }, totalMs + 30);

    return () => {
      window.clearInterval(tumbleTimer);
      window.clearTimeout(endTimer);
    };
  }, [matchState?.matchId, matchState?.lastMove?.moveSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  // 60fps Canvas render loop (draws cached board + pawns)
  useEffect(() => {
    let rafId = 0;

    const render = (now) => {
      const canvas = canvasRef.current;
      const bg = bgCanvasRef.current;
      if (canvas && bg) {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, BOARD_SIZE, BOARD_SIZE);
        ctx.drawImage(bg, 0, 0);

        const cur = stateRef.current;
        if (cur) {
          // Update animated pawn position
          const anim = activeAnimRef.current;
          if (anim) {
            const elapsed = now - anim.startAt;
            if (elapsed >= anim.tumbleMs) {
              const afterTumble = elapsed - anim.tumbleMs;
              if (afterTumble < anim.hopMs && anim.hopMs > 0) {
                const steps = anim.landed - anim.from;
                const progress = (afterTumble / anim.hopMs) * steps;
                const stepIdx = Math.min(steps - 1, Math.floor(progress));
                if (stepIdx !== anim.lastHopBeepIdx) {
                  anim.lastHopBeepIdx = stepIdx;
                  appSound.playPawnHop(stepIdx);
                }
                const localT = progress - stepIdx;
                const pA = tileCenter(anim.from + stepIdx);
                const pB = tileCenter(anim.from + stepIdx + 1);
                const arc = Math.sin(localT * Math.PI) * 10;
                visualTilesRef.current.set(anim.peerId, {
                  x: pA.x + (pB.x - pA.x) * localT,
                  y: pA.y + (pB.y - pA.y) * localT - arc,
                  tile: anim.from + stepIdx + 1,
                });
              } else if (anim.slideMs > 0) {
                if (!anim.slidePlayed) {
                  anim.slidePlayed = true;
                  if (anim.kind === 'ladder') appSound.playLadderUp();
                  else if (anim.kind === 'snake') appSound.playSnakeDown();
                }
                const slideT = Math.min(1, (afterTumble - anim.hopMs) / anim.slideMs);
                const ease = slideT < 0.5 ? 2 * slideT * slideT : 1 - Math.pow(-2 * slideT + 2, 2) / 2;
                const pA = tileCenter(anim.landed);
                const pB = tileCenter(anim.finalPos);
                visualTilesRef.current.set(anim.peerId, {
                  x: pA.x + (pB.x - pA.x) * ease,
                  y: pA.y + (pB.y - pA.y) * ease,
                  tile: anim.finalPos,
                });
              } else {
                const pEnd = tileCenter(anim.finalPos);
                visualTilesRef.current.set(anim.peerId, {
                  x: pEnd.x,
                  y: pEnd.y,
                  tile: anim.finalPos,
                });
              }
            }
          }

          // Group stationary pawns sharing the same tile for neat 2x2 offset
          const byTile = new Map();
          cur.roster.forEach((p) => {
            if (p.left) return;
            const key = anim?.peerId === p.peerId ? `anim_${p.peerId}` : `t_${p.pos}`;
            if (!byTile.has(key)) byTile.set(key, []);
            byTile.get(key).push(p);
          });

          const offsets = [
            [-9, -9],
            [9, -9],
            [-9, 9],
            [9, 9],
          ];

          const activePeerId = cur.roster[cur.turnIdx]?.peerId;

          for (const group of byTile.values()) {
            group.forEach((p, gIdx) => {
              const vis = visualTilesRef.current.get(p.peerId) || tileCenter(p.pos);
              const [ox, oy] = group.length > 1 ? offsets[gIdx % 4] : [0, 0];
              const px = vis.x + ox;
              const py = vis.y + oy;
              const theme = PLAYER_COLORS[p.colorIdx % PLAYER_COLORS.length];
              const isTurn = !cur.winnerPeerId && p.peerId === activePeerId;

              if (isTurn) {
                const pulse = 16 + Math.sin(now * 0.008) * 2.5;
                ctx.beginPath();
                ctx.arc(px, py, pulse, 0, Math.PI * 2);
                ctx.strokeStyle = '#111111';
                ctx.lineWidth = 3;
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(px, py, pulse - 2, 0, Math.PI * 2);
                ctx.strokeStyle = '#ffd500';
                ctx.lineWidth = 2.5;
                ctx.stroke();
              }

              // Drop shadow
              ctx.beginPath();
              ctx.arc(px + 1.5, py + 2.5, 11.5, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(0,0,0,0.3)';
              ctx.fill();

              // Token disc
              ctx.beginPath();
              ctx.arc(px, py, 11, 0, Math.PI * 2);
              ctx.fillStyle = theme.fill;
              ctx.fill();
              ctx.lineWidth = 2.5;
              ctx.strokeStyle = '#111111';
              ctx.stroke();

              // Inner shine + player number
              ctx.beginPath();
              ctx.arc(px, py, 6.5, 0, Math.PI * 2);
              ctx.fillStyle = theme.light;
              ctx.fill();

              ctx.fillStyle = theme.dark;
              ctx.font = '800 9px Outfit, Inter, sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(`P${p.colorIdx + 1}`, px, py + 0.5);
            });
          }
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleRollClick = useCallback(() => {
    const cur = stateRef.current;
    if (!cur || cur.winnerPeerId || isSpectator || isAnimating || pendingRoll) return;
    const active = cur.roster[cur.turnIdx];
    if (!active || active.peerId !== localPeerId) return;

    if (isAuthority) {
      executeRollAsAuthority(localPeerId, cur.seq);
    } else {
      setPendingRoll(true);
      onSendPacket({ kind: 'SL_ROLL_REQ', seq: cur.seq }, 'control');
      if (pendingRollTimerRef.current) {
        clearTimeout(pendingRollTimerRef.current);
      }
      pendingRollTimerRef.current = window.setTimeout(() => {
        pendingRollTimerRef.current = null;
        setPendingRoll(false);
      }, 2000);
    }
  }, [isSpectator, isAnimating, pendingRoll, localPeerId, isAuthority, executeRollAsAuthority, onSendPacket]);

  // Spacebar shortcut to roll when it's local player's turn
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.code === 'Space' && !e.repeat && tableStatus === 'playing') {
        e.preventDefault();
        handleRollClick();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRollClick, tableStatus]);

  const handlePlayAgain = () => {
    if (!isAuthority || players.length < minPlayers) return;
    const fresh = buildFreshMatchState(players);
    for (const p of fresh.roster) {
      visualTilesRef.current.set(p.peerId, { x: tileCenter(0).x, y: tileCenter(0).y, tile: 0 });
    }
    applyNewState(fresh);
    onSendPacket({ kind: 'SL_STATE', state: fresh }, 'control');
  };

  // Safety guard: only show Roll when active turn & not animating
  const activePlayer = matchState?.roster?.[matchState?.turnIdx];
  const isMyTurn =
    tableStatus === 'playing' &&
    Boolean(activePlayer) &&
    activePlayer.peerId === localPeerId &&
    !matchState?.winnerPeerId;

  const winnerEntry = useMemo(
    () => matchState?.roster?.find((r) => r.peerId === matchState?.winnerPeerId) || null,
    [matchState]
  );

  const lastMoveKind = matchState?.lastMove?.kind;
  const feedTone =
    lastMoveKind === 'ladder'
      ? 'bg-[#dcfce7] border-[#16a34a]/50 text-[#14532d]'
      : lastMoveKind === 'snake'
        ? 'bg-[#ffe4e6] border-[#e11d48]/50 text-[#881337]'
        : matchState?.lastMove?.roll === 6
          ? 'bg-[#fef9c3] border-[#eab308]/60 text-[#713f12]'
          : 'bg-[#f8fafc] border-[#111111]/20 text-[#111111]';

  return (
    <div
      className={`w-full h-full min-h-0 flex items-center justify-center overflow-hidden ${
        isMobile ? 'flex-row gap-2' : 'flex-col sm:flex-row gap-4'
      }`}
    >
      {/* Left: Exact Pixel-Fitted 10x10 Snakes & Ladders Board */}
      <div
        ref={boardFit.containerRef}
        className="flex-1 min-w-0 h-full min-h-0 flex items-center justify-center overflow-hidden"
      >
        <div
          style={{ width: boardFit.size.width, height: boardFit.size.height }}
          className="relative shrink-0"
        >
          <canvas
            ref={canvasRef}
            width={BOARD_SIZE}
            height={BOARD_SIZE}
            className="w-full h-full block rounded-2xl border-[3px] border-[#111111] shadow-[4px_4px_0_#111111] bg-[#5c341f]"
          />

          {tableStatus !== 'playing' && (
            <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-full bg-[#111111]/85 border border-white/20 px-2.5 py-0.5 text-[10px] sm:text-[11px] font-extrabold text-[#ffd500] whitespace-nowrap">
              Table Lobby · {players.length}/{maxPlayers}
            </div>
          )}

          {/* Winner Overlay: slim crown pill on mobile (actions live in right panel), full card on desktop */}
          {tableStatus === 'playing' && winnerEntry && (
            isMobile ? (
              <div className="pointer-events-none absolute inset-0 rounded-2xl bg-[#07264d]/45 flex items-center justify-center p-2">
                <div className="pix-card rounded-full px-3 py-1.5 flex items-center gap-1.5">
                  <Crown className="w-4 h-4 text-[#eab308] shrink-0" />
                  <span className="text-xs font-extrabold text-[#111111] truncate max-w-[160px]">
                    {winnerEntry.peerId === localPeerId ? 'You Won!' : `${winnerEntry.name} Wins!`}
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
                      {winnerEntry.peerId === localPeerId ? 'You Won!' : `${winnerEntry.name} Wins!`}
                    </div>
                    <div className="text-xs font-bold text-[#0662d1]">
                      Reached tile 100 · Snakes &amp; Ladders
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

      {/* Right: Pre-Game Lobby OR Turn Controls, Dice, Roster & Feed */}
      <div
        className={`min-h-0 flex flex-col overflow-y-auto pix-scroll pb-1.5 pr-1.5 ${
          isMobile
            ? 'w-[45%] min-w-[195px] max-w-[310px] h-full justify-between gap-1.5'
            : 'w-full sm:w-80 shrink-0 h-full justify-center gap-2.5'
        }`}
      >
        {tableStatus !== 'playing' ? (
          <div className="rounded-2xl border-2 border-[#111111] bg-[#f8fafc] p-2.5 sm:p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#0662d1]" />
                <span className="text-xs sm:text-sm font-extrabold text-[#111111]">
                  Snakes &amp; Ladders
                </span>
              </div>
              <span className="rounded-full bg-[#e0f2fe] border border-[#0284c7]/40 px-2 py-0.5 text-[10px] font-extrabold text-[#0369a1]">
                {players.length}/{maxPlayers} Seated
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {Array.from({ length: maxPlayers }).map((_, idx) => {
                const pid = players[idx];
                const theme = PLAYER_COLORS[idx % PLAYER_COLORS.length];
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
                      style={{ backgroundColor: pid ? theme.fill : '#cbd5e1' }}
                      className="w-3 h-3 rounded-full border border-[#111111] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-extrabold text-[#111111] truncate">
                        {pid ? getName(pid) : `Seat ${idx + 1}`}
                      </div>
                      <div className="text-[9px] font-bold text-[#64748b] truncate">
                        {pid ? (idx === 0 ? 'Table Leader' : 'Ready') : 'Open'}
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
                <span>Start Match ({players.length}P)</span>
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
            {/* Mobile Winner Actions OR Dice + Roll Action */}
            {isMobile && winnerEntry ? (
              <div className="rounded-xl border-2 border-[#111111] bg-[#fef9c3] p-2 flex flex-col gap-1.5">
                <div className="text-xs font-extrabold text-[#111111] text-center truncate">
                  {winnerEntry.peerId === localPeerId ? 'You Won!' : `${winnerEntry.name} Wins!`}
                </div>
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
                  <div className="text-[10px] font-bold text-[#64748b] text-center">
                    Waiting for {getName(players[0])}…
                  </div>
                )}
              </div>
            ) : (
              <div
                className={`rounded-xl sm:rounded-2xl border-2 border-[#111111] ${
                  isMyTurn ? 'bg-[#fef9c3]' : 'bg-[#f8fafc]'
                } ${isMobile ? 'p-2' : 'p-3'} flex items-center justify-between gap-2`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <DiceFace value={displayDice} rolling={isAnimating} compact={isMobile} />
                  <div className="min-w-0">
                    <div className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-[#64748b]">
                      {winnerEntry ? 'Match Over' : isMyTurn ? 'Your Turn' : 'Turn'}
                    </div>
                    <div className="text-xs sm:text-sm font-extrabold text-[#111111] truncate">
                      {winnerEntry
                        ? winnerEntry.name
                        : activePlayer?.peerId === localPeerId
                          ? 'Roll the dice!'
                          : activePlayer?.name || 'Player'}
                    </div>
                    {matchState?.consecutiveSixes > 0 && !winnerEntry && (
                      <div className="text-[9px] sm:text-[10px] font-extrabold text-[#ff6b1a]">
                        6 streak: {matchState.consecutiveSixes}/3
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!isMyTurn || isAnimating || pendingRoll}
                  onClick={handleRollClick}
                  className={`pix-btn shrink-0 ${
                    isMobile ? 'px-3 py-2' : 'px-3.5 py-2.5'
                  } rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    isMyTurn && !isAnimating
                      ? 'bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111]'
                      : 'bg-[#e2e8f0] text-[#475569]'
                  }`}
                >
                  <Dices className="w-4 h-4" />
                  <span>{isAnimating ? 'Rolling…' : 'Roll'}</span>
                </button>
              </div>
            )}

            {/* Player Progress List (2x2 on mobile 3-4P so all players stay visible) */}
            <div
              className={`rounded-xl sm:rounded-2xl border-2 border-[#111111] bg-white p-1.5 sm:p-2 ${
                isMobile && (matchState?.roster?.length || 0) > 2
                  ? 'grid grid-cols-2 gap-1'
                  : 'flex flex-col gap-1'
              }`}
            >
              {(matchState?.roster || []).map((p) => {
                const theme = PLAYER_COLORS[p.colorIdx % PLAYER_COLORS.length];
                const isActive =
                  !matchState?.winnerPeerId && activePlayer?.peerId === p.peerId;
                return (
                  <div
                    key={p.peerId}
                    className={`rounded-lg sm:rounded-xl px-1.5 sm:px-2 py-1 sm:py-1.5 flex flex-col gap-1 border-2 ${
                      isActive
                        ? 'border-[#111111] bg-[#fef9c3]'
                        : 'border-transparent bg-[#f8fafc]'
                    } ${p.left ? 'opacity-45' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span
                          style={{ backgroundColor: theme.fill }}
                          className="w-2.5 h-2.5 rounded-full border border-[#111111] shrink-0"
                        />
                        <span className="text-[10px] sm:text-xs font-extrabold text-[#111111] truncate">
                          {p.name}
                          {p.peerId === localPeerId ? ' (You)' : ''}
                          {p.left ? ' · Left' : ''}
                        </span>
                      </div>
                      <span className="text-[10px] sm:text-[11px] font-extrabold tabular-nums text-[#0662d1] shrink-0">
                        {p.pos}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[#e2e8f0] overflow-hidden">
                      <div
                        style={{
                          width: `${Math.max(0, Math.min(100, p.pos))}%`,
                          backgroundColor: theme.fill,
                        }}
                        className="h-full rounded-full transition-all duration-300"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Last Move Highlight + Recent Feed */}
            {matchState?.log?.length > 0 && (
              <div className={`rounded-xl sm:rounded-2xl border-2 px-2.5 py-1.5 sm:py-2 flex flex-col gap-0.5 ${feedTone}`}>
                <div className="text-[10px] sm:text-[11px] font-extrabold leading-snug line-clamp-2">
                  {matchState.log[0]}
                </div>
                {!isMobile && matchState.log.slice(1, 4).map((line, i) => (
                  <div key={i} className="text-[10px] font-semibold opacity-75 leading-snug">
                    {line}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
