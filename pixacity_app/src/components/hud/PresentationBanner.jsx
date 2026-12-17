import React from 'react';
import { Monitor, MonitorOff } from 'lucide-react';

export function PresentationBanner({
  presenterName,
  isLocalPresenter,
  isHost,
  onStopSharing,
}) {
  if (!presenterName) return null;

  return (
    <div
      style={{ top: 'calc(max(12px, env(safe-area-inset-top, 0px)) + 48px)' }}
      className="fixed left-1/2 -translate-x-1/2 z-20 pointer-events-auto px-2 sm:px-3 max-w-[calc(100vw-24px)]"
    >
      <div className="pix-hud-pill rounded-full px-3 py-1 sm:px-3.5 sm:py-1.5 flex items-center gap-2 text-[11px] sm:text-xs font-extrabold text-[#111111]">
        <span className="w-2 h-2 rounded-full bg-[#22c55e] animate-pulse shrink-0" />
        <Monitor className="w-3.5 h-3.5 text-[#0662d1] shrink-0" />
        <span className="truncate max-w-[180px] sm:max-w-xs">
          {isLocalPresenter ? 'You are presenting' : `${presenterName} is presenting`}
        </span>

        {(isLocalPresenter || isHost) && (
          <button
            type="button"
            onClick={onStopSharing}
            className="ml-1 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#fee2e2] hover:bg-[#fecaca] border border-[#111111] text-[#b91c1c] text-[11px] font-extrabold cursor-pointer transition"
          >
            <MonitorOff className="w-3 h-3" />
            Stop
          </button>
        )}
      </div>
    </div>
  );
}
