/**
 * ============================================================================
 * FILE: src/components/ui/CloudHorizon.jsx
 * ROLE: Cel-Shaded Layered Cumulus Cloud Horizon Divider
 * ============================================================================
 * Transitions seamlessly from the open-sky 3D hero into the studio-cream canvas
 * below using a rich two-tier Ghibli-style cumulus silhouette with bold ink ridge.
 * ============================================================================
 */

import React from 'react';

const CLOUD_BACK_RIDGE =
  'M -20 116 Q 68 46 168 78 Q 258 26 368 68 Q 478 30 582 74 Q 694 22 812 68 Q 924 28 1036 72 Q 1148 20 1268 68 Q 1372 34 1460 92';

const CLOUD_FRONT_RIDGE =
  'M -20 130 Q 60 72 152 96 Q 228 46 330 84 Q 422 52 512 92 Q 612 40 726 84 Q 828 48 928 88 Q 1028 38 1140 82 Q 1236 52 1330 88 Q 1400 62 1460 110';

export default function CloudHorizon() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -bottom-px inset-x-0 z-[5] w-full h-36 sm:h-44 md:h-48 overflow-hidden select-none"
    >
      <svg
        viewBox="0 0 1440 160"
        preserveAspectRatio="none"
        className="w-full h-full block"
      >
        {/* Distant sunlit pale-blue cumulus ridge for atmospheric depth */}
        <path
          d={`${CLOUD_BACK_RIDGE} L 1460 165 L -20 165 Z`}
          fill="#d7eeff"
          stroke="none"
        />
        <path
          d={CLOUD_BACK_RIDGE}
          fill="none"
          stroke="#1359ba"
          strokeWidth="2.4"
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
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}
