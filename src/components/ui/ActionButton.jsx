/**
 * ============================================================================
 * FILE: src/components/ui/ActionButton.jsx
 * ROLE: Reusable Cel-Shaded Primary / Secondary / Dark CTA Control
 * ============================================================================
 * Renders a direct link when `APP_CONFIG.url` is configured, or a button
 * invoking `onLaunch` while the in-page room-entry dialog is active.
 * ============================================================================
 */

import React from 'react';
import { APP_CONFIG } from '../../config/siteConfig';
import { trackEvent } from '../../utils/analytics';

function ArrowRightIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none"
    >
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

export default function ActionButton({
  onLaunch,
  label = APP_CONFIG.ctaLabel,
  mobileLabel,
  variant = 'primary',
  size = 'md',
  className = '',
  analyticsLocation = 'unknown'
}) {
  const isDark = variant === 'dark';
  const showArrow = variant === 'primary' || isDark;

  const variantClasses = isDark
    ? 'cel-btn-dark hover:bg-[#1e1e1e]'
    : variant === 'secondary'
      ? 'cel-btn bg-white text-[#111111] hover:bg-[#fff9ec]'
      : 'cel-btn bg-[#ffd500] text-[#111111] hover:bg-[#ffdf38]';

  const sizeClasses =
    size === 'sm'
      ? 'min-h-[44px] px-4 sm:px-5 py-2 text-xs sm:text-sm'
      : 'min-h-[48px] px-6 sm:px-7 py-3 text-sm sm:text-base';

  const sharedClasses = `group inline-flex items-center justify-center gap-2 rounded-full font-extrabold tracking-tight cursor-pointer whitespace-nowrap ${variantClasses} ${sizeClasses} ${className}`;

  const content = (
    <>
      {mobileLabel ? (
        <>
          <span className="sm:hidden">{mobileLabel}</span>
          <span className="hidden sm:inline">{label}</span>
        </>
      ) : (
        <span>{label}</span>
      )}
      {showArrow && <ArrowRightIcon />}
    </>
  );

  if (APP_CONFIG.url) {
    return (
      <a
        href={APP_CONFIG.url}
        className={sharedClasses}
        data-umami-event="cta_open_app_clicked"
        data-umami-event-location={analyticsLocation}
      >
        {content}
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        trackEvent('cta_open_app_clicked', { location: analyticsLocation });
        onLaunch?.();
      }}
      className={sharedClasses}
    >
      {content}
    </button>
  );
}
