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
          className="inline-flex items-center min-h-[44px] px-2 rounded-full text-[#111111] no-underline"
        >
          <span className="font-['Outfit'] font-extrabold text-lg sm:text-xl tracking-tight">
            Pixacity
          </span>
        </a>

        <ActionButton
          onLaunch={onLaunch}
          label={APP_CONFIG.ctaLabel}
          mobileLabel={APP_CONFIG.shortCtaLabel}
          size="sm"
        />
      </div>
    </header>
  );
}
