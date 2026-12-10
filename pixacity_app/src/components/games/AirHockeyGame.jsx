import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';

const W = 840;
const H = 440;
const RINK_L = 34;
const RINK_R = W - 34;
const RINK_T = 34;
const RINK_B = H - 34;
const GOAL_TOP = H * 0.5 - 66;
const GOAL_BOT = H * 0.5 + 66;
const STRIKER_R = 28;
const PUCK_R = 17;
const WIN_SCORE = 7;
const MAX_PUCK_SPEED = 1140; // px/s
const SERVE_VX = 270; // px/s

function clampSpeed(vx, vy, maxSpd = MAX_PUCK_SPEED) {
  const spd = Math.hypot(vx, vy);
  if (spd > maxSpd && spd > 0.001) {
    const scale = maxSpd / spd;
    return [vx * scale, vy * scale];
  }
  return [vx, vy];
}

function stepCollideStriker(st, sx, sy, svx, svy) {
  const dx = st.px - sx;
  const dy = st.py - sy;
  const dist = Math.hypot(dx, dy);
  const minD = STRIKER_R + PUCK_R;
  if (dist > 0.001 && dist < minD) {
    const nx = dx / dist;
    const ny = dy / dist;
    st.px = sx + nx * (minD + 0.5);
    st.py = sy + ny * (minD + 0.5);

    const relVx = st.vx - svx;
    const relVy = st.vy - svy;
    const dot = relVx * nx + relVy * ny;
    if (dot < 0) {
      st.vx -= 1.85 * dot * nx;
      st.vy -= 1.85 * dot * ny;
    }
    st.vx += svx * 0.45;
    st.vy += svy * 0.45;

    const [cx, cy] = clampSpeed(st.vx, st.vy, MAX_PUCK_SPEED);
    st.vx = cx;
    st.vy = cy;
    return true;
  }
  return false;
}

export function AirHockeyGame({
  stationId,
  playerSlot,
  players,
  participants,
  subscribeGamePackets,
  onSendPacket,
}) {
  const canvasRef = useRef(null);
  const isSpectator = playerSlot < 0;
  const isAuthoritative = playerSlot === 0;
  const playerCount = players.length;

  const getName = (slot) => {
    const pid = players[slot];
    return participants.find((p) => p.peerId === pid)?.name || `Player ${slot + 1}`;
  };

  const stateRef = useRef({
    px: W * 0.5,
    py: H * 0.5,
    vx: 0,
    vy: 0,
    s0x: 120,
    s0y: H * 0.5,
    s0vx: 0,
    s0vy: 0,
    s1x: W - 120,
    s1y: H * 0.5,
    s1vx: 0,
    s1vy: 0,
    targetS0: { x: 120, y: H * 0.5, vx: 0, vy: 0 },
    targetS1: { x: W - 120, y: H * 0.5 },
    scores: [0, 0],
    winner: null,
    goalTimer: 0, // seconds
    seq: 0,
    lastRemoteSeq: 0,
    localHitUntil: 0,
    lastHitSentAt: 0,
    lastSendAt: 0,
    lastMoveAt: 0,
    prevPlayerCount: playerCount,
  });

  const [hud, setHud] = useState({ scores: [0, 0], winner: null });

  const resetMatch = () => {
    const st = stateRef.current;
    st.px = W * 0.5;
    st.py = H * 0.5;
    st.vx = (Math.random() > 0.5 ? 1 : -1) * SERVE_VX;
    st.vy = (Math.random() - 0.5) * 240;
    st.s0x = 120;
    st.s0y = H * 0.5;
    st.s0vx = 0;
    st.s0vy = 0;
    st.s1x = W - 120;
    st.s1y = H * 0.5;
    st.s1vx = 0;
    st.s1vy = 0;
    st.targetS0 = { x: 120, y: H * 0.5, vx: 0, vy: 0 };
    st.targetS1 = { x: W - 120, y: H * 0.5 };
    st.scores = [0, 0];
    st.winner = null;
    st.goalTimer = 0;
    st.seq += 1;
    setHud({ scores: [0, 0], winner: null });
  };

  // Auto-reset 0-0 when Player 2 joins
  useEffect(() => {
    const st = stateRef.current;
    if (st.prevPlayerCount < 2 && playerCount >= 2 && isAuthoritative) {
      resetMatch();
      onSendPacket(
        {
          kind: 'AH_STATE',
          px: st.px,
          py: st.py,
          vx: st.vx,
          vy: st.vy,
          s0x: st.s0x,
          s0y: st.s0y,
          s0vx: 0,
          s0vy: 0,
          s1x: st.s1x,
          s1y: st.s1y,
          scores: [0, 0],
          winner: null,
          goalTimer: 0,
          seq: st.seq,
        },
        'control'
      );
    }
    st.prevPlayerCount = playerCount;
  }, [playerCount, isAuthoritative]); // eslint-disable-line react-hooks/exhaustive-deps

  // Subscribe to Air Hockey state, striker & instant hit packets
  useEffect(() => {
    const unsub = subscribeGamePackets(stationId, (_fromPeerId, payload) => {
      const st = stateRef.current;
      if (!payload || typeof payload !== 'object') return;
      const now = performance.now();

      if (payload.kind === 'AH_STRIKER' && isAuthoritative) {
        const nextX = Math.max(W * 0.5 + STRIKER_R, Math.min(RINK_R - STRIKER_R, payload.x));
        const nextY = Math.max(RINK_T + STRIKER_R, Math.min(RINK_B - STRIKER_R, payload.y));
        st.s1x = nextX;
        st.s1y = nextY;
        st.s1vx = typeof payload.vx === 'number' ? payload.vx : (nextX - st.s1x) * 20;
        st.s1vy = typeof payload.vy === 'number' ? payload.vy : (nextY - st.s1y) * 20;
      } else if (payload.kind === 'AH_HIT' && isAuthoritative) {
        // Accept Player 2's predicted hit when puck is genuinely near P2's right half
        const nextX = Math.max(W * 0.5 + STRIKER_R, Math.min(RINK_R - STRIKER_R, payload.sx));
        const nextY = Math.max(RINK_T + STRIKER_R, Math.min(RINK_B - STRIKER_R, payload.sy));
        st.s1x = nextX;
        st.s1y = nextY;
        st.s1vx = Math.max(-1400, Math.min(1400, payload.svx || 0));
        st.s1vy = Math.max(-1400, Math.min(1400, payload.svy || 0));

        const puckDist = Math.hypot((payload.px ?? st.px) - nextX, (payload.py ?? st.py) - nextY);
        if (puckDist < 110 && (payload.px ?? st.px) >= W * 0.42) {
          st.px = Math.max(W * 0.42, Math.min(RINK_R - PUCK_R, payload.px));
          st.py = Math.max(RINK_T + PUCK_R, Math.min(RINK_B - PUCK_R, payload.py));
          const [cvx, cvy] = clampSpeed(payload.vx || 0, payload.vy || 0, MAX_PUCK_SPEED);
          st.vx = cvx;
          st.vy = cvy;
          st.seq += 1;
        }
      } else if (payload.kind === 'AH_STATE' && !isAuthoritative) {
        const seq = typeof payload.seq === 'number' ? payload.seq : 0;
        if (seq > 0 && seq < st.lastRemoteSeq) return;
        st.lastRemoteSeq = seq;

        if (typeof payload.s0x === 'number') {
          st.targetS0.x = payload.s0x;
          st.targetS0.y = payload.s0y;
          st.targetS0.vx = payload.s0vx || 0;
          st.targetS0.vy = payload.s0vy || 0;
        }
        if (isSpectator && typeof payload.s1x === 'number') {
          st.targetS1.x = payload.s1x;
          st.targetS1.y = payload.s1y;
        }

        if (Array.isArray(payload.scores)) {
          const changed =
            st.scores[0] !== payload.scores[0] ||
            st.scores[1] !== payload.scores[1] ||
            st.winner !== payload.winner;
          st.scores = [...payload.scores];
          st.winner = payload.winner ?? null;
          if (changed) {
            setHud({ scores: [...st.scores], winner: st.winner });
          }
        }

        const remoteGoalTimer = typeof payload.goalTimer === 'number' ? payload.goalTimer : 0;
        const posErr = Math.hypot((payload.px ?? st.px) - st.px, (payload.py ?? st.py) - st.py);

        // Snap cleanly on goal/serve reset or large desync; otherwise softly reconcile so P2 never jitters
        if (remoteGoalTimer > 0.05 || posErr > 140) {
          st.px = payload.px;
          st.py = payload.py;
          st.vx = payload.vx || 0;
          st.vy = payload.vy || 0;
          st.goalTimer = remoteGoalTimer;
        } else if (isSpectator || now >= st.localHitUntil) {
          const posAlpha = posErr > 12 ? 0.35 : 0.14;
          const velAlpha = posErr > 12 ? 0.6 : 0.35;
          st.px += (payload.px - st.px) * posAlpha;
          st.py += (payload.py - st.py) * posAlpha;
          if (typeof payload.vx === 'number' && typeof payload.vy === 'number') {
            st.vx += (payload.vx - st.vx) * velAlpha;
            st.vy += (payload.vy - st.vy) * velAlpha;
          }
        }
      } else if (payload.kind === 'AH_REMATCH') {
        resetMatch();
      }
    });
    return unsub;
  }, [stationId, isAuthoritative, isSpectator, subscribeGamePackets]);

  // 60Hz+ Local Physics Simulation + Render Loop (all participants simulate locally)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    let rafId = 0;
    let lastNow = performance.now();

    // Give initial gentle serve if stationary
    if (isAuthoritative && stateRef.current.vx === 0 && stateRef.current.vy === 0) {
      stateRef.current.vx = 240;
      stateRef.current.vy = 150;
    }

    const tick = (now) => {
      const dt = Math.min(0.035, Math.max(0.001, (now - lastNow) * 0.001));
      lastNow = now;
      const st = stateRef.current;

      // Smooth remote striker positions (frame-rate independent)
      if (!isAuthoritative) {
        const sAlpha = 1 - Math.exp(-26 * dt);
        st.s0x += (st.targetS0.x - st.s0x) * sAlpha;
        st.s0y += (st.targetS0.y - st.s0y) * sAlpha;
        st.s0vx = st.targetS0.vx;
        st.s0vy = st.targetS0.vy;
        if (isSpectator) {
          st.s1x += (st.targetS1.x - st.s1x) * sAlpha;
          st.s1y += (st.targetS1.y - st.s1y) * sAlpha;
        }
      }

      // Unified dt-based 4-substep physics on BOTH P1 and P2 (and spectators for smooth glide)
      if (st.winner === null) {
        if (st.goalTimer > 0) {
          st.goalTimer = Math.max(0, st.goalTimer - dt);
        } else {
          const sub = 4;
          const subDt = dt / sub;
          const subFric = Math.pow(0.786, subDt);
          let localP2Hit = false;

          for (let i = 0; i < sub; i += 1) {
            st.px += st.vx * subDt;
            st.py += st.vy * subDt;

            const inGoalBand = st.py > GOAL_TOP + PUCK_R * 0.4 && st.py < GOAL_BOT - PUCK_R * 0.4;

            // Top & Bottom Walls
            if (st.py - PUCK_R < RINK_T) {
              st.py = RINK_T + PUCK_R;
              st.vy = Math.abs(st.vy) * 0.96;
            } else if (st.py + PUCK_R > RINK_B) {
              st.py = RINK_B - PUCK_R;
              st.vy = -Math.abs(st.vy) * 0.96;
            }

            // Left & Right Walls or Goals
            if (!inGoalBand) {
              if (st.px - PUCK_R < RINK_L) {
                st.px = RINK_L + PUCK_R;
                st.vx = Math.abs(st.vx) * 0.96;
              } else if (st.px + PUCK_R > RINK_R) {
                st.px = RINK_R - PUCK_R;
                st.vx = -Math.abs(st.vx) * 0.96;
              }
            } else if (st.px < RINK_L - 4 || st.px > RINK_R + 4) {
              if (isAuthoritative) {
                const scoredLeft = st.px < RINK_L;
                if (playerCount >= 2) {
                  if (scoredLeft) st.scores[1] += 1;
                  else st.scores[0] += 1;
                  if (st.scores[0] >= WIN_SCORE) st.winner = 0;
                  else if (st.scores[1] >= WIN_SCORE) st.winner = 1;
                  setHud({ scores: [...st.scores], winner: st.winner });
                }
                st.px = W * 0.5;
                st.py = H * 0.5;
                st.vx = scoredLeft ? -SERVE_VX : SERVE_VX;
                st.vy = (Math.random() - 0.5) * 210;
                st.goalTimer = 0.46;
                st.seq += 1;
                onSendPacket(
                  {
                    kind: 'AH_STATE',
                    px: st.px,
                    py: st.py,
                    vx: st.vx,
                    vy: st.vy,
                    s0x: st.s0x,
                    s0y: st.s0y,
                    s0vx: st.s0vx,
                    s0vy: st.s0vy,
                    s1x: st.s1x,
                    s1y: st.s1y,
                    scores: [...st.scores],
                    winner: st.winner,
                    goalTimer: st.goalTimer,
                    seq: st.seq,
                  },
                  'control'
                );
                break;
              } else {
                // Clamp non-authoritative prediction at goal line while awaiting P1 goal confirmation
                st.px = Math.max(RINK_L - 3, Math.min(RINK_R + 3, st.px));
                st.vx *= 0.25;
              }
            }

            stepCollideStriker(st, st.s0x, st.s0y, st.s0vx, st.s0vy);
            if (playerCount >= 2 || isSpectator) {
              if (stepCollideStriker(st, st.s1x, st.s1y, st.s1vx, st.s1vy) && !isAuthoritative && !isSpectator) {
                localP2Hit = true;
              }
            }
            st.vx *= subFric;
            st.vy *= subFric;
          }

          if (localP2Hit) {
            st.localHitUntil = now + 190;
            if (now - st.lastHitSentAt >= 60) {
              st.lastHitSentAt = now;
              onSendPacket(
                {
                  kind: 'AH_HIT',
                  px: Math.round(st.px * 10) / 10,
                  py: Math.round(st.py * 10) / 10,
                  vx: Math.round(st.vx),
                  vy: Math.round(st.vy),
                  sx: Math.round(st.s1x * 10) / 10,
                  sy: Math.round(st.s1y * 10) / 10,
                  svx: Math.round(st.s1vx),
                  svy: Math.round(st.s1vy),
                },
                'control'
              );
            }
          }

          // Frame-rate independent striker velocity decay
          const vDecay = Math.pow(0.001, dt);
          st.s0vx *= vDecay;
          st.s0vy *= vDecay;
          st.s1vx *= vDecay;
          st.s1vy *= vDecay;
        }
      }

      // Network state sync: P1 sends 20Hz authoritative snapshot with velocity; P2 sends 25Hz striker
      if (isAuthoritative) {
        if (playerCount >= 2 && now - st.lastSendAt >= 50) {
          st.lastSendAt = now;
          st.seq += 1;
          onSendPacket(
            {
              kind: 'AH_STATE',
              px: Math.round(st.px * 10) / 10,
              py: Math.round(st.py * 10) / 10,
              vx: Math.round(st.vx),
              vy: Math.round(st.vy),
              s0x: Math.round(st.s0x * 10) / 10,
              s0y: Math.round(st.s0y * 10) / 10,
              s0vx: Math.round(st.s0vx),
              s0vy: Math.round(st.s0vy),
              s1x: Math.round(st.s1x * 10) / 10,
              s1y: Math.round(st.s1y * 10) / 10,
              scores: st.scores,
              winner: st.winner,
              goalTimer: Math.round(st.goalTimer * 100) / 100,
              seq: st.seq,
            },
            'state'
          );
        }
      } else if (!isSpectator && now - st.lastSendAt >= 40) {
        st.lastSendAt = now;
        onSendPacket(
          {
            kind: 'AH_STRIKER',
            x: Math.round(st.s1x * 10) / 10,
            y: Math.round(st.s1y * 10) / 10,
            vx: Math.round(st.s1vx),
            vy: Math.round(st.s1vy),
          },
          'state'
        );
      }

      // Draw Rink (matching our 3D Hangout Air Hockey table)
      ctx.fillStyle = '#1e202c';
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = '#e8f4ff';
      ctx.fillRect(RINK_L, RINK_T, RINK_R - RINK_L, RINK_B - RINK_T);

      // Blue zone lines
      ctx.fillStyle = '#3672d0';
      ctx.fillRect(W * 0.34 - 2, RINK_T, 4, RINK_B - RINK_T);
      ctx.fillRect(W * 0.66 - 2, RINK_T, 4, RINK_B - RINK_T);

      // Center red line & blue face-off ring
      ctx.fillStyle = '#ce3a38';
      ctx.fillRect(W * 0.5 - 2.5, RINK_T, 5, RINK_B - RINK_T);

      ctx.strokeStyle = '#3672d0';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.5, 58, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#ce3a38';
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.5, 8, 0, Math.PI * 2);
      ctx.fill();

      // Goal creases
      ctx.strokeStyle = '#ce3a38';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(RINK_L, H * 0.5, 68, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(RINK_R, H * 0.5, 68, Math.PI * 0.5, Math.PI * 1.5);
      ctx.stroke();

      // Neon Goal Mouths (Cyan Left / Coral Right)
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(8, GOAL_TOP, RINK_L - 8, GOAL_BOT - GOAL_TOP);
      ctx.fillRect(RINK_R, GOAL_TOP, W - 8 - RINK_R, GOAL_BOT - GOAL_TOP);
      ctx.fillStyle = '#26d2f5';
      ctx.fillRect(RINK_L - 4, GOAL_TOP, 6, GOAL_BOT - GOAL_TOP);
      ctx.fillStyle = '#f2445c';
      ctx.fillRect(RINK_R - 2, GOAL_TOP, 6, GOAL_BOT - GOAL_TOP);

      // Strikers
      const drawStriker = (x, y, fill, ring) => {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.arc(x + 2, y + 3, STRIKER_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(x, y, STRIKER_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = ring;
        ctx.beginPath();
        ctx.arc(x, y, STRIKER_R * 0.42, 0, Math.PI * 2);
        ctx.fill();
      };

      drawStriker(st.s0x, st.s0y, '#26d2f5', '#0e7490');
      if (playerCount >= 2 || isSpectator) {
        drawStriker(st.s1x, st.s1y, '#f2445c', '#991b1b');
      }

      // Puck
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(st.px, st.py, PUCK_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      ctx.stroke();

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isAuthoritative, isSpectator, playerCount]); // eslint-disable-line react-hooks/exhaustive-deps

  const moveLocalStriker = (clientX, clientY) => {
    if (isSpectator || stateRef.current.winner !== null) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return;
    const lx = ((clientX - rect.left) / rect.width) * W;
    const ly = ((clientY - rect.top) / rect.height) * H;
    const st = stateRef.current;

    const now = performance.now();
    const moveDt = Math.max(0.008, Math.min(0.05, (now - (st.lastMoveAt || now - 16)) * 0.001));
    st.lastMoveAt = now;

    const clampedY = Math.max(RINK_T + STRIKER_R, Math.min(RINK_B - STRIKER_R, ly));
    if (isAuthoritative) {
      const clampedX = Math.max(RINK_L + STRIKER_R, Math.min(W * 0.5 - STRIKER_R, lx));
      const rawVx = Math.max(-1400, Math.min(1400, (clampedX - st.s0x) / moveDt));
      const rawVy = Math.max(-1400, Math.min(1400, (clampedY - st.s0y) / moveDt));
      st.s0vx = st.s0vx * 0.3 + rawVx * 0.7;
      st.s0vy = st.s0vy * 0.3 + rawVy * 0.7;
      st.s0x = clampedX;
      st.s0y = clampedY;
    } else {
      const clampedX = Math.max(W * 0.5 + STRIKER_R, Math.min(RINK_R - STRIKER_R, lx));
      const rawVx = Math.max(-1400, Math.min(1400, (clampedX - st.s1x) / moveDt));
      const rawVy = Math.max(-1400, Math.min(1400, (clampedY - st.s1y) / moveDt));
      st.s1vx = st.s1vx * 0.3 + rawVx * 0.7;
      st.s1vy = st.s1vy * 0.3 + rawVy * 0.7;
      st.s1x = clampedX;
      st.s1y = clampedY;
    }
  };

  const handleRematch = () => {
    resetMatch();
    onSendPacket({ kind: 'AH_REMATCH' }, 'control');
  };

  return (
    <div className="w-full flex flex-col items-center gap-2">
      <div className="w-full max-w-[780px] flex items-center justify-between gap-2 px-1">
        <div className="px-3 py-1 rounded-full bg-[#cffafe] border-2 border-[#111111] text-xs font-extrabold text-[#111111]">
          {getName(0)} · {hud.scores[0]}
        </div>
        <div className="text-[11px] font-extrabold text-[#333333]">
          First to {WIN_SCORE} goals
        </div>
        <div className="px-3 py-1 rounded-full bg-[#ffe4e6] border-2 border-[#111111] text-xs font-extrabold text-[#111111]">
          {hud.scores[1]} · {playerCount >= 2 ? getName(1) : 'Practice'}
        </div>
      </div>

      <div className="relative w-full max-w-[min(780px,calc(60svh*840/440))] aspect-[840/440] rounded-2xl overflow-hidden border-[3px] border-[#111111] shadow-[4px_4px_0_#111111] bg-[#1e202c]">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          style={{ touchAction: 'none' }}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture?.(e.pointerId);
            moveLocalStriker(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse' || e.buttons > 0 || e.pointerType === 'touch') {
              moveLocalStriker(e.clientX, e.clientY);
            }
          }}
          className="w-full h-full block cursor-grab active:cursor-grabbing"
        />

        {hud.winner !== null && (
          <div className="absolute inset-0 bg-[#07264d]/70 flex flex-col items-center justify-center gap-3 p-4">
            <div className="text-xl font-extrabold text-white text-center">
              {getName(hud.winner)} Wins! ({hud.scores[0]} - {hud.scores[1]})
            </div>
            {!isSpectator && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                }}
                onClick={(e) => {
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
          : isAuthoritative
            ? 'You are Cyan (Left half). Move mouse or drag finger to hit the puck!'
            : 'You are Coral (Right half). Move mouse or drag finger to hit the puck!'}
      </div>
    </div>
  );
}
