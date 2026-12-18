import React, { useEffect, useRef, useState } from 'react';
import { Heart, MoveHorizontal, RotateCcw, Trophy } from 'lucide-react';
import { useBoxFit } from '../../hooks/useBoxFit.js';
import { appSound } from '../../media/AppSoundEngine.js';

const W = 520;
const H = 380;

function createWave(wave) {
  const invaders = [];
  const rows = 4;
  const cols = 8;
  const colors = ['#26d2f5', '#a855f7', '#fbbf24', '#f43f5e'];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      invaders.push({
        x: 68 + c * 52,
        y: 52 + r * 32,
        w: 26,
        h: 18,
        alive: true,
        color: colors[r % colors.length],
        pts: (rows - r) * 10 + (wave - 1) * 5,
      });
    }
  }
  return invaders;
}

function createBunkers() {
  return [105, 260, 415].map((cx) => ({ x: cx - 26, y: H - 88, w: 52, h: 16, hp: 5 }));
}

export function SpaceInvadersGame({ highScores = [], isMobile = false, onSubmitScore }) {
  const canvasRef = useRef(null);
  const fit = useBoxFit(W / H, 560, 420);
  const inputRef = useRef({ left: false, right: false });
  const submitRef = useRef(onSubmitScore);
  submitRef.current = onSubmitScore;

  const gameRef = useRef({
    px: W * 0.5,
    lives: 3,
    score: 0,
    wave: 1,
    invDir: 1,
    invSpeed: 38,
    invaders: createWave(1),
    bunkers: createBunkers(),
    bullets: [],
    enemyBullets: [],
    fireCooldown: 0.12,
    enemyFireTimer: 0.9,
    gameOver: false,
    submitted: false,
  });

  const [hud, setHud] = useState({ score: 0, lives: 3, wave: 1, gameOver: false });

  const submitIfNeeded = () => {
    const g = gameRef.current;
    if (!g.submitted && g.score > 0) {
      g.submitted = true;
      submitRef.current?.(g.score);
    }
  };

  const restartGame = () => {
    const g = gameRef.current;
    g.px = W * 0.5;
    g.lives = 3;
    g.score = 0;
    g.wave = 1;
    g.invDir = 1;
    g.invSpeed = 38;
    g.invaders = createWave(1);
    g.bunkers = createBunkers();
    g.bullets = [];
    g.enemyBullets = [];
    g.fireCooldown = 0.12;
    g.enemyFireTimer = 0.9;
    g.gameOver = false;
    g.submitted = false;
    setHud({ score: 0, lives: 3, wave: 1, gameOver: false });
  };

  const steerToClientX = (canvasEl, clientX) => {
    const rect = canvasEl.getBoundingClientRect();
    if (!rect.width) return;
    const lx = ((clientX - rect.left) / rect.width) * W;
    gameRef.current.px = Math.max(26, Math.min(W - 26, lx));
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') inputRef.current.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') inputRef.current.right = true;
    };
    const onKeyUp = (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') inputRef.current.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') inputRef.current.right = false;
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
      const dt = Math.min(0.04, Math.max(0.001, (now - last) * 0.001));
      last = now;
      const g = gameRef.current;
      const inp = inputRef.current;

      if (!g.gameOver) {
        if (inp.left) g.px -= 260 * dt;
        if (inp.right) g.px += 260 * dt;
        g.px = Math.max(26, Math.min(W - 26, g.px));

        // Smooth automatic firing so phone touch-drag & desktop cursor steer stay effortless
        g.fireCooldown = Math.max(0, g.fireCooldown - dt);
        if (g.fireCooldown <= 0 && g.bullets.length < 3) {
          g.bullets.push({ x: g.px, y: H - 46 });
          g.fireCooldown = 0.26;
          appSound.playArcadeLaser();
        }

        // Player bullets
        for (let i = g.bullets.length - 1; i >= 0; i -= 1) {
          const b = g.bullets[i];
          b.y -= 380 * dt;
          if (b.y < -10) {
            g.bullets.splice(i, 1);
            continue;
          }
          let hit = false;
          for (const inv of g.invaders) {
            if (
              inv.alive &&
              Math.abs(b.x - inv.x) < inv.w * 0.52 &&
              Math.abs(b.y - inv.y) < inv.h * 0.6
            ) {
              inv.alive = false;
              g.score += inv.pts;
              hit = true;
              appSound.playArcadePop();
              setHud((prev) => ({ ...prev, score: g.score }));
              break;
            }
          }
          if (hit) {
            g.bullets.splice(i, 1);
            continue;
          }
          for (const bk of g.bunkers) {
            if (bk.hp > 0 && b.x >= bk.x && b.x <= bk.x + bk.w && b.y >= bk.y && b.y <= bk.y + bk.h) {
              bk.hp -= 1;
              g.bullets.splice(i, 1);
              break;
            }
          }
        }

        // Invader march
        const aliveList = g.invaders.filter((i) => i.alive);
        if (aliveList.length === 0) {
          g.wave += 1;
          g.score += 100;
          g.invSpeed = 38 + (g.wave - 1) * 12;
          g.invaders = createWave(g.wave);
          g.bullets = [];
          g.enemyBullets = [];
          appSound.playLevelUp();
          setHud({ score: g.score, lives: g.lives, wave: g.wave, gameOver: false });
        } else {
          const boost = 1 + (32 - aliveList.length) * 0.038;
          let hitEdge = false;
          for (const inv of aliveList) {
            inv.x += g.invDir * g.invSpeed * boost * dt;
            if ((g.invDir > 0 && inv.x > W - 26) || (g.invDir < 0 && inv.x < 26)) {
              hitEdge = true;
            }
          }
          if (hitEdge) {
            g.invDir *= -1;
            for (const inv of aliveList) {
              inv.y += 16;
              if (inv.y >= H - 64) {
                if (!g.gameOver) appSound.playGameOver();
                g.gameOver = true;
                setHud({ score: g.score, lives: g.lives, wave: g.wave, gameOver: true });
                submitIfNeeded();
              }
            }
          }

          g.enemyFireTimer -= dt;
          if (g.enemyFireTimer <= 0 && !g.gameOver) {
            const shooter = aliveList[Math.floor(Math.random() * aliveList.length)];
            if (shooter) {
              g.enemyBullets.push({ x: shooter.x, y: shooter.y + 10 });
            }
            g.enemyFireTimer = Math.max(0.32, 1.05 - g.wave * 0.1);
          }
        }

        // Enemy bullets
        for (let i = g.enemyBullets.length - 1; i >= 0; i -= 1) {
          const eb = g.enemyBullets[i];
          eb.y += (195 + g.wave * 18) * dt;
          if (eb.y > H + 10) {
            g.enemyBullets.splice(i, 1);
            continue;
          }
          let consumed = false;
          for (const bk of g.bunkers) {
            if (
              bk.hp > 0 &&
              eb.x >= bk.x &&
              eb.x <= bk.x + bk.w &&
              eb.y >= bk.y &&
              eb.y <= bk.y + bk.h
            ) {
              bk.hp -= 1;
              consumed = true;
              break;
            }
          }
          if (consumed) {
            g.enemyBullets.splice(i, 1);
            continue;
          }
          if (Math.abs(eb.x - g.px) < 18 && Math.abs(eb.y - (H - 32)) < 12) {
            g.enemyBullets.splice(i, 1);
            g.lives -= 1;
            if (g.lives <= 0) {
              g.lives = 0;
              g.gameOver = true;
              appSound.playGameOver();
              submitIfNeeded();
            } else {
              appSound.playArcadeHit();
            }
            setHud({ score: g.score, lives: g.lives, wave: g.wave, gameOver: g.gameOver });
          }
        }
      }

      // Draw CRT Space Invaders scene
      ctx.fillStyle = '#0c0a16';
      ctx.fillRect(0, 0, W, H);

      // Bunkers
      for (const bk of g.bunkers) {
        if (bk.hp <= 0) continue;
        ctx.fillStyle = bk.hp >= 4 ? '#26d2f5' : bk.hp >= 2 ? '#38bdf8' : '#0284c7';
        ctx.fillRect(bk.x, bk.y, bk.w, bk.h);
      }

      // Pixel Invaders
      for (const inv of g.invaders) {
        if (!inv.alive) continue;
        ctx.fillStyle = inv.color;
        ctx.fillRect(inv.x - 11, inv.y - 6, 22, 11);
        ctx.fillRect(inv.x - 14, inv.y - 2, 28, 6);
        ctx.fillRect(inv.x - 8, inv.y - 10, 4, 4);
        ctx.fillRect(inv.x + 4, inv.y - 10, 4, 4);
        ctx.fillStyle = '#0c0a16';
        ctx.fillRect(inv.x - 6, inv.y - 3, 4, 4);
        ctx.fillRect(inv.x + 2, inv.y - 3, 4, 4);
      }

      // Bullets
      ctx.fillStyle = '#fbbf24';
      for (const b of g.bullets) {
        ctx.fillRect(b.x - 2, b.y - 8, 4, 12);
      }
      ctx.fillStyle = '#fb7185';
      for (const eb of g.enemyBullets) {
        ctx.fillRect(eb.x - 2, eb.y - 6, 4, 10);
      }

      // Player Starfighter
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(g.px - 18, H - 34, 36, 10);
      ctx.fillRect(g.px - 5, H - 43, 10, 10);

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
          <span className="rounded-full bg-[#27204a] px-2 py-0.5 text-[10px] text-[#38bdf8] whitespace-nowrap">
            Wave {hud.wave}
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
                e.stopPropagation();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                steerToClientX(e.currentTarget, e.clientX);
              }}
              onPointerMove={(e) => {
                if (e.pointerType === 'mouse' || e.pointerType === 'touch' || e.buttons > 0) {
                  steerToClientX(e.currentTarget, e.clientX);
                }
              }}
              className="w-full h-full block cursor-crosshair"
            />

            {hud.gameOver && (
              <div className="absolute inset-0 bg-[#07264d]/82 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 p-3">
                <div className="text-base sm:text-xl font-extrabold text-white">Game Over!</div>
                <div className="text-xs sm:text-sm font-bold text-[#ffd500]">
                  Final Score: {hud.score}
                </div>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                  }}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    restartGame();
                  }}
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
              steerToClientX(e.currentTarget, e.clientX);
            }}
            onPointerMove={(e) => {
              if (e.buttons > 0 || e.pointerType === 'touch') {
                e.stopPropagation();
                steerToClientX(e.currentTarget, e.clientX);
              }
            }}
            className="shrink-0 h-8 rounded-xl bg-[#16122b] border-2 border-[#111111] px-2 flex items-center justify-center gap-1.5 text-[10px] font-extrabold text-[#38bdf8] select-none touch-none-strict"
          >
            <MoveHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Slide to Steer</span>
          </div>
        ) : (
          <div className="shrink-0 text-[11px] font-bold text-[#555555] text-center">
            Move cursor, A/D, or Arrow keys to steer · Auto-fire active
          </div>
        )}
      </div>

      {/* Right: Session Top-5 Highscores */}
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
