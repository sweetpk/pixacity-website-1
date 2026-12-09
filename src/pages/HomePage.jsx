/**
 * ============================================================================
 * FILE: src/pages/HomePage.jsx
 * ROLE: Minimal One-Page Pixacity Website
 * ============================================================================
 * Preserves the interactive cel-shaded 3D Ghibli-sky hero while introducing
 * Pixacity cleanly in minimal copy and leading straight to the app.
 * ============================================================================
 */

import React, { useCallback, useState } from 'react';
import { CelShadedCanvas } from '../components/canvas';
import {
  ActionButton,
  AudienceCard,
  Header,
  LaunchModal,
  SpaceCard,
  SunRaysOverlay
} from '../components/ui';
import {
  AUDIENCE_CONTENT,
  HERO_CONTENT,
  SPACES_CONTENT,
  STEPS_CONTENT
} from '../config/siteConfig';

export default function HomePage() {
  const [isModalOpen, setIsModalOpen] = useState(false);

  const openModal = useCallback(() => setIsModalOpen(true), []);
  const closeModal = useCallback(() => setIsModalOpen(false), []);

  return (
    <div id="top" className="page-sky-backdrop min-h-svh flex flex-col">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <Header onLaunch={openModal} />

      <main id="main-content" className="flex-1">
        {/* 1. Interactive 3D Sky Hero */}
        <section
          aria-labelledby="hero-heading"
          className="relative min-h-svh [@media(max-height:540px)]:min-h-[480px] sky-gradient flex flex-col justify-between items-center px-4 sm:px-6 pt-24 pb-6 sm:pb-10 [@media(max-height:540px)]:pt-20 [@media(max-height:540px)]:pb-4 overflow-hidden"
        >
          <SunRaysOverlay />
          <CelShadedCanvas />

          {/* Open sky stage keeping the 3D emblem unobstructed */}
          <div className="flex-1 min-h-[160px] sm:min-h-[240px] [@media(max-height:540px)]:min-h-[130px]" aria-hidden="true" />

          {/* Compact High-Contrast Hero Card */}
          <div className="relative z-10 w-full max-w-xl bg-white/95 backdrop-blur-md cel-card rounded-3xl px-5 py-5 sm:px-8 sm:py-6 [@media(max-height:540px)]:px-5 [@media(max-height:540px)]:py-3.5 text-center animate-hero-enter">
            <h1
              id="hero-heading"
              className="font-['Outfit'] text-2xl sm:text-4xl [@media(max-height:540px)]:text-xl font-extrabold tracking-tight text-[#111111]"
            >
              {HERO_CONTENT.headline}
            </h1>

            <p className="mt-2 [@media(max-height:540px)]:mt-1 text-sm sm:text-base [@media(max-height:540px)]:text-xs font-medium leading-relaxed text-[#222222] max-w-md mx-auto">
              {HERO_CONTENT.description}
            </p>

            <div className="mt-4 [@media(max-height:540px)]:mt-3 flex flex-wrap items-center justify-center gap-3">
              <ActionButton onLaunch={openModal} />
              <a
                href="#spaces"
                className="cel-btn min-h-[48px] [@media(max-height:540px)]:min-h-[44px] px-5 sm:px-6 py-2.5 rounded-full bg-white hover:bg-[#f4f9ff] text-[#111111] font-extrabold text-sm sm:text-base inline-flex items-center justify-center no-underline"
              >
                {HERO_CONTENT.secondaryLabel}
              </a>
            </div>
          </div>
        </section>

        {/* 2. Spaces Showcase */}
        <section
          id="spaces"
          aria-labelledby="spaces-heading"
          className="scroll-mt-24 max-w-5xl mx-auto px-4 sm:px-6 pt-14 pb-10 sm:pt-20 sm:pb-14"
        >
          <div className="flex justify-center sm:justify-start mb-8 sm:mb-10">
            <h2
              id="spaces-heading"
              className="inline-block bg-white cel-card rounded-full px-5 py-2 font-['Outfit'] text-xl sm:text-3xl font-extrabold tracking-tight text-[#111111]"
            >
              {SPACES_CONTENT.heading}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
            {SPACES_CONTENT.items.map((space) => (
              <SpaceCard key={space.id} space={space} />
            ))}
          </div>
        </section>

        {/* 3. Who It's For */}
        <section
          id="who"
          aria-labelledby="who-heading"
          className="scroll-mt-24 max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14"
        >
          <div className="flex justify-center sm:justify-start mb-8 sm:mb-10">
            <h2
              id="who-heading"
              className="inline-block bg-white cel-card rounded-full px-5 py-2 font-['Outfit'] text-xl sm:text-3xl font-extrabold tracking-tight text-[#111111]"
            >
              {AUDIENCE_CONTENT.heading}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
            {AUDIENCE_CONTENT.items.map((item) => (
              <AudienceCard key={item.id} item={item} />
            ))}
          </div>
        </section>

        {/* 4. Quick Start & Final CTA Banner */}
        <section
          aria-label="Get started with Pixacity"
          className="max-w-5xl mx-auto px-4 sm:px-6 pt-4 pb-14 sm:pt-6 sm:pb-20"
        >
          <div className="bg-[#ffd500] cel-card rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <ol className="flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-center gap-3 sm:gap-5 text-sm sm:text-base font-extrabold text-[#111111]">
              {STEPS_CONTENT.items.map((step, index) => (
                <li key={step} className="inline-flex items-center gap-2.5">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-white border-2 border-[#111111] text-xs font-extrabold shrink-0">
                    {index + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
              <ActionButton onLaunch={openModal} variant="secondary" />
              <span className="text-xs font-extrabold text-[#111111] text-center sm:text-right">
                {STEPS_CONTENT.caption}
              </span>
            </div>
          </div>
        </section>
      </main>

      <footer className="max-w-5xl w-full mx-auto px-4 sm:px-6 pb-8 pt-2">
        <div className="bg-white/90 cel-card rounded-2xl sm:rounded-full px-5 py-3 sm:py-1.5 flex flex-col sm:flex-row items-center justify-between gap-1 sm:gap-4 text-xs sm:text-sm font-bold text-[#111111] text-center sm:text-left">
          <span>© 2026 Pixacity · www.pixacity.com</span>
          <a
            href="#top"
            className="inline-flex items-center justify-center min-h-[44px] px-2 underline underline-offset-4 hover:opacity-75 text-[#111111]"
          >
            Back to top
          </a>
        </div>
      </footer>

      <LaunchModal isOpen={isModalOpen} onClose={closeModal} />
    </div>
  );
}
