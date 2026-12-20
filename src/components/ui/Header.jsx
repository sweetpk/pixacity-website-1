/**
 * ============================================================================
 * FILE: src/components/ui/Header.jsx
 * ROLE: Minimal Floating Top Navigation Bar
 * ============================================================================
 */

import React from 'react';
import logoImg from '../../assets/images/logo_transparent.png';
import { APP_CONFIG } from '../../config/siteConfig';
import ActionButton from './ActionButton';

export default function Header({ onLaunch }) {
  return (
    <header className="fixed top-0 inset-x-0 z-30 px-4 sm:px-6 pt-3 sm:pt-3.5 pointer-events-none">
      <div className="pointer-events-auto max-w-6xl mx-auto bg-white/95 backdrop-blur-md cel-card rounded-full pl-2.5 pr-2 sm:pl-3.5 sm:pr-2.5 py-1.5 flex items-center justify-between gap-3">
        <a
          href="#top"
          className="group inline-flex items-center gap-2 min-h-[42px] px-1.5 rounded-full text-[#111111] no-underline"
        >
          <img
            src={logoImg}
            alt=""
            width={40}
            height={40}
            aria-hidden="true"
            className="h-8 w-8 object-contain shrink-0 transition-transform duration-200 group-hover:rotate-[-6deg] group-hover:scale-105 motion-reduce:transform-none"
          />
          <span className="font-['Outfit'] font-black text-lg sm:text-xl tracking-tight">
            Pixacity
          </span>
        </a>

        <nav aria-label="Page sections" className="hidden md:flex items-center gap-1">
          <a
            href="#spaces"
            className="inline-flex items-center min-h-[40px] px-4 rounded-full text-sm font-bold text-[#111111] hover:bg-[#fff3bf] transition-colors no-underline"
          >
            Spaces
          </a>
          <a
            href="#who"
            className="inline-flex items-center min-h-[40px] px-4 rounded-full text-sm font-bold text-[#111111] hover:bg-[#fff3bf] transition-colors no-underline"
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
