/**
 * ============================================================================
 * FILE: src/components/ui/AudienceCard.jsx
 * ROLE: Minimal Cel-Shaded Card for "Who it’s for" Section
 * ============================================================================
 */

import React from 'react';

function AudienceIcon({ id }) {
  if (id === 'friends') {
    return (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    );
  }

  if (id === 'students') {
    return (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
        <path d="M6 12v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5" />
      </svg>
    );
  }

  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="20" height="14" x="2" y="7" rx="2" ry="2" />
      <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
    </svg>
  );
}

export default function AudienceCard({ item }) {
  return (
    <article className="bg-white cel-card cel-card-hover rounded-[28px] p-6 sm:p-7 pb-8 flex flex-col items-start gap-4 relative overflow-hidden">
      <div className="w-full flex items-center justify-between gap-3">
        <div
          className="w-12 h-12 rounded-2xl border-2 border-[#111111] shadow-[3px_3px_0_#111111] flex items-center justify-center shrink-0"
          style={{ backgroundColor: item.accent, color: item.accentText || '#111111' }}
        >
          <AudienceIcon id={item.id} />
        </div>

        <span
          aria-hidden="true"
          className="font-['Outfit'] font-black text-2xl tracking-tight text-[#111111]/18 select-none"
        >
          {item.number}
        </span>
      </div>

      <div className="flex flex-col gap-1.5">
        <h3 className="font-['Outfit'] text-lg sm:text-xl font-extrabold tracking-tight text-[#111111]">
          {item.title}
        </h3>
        <p className="text-sm sm:text-base font-medium leading-relaxed text-[#222222]">
          {item.description}
        </p>
      </div>

      <span
        aria-hidden="true"
        className="absolute bottom-0 inset-x-0 h-2.5 border-t-2 border-[#111111]"
        style={{ backgroundColor: item.accent }}
      />
    </article>
  );
}
