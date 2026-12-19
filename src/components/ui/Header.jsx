/**
 * ============================================================================
 * FILE: src/components/ui/Header.jsx
 * ROLE: Minimal Floating Top Navigation Bar
 * ============================================================================
 */

import React from 'react';
import { APP_CONFIG } from '../../config/siteConfig';
import ActionButton from './ActionButton';

export default function Header({ onLaunch }) {
  return (
    <header className="fixed top-0 inset-x-0 z-30 px-4 sm:px-6 pt-3 sm:pt-4 pointer-events-none">
      <div className="pointer-events-auto max-w-5xl mx-auto bg-white/95 backdrop-blur-md cel-card rounded-full px-3.5 sm:px-5 py-1.5 flex items-center justify-between gap-3">
        <a
          href="#top"
          className="inline-flex items-center gap-2.5 min-h-[44px] px-2 rounded-full text-[#111111] no-underline"
        >
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full bg-[#ff6b1a] border-[1.5px] border-[#111111] shrink-0"
          />
          <span className="font-['Outfit'] font-black text-lg sm:text-xl tracking-tight">
            Pixacity
          </span>
        </a>

        <nav aria-label="Page sections" className="hidden md:flex items-center gap-1">
          <a
            href="#spaces"
            className="inline-flex items-center min-h-[44px] px-4 rounded-full text-sm font-bold text-[#111111] hover:bg-[#fff9ec] transition-colors no-underline"
          >
            Spaces
          </a>
          <a
            href="#who"
            className="inline-flex items-center min-h-[44px] px-4 rounded-full text-sm font-bold text-[#111111] hover:bg-[#fff9ec] transition-colors no-underline"
          >
            Who it’s for
          </a>
        </nav>

        <ActionButton
          onLaunch={onLaunch}
          label={APP_CONFIG.ctaLabel}
          mobileLabel={APP_CONFIG.shortCtaLabel}
          size="sm"
          analyticsLocation="header"
        />
      </div>
    </header>
  );
}
