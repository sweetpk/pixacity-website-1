/**
 * ============================================================================
 * FILE: src/pages/HomePage.jsx
 * ROLE: Cel-Shaded Game-Studio Landing Page
 * ============================================================================
 * Frameless open-sky 3D hero, widescreen alternating Spaces showcases with
 * real 1080p gameplay filmstrips, color-blocked Audience collector cards,
 * concentric-portal CTA banner, and grounded studio footer.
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

function DecorativeStar({ className = '', fill = '#ffffff' }) {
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
        fill={fill}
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
        {/* 1. Frameless Open-Sky Interactive 3D Hero */}
        <section
          aria-labelledby="hero-heading"
          className="relative min-h-svh [@media(max-height:540px)]:min-h-[390px] sky-gradient flex flex-col justify-end items-center px-4 sm:px-6 pt-20 pb-8 sm:pb-12 [@media(max-height:540px)]:pt-14 [@media(max-height:540px)]:pb-3 overflow-hidden"
        >
          {/* Subtle sky halftone atmospheric overlay */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 cel-halftone-sky opacity-60 z-0"
          />
          <SunRaysOverlay />
          <div className="absolute inset-0 z-[2]">
            <CelShadedCanvas />
          </div>
          <CloudHorizon />

          {/* Frameless Floating Display Typography Dock anchored over the cloud crest */}
          <div
            id="hero-content"
            className="relative z-10 w-full max-w-4xl flex flex-col items-center text-center gap-3.5 sm:gap-4 [@media(max-height:540px)]:gap-2 animate-hero-enter"
          >
            <h1
              id="hero-heading"
              className="font-['Outfit'] text-[38px] sm:text-[62px] lg:text-[72px] [@media(max-height:540px)]:text-[30px] font-black tracking-[-0.035em] leading-[1.05] flex flex-wrap items-center justify-center gap-x-3.5 gap-y-2"
            >
              <span className="hero-display-ink">{HERO_CONTENT.headlineStart}</span>
              <span className="inline-block bg-[#ffd500] text-[#111111] px-4 py-1 sm:px-5 sm:py-1.5 rounded-2xl border-[3px] border-[#111111] shadow-[5px_6px_0_#111111] -rotate-[1.5deg]">
                {HERO_CONTENT.headlineHighlight}
              </span>
            </h1>

            <p className="mt-1 [@media(max-height:540px)]:mt-0.5 text-sm sm:text-base [@media(max-height:540px)]:text-xs font-bold leading-relaxed text-[#111111] bg-[#fff9ec]/92 backdrop-blur-sm border-[2.5px] border-[#111111] shadow-[3px_3px_0_#111111] rounded-2xl sm:rounded-full px-4 py-2 sm:px-6 sm:py-2 max-w-3xl">
              {HERO_CONTENT.description}
            </p>

            <div className="mt-1 [@media(max-height:540px)]:mt-0.5 flex flex-wrap items-center justify-center gap-3.5">
              <ActionButton onLaunch={openModal} analyticsLocation="hero" />
              <a
                href="#spaces"
                className="cel-btn min-h-[48px] [@media(max-height:540px)]:min-h-[40px] px-6 py-2.5 [@media(max-height:540px)]:py-1.5 rounded-full bg-white hover:bg-[#fff9ec] text-[#111111] font-extrabold text-sm sm:text-base inline-flex items-center justify-center no-underline"
              >
                {HERO_CONTENT.secondaryLabel}
              </a>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 [@media(max-height:540px)]:pt-0">
              {HERO_CONTENT.pills.map((pill) => (
                <span
                  key={pill}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/95 border-2 border-[#111111] shadow-[2px_2px_0_#111111] text-[11px] font-extrabold tracking-wide text-[#111111]"
                >
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full bg-[#ff6b1a] inline-block"
                  />
                  <span>{pill}</span>
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* 2. Studio-Cream Lower World */}
        <div className="studio-canvas relative overflow-x-clip">
          {/* Widescreen Alternating Spaces Showcase */}
          <section
            id="spaces"
            ref={spacesRef}
            aria-labelledby="spaces-heading"
            className={`scroll-mt-24 max-w-6xl mx-auto px-4 sm:px-6 pt-14 pb-12 sm:pt-20 sm:pb-16 relative reveal-section ${
              spacesVisible ? 'reveal-visible' : ''
            }`}
          >
            <DecorativeStar
              fill="#ffd500"
              className="hidden lg:block absolute top-16 right-8 w-10 h-10 rotate-12 pointer-events-none"
            />

            <div className="flex flex-col items-center sm:items-start text-center sm:text-left gap-3.5 mb-10 sm:mb-12">
              <span className="inline-block bg-[#ff6b1a] border-2 border-[#111111] shadow-[3px_3px_0_#111111] px-4 py-1 rounded-full text-[11px] font-extrabold tracking-widest uppercase text-white">
                {SPACES_CONTENT.eyebrow}
              </span>
              <h2
                id="spaces-heading"
                className="font-['Outfit'] text-4xl sm:text-5xl lg:text-6xl font-black tracking-[-0.035em] text-[#111111] leading-[1.05]"
              >
                {SPACES_CONTENT.heading}
              </h2>
            </div>

            <div className="flex flex-col gap-10 sm:gap-14">
              {SPACES_CONTENT.items.map((space, index) => (
                <SpaceCard key={space.id} space={space} reversed={index % 2 === 1} />
              ))}
            </div>
          </section>

          {/* Expressive Color-Blocked Audience Collector Cards */}
          <section
            id="who"
            ref={whoRef}
            aria-labelledby="who-heading"
            className={`scroll-mt-24 max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 relative reveal-section ${
              whoVisible ? 'reveal-visible' : ''
            }`}
          >
            <DecorativeStar
              fill="#2a9aff"
              className="hidden lg:block absolute top-14 right-10 w-8 h-8 -rotate-12 pointer-events-none"
            />

            <div className="flex flex-col items-center sm:items-start text-center sm:text-left gap-3.5 mb-10 sm:mb-12">
              <span className="inline-block bg-[#ffd500] border-2 border-[#111111] shadow-[3px_3px_0_#111111] px-4 py-1 rounded-full text-[11px] font-extrabold tracking-widest uppercase text-[#111111]">
                {AUDIENCE_CONTENT.eyebrow}
              </span>
              <h2
                id="who-heading"
                className="font-['Outfit'] text-4xl sm:text-5xl lg:text-6xl font-black tracking-[-0.035em] text-[#111111] leading-[1.05]"
              >
                {AUDIENCE_CONTENT.heading}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
              {AUDIENCE_CONTENT.items.map((item, index) => (
                <AudienceCard key={item.id} item={item} index={index} />
              ))}
            </div>
          </section>

          {/* Concentric Portal Finale Banner */}
          <section
            ref={ctaRef}
            aria-label="Get started with Pixacity"
            className={`max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-16 sm:pt-10 sm:pb-24 reveal-section ${
              ctaVisible ? 'reveal-visible' : ''
            }`}
          >
            <div className="bg-[#ff6b1a] cel-halftone-light cel-card-lg rounded-[36px] p-8 sm:p-12 lg:p-14 relative overflow-hidden">
              {/* Concentric Portal Rings & Decorative Stars */}
              <span
                aria-hidden="true"
                className="hidden md:block absolute -right-24 top-1/2 -translate-y-1/2 w-[380px] h-[380px] rounded-full border-[4px] border-white/25 pointer-events-none"
              />
              <span
                aria-hidden="true"
                className="hidden md:block absolute -right-10 top-1/2 -translate-y-1/2 w-[260px] h-[260px] rounded-full border-[4px] border-[#ffd500]/45 pointer-events-none"
              />
              <span
                aria-hidden="true"
                className="hidden md:block absolute right-6 top-1/2 -translate-y-1/2 w-[150px] h-[150px] rounded-full bg-[#ffd500]/28 pointer-events-none"
              />
              <DecorativeStar className="hidden sm:block absolute top-6 right-8 w-9 h-9 opacity-95 pointer-events-none" />
              <DecorativeStar
                fill="#ffd500"
                className="hidden sm:block absolute bottom-7 right-20 w-7 h-7 opacity-95 pointer-events-none rotate-12"
              />

              <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-9">
                <div className="flex flex-col gap-6">
                  <h2 className="font-['Outfit'] text-3xl sm:text-5xl font-black tracking-[-0.03em] text-white leading-[1.05] drop-shadow-[2px_3px_0_#111111]">
                    {STEPS_CONTENT.headline}
                  </h2>

                  {/* Visual Step Connector Sequence */}
                  <ol className="flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-center gap-4 sm:gap-2.5 text-sm sm:text-base font-extrabold text-white">
                    {STEPS_CONTENT.items.map((step, index) => (
                      <React.Fragment key={step}>
                        {index > 0 && (
                          <li
                            aria-hidden="true"
                            className="hidden sm:block w-8 h-[3px] rounded-full bg-[#111111]/45 shrink-0"
                          />
                        )}
                        <li className="inline-flex items-center gap-3">
                          <span className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#ffd500] text-[#111111] border-[2.5px] border-[#111111] shadow-[3px_3px_0_#111111] text-base font-black shrink-0">
                            {index + 1}
                          </span>
                          <span className="drop-shadow-[1px_1.5px_0_rgba(17,17,17,0.45)]">
                            {step}
                          </span>
                        </li>
                      </React.Fragment>
                    ))}
                  </ol>
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
                  <ActionButton onLaunch={openModal} variant="dark" analyticsLocation="footer_cta" />
                  <span className="text-xs font-extrabold text-white text-center lg:text-right drop-shadow-[1px_1px_0_rgba(17,17,17,0.4)]">
                    {STEPS_CONTENT.caption}
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Grounded Full-Width Studio Footer */}
        <footer className="bg-white border-t-[3px] border-[#111111]">
          <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 flex flex-col sm:flex-row items-center justify-between gap-6 text-center sm:text-left">
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-[#eaf5ff] border-[2.5px] border-[#111111] shadow-[4px_4px_0_#111111] flex items-center justify-center shrink-0 p-1.5">
                <img
                  src={logoImg}
                  alt="Pixacity emblem"
                  width={1024}
                  height={1024}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-auto object-contain"
                />
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="font-['Outfit'] font-black text-3xl tracking-tight text-[#111111]">
                  Pixacity
                </span>
                <span className="text-xs sm:text-sm font-bold text-[#444444]">
                  www.pixacity.com · © 2026
                </span>
              </div>
            </div>

            <a
              href="#top"
              className="cel-btn min-h-[46px] px-6 py-2.5 rounded-full bg-[#fff9ec] hover:bg-[#ffd500] text-[#111111] font-extrabold text-sm inline-flex items-center justify-center gap-2 no-underline shrink-0"
            >
              <span>Back to top</span>
              <span aria-hidden="true">↑</span>
            </a>
          </div>
        </footer>
      </main>

      <LaunchModal isOpen={isModalOpen} onClose={closeModal} />
    </div>
  );
}
