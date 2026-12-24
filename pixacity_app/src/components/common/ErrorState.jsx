import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { SkyStageBackdrop } from '../lobby/SkyStageBackdrop.jsx';

export function ErrorState({ title = 'Session Ended', message, onBack }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-5 safe-px safe-pt safe-pb overflow-hidden">
      <SkyStageBackdrop variant="loading" />

      <div className="relative z-10 pix-card pix-stage-blue rounded-3xl bg-[#fff9ec]/97 p-7 [@media(max-height:500px)]:py-4 max-w-md w-full max-h-[92dvh] overflow-y-auto pix-scroll text-center flex flex-col items-center gap-4 [@media(max-height:500px)]:gap-2.5 pix-enter-up">
        <div className="w-14 h-14 [@media(max-height:500px)]:w-11 [@media(max-height:500px)]:h-11 rounded-2xl bg-[#fee2e2] border-[2.5px] border-[#111111] shadow-[3px_3px_0_#111111] flex items-center justify-center text-[#dc2626]">
          <AlertTriangle className="w-7 h-7 [@media(max-height:500px)]:w-5 [@media(max-height:500px)]:h-5" />
        </div>
        <div>
          <h2 className="font-display text-2xl font-black text-[#111111]">{title}</h2>
          <p className="mt-2 text-sm font-medium text-[#334155] leading-relaxed">{message}</p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="pix-btn mt-2 w-full min-h-[48px] px-5 py-2.5 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          Back to Pixacity Home
        </button>
      </div>
    </div>
  );
}
