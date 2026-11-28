/**
 * ============================================================================
 * FILE: src/pages/ReturningSoonPage.jsx
 * ROLE: "Returning Soon" Landing Page View
 * ============================================================================
 * Composes the sky background, atmospheric sunbeams, interactive 3D cel-shaded
 * canvas, and status badge overlay.
 *
 * Add future page views (e.g. HomePage.jsx, AboutPage.jsx, ProjectsPage.jsx)
 * inside `src/pages/`.
 * ============================================================================
 */

import React from 'react';
import { CelShadedCanvas } from '../components/canvas';
import { StatusBadge, SunRaysOverlay } from '../components/ui';

export default function ReturningSoonPage() {
  return (
    <main className="relative w-full h-dvh overflow-hidden sky-gradient flex flex-col items-center justify-end pb-10 sm:pb-14 [@media(max-height:480px)]:pb-5">
      {/* 1. Subtle diagonal atmospheric sunbeams */}
      <SunRaysOverlay />

      {/* 2. Full-screen 3D Cel-Shaded Sky, Clouds & Centerpiece Logo */}
      <CelShadedCanvas />

      {/* 3. Minimalist Cel-Shaded Typography Pill Overlay */}
      <StatusBadge />
    </main>
  );
}
