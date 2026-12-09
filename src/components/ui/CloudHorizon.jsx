/**
 * ============================================================================
 * FILE: src/components/ui/CloudHorizon.jsx
 * ROLE: Cel-Shaded Cumulus Cloud Horizon Divider
 * ============================================================================
 * Transitions seamlessly from the 3D sky hero into the studio-cream canvas
 * below using a crisp Ghibli-style cumulus silhouette with a bold ink ridge.
 * ============================================================================
 */

import React from 'react';

const CLOUD_RIDGE =
  'M -20 124 Q 55 72 140 94 Q 215 48 315 84 Q 405 56 495 92 Q 595 44 710 86 Q 810 52 910 90 Q 1010 42 1125 84 Q 1225 54 1320 88 Q 1395 64 1460 108';

export default function CloudHorizon() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -bottom-px inset-x-0 z-[5] w-full h-32 sm:h-32 md:h-36 overflow-hidden select-none"
    >
      <svg
        viewBox="0 0 1440 160"
        preserveAspectRatio="none"
        className="w-full h-full block"
      >
        <path
          d={`${CLOUD_RIDGE} L 1460 165 L -20 165 Z`}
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
