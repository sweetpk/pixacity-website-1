/**
 * ============================================================================
 * FILE: src/pages/HomePage.jsx
 * ROLE: Minimal, Creative Cel-Shaded Studio Landing Page
 * ============================================================================
 * Pairs the interactive 3D Ghibli-sky hero and layered cumulus horizon with
 * a warm studio-cream drafting canvas, showcasing Pixacity spaces via live
 * gameplay screenshots, target audiences, and direct app launch.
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
        {/* 1. Interactive 3D Sky Hero + Layered Cloud Horizon */}
        <section
          aria-labelledby="hero-heading"
          className="relative min-h-svh [@media(max-height:540px)]:min-h-[390px] sky-gradient flex flex-col justify-end items-center px-4 sm:px-6 pt-20 pb-8 sm:pb-10 [@media(max-height:540px)]:pt-14 [@media(max-height:540px)]:pb-3 overflow-hidden"
        >
          <SunRaysOverlay />
          <div className="absolute inset-0 z-[2]">
            <CelShadedCanvas />
          </div>
          <CloudHorizon />

          {/* Compact Sculpted Floating Hero Dock leaving generous open sky for the 3D emblem */}
          <div
            id="hero-card"
            className="relative z-10 w-full max-w-[740px] bg-white/95 backdrop-blur-md cel-card-lg rounded-[30px] px-5 py-4 sm:px-8 sm:py-5 [@media(max-height:540px)]:px-5 [@media(max-height:540px)]:py-3 text-center animate-hero-enter"
          >
            <h1
              id="hero-heading"
              className="font-['Outfit'] text-[28px] sm:text-[44px] [@media(max-height:540px)]:text-2xl font-black tracking-[-0.03em] leading-[1.08] text-[#111111]"
            >
              {HERO_CONTENT.headlineStart}{' '}
              <span className="inline-block bg-[#ffd500] px-2.5 py-0.5 rounded-xl border-2 border-[#111111] shadow-[2px_3px_0_#111111]">
                {HERO_CONTENT.headlineHighlight}
              </span>
            </h1>

            <p className="mt-2.5 [@media(max-height:540px)]:mt-1 text-sm sm:text-[15px] [@media(max-height:540px)]:text-xs font-medium leading-relaxed text-[#222222] max-w-2xl mx-auto">
              {HERO_CONTENT.description}
            </p>

            <div className="mt-4 [@media(max-height:540px)]:mt-2 flex flex-wrap items-center justify-center gap-3">
              <ActionButton onLaunch={openModal} analyticsLocation="hero" />
              <a
                href="#spaces"
                className="cel-btn min-h-[48px] [@media(max-height:540px)]:min-h-[40px] px-5 sm:px-6 py-2.5 [@media(max-height:540px)]:py-1.5 rounded-full bg-white hover:bg-[#fff9ec] text-[#111111] font-extrabold text-sm sm:text-base inline-flex items-center justify-center no-underline"
              >
                {HERO_CONTENT.secondaryLabel}
              </a>
            </div>

            <div className="mt-3 [@media(max-height:540px)]:mt-1.5 flex flex-wrap items-center justify-center gap-2 text-[11px] sm:text-xs font-bold tracking-wide text-[#333333]">
              {HERO_CONTENT.pills.map((pill, i) => (
                <React.Fragment key={pill}>
                  {i > 0 && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-[#ff6b1a] inline-block"
                    />
                  )}
                  <span>{pill}</span>
                </React.Fragment>
              ))}
            </div>
          </div>
        </section>

        {/* 2. Studio-Cream Lower World */}
        <div className="studio-canvas relative overflow-x-clip">
          {/* Spaces Showcase */}
          <section
            id="spaces"
            ref={spacesRef}
            aria-labelledby="spaces-heading"
            className={`scroll-mt-24 max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-12 sm:pt-16 sm:pb-16 relative reveal-section ${
              spacesVisible ? 'reveal-visible' : ''
            }`}
          >
            <DecorativeStar
              fill="#ffd500"
              className="hidden lg:block absolute top-14 right-8 w-8 h-8 rotate-12 pointer-events-none"
            />

            <div className="flex flex-col items-center sm:items-start text-center sm:text-left gap-3 mb-8 sm:mb-10">
              <span className="inline-block bg-[#ff6b1a] border-2 border-[#111111] shadow-[2px_2px_0_#111111] px-3.5 py-1 rounded-full text-[11px] font-extrabold tracking-widest uppercase text-white">
                {SPACES_CONTENT.eyebrow}
              </span>
              <h2
                id="spaces-heading"
                className="font-['Outfit'] text-3xl sm:text-5xl font-black tracking-[-0.03em] text-[#111111]"
              >
                {SPACES_CONTENT.heading}
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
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
            className={`scroll-mt-24 max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14 relative reveal-section ${
              whoVisible ? 'reveal-visible' : ''
            }`}
          >
            <div className="flex flex-col items-center sm:items-start text-center sm:text-left gap-3 mb-8 sm:mb-10">
              <span className="inline-block bg-[#ffd500] border-2 border-[#111111] shadow-[2px_2px_0_#111111] px-3.5 py-1 rounded-full text-[11px] font-extrabold tracking-widest uppercase text-[#111111]">
                {AUDIENCE_CONTENT.eyebrow}
              </span>
              <h2
                id="who-heading"
                className="font-['Outfit'] text-3xl sm:text-5xl font-black tracking-[-0.03em] text-[#111111]"
              >
                {AUDIENCE_CONTENT.heading}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-7">
              {AUDIENCE_CONTENT.items.map((item) => (
                <AudienceCard key={item.id} item={item} />
              ))}
            </div>
          </section>

          {/* Finale Portal Banner */}
          <section
            ref={ctaRef}
            aria-label="Get started with Pixacity"
            className={`max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-14 sm:pt-8 sm:pb-20 reveal-section ${
              ctaVisible ? 'reveal-visible' : ''
            }`}
          >
            <div className="bg-[#ff6b1a] cel-card-lg rounded-[32px] p-7 sm:p-11 relative overflow-hidden">
              {/* Subtle geometric backdrop rings & stars (purely visual) */}
              <span
                aria-hidden="true"
                className="hidden md:block absolute -right-14 -top-16 w-60 h-60 rounded-full border-[3px] border-white/25 pointer-events-none"
              />
              <span
                aria-hidden="true"
                className="hidden md:block absolute right-10 -bottom-20 w-44 h-44 rounded-full bg-[#ffd500]/22 pointer-events-none"
              />
              <DecorativeStar className="hidden sm:block absolute top-5 right-7 opacity-95 pointer-events-none" />
              <DecorativeStar
                fill="#ffd500"
                className="hidden sm:block absolute bottom-6 right-16 w-6 h-6 opacity-95 pointer-events-none"
              />

              <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-7">
                <div className="flex flex-col gap-5">
                  <h2 className="font-['Outfit'] text-2xl sm:text-4xl font-black tracking-[-0.025em] text-white">
                    {STEPS_CONTENT.headline}
                  </h2>

                  <ol className="flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-center gap-3.5 sm:gap-6 text-sm sm:text-base font-extrabold text-white">
                    {STEPS_CONTENT.items.map((step, index) => (
                      <li key={step} className="inline-flex items-center gap-2.5">
                        <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#ffd500] text-[#111111] border-2 border-[#111111] shadow-[2px_2px_0_#111111] text-sm font-black shrink-0">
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

          <footer className="max-w-6xl w-full mx-auto px-4 sm:px-6 pb-9 pt-1">
            <div className="bg-white cel-card-lg rounded-[28px] px-6 py-5 sm:px-8 sm:py-6 flex flex-col sm:flex-row items-center justify-between gap-5 text-center sm:text-left">
              <div className="flex flex-col sm:flex-row items-center gap-3.5 sm:gap-4">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#eaf5ff] border-2 border-[#111111] shadow-[3px_3px_0_#111111] flex items-center justify-center shrink-0 p-1.5">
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
