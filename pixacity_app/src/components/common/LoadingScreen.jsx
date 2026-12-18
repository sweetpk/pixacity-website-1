import React from 'react';

export function LoadingScreen({ progress = 0, status = 'Entering Pixacity...' }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center px-6 safe-px safe-pt safe-pb pix-sky-bg">
      <div className="pix-card rounded-3xl px-8 py-7 [@media(max-height:500px)]:py-4 max-w-sm w-full max-h-[92dvh] overflow-y-auto pix-scroll text-center flex flex-col items-center gap-4 [@media(max-height:500px)]:gap-2.5">
        <div className="w-12 h-12 rounded-2xl bg-[#ffd500] border-2 border-[#111111] shadow-[3px_3px_0_#111111] flex items-center justify-center">
          <div className="w-6 h-6 border-[3px] border-[#111111]/25 border-t-[#111111] rounded-full animate-spin" />
        </div>
        <div>
          <h2 className="font-display text-xl font-extrabold tracking-tight text-[#111111]">
            Pixacity Hangout Space
          </h2>
          <p className="mt-1 text-xs font-bold text-[#444444]">{status}</p>
        </div>
        <div className="w-full h-3 rounded-full bg-[#eaf5ff] border-2 border-[#111111] overflow-hidden">
          <div
            className="h-full bg-[#ffd500] transition-all duration-300"
            style={{ width: `${Math.max(8, Math.min(100, progress))}%` }}
          />
        </div>
      </div>
    </div>
  );
}
