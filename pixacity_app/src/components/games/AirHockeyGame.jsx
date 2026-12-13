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
  getTransportMode,
}) {
  const canvasRef = useRef(null);
  const netBadgeRef = useRef(null);
  const transportFnRef = useRef(getTransportMode);
  transportFnRef.current = getTransportMode;

  const isSpectator = playerSlot < 0;
  const playerCount = players.length;
  const p0Id = players[0] || '';
  const p1Id = players[1] || '';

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
    targetS0: { x: 120, y: H * 0.5 },
    targetS1: { x: W - 120, y: H * 0.5 },
    remotePuck: null,
    owner: 0,
    epoch: 1,
    lastGoalEpoch: 0,
    outSeq: 0,
    lastInSeq: [0, 0],
    scores: [0, 0],
    winner: null,
    goalTimer: 0,
    forceSend: false,
    handoffConfirmLeft: 0,
    lastSendAt: 0,
    lastMoveAt: 0,
    inPktsCount: 0,
    lastBadgeAt: 0,
    prevPlayerCount: playerCount,
  });

  const [hud, setHud] = useState({ scores: [0, 0], winner: null });

  const resetMatch = (serveOwner = 0) => {
    const st = stateRef.current;
    st.px = W * 0.5;
    st.py = H * 0.5;
    st.vx = serveOwner === 0 ? -SERVE_VX : SERVE_VX;
    st.vy = (Math.random() - 0.5) * 200;
    st.s0x = 120;
    st.s0y = H * 0.5;
    st.s0vx = 0;
    st.s0vy = 0;
    st.s1x = W - 120;
    st.s1y = H * 0.5;
    st.s1vx = 0;
    st.s1vy = 0;
    st.targetS0 = { x: 120, y: H * 0.5 };
    st.targetS1 = { x: W - 120, y: H * 0.5 };
    st.remotePuck = null;
    st.owner = serveOwner;
    st.epoch = Math.max(1, st.epoch + 1);
    st.lastGoalEpoch = st.epoch;
    st.scores = [0, 0];
    st.winner = null;
    st.goalTimer = 0.25;
    st.forceSend = true;
    setHud({ scores: [0, 0], winner: null });
  };

  // Clear per-slot incoming sequence counters if roster changes
  useEffect(() => {
    stateRef.current.lastInSeq = [0, 0];
  }, [p0Id, p1Id]);

  // Auto-reset 0-0 when Player 2 joins (Player 1 kicks off match over reliable control channel)
  useEffect(() => {
    const st = stateRef.current;
    if (st.prevPlayerCount < 2 && playerCount >= 2 && playerSlot === 0) {
      resetMatch(0);
      onSendPacket(
        {
          kind: 'AH_GOAL',
          scores: [0, 0],
          winner: null,
          px: st.px,
          py: st.py,
          vx: st.vx,
          vy: st.vy,
          owner: 0,
          epoch: st.epoch,
          goalTimer: st.goalTimer,
        },
        'control'
      );
    }
    st.prevPlayerCount = playerCount;
  }, [playerCount, playerSlot]); // eslint-disable-line react-hooks/exhaustive-deps

  // Subscribe to single-channel unreliable ticks ('AH_TICK') & reliable goal/rematch events
  useEffect(() => {
    const unsub = subscribeGamePackets(stationId, (_fromPeerId, payload) => {
      const st = stateRef.current;
      if (!payload || typeof payload !== 'object') return;
      const now = performance.now();

      if (payload.kind === 'AH_TICK') {
        const rSlot = payload.slot;
        if (rSlot !== 0 && rSlot !== 1) return;
        if (rSlot === playerSlot) return;

        if (typeof payload.seq === 'number') {
          if (payload.seq <= st.lastInSeq[rSlot]) return;
          st.lastInSeq[rSlot] = payload.seq;
        }
        st.inPktsCount += 1;

        if (rSlot === 0) {
          st.targetS0.x = Math.max(RINK_L + STRIKER_R, Math.min(W * 0.5 - STRIKER_R, payload.sx));
          st.targetS0.y = Math.max(RINK_T + STRIKER_R, Math.min(RINK_B - STRIKER_R, payload.sy));
        } else {
          st.targetS1.x = Math.max(W * 0.5 + STRIKER_R, Math.min(RINK_R - STRIKER_R, payload.sx));
          st.targetS1.y = Math.max(RINK_T + STRIKER_R, Math.min(RINK_B - STRIKER_R, payload.sy));
        }

        const hasPuck =
          typeof payload.px === 'number' &&
          typeof payload.py === 'number' &&
          typeof payload.vx === 'number' &&
          typeof payload.vy === 'number';

        const pEpoch = typeof payload.epoch === 'number' ? payload.epoch : 0;
        const pOwner = payload.owner === 1 ? 1 : 0;

        if (pEpoch > st.epoch) {
          st.epoch = pEpoch;
          st.owner = pOwner;
          if (hasPuck) {
            st.remotePuck = { x: payload.px, y: payload.py, vx: payload.vx, vy: payload.vy, at: now };
            if (isSpectator || st.owner !== playerSlot) {
              st.px = payload.px;
              st.py = payload.py;
              st.vx = payload.vx;
              st.vy = payload.vy;
            }
          }
        } else if (pEpoch === st.epoch) {
          if (pOwner !== st.owner && rSlot === 0) {
            // Deterministic tie-breaker if both peers bumped epoch simultaneously
            st.owner = pOwner;
          }
          if (hasPuck && (isSpectator || (st.owner === rSlot && st.owner !== playerSlot))) {
            st.remotePuck = { x: payload.px, y: payload.py, vx: payload.vx, vy: payload.vy, at: now };
            st.vx = payload.vx;
            st.vy = payload.vy;
          }
        }
      } else if (payload.kind === 'AH_GOAL') {
        const pEpoch = typeof payload.epoch === 'number' ? payload.epoch : 0;
        if (pEpoch > 0 && pEpoch <= st.lastGoalEpoch) return;
        st.lastGoalEpoch = pEpoch;
        st.epoch = Math.max(st.epoch, pEpoch);
        st.owner = payload.owner === 1 ? 1 : 0;
        st.px = payload.px;
        st.py = payload.py;
        st.vx = payload.vx || 0;
        st.vy = payload.vy || 0;
        st.goalTimer = typeof payload.goalTimer === 'number' ? payload.goalTimer : 0.48;
        st.remotePuck = null;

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
        resetMatch(0);
      }
    });
    return unsub;
  }, [stationId, playerSlot, isSpectator, subscribeGamePackets]);

  // 60Hz+ Simulation + Half-Table Authority + Zero-Overshoot Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    let rafId = 0;
    let lastNow = performance.now();
    stateRef.current.lastBadgeAt = lastNow;

    if (playerSlot === 0 && stateRef.current.vx === 0 && stateRef.current.vy === 0) {
      stateRef.current.vx = -220;
      stateRef.current.vy = 140;
    }

    const commitGoal = (scoredAgainstSlot) => {
      const st = stateRef.current;
      if (playerCount >= 2) {
        if (scoredAgainstSlot === 0) st.scores[1] += 1;
        else st.scores[0] += 1;
        if (st.scores[0] >= WIN_SCORE) st.winner = 0;
        else if (st.scores[1] >= WIN_SCORE) st.winner = 1;
        setHud({ scores: [...st.scores], winner: st.winner });
      }
      const nextOwner = playerCount >= 2 ? scoredAgainstSlot : 0;
      st.owner = nextOwner;
      st.epoch += 1;
      st.lastGoalEpoch = st.epoch;
      st.px = W * 0.5 + (nextOwner === 0 ? -24 : 24);
      st.py = H * 0.5;
      st.vx = (nextOwner === 0 ? -1 : 1) * SERVE_VX * 0.85;
      st.vy = (Math.random() - 0.5) * 190;
      st.goalTimer = 0.48;
      st.remotePuck = null;

      onSendPacket(
        {
          kind: 'AH_GOAL',
          scores: [...st.scores],
          winner: st.winner,
          px: st.px,
          py: st.py,
          vx: st.vx,
          vy: st.vy,
          owner: st.owner,
          epoch: st.epoch,
          goalTimer: st.goalTimer,
        },
        'control'
      );
    };

    const tick = (now) => {
      const dt = Math.min(0.035, Math.max(0.001, (now - lastNow) * 0.001));
      lastNow = now;
      const st = stateRef.current;

      // Update temporary transport/Hz diagnostic pill once per second without React re-render
      if (now - st.lastBadgeAt >= 1000) {
        const secs = (now - st.lastBadgeAt) * 0.001;
        const hz = Math.round(st.inPktsCount / Math.max(0.1, secs));
        st.inPktsCount = 0;
        st.lastBadgeAt = now;
        if (netBadgeRef.current) {
          const mode = transportFnRef.current?.() || 'LOCAL';
          netBadgeRef.current.textContent =
            playerCount >= 2 ? `${mode} · ${hz}Hz` : 'LOCAL PRACTICE';
        }
      }

      // Zero-overshoot exponential smoothing for remote striker handles
      const k = 1 - Math.exp(-34 * dt);
      if (playerSlot !== 0) {
        st.s0x += (st.targetS0.x - st.s0x) * k;
        st.s0y += (st.targetS0.y - st.s0y) * k;
      }
      if (playerSlot !== 1 && (playerCount >= 2 || isSpectator)) {
        st.s1x += (st.targetS1.x - st.s1x) * k;
        st.s1y += (st.targetS1.y - st.s1y) * k;
      }

      const iOwnPuck =
        !isSpectator &&
        (playerCount < 2 ? playerSlot === 0 : st.owner === playerSlot);

      if (st.winner === null) {
        if (st.goalTimer > 0) {
          st.goalTimer = Math.max(0, st.goalTimer - dt);
        } else if (iOwnPuck) {
          // Local 0ms-lag 4-substep physics when you own the puck's half
          const sub = 4;
          const subDt = dt / sub;
          const subFric = Math.pow(0.786, subDt);

          for (let i = 0; i < sub; i += 1) {
            st.px += st.vx * subDt;
            st.py += st.vy * subDt;

            const inGoalBand =
              st.py > GOAL_TOP + PUCK_R * 0.4 && st.py < GOAL_BOT - PUCK_R * 0.4;

            if (st.py - PUCK_R < RINK_T) {
              st.py = RINK_T + PUCK_R;
              st.vy = Math.abs(st.vy) * 0.96;
            } else if (st.py + PUCK_R > RINK_B) {
              st.py = RINK_B - PUCK_R;
              st.vy = -Math.abs(st.vy) * 0.96;
            }

            if (!inGoalBand) {
              if (st.px - PUCK_R < RINK_L) {
                st.px = RINK_L + PUCK_R;
                st.vx = Math.abs(st.vx) * 0.96;
              } else if (st.px + PUCK_R > RINK_R) {
                st.px = RINK_R - PUCK_R;
                st.vx = -Math.abs(st.vx) * 0.96;
              }
            } else if (playerSlot === 0 && st.px < RINK_L - 4) {
              commitGoal(0);
              break;
            } else if (playerSlot === 1 && st.px > RINK_R + 4) {
              commitGoal(1);
              break;
            } else if (playerCount < 2 && st.px > RINK_R + 4) {
              commitGoal(1);
              break;
            }

            if (playerSlot === 0) {
              stepCollideStriker(st, st.s0x, st.s0y, st.s0vx, st.s0vy);
            } else if (playerSlot === 1) {
              stepCollideStriker(st, st.s1x, st.s1y, st.s1vx, st.s1vy);
            }

            st.vx *= subFric;
            st.vy *= subFric;
          }

          // Ownership handoff cleanly across center line (with deadband to prevent ping-pong)
          if (playerCount >= 2) {
            if (playerSlot === 0 && st.owner === 0 && st.px > W * 0.5 + 16 && st.vx > 0) {
              st.owner = 1;
              st.epoch += 1;
              st.forceSend = true;
              st.handoffConfirmLeft = 1;
            } else if (playerSlot === 1 && st.owner === 1 && st.px < W * 0.5 - 16 && st.vx < 0) {
              st.owner = 0;
              st.epoch += 1;
              st.forceSend = true;
              st.handoffConfirmLeft = 1;
            }
          }
        } else {
          // Non-owner half: smooth local velocity glide + gentle error correction + failsafe claim
          st.px += st.vx * dt;
          st.py += st.vy * dt;

          if (st.py - PUCK_R < RINK_T) {
            st.py = RINK_T + PUCK_R;
            st.vy = Math.abs(st.vy) * 0.96;
          } else if (st.py + PUCK_R > RINK_B) {
            st.py = RINK_B - PUCK_R;
            st.vy = -Math.abs(st.vy) * 0.96;
          }

          if (st.remotePuck) {
            const err = Math.hypot(st.remotePuck.x - st.px, st.remotePuck.y - st.py);
            if (err > 110) {
              st.px = st.remotePuck.x;
              st.py = st.remotePuck.y;
            } else {
              const pk = 1 - Math.exp(-26 * dt);
              st.px += (st.remotePuck.x - st.px) * pk;
              st.py += (st.remotePuck.y - st.py) * pk;
            }
          }

          // Failsafe claim if handoff UDP packet was missed or local striker hits puck on our half
          if (!isSpectator && playerCount >= 2) {
            const touchedP0 =
              playerSlot === 0 && stepCollideStriker(st, st.s0x, st.s0y, st.s0vx, st.s0vy);
            const touchedP1 =
              playerSlot === 1 && stepCollideStriker(st, st.s1x, st.s1y, st.s1vx, st.s1vy);
            const deepOnP0 = playerSlot === 0 && st.px < W * 0.5 - 34 && st.vx < 0;
            const deepOnP1 = playerSlot === 1 && st.px > W * 0.5 + 34 && st.vx > 0;

            if (touchedP0 || touchedP1 || deepOnP0 || deepOnP1) {
              st.owner = playerSlot;
              st.epoch += 1;
              st.remotePuck = null;
              st.forceSend = true;
              st.handoffConfirmLeft = 1;
            }
          }
        }

        // Decay local striker velocity cleanly
        const vDecay = Math.pow(0.001, dt);
        if (playerSlot === 0) {
          st.s0vx *= vDecay;
          st.s0vy *= vDecay;
        } else if (playerSlot === 1) {
          st.s1vx *= vDecay;
          st.s1vy *= vDecay;
        }
      }

      // Single-channel adaptive 'state' sync (50Hz UDP or 20Hz RELAY so PeerJS never queues)
      const transportMode = transportFnRef.current?.() || 'LOCAL';
      const sendIntervalMs = transportMode === 'UDP' ? 20 : 50;
      if (!isSpectator && playerCount >= 2 && (st.forceSend || now - st.lastSendAt >= sendIntervalMs)) {
        const justHandedOff = st.handoffConfirmLeft > 0;
        if (justHandedOff) st.handoffConfirmLeft -= 1;
        st.forceSend = false;
        st.lastSendAt = now;
        st.outSeq += 1;

        const includePuck = st.owner === playerSlot || justHandedOff;
        const mySx = playerSlot === 0 ? st.s0x : st.s1x;
        const mySy = playerSlot === 0 ? st.s0y : st.s1y;

        onSendPacket(
          {
            kind: 'AH_TICK',
            slot: playerSlot,
            sx: Math.round(mySx * 10) / 10,
            sy: Math.round(mySy * 10) / 10,
            owner: st.owner,
            epoch: st.epoch,
            seq: st.outSeq,
            ...(includePuck
              ? {
                  px: Math.round(st.px * 10) / 10,
                  py: Math.round(st.py * 10) / 10,
                  vx: Math.round(st.vx),
                  vy: Math.round(st.vy),
                }
              : {}),
          },
          'state'
        );
      }

      // Draw Rink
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
  }, [playerSlot, isSpectator, playerCount]); // eslint-disable-line react-hooks/exhaustive-deps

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
    if (playerSlot === 0) {
      const clampedX = Math.max(RINK_L + STRIKER_R, Math.min(W * 0.5 - STRIKER_R, lx));
      const rawVx = Math.max(-1400, Math.min(1400, (clampedX - st.s0x) / moveDt));
      const rawVy = Math.max(-1400, Math.min(1400, (clampedY - st.s0y) / moveDt));
      st.s0vx = st.s0vx * 0.3 + rawVx * 0.7;
      st.s0vy = st.s0vy * 0.3 + rawVy * 0.7;
      st.s0x = clampedX;
      st.s0y = clampedY;
    } else if (playerSlot === 1) {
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
    resetMatch(0);
    onSendPacket({ kind: 'AH_REMATCH' }, 'control');
  };

  return (
    <div className="w-full flex flex-col items-center gap-2">
      <div className="w-full max-w-[780px] flex items-center justify-between gap-2 px-1">
        <div className="px-3 py-1 rounded-full bg-[#cffafe] border-2 border-[#111111] text-xs font-extrabold text-[#111111]">
          {getName(0)} · {hud.scores[0]}
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-extrabold text-[#333333]">
            First to {WIN_SCORE} goals
          </span>
          {/* TEMPORARY diagnostic pill for verifying UDP/Hz transport */}
          <span
            ref={netBadgeRef}
            className="px-2 py-0.5 rounded-full bg-[#111827] text-[#38bdf8] text-[10px] font-mono font-bold tabular-nums"
          >
            {playerCount >= 2 ? `${getTransportMode?.() || 'LOCAL'} · 0Hz` : 'LOCAL'}
          </span>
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
          : playerSlot === 0
            ? 'You are Cyan (Left half). Move mouse or drag finger to hit the puck!'
            : 'You are Coral (Right half). Move mouse or drag finger to hit the puck!'}
      </div>
    </div>
  );
}
