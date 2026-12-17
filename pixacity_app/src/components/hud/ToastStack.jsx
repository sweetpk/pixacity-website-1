import React from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

export function ToastStack({ toasts, isArenaActive = false }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      style={{
        top: isArenaActive
          ? 'calc(max(10px, env(safe-area-inset-top, 0px)) + 74px)'
          : 'calc(max(10px, env(safe-area-inset-top, 0px)) + 48px)',
      }}
      className="fixed left-1/2 -translate-x-1/2 z-[60] flex flex-col items-center gap-2 pointer-events-none w-full max-w-sm px-3 sm:px-4"
    >
      {toasts.map((t) => {
        const Icon =
          t.kind === 'warning'
            ? AlertCircle
            : t.kind === 'success'
              ? CheckCircle2
              : Info;
        const accentClass =
          t.kind === 'warning'
            ? 'bg-[#fef3c7] text-[#92400e]'
            : t.kind === 'success'
              ? 'bg-[#dcfce7] text-[#166534]'
              : 'bg-white text-[#111111]';

        return (
          <div
            key={t.id}
            className={`rounded-full px-4 py-2 text-xs font-extrabold flex items-center gap-2 border-2 border-[#111111] shadow-[3px_3px_0_#111111] ${accentClass}`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{t.message}</span>
          </div>
        );
      })}
    </div>
  );
}
