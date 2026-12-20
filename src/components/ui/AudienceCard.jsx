/**
 * ============================================================================
 * FILE: src/components/ui/AudienceCard.jsx
 * ROLE: Expressive Color-Blocked Cel Collector Card ("Who it’s for")
 * ============================================================================
 */

import React from 'react';

function AudienceIcon({ id }) {
  if (id === 'friends') {
    return (
      <svg
        width="26"
        height="26"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.3"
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
        width="26"
        height="26"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.3"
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
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="20" height="14" x="2" y="7" rx="2" ry="2" />
      <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
    </svg>
  );
}

const TILT_CLASSES = ['md:-rotate-[1deg]', 'md:rotate-[0.8deg]', 'md:rotate-[1.1deg]'];

export default function AudienceCard({ item, index = 0 }) {
  const isLightAccent = item.accent === '#ffd500';
  const tiltClass = TILT_CLASSES[index % TILT_CLASSES.length];

  return (
    <article
      className={`group bg-white cel-card-lg rounded-[30px] overflow-hidden flex flex-col transition-all duration-200 ease-out hover:rotate-0 hover:-translate-y-1.5 hover:shadow-[9px_10px_0_#111111] motion-reduce:transform-none ${tiltClass}`}
    >
      {/* Vibrant Color-Blocked Top Band with Halftone Texture & Oversized Number */}
      <div
        className={`relative px-6 py-5 border-b-[2.5px] border-[#111111] flex items-center justify-between overflow-hidden ${
          isLightAccent ? 'cel-halftone-dark' : 'cel-halftone-light'
        }`}
        style={{ backgroundColor: item.accent }}
      >
        <div
          className="w-14 h-14 rounded-2xl bg-white border-[2.5px] border-[#111111] shadow-[3px_3px_0_#111111] flex items-center justify-center shrink-0 text-[#111111] transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-3 motion-reduce:transform-none relative z-10"
        >
          <AudienceIcon id={item.id} />
        </div>

        <span
          aria-hidden="true"
          className={`font-['Outfit'] font-black text-6xl leading-none tracking-tighter select-none -mr-1 ${
            isLightAccent ? 'text-[#111111]/18' : 'text-white/28'
          }`}
        >
          {item.number}
        </span>
      </div>

      {/* Crisp White Editorial Body */}
      <div className="p-6 sm:p-7 flex flex-col gap-2.5 flex-1">
        <h3 className="font-['Outfit'] text-2xl font-black tracking-tight text-[#111111]">
          {item.title}
        </h3>
        <p className="text-sm sm:text-base font-medium leading-relaxed text-[#222222]">
          {item.description}
        </p>
      </div>
    </article>
  );
}
