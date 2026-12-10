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
    targetP: { x: W * 0.5, y: H * 0.5 },
    targetS0: { x: 120, y: H * 0.5 },
    targetS1: { x: W - 120, y: H * 0.5 },
    scores: [0, 0],
    winner: null,
    goalTimer: 0,
    lastSendAt: 0,
    prevPlayerCount: playerCount,
  });

  const [hud, setHud] = useState({ scores: [0, 0], winner: null });

  const resetMatch = () => {
    const st = stateRef.current;
    st.px = W * 0.5;
    st.py = H * 0.5;
    st.vx = (Math.random() > 0.5 ? 1 : -1) * 4.5;
    st.vy = (Math.random() - 0.5) * 4;
    st.s0x = 120;
    st.s0y = H * 0.5;
    st.s1x = W - 120;
    st.s1y = H * 0.5;
    st.scores = [0, 0];
    st.winner = null;
    st.goalTimer = 0;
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
          scores: [0, 0],
          winner: null,
        },
        'control'
      );
    }
    st.prevPlayerCount = playerCount;
  }, [playerCount, isAuthoritative]); // eslint-disable-line react-hooks/exhaustive-deps

  // Subscribe to Air Hockey state & striker packets
  useEffect(() => {
    const unsub = subscribeGamePackets(stationId, (_fromPeerId, payload) => {
      const st = stateRef.current;
      if (!payload || typeof payload !== 'object') return;

      if (payload.kind === 'AH_STRIKER' && isAuthoritative) {
        const nextX = Math.max(W * 0.5 + STRIKER_R, Math.min(RINK_R - STRIKER_R, payload.x));
        const nextY = Math.max(RINK_T + STRIKER_R, Math.min(RINK_B - STRIKER_R, payload.y));
        st.s1vx = (nextX - st.s1x) * 0.55;
        st.s1vy = (nextY - st.s1y) * 0.55;
        st.s1x = nextX;
        st.s1y = nextY;
      } else if (payload.kind === 'AH_STATE' && !isAuthoritative) {
        st.targetP.x = payload.px;
        st.targetP.y = payload.py;
        st.targetS0.x = payload.s0x;
        st.targetS0.y = payload.s0y;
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
      } else if (payload.kind === 'AH_REMATCH') {
        resetMatch();
      }
    });
    return unsub;
  }, [stationId, isAuthoritative, isSpectator, subscribeGamePackets]);

  // Physics + Render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    let rafId = 0;

    // Give initial gentle serve if stationary
    if (isAuthoritative && stateRef.current.vx === 0 && stateRef.current.vy === 0) {
      stateRef.current.vx = 4;
      stateRef.current.vy = 2.5;
    }

    const collideStriker = (sx, sy, svx, svy) => {
      const st = stateRef.current;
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

        const spd = Math.hypot(st.vx, st.vy);
        if (spd > 19) {
          st.vx = (st.vx / spd) * 19;
          st.vy = (st.vy / spd) * 19;
        }
      }
    };

    const tick = (now) => {
      const st = stateRef.current;

      if (isAuthoritative) {
        if (st.winner === null) {
          if (st.goalTimer > 0) {
            st.goalTimer -= 1;
          } else {
            const sub = 4;
            const subFric = Math.pow(0.996, 1 / sub);
            for (let i = 0; i < sub; i += 1) {
              st.px += st.vx / sub;
              st.py += st.vy / sub;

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
                st.vx = scoredLeft ? -4.5 : 4.5;
                st.vy = (Math.random() - 0.5) * 3.5;
                st.goalTimer = 28;
                onSendPacket(
                  {
                    kind: 'AH_STATE',
                    px: st.px,
                    py: st.py,
                    vx: st.vx,
                    vy: st.vy,
                    s0x: st.s0x,
                    s0y: st.s0y,
                    s1x: st.s1x,
                    s1y: st.s1y,
                    scores: [...st.scores],
                    winner: st.winner,
                  },
                  'control'
                );
                break;
              }

              collideStriker(st.s0x, st.s0y, st.s0vx, st.s0vy);
              if (playerCount >= 2) {
                collideStriker(st.s1x, st.s1y, st.s1vx, st.s1vy);
              }
              st.vx *= subFric;
              st.vy *= subFric;
            }

            // Decay striker velocity estimates
            st.s0vx *= 0.6;
            st.s0vy *= 0.6;
            st.s1vx *= 0.6;
            st.s1vy *= 0.6;
          }
        }

        if (playerCount >= 2 && now - st.lastSendAt >= 33) {
          st.lastSendAt = now;
          onSendPacket(
            {
              kind: 'AH_STATE',
              px: Math.round(st.px * 10) / 10,
              py: Math.round(st.py * 10) / 10,
              s0x: Math.round(st.s0x * 10) / 10,
              s0y: Math.round(st.s0y * 10) / 10,
              s1x: Math.round(st.s1x * 10) / 10,
              s1y: Math.round(st.s1y * 10) / 10,
              scores: st.scores,
              winner: st.winner,
            },
            'state'
          );
        }
      } else {
        // Smooth interpolation for Player 2 & Spectators
        st.px += (st.targetP.x - st.px) * 0.42;
        st.py += (st.targetP.y - st.py) * 0.42;
        st.s0x += (st.targetS0.x - st.s0x) * 0.42;
        st.s0y += (st.targetS0.y - st.s0y) * 0.42;
        if (isSpectator) {
          st.s1x += (st.targetS1.x - st.s1x) * 0.42;
          st.s1y += (st.targetS1.y - st.s1y) * 0.42;
        } else if (now - st.lastSendAt >= 33) {
          st.lastSendAt = now;
          onSendPacket(
            {
              kind: 'AH_STRIKER',
              x: Math.round(st.s1x * 10) / 10,
              y: Math.round(st.s1y * 10) / 10,
            },
            'state'
          );
        }
      }

      // Draw Rink (matching our 3D Hangout Air Hockey table!)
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
    if (!rect) return;
    const lx = ((clientX - rect.left) / rect.width) * W;
    const ly = ((clientY - rect.top) / rect.height) * H;
    const st = stateRef.current;

    const clampedY = Math.max(RINK_T + STRIKER_R, Math.min(RINK_B - STRIKER_R, ly));
    if (isAuthoritative) {
      const clampedX = Math.max(RINK_L + STRIKER_R, Math.min(W * 0.5 - STRIKER_R, lx));
      st.s0vx = (clampedX - st.s0x) * 0.65;
      st.s0vy = (clampedY - st.s0y) * 0.65;
      st.s0x = clampedX;
      st.s0y = clampedY;
    } else {
      const clampedX = Math.max(W * 0.5 + STRIKER_R, Math.min(RINK_R - STRIKER_R, lx));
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
          className="w-full h-full block cursor-none"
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
