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
        width="24"
        height="24"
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
        width="24"
        height="24"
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
      width="24"
      height="24"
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
    <article className="group bg-white cel-card cel-card-hover rounded-[28px] p-6 sm:p-7 pb-9 flex flex-col items-start gap-4 relative overflow-hidden">
      {/* Subtle geometric accent corner circle (purely visual) */}
      <span
        aria-hidden="true"
        className="absolute -top-8 -right-8 w-24 h-24 rounded-full opacity-20 pointer-events-none transition-transform duration-300 group-hover:scale-125 motion-reduce:transform-none"
        style={{ backgroundColor: item.accent }}
      />

      <div className="w-full flex items-center justify-between gap-3 relative z-10">
        <div
          className="w-13 h-13 rounded-2xl border-2 border-[#111111] shadow-[3px_3px_0_#111111] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:-rotate-3 group-hover:scale-105 motion-reduce:transform-none"
          style={{ backgroundColor: item.accent, color: item.accentText || '#111111' }}
        >
          <AudienceIcon id={item.id} />
        </div>

        <span
          aria-hidden="true"
          className="font-['Outfit'] font-black text-3xl tracking-tight text-[#111111]/15 select-none"
        >
          {item.number}
        </span>
      </div>

      <div className="flex flex-col gap-2 relative z-10">
        <h3 className="font-['Outfit'] text-xl sm:text-[22px] font-extrabold tracking-tight text-[#111111]">
          {item.title}
        </h3>
        <p className="text-sm sm:text-base font-medium leading-relaxed text-[#222222]">
          {item.description}
        </p>
      </div>

      <span
        aria-hidden="true"
        className="absolute bottom-0 inset-x-0 h-3 border-t-2 border-[#111111]"
        style={{ backgroundColor: item.accent }}
      />
    </article>
  );
}
