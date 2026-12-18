import React, { useEffect, useRef, useState } from 'react';
import { Heart, MoveHorizontal, RotateCcw, Trophy } from 'lucide-react';
import { useBoxFit } from '../../hooks/useBoxFit.js';
import { appSound } from '../../media/AppSoundEngine.js';

const W = 520;
const H = 380;
const PAD_W = 92;
const PAD_H = 12;
const BALL_R = 7;

function createBricks(level) {
  const bricks = [];
  const colors = ['#f43f5e', '#fbbf24', '#a855f7', '#26d2f5', '#22c55e'];
  const rows = 5;
  const cols = 9;
  const bw = 48;
  const bh = 16;
  const gap = 5;
  const startX = (W - (cols * bw + (cols - 1) * gap)) * 0.5;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      bricks.push({
        x: startX + c * (bw + gap),
        y: 44 + r * (bh + gap),
        w: bw,
        h: bh,
        alive: true,
        color: colors[r % colors.length],
        pts: (rows - r) * 10 + (level - 1) * 5,
      });
    }
  }
  return bricks;
}

export function BrickBreakerGame({ highScores = [], isMobile = false, onSubmitScore }) {
  const canvasRef = useRef(null);
  const fit = useBoxFit(W / H, 560, 420);
  const keysRef = useRef({ left: false, right: false });
  const submitRef = useRef(onSubmitScore);
  submitRef.current = onSubmitScore;

  const gameRef = useRef({
    padX: W * 0.5,
    bx: W * 0.5,
    by: H - 52,
    vx: 210,
    vy: -250,
    launched: false,
    score: 0,
    lives: 3,
    level: 1,
    bricks: createBricks(1),
    gameOver: false,
    submitted: false,
  });

  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1, gameOver: false, launched: false });

  const submitIfNeeded = () => {
    const g = gameRef.current;
    if (!g.submitted && g.score > 0) {
      g.submitted = true;
      submitRef.current?.(g.score);
    }
  };

  const launchBall = () => {
    const g = gameRef.current;
    if (g.gameOver || g.launched) return;
    g.launched = true;
    const speed = 290 + (g.level - 1) * 26;
    g.vx = (Math.random() > 0.5 ? 1 : -1) * speed * 0.58;
    g.vy = -speed * 0.82;
    setHud((prev) => ({ ...prev, launched: true }));
  };

  const restartGame = () => {
    const g = gameRef.current;
    g.padX = W * 0.5;
    g.bx = W * 0.5;
    g.by = H - 52;
    g.launched = false;
    g.score = 0;
    g.lives = 3;
    g.level = 1;
    g.bricks = createBricks(1);
    g.gameOver = false;
    g.submitted = false;
    setHud({ score: 0, lives: 3, level: 1, gameOver: false, launched: false });
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keysRef.current.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keysRef.current.right = true;
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        launchBall();
      }
    };
    const onKeyUp = (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keysRef.current.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keysRef.current.right = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      submitIfNeeded();
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    let rafId = 0;
    let last = performance.now();

    const tick = (now) => {
      const dt = Math.min(0.035, Math.max(0.001, (now - last) * 0.001));
      last = now;
      const g = gameRef.current;

      if (!g.gameOver) {
        if (keysRef.current.left) g.padX -= 380 * dt;
        if (keysRef.current.right) g.padX += 380 * dt;
        g.padX = Math.max(PAD_W * 0.5 + 8, Math.min(W - PAD_W * 0.5 - 8, g.padX));

        if (!g.launched) {
          g.bx = g.padX;
          g.by = H - 44;
        } else {
          g.bx += g.vx * dt;
          g.by += g.vy * dt;

          if (g.bx - BALL_R < 8) {
            g.bx = 8 + BALL_R;
            g.vx = Math.abs(g.vx);
            appSound.playWallTick();
          } else if (g.bx + BALL_R > W - 8) {
            g.bx = W - 8 - BALL_R;
            g.vx = -Math.abs(g.vx);
            appSound.playWallTick();
          }
          if (g.by - BALL_R < 8) {
            g.by = 8 + BALL_R;
            g.vy = Math.abs(g.vy);
            appSound.playWallTick();
          }

          // Paddle collision
          const padTop = H - 36;
          if (
            g.vy > 0 &&
            g.by + BALL_R >= padTop &&
            g.by - BALL_R <= padTop + PAD_H &&
            g.bx >= g.padX - PAD_W * 0.5 - BALL_R &&
            g.bx <= g.padX + PAD_W * 0.5 + BALL_R
          ) {
            const hitNorm = (g.bx - g.padX) / (PAD_W * 0.5);
            const speed = Math.min(460, Math.hypot(g.vx, g.vy) * 1.015);
            const angle = Math.max(-1.18, Math.min(1.18, hitNorm * 1.1));
            g.vx = Math.sin(angle) * speed;
            g.vy = -Math.cos(angle) * speed;
            g.by = padTop - BALL_R;
            g.brickCombo = 0;
            appSound.playPaddleBounce();
          }

          // Brick collisions
          let anyAlive = false;
          for (const br of g.bricks) {
            if (!br.alive) continue;
            if (
              g.bx + BALL_R >= br.x &&
              g.bx - BALL_R <= br.x + br.w &&
              g.by + BALL_R >= br.y &&
              g.by - BALL_R <= br.y + br.h
            ) {
              br.alive = false;
              g.score += br.pts;
              g.brickCombo = (g.brickCombo || 0) + 1;
              appSound.playBrickBreak(g.brickCombo);
              const overlapX = Math.min(g.bx + BALL_R - br.x, br.x + br.w - (g.bx - BALL_R));
              const overlapY = Math.min(g.by + BALL_R - br.y, br.y + br.h - (g.by - BALL_R));
              if (overlapX < overlapY) g.vx = -g.vx;
              else g.vy = -g.vy;
              setHud((prev) => ({ ...prev, score: g.score }));
              break;
            }
          }
          for (const br of g.bricks) {
            if (br.alive) {
              anyAlive = true;
              break;
            }
          }
          if (!anyAlive) {
            g.level += 1;
            g.score += 100;
            g.bricks = createBricks(g.level);
            g.launched = false;
            g.brickCombo = 0;
            appSound.playLevelUp();
            setHud({
              score: g.score,
              lives: g.lives,
              level: g.level,
              gameOver: false,
              launched: false,
            });
          }

          // Missed ball
          if (g.by - BALL_R > H + 10) {
            g.lives -= 1;
            g.launched = false;
            g.brickCombo = 0;
            if (g.lives <= 0) {
              g.lives = 0;
              g.gameOver = true;
              appSound.playGameOver();
              submitIfNeeded();
            } else {
              appSound.playArcadeHit();
            }
            setHud({
              score: g.score,
              lives: g.lives,
              level: g.level,
              gameOver: g.gameOver,
              launched: false,
            });
          }
        }
      }

      // Draw CRT Brick Breaker scene
      ctx.fillStyle = '#0c0a16';
      ctx.fillRect(0, 0, W, H);

      // Neon side borders
      ctx.fillStyle = '#26d2f5';
      ctx.fillRect(0, 0, 6, H);
      ctx.fillRect(W - 6, 0, 6, H);
      ctx.fillRect(0, 0, W, 6);

      for (const br of g.bricks) {
        if (!br.alive) continue;
        ctx.fillStyle = br.color;
        ctx.fillRect(br.x, br.y, br.w, br.h);
      }

      // Paddle
      ctx.fillStyle = '#26d2f5';
      ctx.fillRect(g.padX - PAD_W * 0.5, H - 36, PAD_W, PAD_H);

      // Ball
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(g.bx, g.by, BALL_R, 0, Math.PI * 2);
      ctx.fill();

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const movePaddleFromElement = (el, clientX) => {
    const rect = el?.getBoundingClientRect();
    if (!rect || !rect.width) return;
    const lx = ((clientX - rect.left) / rect.width) * W;
    gameRef.current.padX = Math.max(PAD_W * 0.5 + 8, Math.min(W - PAD_W * 0.5 - 8, lx));
  };

  return (
    <div
      className={`w-full h-full min-h-0 flex items-center justify-center overflow-hidden ${
        isMobile ? 'flex-row gap-2' : 'flex-col sm:flex-row sm:items-stretch gap-4'
      }`}
    >
      {/* Left: Exact Pixel-Fitted CRT Cabinet + Mobile Thumb-Steer Track */}
      <div className="flex-1 min-w-0 h-full min-h-0 flex flex-col items-center justify-center gap-1">
        {/* Top CRT HUD Strip */}
        <div
          style={{
            width: isMobile ? Math.max(210, fit.size.width) : fit.size.width,
            maxWidth: '100%',
          }}
          className="shrink-0 h-7 rounded-xl border-2 border-[#111111] bg-[#16122b] px-2.5 flex items-center justify-between gap-2 text-[11px] font-extrabold text-white"
        >
          <div className="flex items-center gap-1.5">
            {!isMobile && (
              <span className="text-[#94a3b8] uppercase text-[9px] tracking-wider">Score</span>
            )}
            <span className="font-mono text-[#ffd500] text-xs">{hud.score}</span>
          </div>
          <span className="rounded-full bg-[#27204a] px-2 py-0.5 text-[10px] text-[#26d2f5] whitespace-nowrap">
            Level {hud.level}
          </span>
          <div className="flex items-center gap-0.5 text-[#f43f5e] shrink-0">
            {Array.from({ length: 3 }).map((_, i) => (
              <Heart
                key={i}
                className={`w-3.5 h-3.5 ${
                  i < hud.lives ? 'fill-[#f43f5e] text-[#f43f5e]' : 'text-[#334155]'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Flex-measured CRT Canvas Slot */}
        <div
          ref={fit.containerRef}
          className="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden"
        >
          <div
            style={{ width: fit.size.width, height: fit.size.height }}
            className="relative shrink-0 rounded-xl overflow-hidden border-[3px] border-[#111111] shadow-[4px_4px_0_#111111] bg-[#0c0a16]"
          >
            <canvas
              ref={canvasRef}
              width={W}
              height={H}
              style={{ touchAction: 'none' }}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                movePaddleFromElement(e.currentTarget, e.clientX);
                launchBall();
              }}
              onPointerMove={(e) => {
                if (e.pointerType === 'mouse' || e.buttons > 0 || e.pointerType === 'touch') {
                  movePaddleFromElement(e.currentTarget, e.clientX);
                }
              }}
              className="w-full h-full block cursor-ew-resize"
            />

            {!hud.launched && !hud.gameOver && (
              <div className="pointer-events-none absolute bottom-8 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-full bg-black/75 text-[#ffd500] text-[10px] sm:text-[11px] font-extrabold border border-[#ffd500]/50 whitespace-nowrap">
                {isMobile ? 'Tap board or track to launch' : 'Click or press Space to launch'}
              </div>
            )}

            {hud.gameOver && (
              <div className="absolute inset-0 bg-[#07264d]/82 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 p-3">
                <div className="text-base sm:text-xl font-extrabold text-white">Game Over!</div>
                <div className="text-xs sm:text-sm font-bold text-[#ffd500]">
                  Final Score: {hud.score}
                </div>
                <button
                  type="button"
                  onClick={() => restartGame()}
                  className="pix-btn px-4 py-1.5 sm:py-2 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Play Again</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {isMobile ? (
          <div
            style={{
              width: Math.max(210, fit.size.width),
              maxWidth: '100%',
              touchAction: 'none',
            }}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              movePaddleFromElement(e.currentTarget, e.clientX);
              launchBall();
            }}
            onPointerMove={(e) => {
              if (e.buttons > 0 || e.pointerType === 'touch') {
                e.stopPropagation();
                movePaddleFromElement(e.currentTarget, e.clientX);
              }
            }}
            className="shrink-0 h-8 rounded-xl bg-[#16122b] border-2 border-[#111111] px-2 flex items-center justify-center gap-1.5 text-[10px] font-extrabold text-[#26d2f5] select-none touch-none-strict"
          >
            <MoveHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {hud.launched ? 'Slide to Move' : 'Tap Launch · Slide'}
            </span>
          </div>
        ) : (
          <div className="shrink-0 text-[11px] font-bold text-[#555555] text-center">
            Move mouse or A/D / Arrows to steer paddle · Space to launch
          </div>
        )}
      </div>

      {/* Session Top-5 Highscores */}
      <div
        className={`rounded-2xl bg-[#f4f9ff] border-2 border-[#111111] p-2.5 flex flex-col gap-1.5 min-w-0 min-h-0 overflow-y-auto pix-scroll ${
          isMobile ? 'w-[34%] min-w-[140px] max-w-[205px] h-full' : 'w-full sm:w-56 shrink-0 max-h-full'
        }`}
      >
        <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-extrabold uppercase tracking-wider text-[#0662d1]">
          <Trophy className="w-4 h-4 text-[#eab308] shrink-0" />
          <span className="truncate">Top Scores</span>
        </div>
        {highScores.length === 0 ? (
          <div className="text-[11px] font-semibold text-[#555555]">
            No scores yet. Set the first record!
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {highScores.map((entry, idx) => (
              <div
                key={`${entry.name}_${entry.at}_${idx}`}
                className={`px-2 py-1.5 rounded-xl border border-[#111111] flex items-center justify-between text-[11px] sm:text-xs font-extrabold ${
                  idx === 0 ? 'bg-[#ffd500] text-[#111111]' : 'bg-white text-[#111111]'
                }`}
              >
                <span className="truncate">
                  #{idx + 1} {entry.name}
                </span>
                <span className="font-mono ml-2 shrink-0">{entry.score}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
