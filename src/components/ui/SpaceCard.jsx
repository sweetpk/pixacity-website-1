/**
 * ============================================================================
 * FILE: src/components/ui/SpaceCard.jsx
 * ROLE: Cel-Shaded Showcase Card for Hangout Space & Games Space
 * ============================================================================
 */

import React, { useState } from 'react';
import { trackEvent } from '../../utils/analytics';

export default function SpaceCard({ space }) {
  const hasVariants = Array.isArray(space.variants) && space.variants.length > 0;
  const [activeIndex, setActiveIndex] = useState(0);

  const activeMedia = hasVariants ? space.variants[activeIndex] : space;

  return (
    <article className="bg-white cel-card-lg cel-card-hover rounded-[28px] overflow-hidden flex flex-col group">
      <div className="aspect-video w-full bg-[#d4edff] border-b-[2.5px] border-[#111111] relative overflow-hidden">
        <img
          src={activeMedia.image}
          alt={activeMedia.imageAlt}
          width={1280}
          height={720}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover block transition-transform duration-500 ease-out group-hover:scale-[1.03] motion-reduce:transform-none"
        />

        <span
          className="absolute top-3.5 left-3.5 px-3 py-1 rounded-full text-[11px] font-extrabold tracking-wider uppercase text-[#111111] border-2 border-[#111111] shadow-[2px_2px_0_#111111]"
          style={{ backgroundColor: space.badgeColor }}
        >
          {space.number} · {space.badgeLabel}
        </span>
      </div>

      <div className="p-5 sm:p-6 flex flex-col flex-1 gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-['Outfit'] text-xl sm:text-2xl font-extrabold tracking-tight text-[#111111]">
            {space.title}
          </h3>

          {hasVariants && (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`${space.title} previews`}>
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
                    }}
                    className={`min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-extrabold border-2 border-[#111111] cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#ffd500] text-[#111111] shadow-[2px_2px_0_#111111]'
                        : 'bg-[#fff9ec] text-[#111111] hover:bg-[#eaf5ff]'
                    }`}
                  >
                    {variant.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <p className="text-sm sm:text-base font-medium leading-relaxed text-[#222222]">
          {space.description}
        </p>

        <ul className="mt-auto pt-1 flex flex-wrap gap-2" aria-label={`${space.title} highlights`}>
          {space.tags.map((tag) => (
            <li
              key={tag}
              className="px-3 py-1 rounded-full text-xs font-bold bg-[#fff9ec] text-[#111111] border-[1.5px] border-[#111111]"
            >
              {tag}
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}
