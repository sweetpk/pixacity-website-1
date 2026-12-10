import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Crosshair, RotateCcw, Trophy } from 'lucide-react';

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

export function SpaceInvadersGame({ highScores = [], onSubmitScore }) {
  const canvasRef = useRef(null);
  const inputRef = useRef({ left: false, right: false, fire: false });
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
    fireCooldown: 0,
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
    g.fireCooldown = 0;
    g.enemyFireTimer = 0.9;
    g.gameOver = false;
    g.submitted = false;
    setHud({ score: 0, lives: 3, wave: 1, gameOver: false });
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') inputRef.current.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') inputRef.current.right = true;
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        inputRef.current.fire = true;
      }
    };
    const onKeyUp = (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') inputRef.current.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') inputRef.current.right = false;
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        inputRef.current.fire = false;
      }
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

        g.fireCooldown = Math.max(0, g.fireCooldown - dt);
        if (inp.fire && g.fireCooldown <= 0 && g.bullets.length < 3) {
          g.bullets.push({ x: g.px, y: H - 46 });
          g.fireCooldown = 0.28;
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
              submitIfNeeded();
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
    <div className="w-full flex flex-col sm:flex-row items-center sm:items-stretch justify-center gap-3">
      {/* Left: CRT Game Screen + Mobile Touch Controls */}
      <div className="flex flex-col items-center gap-1.5 w-full max-w-[min(520px,calc(50svh*520/380))]">
        <div className="w-full flex items-center justify-between text-xs font-extrabold text-[#111111] px-1">
          <span>Score: {hud.score}</span>
          <span>Wave {hud.wave}</span>
          <span>Lives: {'♥'.repeat(hud.lives) || '0'}</span>
        </div>

        <div className="relative w-full aspect-[520/380] rounded-2xl overflow-hidden border-[3px] border-[#111111] shadow-[4px_4px_0_#111111] bg-[#0c0a16]">
          <canvas
            ref={canvasRef}
            width={W}
            height={H}
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const lx = ((e.clientX - rect.left) / rect.width) * W;
              gameRef.current.px = Math.max(26, Math.min(W - 26, lx));
              inputRef.current.fire = true;
            }}
            onPointerMove={(e) => {
              if (e.buttons > 0 || e.pointerType === 'touch') {
                const rect = e.currentTarget.getBoundingClientRect();
                const lx = ((e.clientX - rect.left) / rect.width) * W;
                gameRef.current.px = Math.max(26, Math.min(W - 26, lx));
              }
            }}
            onPointerUp={() => {
              inputRef.current.fire = false;
            }}
            className="w-full h-full block"
          />

          {hud.gameOver && (
            <div className="absolute inset-0 bg-[#07264d]/80 flex flex-col items-center justify-center gap-2.5 p-4">
              <div className="text-xl font-extrabold text-white">Game Over!</div>
              <div className="text-sm font-bold text-[#ffd500]">Final Score: {hud.score}</div>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  restartGame();
                }}
                className="pix-btn px-5 py-2 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Play Again</span>
              </button>
            </div>
          )}
        </div>

        {/* Touch Buttons (also clickable on desktop) */}
        <div className="w-full flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                inputRef.current.left = true;
              }}
              onPointerUp={() => {
                inputRef.current.left = false;
              }}
              onPointerLeave={() => {
                inputRef.current.left = false;
              }}
              onPointerCancel={() => {
                inputRef.current.left = false;
              }}
              className="pix-btn w-14 h-11 rounded-2xl bg-white text-[#111111] flex items-center justify-center touch-none-strict cursor-pointer"
              aria-label="Move Left"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                inputRef.current.right = true;
              }}
              onPointerUp={() => {
                inputRef.current.right = false;
              }}
              onPointerLeave={() => {
                inputRef.current.right = false;
              }}
              onPointerCancel={() => {
                inputRef.current.right = false;
              }}
              className="pix-btn w-14 h-11 rounded-2xl bg-white text-[#111111] flex items-center justify-center touch-none-strict cursor-pointer"
              aria-label="Move Right"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>

          <span className="hidden sm:inline text-[11px] font-bold text-[#555555]">
            A/D or Arrows · Space to Fire
          </span>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              inputRef.current.fire = true;
            }}
            onPointerUp={() => {
              inputRef.current.fire = false;
            }}
            onPointerLeave={() => {
              inputRef.current.fire = false;
            }}
            onPointerCancel={() => {
              inputRef.current.fire = false;
            }}
            className="pix-btn px-5 h-11 rounded-2xl bg-[#ffd500] text-[#111111] text-xs font-extrabold flex items-center gap-1.5 touch-none-strict cursor-pointer"
          >
            <Crosshair className="w-4 h-4" />
            <span>FIRE</span>
          </button>
        </div>
      </div>

      {/* Right: Session Top-5 Highscores */}
      <div className="w-full sm:w-52 shrink-0 rounded-2xl bg-[#f4f9ff] border-2 border-[#111111] p-2.5 flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0662d1]">
          <Trophy className="w-4 h-4 text-[#eab308]" />
          <span>Session Highscores</span>
        </div>
        {highScores.length === 0 ? (
          <div className="text-xs font-semibold text-[#555555]">
            No scores yet. Set the first record!
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {highScores.map((entry, idx) => (
              <div
                key={`${entry.name}_${entry.at}_${idx}`}
                className={`px-2.5 py-1.5 rounded-xl border border-[#111111] flex items-center justify-between text-xs font-extrabold ${
                  idx === 0 ? 'bg-[#ffd500] text-[#111111]' : 'bg-white text-[#111111]'
                }`}
              >
                <span className="truncate">
                  #{idx + 1} {entry.name}
                </span>
                <span className="font-mono ml-2">{entry.score}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
