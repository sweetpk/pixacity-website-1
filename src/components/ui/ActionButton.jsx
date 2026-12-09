/**
 * ============================================================================
 * FILE: src/components/ui/ActionButton.jsx
 * ROLE: Reusable Cel-Shaded Primary/Secondary CTA Control
 * ============================================================================
 * Renders a direct link when `APP_CONFIG.url` is configured, or a button
 * invoking `onLaunch` while the in-page room-entry dialog is active.
 * ============================================================================
 */

import React from 'react';
import { APP_CONFIG } from '../../config/siteConfig';

export default function ActionButton({
  onLaunch,
  label = APP_CONFIG.ctaLabel,
  mobileLabel,
  variant = 'primary',
  size = 'md',
  className = ''
}) {
  const colorClasses =
    variant === 'secondary'
      ? 'bg-white text-[#111111] hover:bg-[#f5fbff]'
      : 'bg-[#ffd500] text-[#111111] hover:bg-[#ffdf38]';

  const sizeClasses =
    size === 'sm'
      ? 'min-h-[44px] px-4 sm:px-5 py-2 text-xs sm:text-sm'
      : 'min-h-[48px] px-6 sm:px-7 py-3 text-sm sm:text-base';

  const sharedClasses = `cel-btn inline-flex items-center justify-center gap-2 rounded-full font-extrabold tracking-tight cursor-pointer whitespace-nowrap ${colorClasses} ${sizeClasses} ${className}`;

  const content = mobileLabel ? (
    <>
      <span className="sm:hidden">{mobileLabel}</span>
      <span className="hidden sm:inline">{label}</span>
    </>
  ) : (
    label
  );

  if (APP_CONFIG.url) {
    return (
      <a href={APP_CONFIG.url} className={sharedClasses}>
        {content}
      </a>
    );
  }

  return (
    <button type="button" onClick={onLaunch} className={sharedClasses}>
      {content}
    </button>
  );
}
