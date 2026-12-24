import React, { memo } from 'react';

const CLOUD_RIDGE =
  'M -40 128 Q 65 76 175 102 Q 290 56 420 96 Q 555 60 695 98 Q 835 54 975 96 Q 1110 58 1245 98 Q 1365 68 1480 122';

function CloudPuff({ className = '' }) {
  return (
    <svg
      viewBox="0 0 180 78"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M28 66h124c14 0 22-8 22-18 0-10-8-18-19-18-2 0-4 0-6 1-4-15-17-26-34-26-14 0-26 8-32 19-4-2-8-3-13-3-13 0-24 9-27 21-10 1-17 8-17 16 0 5 2 8 2 8Z"
        fill="#ffffff"
        stroke="#111111"
        strokeWidth="3.2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path
        d="M28 62h122c10 0 16-5 17-11-7 4-15 6-26 6H34c-6 0-11-1-15-3 1 5 4 8 9 8Z"
        fill="#dbeafe"
      />
    </svg>
  );
}

function SparkleStar({ className = '', fill = '#ffd500' }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M16 2 L19.5 12.5 L30 16 L19.5 19.5 L16 30 L12.5 19.5 L2 16 L12.5 12.5 Z"
        fill={fill}
        stroke="#111111"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export const SkyStageBackdrop = memo(function SkyStageBackdrop({ variant = 'lobby', compact = false }) {
  const isStudio = variant === 'studio';
  const isLoading = variant === 'loading';

  return (
    <div
      aria-hidden="true"
      style={{ contain: 'strict' }}
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none pix-lobby-sky"
    >
      {/* Subtle comic halftone dot texture */}
      <div className="absolute inset-0 pix-halftone-sky opacity-65" />

      {/* Warm diagonal sunbeams anchored top-right */}
      <div className="pix-sun-rays" />

      {/* Zero-blur glowing cel-shaded sun disc */}
      <div
        className={`absolute flex items-center justify-center rounded-full bg-[radial-gradient(circle,rgba(255,224,96,0.52)_0%,rgba(255,224,96,0.18)_48%,rgba(255,224,96,0)_72%)] ${
          compact
            ? 'top-[-2%] right-[1%] w-36 h-36'
            : 'top-[-2%] right-[2%] w-52 h-52 sm:w-60 sm:h-60'
        }`}
      >
        <div
          className={`relative rounded-full bg-[#fff6b8] border-[2.5px] border-[#111111]/15 ${
            compact ? 'w-16 h-16' : 'w-24 h-24 sm:w-28 sm:h-28'
          }`}
        >
          <div className="absolute inset-2 rounded-full bg-white/60" />
        </div>
      </div>

      {/* Gently drifting cumulus clouds framing the edges */}
      <CloudPuff
        className={`absolute pix-cloud-drift-slow ${
          compact
            ? 'top-[5%] -left-6 w-28 opacity-90'
            : 'top-[8%] left-[3%] w-36 sm:w-44 opacity-95'
        } ${isStudio ? 'opacity-75' : ''}`}
      />
      <CloudPuff
        className={`absolute pix-cloud-drift-mid ${
          compact
            ? 'bottom-[16%] -right-5 w-28 opacity-90'
            : 'top-[22%] right-[4%] sm:right-[10%] w-28 sm:w-36 opacity-90'
        } ${isStudio ? 'opacity-70' : ''}`}
      />
      <CloudPuff
        className={`absolute pix-cloud-drift-slow ${
          compact
            ? 'bottom-[14%] -left-5 w-24 opacity-85'
            : 'bottom-[20%] left-[6%] w-32 sm:w-40 opacity-90'
        } ${isStudio || isLoading ? 'opacity-70' : ''}`}
      />
      {!compact && (
        <CloudPuff
          className={`absolute pix-cloud-drift-mid bottom-[22%] right-[5%] w-32 sm:w-44 ${
            isStudio ? 'opacity-65' : 'opacity-90'
          }`}
        />
      )}

      {/* Bobbing cel-shaded 4-point sparkle stars */}
      <SparkleStar
        fill="#ffd500"
        className={`absolute pix-float-bob ${
          compact
            ? 'top-[12%] left-[22%] w-4 h-4'
            : 'top-[16%] left-[19%] w-6 h-6 sm:w-7 sm:h-7'
        }`}
      />
      <SparkleStar
        fill="#ffffff"
        className={`absolute pix-float-bob-delayed ${
          compact
            ? 'top-[18%] right-[24%] w-3.5 h-3.5'
            : 'top-[14%] right-[24%] w-5 h-5 sm:w-6 sm:h-6'
        }`}
      />
      <SparkleStar
        fill="#ffd500"
        className={`absolute pix-float-bob ${
          compact
            ? 'bottom-[26%] right-[12%] w-4 h-4'
            : 'bottom-[30%] right-[18%] w-5 h-5 sm:w-6 sm:h-6'
        }`}
      />
      {!compact && (
        <SparkleStar
          fill="#ffffff"
          className="absolute pix-float-bob-delayed bottom-[36%] left-[12%] w-5 h-5"
        />
      )}

      {/* Grounding Cumulus Cloud Horizon */}
      <div
        className={`absolute -bottom-px inset-x-0 w-full overflow-hidden ${
          compact ? 'h-10 sm:h-12' : 'h-20 sm:h-28'
        }`}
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
    </div>
  );
});
