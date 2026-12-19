/**
 * ============================================================================
 * FILE: src/pages/HomePage.jsx
 * ROLE: Minimal, Creative Cel-Shaded Studio Landing Page
 * ============================================================================
 * Pairs the interactive 3D Ghibli-sky hero and cumulus cloud horizon with
 * a warm studio-cream drafting canvas, showcasing Pixacity spaces, target
 * audiences, and direct app launch.
 * ============================================================================
 */

import React, { useCallback, useState } from 'react';
import logoImg from '../assets/images/logo_transparent.png';
import { CelShadedCanvas } from '../components/canvas';
import {
  ActionButton,
  AudienceCard,
  CloudHorizon,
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
import { useReveal } from '../hooks';

function DecorativeStar({ className = '' }) {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M16 2 L19.5 12.5 L30 16 L19.5 19.5 L16 30 L12.5 19.5 L2 16 L12.5 12.5 Z"
        fill="#ffffff"
        stroke="#111111"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function HomePage() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [spacesRef, spacesVisible] = useReveal();
  const [whoRef, whoVisible] = useReveal();
  const [ctaRef, ctaVisible] = useReveal();

  const openModal = useCallback(() => setIsModalOpen(true), []);
  const closeModal = useCallback(() => setIsModalOpen(false), []);

  return (
    <div id="top" className="min-h-svh flex flex-col bg-[#fff9ec]">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <Header onLaunch={openModal} />

      <main id="main-content" className="flex-1">
        {/* 1. Interactive 3D Sky Hero + Cloud Horizon */}
        <section
          aria-labelledby="hero-heading"
          className="relative min-h-svh [@media(max-height:540px)]:min-h-[480px] sky-gradient flex flex-col justify-between items-center px-4 sm:px-6 pt-24 pb-7 sm:pb-12 [@media(max-height:540px)]:pt-20 [@media(max-height:540px)]:pb-6 overflow-hidden"
        >
          <SunRaysOverlay />
          <CelShadedCanvas />
          <CloudHorizon />

          {/* Open sky stage keeping the 3D emblem unobstructed */}
          <div
            className="flex-1 min-h-[150px] sm:min-h-[220px] [@media(max-height:540px)]:min-h-[110px]"
            aria-hidden="true"
          />

          {/* Sculpted Floating Hero Dock */}
          <div className="relative z-10 w-full max-w-2xl bg-white/95 backdrop-blur-md cel-card-lg rounded-[30px] px-5 py-5 sm:px-9 sm:py-7 [@media(max-height:540px)]:px-5 [@media(max-height:540px)]:py-3.5 text-center animate-hero-enter">
            <h1
              id="hero-heading"
              className="font-['Outfit'] text-3xl sm:text-5xl [@media(max-height:540px)]:text-2xl font-black tracking-[-0.03em] leading-[1.08] text-[#111111]"
            >
              {HERO_CONTENT.headlineStart}{' '}
              <span className="inline-block bg-[#ffd500] px-2 py-0.5 rounded-xl border-b-[3px] border-[#111111]">
                {HERO_CONTENT.headlineHighlight}
              </span>
            </h1>

            <p className="mt-3 [@media(max-height:540px)]:mt-1.5 text-sm sm:text-base [@media(max-height:540px)]:text-xs font-medium leading-relaxed text-[#222222] max-w-lg mx-auto">
              {HERO_CONTENT.description}
            </p>

            <div className="mt-5 [@media(max-height:540px)]:mt-3 flex flex-wrap items-center justify-center gap-3">
              <ActionButton onLaunch={openModal} analyticsLocation="hero" />
              <a
                href="#spaces"
                className="cel-btn min-h-[48px] [@media(max-height:540px)]:min-h-[44px] px-5 sm:px-6 py-2.5 rounded-full bg-white hover:bg-[#fff9ec] text-[#111111] font-extrabold text-sm sm:text-base inline-flex items-center justify-center no-underline"
              >
                {HERO_CONTENT.secondaryLabel}
              </a>
            </div>

            <p className="mt-3.5 [@media(max-height:540px)]:mt-2 text-[11px] sm:text-xs font-bold tracking-wide text-[#444444]">
              {HERO_CONTENT.pills.join(' · ')}
            </p>
          </div>
        </section>

        {/* 2. Studio-Cream Lower World */}
        <div className="studio-canvas">
          {/* Spaces Showcase */}
          <section
            id="spaces"
            ref={spacesRef}
            aria-labelledby="spaces-heading"
            className={`scroll-mt-24 max-w-5xl mx-auto px-4 sm:px-6 pt-12 pb-10 sm:pt-16 sm:pb-14 reveal-section ${
              spacesVisible ? 'reveal-visible' : ''
            }`}
          >
            <div className="flex flex-col items-center sm:items-start text-center sm:text-left gap-3 mb-8 sm:mb-10">
              <span className="inline-block bg-[#ff6b1a] border-2 border-[#111111] shadow-[2px_2px_0_#111111] px-3.5 py-1 rounded-full text-[11px] font-extrabold tracking-widest uppercase text-white">
                {SPACES_CONTENT.eyebrow}
              </span>
              <h2
                id="spaces-heading"
                className="font-['Outfit'] text-2xl sm:text-4xl font-black tracking-[-0.025em] text-[#111111]"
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

          {/* Who It's For */}
          <section
            id="who"
            ref={whoRef}
            aria-labelledby="who-heading"
            className={`scroll-mt-24 max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14 reveal-section ${
              whoVisible ? 'reveal-visible' : ''
            }`}
          >
            <div className="flex flex-col items-center sm:items-start text-center sm:text-left gap-3 mb-8 sm:mb-10">
              <span className="inline-block bg-[#ffd500] border-2 border-[#111111] shadow-[2px_2px_0_#111111] px-3.5 py-1 rounded-full text-[11px] font-extrabold tracking-widest uppercase text-[#111111]">
                {AUDIENCE_CONTENT.eyebrow}
              </span>
              <h2
                id="who-heading"
                className="font-['Outfit'] text-2xl sm:text-4xl font-black tracking-[-0.025em] text-[#111111]"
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

          {/* Finale Portal Banner */}
          <section
            ref={ctaRef}
            aria-label="Get started with Pixacity"
            className={`max-w-5xl mx-auto px-4 sm:px-6 pt-4 pb-14 sm:pt-6 sm:pb-20 reveal-section ${
              ctaVisible ? 'reveal-visible' : ''
            }`}
          >
            <div className="bg-[#ff6b1a] cel-card-lg rounded-[32px] p-6 sm:p-10 relative overflow-hidden">
              <DecorativeStar className="hidden sm:block absolute top-5 right-6 opacity-90 pointer-events-none" />
              <DecorativeStar className="hidden sm:block absolute bottom-5 right-14 w-5 h-5 opacity-80 pointer-events-none" />

              <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-7">
                <div className="flex flex-col gap-5">
                  <h2 className="font-['Outfit'] text-2xl sm:text-3xl font-black tracking-[-0.025em] text-white">
                    {STEPS_CONTENT.headline}
                  </h2>

                  <ol className="flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-center gap-3.5 sm:gap-6 text-sm sm:text-base font-extrabold text-white">
                    {STEPS_CONTENT.items.map((step, index) => (
                      <li key={step} className="inline-flex items-center gap-2.5">
                        <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#ffd500] text-[#111111] border-2 border-[#111111] shadow-[2px_2px_0_#111111] text-xs font-black shrink-0">
                          {index + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2.5 shrink-0">
                  <ActionButton onLaunch={openModal} variant="dark" analyticsLocation="footer_cta" />
                  <span className="text-xs font-extrabold text-white text-center lg:text-right">
                    {STEPS_CONTENT.caption}
                  </span>
                </div>
              </div>
            </div>
          </section>

          <footer className="max-w-5xl w-full mx-auto px-4 sm:px-6 pb-8 pt-1">
            <div className="bg-white cel-card-lg rounded-[28px] px-6 py-5 sm:px-8 sm:py-6 flex flex-col sm:flex-row items-center justify-between gap-5 text-center sm:text-left">
              <div className="flex flex-col sm:flex-row items-center gap-3.5 sm:gap-4">
                <img
                  src={logoImg}
                  alt="Pixacity emblem"
                  width={1024}
                  height={1024}
                  loading="lazy"
                  decoding="async"
                  className="h-14 sm:h-16 w-auto object-contain shrink-0"
                />
                <div className="flex flex-col gap-0.5">
                  <span className="font-['Outfit'] font-black text-2xl sm:text-3xl tracking-tight text-[#111111]">
                    Pixacity
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-[#444444]">
                    www.pixacity.com · © 2026
                  </span>
                </div>
              </div>

              <a
                href="#top"
                className="cel-btn min-h-[44px] px-5 py-2 rounded-full bg-[#fff9ec] hover:bg-[#ffd500] text-[#111111] font-extrabold text-sm inline-flex items-center justify-center gap-1.5 no-underline shrink-0"
              >
                <span>Back to top</span>
                <span aria-hidden="true">↑</span>
              </a>
            </div>
          </footer>
        </div>
      </main>

      <LaunchModal isOpen={isModalOpen} onClose={closeModal} />
    </div>
  );
}
