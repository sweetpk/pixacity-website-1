/**
 * ============================================================================
 * FILE: src/components/ui/SpaceCard.jsx
 * ROLE: Widescreen Alternating Editorial Showcase Card for Spaces
 * ============================================================================
 * Renders a bold 12-column widescreen gameplay stage with live clickable
 * preview thumbnails, dual-color offset cel borders, game variant switchers,
 * and a full-viewport `document.body` portal lightbox (zero added text).
 * ============================================================================
 */

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { trackEvent } from '../../utils/analytics';

function ChevronIcon({ dir = 'left' }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {dir === 'left' ? <path d="m15 18-6-6 6-6" /> : <path d="m9 18 6-6-6-6" />}
    </svg>
  );
}

function ExpandIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 3h6v6" />
      <path d="M9 21H3v-6" />
      <path d="m21 3-7 7" />
      <path d="m3 21 7-7" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export default function SpaceCard({ space, reversed = false }) {
  const hasVariants = Array.isArray(space.variants) && space.variants.length > 0;
  const [activeIndex, setActiveIndex] = useState(0);
  const [shotIndex, setShotIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const activeGroup = hasVariants ? space.variants[activeIndex] : space;
  const gallery =
    Array.isArray(activeGroup.gallery) && activeGroup.gallery.length > 0
      ? activeGroup.gallery
      : [{ image: activeGroup.image, imageAlt: activeGroup.imageAlt }];

  const safeShotIdx = shotIndex % gallery.length;
  const activeMedia = gallery[safeShotIdx];
  const hasMultipleShots = gallery.length > 1;
  const stageClass = space.id === 'games' ? 'cel-stage-blue' : 'cel-stage-yellow';

  const stepShot = (delta, e) => {
    e?.stopPropagation();
    setShotIndex((prev) => (prev + delta + gallery.length) % gallery.length);
  };

  useEffect(() => {
    if (!isLightboxOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsLightboxOpen(false);
      } else if (hasMultipleShots && e.key === 'ArrowRight') {
        setShotIndex((prev) => (prev + 1) % gallery.length);
      } else if (hasMultipleShots && e.key === 'ArrowLeft') {
        setShotIndex((prev) => (prev - 1 + gallery.length) % gallery.length);
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isLightboxOpen, hasMultipleShots, gallery.length]);

  return (
    <>
      <article
        className={`bg-white ${stageClass} rounded-[32px] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch group`}
      >
        {/* Massive 16:9 Gameplay Stage (7 cols) */}
        <div
          className={`lg:col-span-7 relative aspect-video lg:aspect-auto lg:min-h-[380px] bg-[#111111] overflow-hidden cursor-zoom-in border-b-[3px] lg:border-b-0 border-[#111111] ${
            reversed ? 'lg:order-2 lg:border-l-[3px]' : 'lg:order-1 lg:border-r-[3px]'
          }`}
          onClick={() => setIsLightboxOpen(true)}
        >
          <img
            key={activeMedia.image}
            src={activeMedia.image}
            alt={activeMedia.imageAlt}
            width={1920}
            height={1080}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover block animate-media-fade transition-transform duration-500 ease-out group-hover:scale-[1.025] motion-reduce:transform-none"
          />

          {/* Existing badge */}
          <span
            className="absolute top-4 left-4 px-3.5 py-1.5 rounded-full text-[11px] font-extrabold tracking-wider uppercase text-[#111111] border-2 border-[#111111] shadow-[2px_3px_0_#111111] pointer-events-none"
            style={{ backgroundColor: space.badgeColor }}
          >
            {space.number} · {space.badgeLabel}
          </span>

          {/* Icon-only expand button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsLightboxOpen(true);
            }}
            aria-label={activeMedia.imageAlt}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/95 hover:bg-[#ffd500] text-[#111111] border-2 border-[#111111] shadow-[2px_3px_0_#111111] flex items-center justify-center cursor-pointer transition-colors"
          >
            <ExpandIcon />
          </button>

          {/* Icon-only prev/next stage controls */}
          {hasMultipleShots && (
            <>
              <button
                type="button"
                onClick={(e) => stepShot(-1, e)}
                aria-label="Previous screenshot"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/92 hover:bg-[#ffd500] text-[#111111] border-2 border-[#111111] shadow-[2px_3px_0_#111111] flex items-center justify-center cursor-pointer transition-all opacity-95 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100"
              >
                <ChevronIcon dir="left" />
              </button>
              <button
                type="button"
                onClick={(e) => stepShot(1, e)}
                aria-label="Next screenshot"
                className="absolute right-3.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/92 hover:bg-[#ffd500] text-[#111111] border-2 border-[#111111] shadow-[2px_3px_0_#111111] flex items-center justify-center cursor-pointer transition-all opacity-95 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100"
              >
                <ChevronIcon dir="right" />
              </button>
            </>
          )}
        </div>

        {/* Editorial Details + Live Preview Filmstrip (5 cols) */}
        <div
          className={`lg:col-span-5 p-6 sm:p-8 lg:p-9 flex flex-col justify-between gap-6 relative overflow-hidden ${
            reversed ? 'lg:order-1' : 'lg:order-2'
          }`}
        >
          {/* Decorative oversized watermark number */}
          <span
            aria-hidden="true"
            className="hidden sm:block font-['Outfit'] font-black text-[110px] leading-none tracking-tighter text-[#111111]/[0.045] select-none pointer-events-none absolute -top-3 right-3"
          >
            {space.number}
          </span>

          <div className="flex flex-col gap-4 relative z-10">
            <h3 className="font-['Outfit'] text-3xl sm:text-4xl font-black tracking-[-0.03em] text-[#111111]">
              {space.title}
            </h3>

            {hasVariants && (
              <div
                className="flex flex-wrap items-center gap-2.5"
                role="group"
                aria-label={`${space.title} previews`}
              >
                {space.variants.map((variant, idx) => {
                  const isSelected = idx === activeIndex;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        if (idx !== activeIndex) {
                          trackEvent('space_variant_switched', {
                            space: space.id,
                            variant: variant.id
                          });
                        }
                        setActiveIndex(idx);
                        setShotIndex(0);
                      }}
                      className={`min-h-[44px] px-4.5 py-2 rounded-full text-xs sm:text-sm font-extrabold border-2 border-[#111111] cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-[#ffd500] text-[#111111] shadow-[3px_3px_0_#111111] -translate-y-0.5'
                          : 'bg-[#fff9ec] text-[#111111] hover:bg-[#eaf5ff]'
                      }`}
                    >
                      {variant.label}
                    </button>
                  );
                })}
              </div>
            )}

            <p className="text-base sm:text-[17px] font-medium leading-relaxed text-[#222222]">
              {space.description}
            </p>

            <ul className="flex flex-wrap gap-2 pt-1" aria-label={`${space.title} highlights`}>
              {space.tags.map((tag) => (
                <li
                  key={tag}
                  className="px-3.5 py-1.5 rounded-full text-xs font-extrabold bg-[#fff9ec] text-[#111111] border-2 border-[#111111]"
                >
                  {tag}
                </li>
              ))}
            </ul>
          </div>

          {/* Clickable Live Screenshot Filmstrip (purely visual, zero text) */}
          {hasMultipleShots && (
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3 pt-2 relative z-10">
              {gallery.map((shot, idx) => {
                const isCurrent = idx === safeShotIdx;
                return (
                  <button
                    key={shot.image}
                    type="button"
                    aria-label={`Screenshot ${idx + 1}`}
                    aria-pressed={isCurrent}
                    onClick={() => setShotIndex(idx)}
                    className={`aspect-video rounded-xl overflow-hidden border-[2.5px] cursor-pointer transition-all p-0 bg-[#111111] ${
                      isCurrent
                        ? 'border-[#111111] ring-[3px] ring-[#ffd500] shadow-[3px_3px_0_#111111] -translate-y-0.5'
                        : 'border-[#111111]/45 opacity-75 hover:opacity-100 hover:border-[#111111]'
                    }`}
                  >
                    <img
                      src={shot.image}
                      alt=""
                      aria-hidden="true"
                      width={320}
                      height={180}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover block"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </article>

      {/* Full-Screen Gameplay Lightbox rendered in a body portal (icon-only controls) */}
      {isLightboxOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={activeMedia.imageAlt}
            className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-8 bg-[#061c38]/90 backdrop-blur-sm animate-media-fade"
            onClick={() => setIsLightboxOpen(false)}
          >
            <div
              className="relative max-w-6xl w-full cel-card-lg rounded-[24px] overflow-hidden bg-[#111111]"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={activeMedia.image}
                alt={activeMedia.imageAlt}
                className="w-full max-h-[82svh] object-contain block bg-[#111111]"
              />

              <button
                type="button"
                onClick={() => setIsLightboxOpen(false)}
                aria-label="Close"
                className="absolute top-3.5 right-3.5 w-10 h-10 rounded-full bg-white hover:bg-[#ffd500] text-[#111111] border-2 border-[#111111] shadow-[3px_3px_0_#111111] flex items-center justify-center cursor-pointer"
              >
                <CloseIcon />
              </button>

              {hasMultipleShots && (
                <>
                  <button
                    type="button"
                    onClick={(e) => stepShot(-1, e)}
                    aria-label="Previous screenshot"
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white hover:bg-[#ffd500] text-[#111111] border-2 border-[#111111] shadow-[3px_3px_0_#111111] flex items-center justify-center cursor-pointer"
                  >
                    <ChevronIcon dir="left" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => stepShot(1, e)}
                    aria-label="Next screenshot"
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white hover:bg-[#ffd500] text-[#111111] border-2 border-[#111111] shadow-[3px_3px_0_#111111] flex items-center justify-center cursor-pointer"
                  >
                    <ChevronIcon dir="right" />
                  </button>

                  <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#111111]/70 border border-white/25">
                    {gallery.map((shot, idx) => (
                      <button
                        key={shot.image}
                        type="button"
                        aria-label={`Screenshot ${idx + 1}`}
                        aria-pressed={idx === safeShotIdx}
                        onClick={() => setShotIndex(idx)}
                        className={`h-2.5 rounded-full border border-[#111111] transition-all cursor-pointer ${
                          idx === safeShotIdx ? 'w-7 bg-[#ffd500]' : 'w-2.5 bg-white/85 hover:bg-white'
                        }`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
