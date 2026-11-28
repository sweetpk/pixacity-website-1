/**
 * ============================================================================
 * FILE: src/components/ui/StatusBadge.jsx
 * ROLE: Cel-Shaded Status Pill Badge Component
 * ============================================================================
 * Reusable cel-shaded pill badge with bold ink border and hard drop shadow.
 * Defaults to `SITE_CONTENT.statusText` ("RETURNING SOON") from sceneConfig.
 * ============================================================================
 */

import React from 'react';
import { SITE_CONTENT } from '../../config/sceneConfig';

export default function StatusBadge({ text = SITE_CONTENT.statusText }) {
  return (
    <div className="relative z-10 pointer-events-none flex flex-col items-center animate-pill-enter">
      <div className="px-6 py-2.5 sm:px-8 sm:py-3 [@media(max-height:480px)]:px-5 [@media(max-height:480px)]:py-2 rounded-full bg-[#ffd500] border-[2.5px] border-[#111111] shadow-[4px_4px_0px_#111111]">
        <h1 className="text-[11px] sm:text-sm [@media(max-height:480px)]:text-[10px] font-extrabold tracking-[0.34em] sm:tracking-[0.38em] text-[#111111] uppercase pl-[0.34em] sm:pl-[0.38em] whitespace-nowrap">
          {text}
        </h1>
      </div>
    </div>
  );
}
