import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { SkyStageBackdrop } from '../lobby/SkyStageBackdrop.jsx';

const FUN_TIPS = [
  'Step onto the sunset balcony for the best golden-hour views in the loft!',
  'Walk closer to friends for natural proximity voice — or ask the host to switch to Global.',
  'Walk through the glowing Games Portal for Obstacle Rush and Arena Chowk!',
  'Check out the games corner for Carrom, Snakes & Ladders, and retro arcade cabinets.',
  'Head up to the stage podium on desktop to share your screen with the whole room.',
];

export function LoadingScreen({ progress = 0, status = 'Entering Pixacity...' }) {
  const [tipIndex, setTipIndex] = useState(() =>
    Math.floor(Math.random() * FUN_TIPS.length)
  );
  const clampedPct = Math.max(8, Math.min(100, Math.round(progress)));

  useEffect(() => {
    const tid = window.setInterval(() => {
      setTipIndex((i) => (i + 1) % FUN_TIPS.length);
    }, 3500);
    return () => window.clearInterval(tid);
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center px-4 safe-px safe-pt safe-pb overflow-hidden">
      <SkyStageBackdrop variant="loading" />

      <div className="relative z-10 pix-card pix-stage-yellow rounded-3xl bg-[#fff9ec]/97 px-7 py-6 [@media(max-height:500px)]:py-3.5 max-w-sm w-full max-h-[92dvh] overflow-y-auto pix-scroll text-center flex flex-col items-center gap-3.5 [@media(max-height:500px)]:gap-2 pix-enter-up">
        <div className="w-16 h-16 [@media(max-height:500px)]:w-12 [@media(max-height:500px)]:h-12 rounded-2xl bg-[#ffd500] border-[2.5px] border-[#111111] shadow-[4px_4px_0_#111111] flex items-center justify-center p-2 pix-float-bob">
          <img
            src="./logo_transparent.png"
            alt="Pixacity"
            className="w-full h-full object-contain"
          />
        </div>

        <div>
          <h2 className="font-display text-2xl [@media(max-height:500px)]:text-lg font-black tracking-tight text-[#111111]">
            Entering Pixacity
          </h2>
          <p className="mt-1 text-xs font-bold text-[#475569]">{status}</p>
        </div>

        <div className="w-full flex items-center gap-2.5">
          <div className="flex-1 h-4 rounded-full bg-[#eaf5ff] border-2 border-[#111111] overflow-hidden p-[1px]">
            <div
              className="h-full rounded-full pix-progress-stripe border-r border-[#111111]/25 transition-all duration-300"
              style={{ width: `${clampedPct}%` }}
            />
          </div>
          <span className="shrink-0 min-w-[44px] text-center px-1.5 py-0.5 rounded-full bg-[#111111] text-[#ffd500] text-[11px] font-black tabular-nums">
            {clampedPct}%
          </span>
        </div>

        <div className="w-full rounded-2xl bg-[#eaf5ff] border-2 border-[#111111] px-3.5 py-2 [@media(max-height:500px)]:py-1.5 flex items-start gap-2 text-left">
          <Sparkles className="w-3.5 h-3.5 text-[#ff6b1a] shrink-0 mt-0.5" />
          <p className="text-[11px] font-bold text-[#1e293b] leading-snug">
            {FUN_TIPS[tipIndex]}
          </p>
        </div>
      </div>
    </div>
  );
}
