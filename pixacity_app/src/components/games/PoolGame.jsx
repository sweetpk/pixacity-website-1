import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';

const W = 840;
const H = 440;
const FELT_L = 54;
const FELT_R = W - 54;
const FELT_T = 54;
const FELT_B = H - 54;
const BALL_R = 11.5;
const POCKET_R = 22;
const POCKETS = [
  { x: FELT_L, y: FELT_T },
  { x: W * 0.5, y: FELT_T - 4 },
  { x: FELT_R, y: FELT_T },
  { x: FELT_L, y: FELT_B },
  { x: W * 0.5, y: FELT_B + 4 },
  { x: FELT_R, y: FELT_B },
];

const BALL_COLORS = {
  0: '#f8fafc',
  1: '#facc15',
  2: '#2563eb',
  3: '#ef4444',
  4: '#7c3aed',
  5: '#f97316',
  6: '#16a34a',
  7: '#991b1b',
  8: '#111827',
  9: '#facc15',
  10: '#2563eb',
  11: '#ef4444',
  12: '#7c3aed',
  13: '#f97316',
  14: '#16a34a',
  15: '#991b1b',
};

function createRackBalls() {
  const balls = [{ id: 0, x: 220, y: H * 0.5, vx: 0, vy: 0, pocketed: false }];
  // Standard 8-ball triangle order (8 in center, solid & stripe in back corners)
  const order = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 15, 7];
  const dx = BALL_R * 1.76;
  const dy = BALL_R * 2.04;
  let idx = 0;
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col <= row; col += 1) {
      const id = order[idx++];
      balls.push({
        id,
        x: 590 + row * dx,
        y: H * 0.5 + (col - row * 0.5) * dy,
        vx: 0,
        vy: 0,
        pocketed: false,
      });
    }
  }
  return balls;
}

function cloneBalls(balls) {
  return balls.map((b) => ({ ...b }));
}

function isNearPocket(x, y) {
  for (let i = 0; i < POCKETS.length; i += 1) {
    const p = POCKETS[i];
    if (Math.hypot(x - p.x, y - p.y) < POCKET_R + 6) return true;
  }
  return false;
}

function findSafeCueSpot(balls, x, y) {
  let cx = Math.max(FELT_L + BALL_R + 2, Math.min(FELT_R - BALL_R - 2, x));
  let cy = Math.max(FELT_T + BALL_R + 2, Math.min(FELT_B - BALL_R - 2, y));
  for (let tries = 0; tries < 24; tries += 1) {
    const overlaps = balls.some(
      (b) => b.id !== 0 && !b.pocketed && Math.hypot(b.x - cx, b.y - cy) < BALL_R * 2.15
    );
    if (!overlaps) break;
    cx = Math.max(FELT_L + BALL_R + 4, cx - BALL_R * 1.8);
    if (cx <= FELT_L + BALL_R + 6) {
      cx = 220 + tries * 12;
      cy = H * 0.5 + ((tries % 2 === 0 ? 1 : -1) * tries * 8);
    }
  }
  return { x: cx, y: cy };
}

export function PoolGame({
  stationId,
  playerSlot,
  players,
  participants,
  subscribeGamePackets,
  onSendPacket,
}) {
  const canvasRef = useRef(null);
  const isSpectator = playerSlot < 0;
  const playerCount = players.length;
  const practiceMode = !isSpectator && playerCount < 2;

  const getName = (slot) => {
    const pid = players[slot];
    return participants.find((p) => p.peerId === pid)?.name || `Player ${slot + 1}`;
  };

  const simRef = useRef({
    balls: createRackBalls(),
    turn: 0,
    playerGroups: [null, null], // 'solids' | 'stripes' | null
    ballInHand: false,
    placingMode: false,
    winner: null, // 0 | 1 | null
    isMoving: false,
    activeShooter: 0,
    firstHitId: null,
    pocketedThisTurn: [],
    scratchedThisTurn: false,
    aiming: false,
    aimAngle: 0,
    aimPower: 0,
    dragStart: { x: 0, y: 0 },
    practiceStarted: practiceMode,
    prevPlayerCount: playerCount,
    statusText: practiceMode
      ? 'Practice mode — drag from cue ball to shoot!'
      : `${getName(0)}'s turn to break`,
  });

  const [ui, setUi] = useState(() => ({
    turn: 0,
    playerGroups: [null, null],
    ballInHand: false,
    placingMode: false,
    winner: null,
    isMoving: false,
    statusText: simRef.current.statusText,
  }));

  const syncUi = () => {
    const s = simRef.current;
    setUi({
      turn: s.turn,
      playerGroups: [...s.playerGroups],
      ballInHand: s.ballInHand,
      placingMode: s.placingMode,
      winner: s.winner,
      isMoving: s.isMoving,
      statusText: s.statusText,
    });
  };

  // Auto-reset rack cleanly when transitioning between 1P practice and 2P match
  useEffect(() => {
    const s = simRef.current;
    if (s.prevPlayerCount < 2 && playerCount >= 2 && !isSpectator) {
      s.balls = createRackBalls();
      s.turn = 0;
      s.playerGroups = [null, null];
      s.ballInHand = false;
      s.placingMode = false;
      s.winner = null;
      s.isMoving = false;
      s.aiming = false;
      s.statusText = `${getName(0)}'s turn to break`;
      syncUi();
    }
    s.prevPlayerCount = playerCount;
    s.practiceStarted = !isSpectator && playerCount < 2;
  }, [playerCount, isSpectator]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle incoming network packets + spectator sync
  useEffect(() => {
    const applySnapshot = (data) => {
      const s = simRef.current;
      if (Array.isArray(data.balls)) s.balls = cloneBalls(data.balls);
      if (typeof data.turn === 'number') s.turn = data.turn;
      if (Array.isArray(data.playerGroups)) s.playerGroups = [...data.playerGroups];
      if (typeof data.ballInHand === 'boolean') s.ballInHand = data.ballInHand;
      s.placingMode = s.ballInHand && !isSpectator && playerSlot === s.turn;
      if (data.winner !== undefined) s.winner = data.winner;
      s.isMoving = false;
      s.aiming = false;
      if (data.statusText) s.statusText = data.statusText;
      syncUi();
    };

    const unsub = subscribeGamePackets(stationId, (_fromPeerId, payload) => {
      const s = simRef.current;
      if (!payload || typeof payload !== 'object') return;

      if (payload.kind === 'POOL_SHOT') {
        const cue = s.balls.find((b) => b.id === 0);
        if (cue) {
          cue.pocketed = false;
          cue.x = payload.cueX;
          cue.y = payload.cueY;
          cue.vx = payload.vx;
          cue.vy = payload.vy;
        }
        s.isMoving = true;
        s.aiming = false;
        s.placingMode = false;
        s.activeShooter = payload.shooter ?? s.turn;
        s.firstHitId = null;
        s.pocketedThisTurn = [];
        s.scratchedThisTurn = false;
        syncUi();
      } else if (payload.kind === 'POOL_SETTLED' || payload.kind === 'POOL_SNAPSHOT') {
        applySnapshot(payload);
      } else if (payload.kind === 'POOL_REMATCH') {
        s.balls = createRackBalls();
        s.turn = 0;
        s.playerGroups = [null, null];
        s.ballInHand = false;
        s.placingMode = false;
        s.winner = null;
        s.isMoving = false;
        s.aiming = false;
        s.statusText = `${getName(0)}'s turn to break`;
        syncUi();
      } else if (payload.kind === 'GAME_SYNC_REQ' && playerSlot === 0) {
        onSendPacket({
          kind: 'POOL_SNAPSHOT',
          balls: cloneBalls(s.balls),
          turn: s.turn,
          playerGroups: [...s.playerGroups],
          ballInHand: s.ballInHand,
          winner: s.winner,
          statusText: s.statusText,
        });
      }
    });

    if (isSpectator || playerSlot > 0) {
      onSendPacket({ kind: 'GAME_SYNC_REQ' });
    }

    return unsub;
  }, [stationId, playerSlot, isSpectator, subscribeGamePackets]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fixed-timestep physics + Canvas render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    let rafId = 0;

    const evaluateTurnEnd = () => {
      const s = simRef.current;
      const shooter = s.activeShooter;
      const opponent = 1 - shooter;
      const cue = s.balls.find((b) => b.id === 0);

      // Solo practice mode: simply reset cue ball on scratch & rack if cleared
      if (playerCount < 2) {
        if (s.scratchedThisTurn && cue) {
          const spot = findSafeCueSpot(s.balls, 220, H * 0.5);
          cue.pocketed = false;
          cue.x = spot.x;
          cue.y = spot.y;
          cue.vx = 0;
          cue.vy = 0;
        }
        const remainingObj = s.balls.some((b) => b.id !== 0 && !b.pocketed);
        if (!remainingObj) {
          s.balls = createRackBalls();
          s.statusText = 'Rack cleared! Practice again or wait for opponent.';
        } else {
          s.statusText = 'Practice mode — drag from cue ball to shoot!';
        }
        s.ballInHand = false;
        s.placingMode = false;
        syncUi();
        return;
      }

      // Check 8-ball pocketed
      if (s.pocketedThisTurn.includes(8)) {
        const myGroup = s.playerGroups[shooter];
        const remainingMine = myGroup
          ? s.balls.some((b) => {
              if (b.pocketed || b.id === 0 || b.id === 8) return false;
              return myGroup === 'solids' ? b.id < 8 : b.id > 8;
            })
          : true;

        const shooterWins = myGroup !== null && !remainingMine && !s.scratchedThisTurn;
        s.winner = shooterWins ? shooter : opponent;
        s.statusText = shooterWins
          ? `${getName(shooter)} sinks the 8-ball and wins!`
          : `${getName(shooter)} fouled on the 8-ball — ${getName(opponent)} wins!`;
        if (cue && cue.pocketed) {
          const spot = findSafeCueSpot(s.balls, 220, H * 0.5);
          cue.pocketed = false;
          cue.x = spot.x;
          cue.y = spot.y;
        }
        if (playerSlot === shooter) {
          onSendPacket({
            kind: 'POOL_SETTLED',
            balls: cloneBalls(s.balls),
            turn: s.turn,
            playerGroups: [...s.playerGroups],
            ballInHand: false,
            winner: s.winner,
            statusText: s.statusText,
          });
        }
        syncUi();
        return;
      }

      // Assign solids/stripes if open table and non-scratch object ball pocketed
      const objectPocketed = s.pocketedThisTurn.filter((id) => id !== 0 && id !== 8);
      if (!s.playerGroups[0] && objectPocketed.length > 0 && !s.scratchedThisTurn) {
        const firstId = objectPocketed[0];
        const shooterGroup = firstId < 8 ? 'solids' : 'stripes';
        s.playerGroups[shooter] = shooterGroup;
        s.playerGroups[opponent] = shooterGroup === 'solids' ? 'stripes' : 'solids';
      }

      // Foul checks
      const myGroup = s.playerGroups[shooter];
      const remainingMineBefore = myGroup
        ? s.balls.some(
            (b) =>
              !b.pocketed &&
              b.id !== 0 &&
              b.id !== 8 &&
              (myGroup === 'solids' ? b.id < 8 : b.id > 8)
          )
        : true;
      let wrongFirstHit = false;
      if (s.firstHitId === null) {
        wrongFirstHit = true;
      } else if (myGroup) {
        if (!remainingMineBefore) {
          wrongFirstHit = s.firstHitId !== 8;
        } else {
          wrongFirstHit = myGroup === 'solids' ? s.firstHitId > 8 : s.firstHitId < 8;
        }
      }

      const foul = s.scratchedThisTurn || wrongFirstHit;
      if (cue && cue.pocketed) {
        const spot = findSafeCueSpot(s.balls, 220, H * 0.5);
        cue.pocketed = false;
        cue.x = spot.x;
        cue.y = spot.y;
        cue.vx = 0;
        cue.vy = 0;
      }

      const pocketedOwn =
        !foul &&
        objectPocketed.some((id) => {
          if (!myGroup) return true;
          return myGroup === 'solids' ? id < 8 : id > 8;
        });

      if (foul) {
        s.turn = opponent;
        s.ballInHand = true;
        s.statusText = `Foul! ${getName(opponent)} has Ball in Hand`;
      } else if (pocketedOwn) {
        s.turn = shooter;
        s.ballInHand = false;
        s.statusText = `${getName(shooter)} pocketed a ball — shoot again!`;
      } else {
        s.turn = opponent;
        s.ballInHand = false;
        s.statusText = `${getName(opponent)}'s turn`;
      }
      s.placingMode = s.ballInHand && !isSpectator && playerSlot === s.turn;

      if (playerSlot === shooter) {
        onSendPacket({
          kind: 'POOL_SETTLED',
          balls: cloneBalls(s.balls),
          turn: s.turn,
          playerGroups: [...s.playerGroups],
          ballInHand: s.ballInHand,
          winner: s.winner,
          statusText: s.statusText,
        });
      }
      syncUi();
    };

    const stepPhysics = () => {
      const s = simRef.current;
      if (!s.isMoving) return;

      const subSteps = 4;
      const subFriction = Math.pow(0.986, 1 / subSteps);
      let anyMoving = false;

      for (let step = 0; step < subSteps; step += 1) {
        for (let i = 0; i < s.balls.length; i += 1) {
          const b = s.balls[i];
          if (b.pocketed) continue;

          b.x += b.vx / subSteps;
          b.y += b.vy / subSteps;

          // Check pockets first
          let sunk = false;
          for (let pIdx = 0; pIdx < POCKETS.length; pIdx += 1) {
            const p = POCKETS[pIdx];
            if (Math.hypot(b.x - p.x, b.y - p.y) < POCKET_R) {
              b.pocketed = true;
              b.vx = 0;
              b.vy = 0;
              if (b.id === 0) s.scratchedThisTurn = true;
              else if (!s.pocketedThisTurn.includes(b.id)) s.pocketedThisTurn.push(b.id);
              sunk = true;
              break;
            }
          }
          if (sunk) continue;

          // Cushion collisions (skip near pocket mouths)
          if (!isNearPocket(b.x, b.y)) {
            if (b.x - BALL_R < FELT_L) {
              b.x = FELT_L + BALL_R;
              b.vx = Math.abs(b.vx) * 0.86;
            } else if (b.x + BALL_R > FELT_R) {
              b.x = FELT_R - BALL_R;
              b.vx = -Math.abs(b.vx) * 0.86;
            }
            if (b.y - BALL_R < FELT_T) {
              b.y = FELT_T + BALL_R;
              b.vy = Math.abs(b.vy) * 0.86;
            } else if (b.y + BALL_R > FELT_B) {
              b.y = FELT_B - BALL_R;
              b.vy = -Math.abs(b.vy) * 0.86;
            }
          }
        }

        // Elastic ball-ball collisions
        for (let i = 0; i < s.balls.length; i += 1) {
          const a = s.balls[i];
          if (a.pocketed) continue;
          for (let j = i + 1; j < s.balls.length; j += 1) {
            const b = s.balls[j];
            if (b.pocketed) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const distSq = dx * dx + dy * dy;
            const minDist = BALL_R * 2;
            if (distSq > 0.0001 && distSq < minDist * minDist) {
              const dist = Math.sqrt(distSq);
              const nx = dx / dist;
              const ny = dy / dist;

              if (s.firstHitId === null) {
                if (a.id === 0) s.firstHitId = b.id;
                else if (b.id === 0) s.firstHitId = a.id;
              }

              const overlap = (minDist - dist) * 0.5;
              a.x -= nx * overlap;
              a.y -= ny * overlap;
              b.x += nx * overlap;
              b.y += ny * overlap;

              const dvx = a.vx - b.vx;
              const dvy = a.vy - b.vy;
              const relVel = dvx * nx + dvy * ny;
              if (relVel > 0) {
                const impulse = relVel * 0.96;
                a.vx -= impulse * nx;
                a.vy -= impulse * ny;
                b.vx += impulse * nx;
                b.vy += impulse * ny;
              }
            }
          }
        }

        for (let i = 0; i < s.balls.length; i += 1) {
          const b = s.balls[i];
          if (b.pocketed) continue;
          b.vx *= subFriction;
          b.vy *= subFriction;
        }
      }

      for (let i = 0; i < s.balls.length; i += 1) {
        const b = s.balls[i];
        if (b.pocketed) continue;
        if (Math.hypot(b.vx, b.vy) < 0.09) {
          b.vx = 0;
          b.vy = 0;
        } else {
          anyMoving = true;
        }
      }

      if (!anyMoving) {
        s.isMoving = false;
        evaluateTurnEnd();
      }
    };

    const draw = () => {
      const s = simRef.current;
      // Outer walnut wood rail
      ctx.fillStyle = '#563623';
      ctx.fillRect(0, 0, W, H);

      // Inner rail trim
      ctx.fillStyle = '#ae7a4e';
      ctx.fillRect(24, 24, W - 48, H - 48);

      // Emerald felt
      ctx.fillStyle = '#1c7056';
      ctx.fillRect(FELT_L, FELT_T, FELT_R - FELT_L, FELT_B - FELT_T);

      // Subtle break line & center spot
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(220, FELT_T);
      ctx.lineTo(220, FELT_B);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(590, H * 0.5, 4, 0, Math.PI * 2);
      ctx.fill();

      // 6 dark pockets
      for (const p of POCKETS) {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(p.x, p.y, POCKET_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#d6ae60';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // Draw balls
      for (const b of s.balls) {
        if (b.pocketed) continue;
        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.26)';
        ctx.beginPath();
        ctx.arc(b.x + 2, b.y + 3, BALL_R, 0, Math.PI * 2);
        ctx.fill();

        const baseColor = BALL_COLORS[b.id] || '#ffffff';
        if (b.id >= 9) {
          // Striped ball
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
          ctx.fill();
          ctx.save();
          ctx.beginPath();
          ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
          ctx.clip();
          ctx.fillStyle = baseColor;
          ctx.fillRect(b.x - BALL_R, b.y - BALL_R * 0.52, BALL_R * 2, BALL_R * 1.04);
          ctx.restore();
        } else {
          ctx.fillStyle = baseColor;
          ctx.beginPath();
          ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
          ctx.fill();
        }

        // Number circle on object balls
        if (b.id > 0) {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(b.x, b.y, 4.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#111827';
          ctx.font = '800 7px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(b.id), b.x, b.y + 0.5);
        }
      }

      // Ball-in-hand cue highlight
      const cue = s.balls.find((b) => b.id === 0);
      if (s.placingMode && cue) {
        ctx.strokeStyle = '#ffd500';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(cue.x, cue.y, BALL_R + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Aim guide & cue stick
      if (s.aiming && s.aimPower > 0.04 && cue && !cue.pocketed) {
        const dx = Math.cos(s.aimAngle);
        const dy = Math.sin(s.aimAngle);

        // Aim line
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(cue.x, cue.y);
        ctx.lineTo(cue.x + dx * 240, cue.y + dy * 240);
        ctx.stroke();
        ctx.setLineDash([]);

        // Cue stick behind cue ball
        const pull = 18 + s.aimPower * 54;
        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cue.x - dx * pull, cue.y - dy * pull);
        ctx.lineTo(cue.x - dx * (pull + 150), cue.y - dy * (pull + 150));
        ctx.stroke();

        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(cue.x - dx * pull, cue.y - dy * pull);
        ctx.lineTo(cue.x - dx * (pull + 12), cue.y - dy * (pull + 12));
        ctx.stroke();
      }
    };

    const loop = () => {
      stepPhysics();
      draw();
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [playerCount, playerSlot, isSpectator]); // eslint-disable-line react-hooks/exhaustive-deps

  const toLogical = (clientX, clientY) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: ((clientX - rect.left) / rect.width) * W,
      y: ((clientY - rect.top) / rect.height) * H,
    };
  };

  const canShootNow = () => {
    const s = simRef.current;
    if (isSpectator || s.isMoving || s.winner !== null) return false;
    if (playerCount >= 2 && playerSlot !== s.turn) return false;
    return true;
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    if (!canShootNow()) return;
    const s = simRef.current;
    const pt = toLogical(e.clientX, e.clientY);
    e.currentTarget.setPointerCapture?.(e.pointerId);

    if (s.placingMode) {
      const cue = s.balls.find((b) => b.id === 0);
      if (cue) {
        const safe = findSafeCueSpot(s.balls, pt.x, pt.y);
        cue.x = safe.x;
        cue.y = safe.y;
      }
      s.aiming = false;
      return;
    }

    s.aiming = true;
    s.dragStart = pt;
    s.aimPower = 0;
  };

  const handlePointerMove = (e) => {
    const s = simRef.current;
    const pt = toLogical(e.clientX, e.clientY);
    if (s.placingMode && (e.buttons > 0 || e.pointerType === 'touch')) {
      const cue = s.balls.find((b) => b.id === 0);
      if (cue) {
        const safe = findSafeCueSpot(s.balls, pt.x, pt.y);
        cue.x = safe.x;
        cue.y = safe.y;
      }
      return;
    }
    if (!s.aiming) return;

    const cue = s.balls.find((b) => b.id === 0);
    if (!cue) return;
    // Slingshot vector from current drag back toward cue ball (or drag start)
    const dx = s.dragStart.x - pt.x;
    const dy = s.dragStart.y - pt.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 6) {
      s.aimAngle = Math.atan2(dy, dx);
      s.aimPower = Math.min(1, dist / 140);
    } else {
      s.aimPower = 0;
    }
  };

  const handlePointerUp = () => {
    const s = simRef.current;
    if (!s.aiming) return;
    const power = s.aimPower;
    const angle = s.aimAngle;
    s.aiming = false;
    s.aimPower = 0;

    if (power < 0.06 || !canShootNow()) return;
    const cue = s.balls.find((b) => b.id === 0);
    if (!cue) return;

    const speed = 2.5 + power * 17.5;
    cue.vx = Math.cos(angle) * speed;
    cue.vy = Math.sin(angle) * speed;
    s.isMoving = true;
    s.activeShooter = playerCount < 2 ? 0 : playerSlot;
    s.firstHitId = null;
    s.pocketedThisTurn = [];
    s.scratchedThisTurn = false;
    s.ballInHand = false;
    s.placingMode = false;
    syncUi();

    if (playerCount >= 2) {
      onSendPacket({
        kind: 'POOL_SHOT',
        shooter: playerSlot,
        cueX: cue.x,
        cueY: cue.y,
        vx: cue.vx,
        vy: cue.vy,
      });
    }
  };

  const handleRematch = () => {
    const s = simRef.current;
    s.balls = createRackBalls();
    s.turn = 0;
    s.playerGroups = [null, null];
    s.ballInHand = false;
    s.placingMode = false;
    s.winner = null;
    s.isMoving = false;
    s.aiming = false;
    s.statusText = playerCount < 2 ? 'Practice mode — drag to shoot!' : `${getName(0)}'s turn to break`;
    syncUi();
    if (playerCount >= 2) {
      onSendPacket({ kind: 'POOL_REMATCH' });
    }
  };

  return (
    <div className="w-full flex flex-col items-center gap-2">
      {/* Player Strip & Group Badges */}
      <div className="w-full max-w-[780px] flex items-center justify-between gap-2 flex-wrap px-1">
        <div
          className={`px-3 py-1 rounded-full border-2 border-[#111111] text-[11px] font-extrabold flex items-center gap-1.5 ${
            ui.turn === 0 && playerCount >= 2 ? 'bg-[#ffd500]' : 'bg-[#f4f9ff]'
          }`}
        >
          <span>{getName(0)}</span>
          {ui.playerGroups[0] && (
            <span className="px-1.5 py-0.5 rounded-full bg-white border border-[#111111] text-[10px] uppercase">
              {ui.playerGroups[0]}
            </span>
          )}
        </div>

        <div className="text-[11px] sm:text-xs font-extrabold text-[#111111] text-center truncate max-w-[320px]">
          {ui.statusText}
        </div>

        <div
          className={`px-3 py-1 rounded-full border-2 border-[#111111] text-[11px] font-extrabold flex items-center gap-1.5 ${
            ui.turn === 1 && playerCount >= 2 ? 'bg-[#ffd500]' : 'bg-[#f4f9ff]'
          }`}
        >
          <span>{playerCount >= 2 ? getName(1) : 'Waiting...'}</span>
          {ui.playerGroups[1] && (
            <span className="px-1.5 py-0.5 rounded-full bg-white border border-[#111111] text-[10px] uppercase">
              {ui.playerGroups[1]}
            </span>
          )}
        </div>
      </div>

      {/* Responsive 2D Table Canvas */}
      <div className="relative w-full max-w-[min(780px,calc(60svh*840/440))] aspect-[840/440] rounded-2xl overflow-hidden border-[3px] border-[#111111] shadow-[4px_4px_0_#111111] bg-[#563623]">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          style={{ touchAction: 'none' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-full block cursor-crosshair"
        />

        {ui.placingMode && (
          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-[#111111]/85 text-white px-3 py-1.5 rounded-full border border-[#ffd500]">
            <span className="text-[11px] font-bold">Drag felt to place cue ball</span>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                simRef.current.placingMode = false;
                syncUi();
              }}
              className="px-2.5 py-0.5 rounded-full bg-[#ffd500] text-[#111111] text-[11px] font-extrabold cursor-pointer"
            >
              Confirm &amp; Aim
            </button>
          </div>
        )}

        {ui.winner !== null && (
          <div className="absolute inset-0 bg-[#07264d]/65 flex flex-col items-center justify-center gap-3 p-4">
            <div className="text-lg sm:text-xl font-extrabold text-white text-center">
              {ui.statusText}
            </div>
            {!isSpectator && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleRematch();
                }}
                className="pix-btn px-5 py-2 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Play Again</span>
              </button>
            )}
          </div>
        )}
      </div>

      <div className="text-[11px] font-bold text-[#555555] text-center">
        {isSpectator
          ? 'Live spectator view — watch the match in real time.'
          : 'Drag back from anywhere on the table to aim & set power, then release to shoot.'}
      </div>
    </div>
  );
}
