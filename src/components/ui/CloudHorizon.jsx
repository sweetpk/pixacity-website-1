/**
 * ============================================================================
 * FILE: src/components/ui/CloudHorizon.jsx
 * ROLE: Cel-Shaded Layered Cumulus Cloud Horizon Divider
 * ============================================================================
 * Transitions seamlessly from the 3D sky hero into the studio-cream canvas
 * below using a two-tier Ghibli-style cumulus silhouette with bold ink ridge.
 * ============================================================================
 */

import React from 'react';

const CLOUD_BACK_RIDGE =
  'M -20 112 Q 70 48 165 78 Q 255 34 360 72 Q 465 38 565 76 Q 680 28 795 72 Q 905 36 1015 74 Q 1130 26 1255 72 Q 1365 40 1460 94';

const CLOUD_FRONT_RIDGE =
  'M -20 126 Q 55 76 140 96 Q 215 52 315 86 Q 405 58 495 94 Q 595 48 710 88 Q 810 54 910 92 Q 1010 46 1125 86 Q 1225 56 1320 90 Q 1395 66 1460 110';

export default function CloudHorizon() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -bottom-px inset-x-0 z-[5] w-full h-28 sm:h-32 md:h-36 overflow-hidden select-none"
    >
      <svg
        viewBox="0 0 1440 160"
        preserveAspectRatio="none"
        className="w-full h-full block"
      >
        {/* Distant sunlit pale-blue cumulus ridge for atmospheric depth */}
        <path
          d={`${CLOUD_BACK_RIDGE} L 1460 165 L -20 165 Z`}
          fill="#d9efff"
          stroke="none"
        />
        <path
          d={CLOUD_BACK_RIDGE}
          fill="none"
          stroke="#1359ba"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />

        {/* Foreground cream cumulus horizon matching studio canvas */}
        <path
          d={`${CLOUD_FRONT_RIDGE} L 1460 165 L -20 165 Z`}
          fill="#fff9ec"
          stroke="none"
        />
        <path
          d={CLOUD_FRONT_RIDGE}
          fill="none"
          stroke="#111111"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}
