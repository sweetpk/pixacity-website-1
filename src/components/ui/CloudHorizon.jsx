/**
 * ============================================================================
 * FILE: src/components/ui/CloudHorizon.jsx
 * ROLE: Cel-Shaded Single-Layer Cumulus Cloud Horizon Divider
 * ============================================================================
 * Transitions seamlessly from the open-sky 3D hero into the studio-cream canvas
 * below using a clean, round Ghibli-style cumulus silhouette. Uses
 * `xMidYMax slice` so cloud puffs stay naturally round on mobile instead of
 * stretching or squishing horizontally.
 * ============================================================================
 */

import React from 'react';

const CLOUD_RIDGE =
  'M -40 128 Q 65 76 175 102 Q 290 56 420 96 Q 555 60 695 98 Q 835 54 975 96 Q 1110 58 1245 98 Q 1365 68 1480 122';

export default function CloudHorizon() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -bottom-px inset-x-0 z-[5] w-full h-24 sm:h-32 md:h-36 overflow-hidden select-none"
    >
      <svg
        viewBox="0 0 1440 160"
        preserveAspectRatio="xMidYMax slice"
        className="w-full h-full block"
      >
        <path
          d={`${CLOUD_RIDGE} L 1480 170 L -40 170 Z`}
          fill="#fff9ec"
          stroke="none"
        />
        <path
          d={CLOUD_RIDGE}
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
