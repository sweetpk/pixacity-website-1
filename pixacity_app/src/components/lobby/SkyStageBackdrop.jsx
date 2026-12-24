import React, { memo, useId } from 'react';

// Smooth, unclipped cumulus horizon ridge (peaks at y=16..28, valleys at y=44..48 inside viewBox 0 0 1440 120)
const CLOUD_RIDGE =
  'M -40 62 Q 55 18 155 48 Q 265 10 385 44 Q 505 14 630 46 Q 755 8 885 44 Q 1010 14 1135 46 Q 1255 12 1375 44 Q 1435 28 1480 56';

// Mathematically exact 4-puff cel-shaded cumulus cloud (bounds: x=24..176, y=10..76)
const CLOUD_PUFF_PATH =
  'M 42 76 A 18 18 0 1 1 44.31 40.15 A 24 24 0 0 1 87.64 30.21 A 30 30 0 0 1 145.97 38.69 A 20 20 0 1 1 156 76 Z';

function CloudPuff({ className = '', flip = false }) {
  const clipId = useId();
  return (
    <svg
      viewBox="0 0 200 88"
      fill="none"
      aria-hidden="true"
      className={`${className} ${flip ? '-scale-x-100' : ''}`}
    >
      <defs>
        <clipPath id={clipId}>
          <path d={CLOUD_PUFF_PATH} />
        </clipPath>
      </defs>
      <path d={CLOUD_PUFF_PATH} fill="#ffffff" />
      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y="62" width="200" height="20" fill="#dbeafe" />
        <ellipse cx="100" cy="64" rx="72" ry="6" fill="#ffffff" />
      </g>
      <path
        d={CLOUD_PUFF_PATH}
        fill="none"
        stroke="#111111"
        strokeWidth="3.2"
        strokeLinejoin="round"
        strokeLinecap="round"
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
            ? 'top-[-6%] right-[0%] w-36 h-36'
            : 'top-[-2%] right-[2%] w-52 h-52 sm:w-60 sm:h-60'
        }`}
      >
        <div
          className={`relative rounded-full bg-[#fff6b8] border-[2.5px] border-[#111111]/15 ${
            compact ? 'w-14 h-14' : 'w-24 h-24 sm:w-28 sm:h-28'
          }`}
        >
          <div className="absolute inset-2 rounded-full bg-white/60" />
        </div>
      </div>

      {/* Clean, unclipped drifting cumulus clouds framing the open sky */}
      {compact ? (
        <>
          <CloudPuff
            className={`absolute pix-cloud-drift-slow top-[2%] left-[1%] w-24 ${
              isStudio ? 'opacity-65' : 'opacity-92'
            }`}
          />
          <CloudPuff
            flip
            className={`absolute pix-cloud-drift-mid top-[6%] right-[14%] w-20 ${
              isStudio ? 'opacity-60' : 'opacity-85'
            }`}
          />
        </>
      ) : (
        <>
          <CloudPuff
            className={`absolute pix-cloud-drift-slow top-[7%] left-[3%] w-40 sm:w-48 ${
              isStudio ? 'opacity-75' : 'opacity-95'
            }`}
          />
          <CloudPuff
            flip
            className={`absolute pix-cloud-drift-mid top-[22%] right-[4%] sm:right-[7%] w-32 sm:w-40 ${
              isStudio ? 'opacity-70' : 'opacity-92'
            }`}
          />
          <CloudPuff
            flip
            className={`absolute pix-cloud-drift-slow bottom-[20%] left-[4%] w-36 sm:w-44 ${
              isStudio || isLoading ? 'opacity-70' : 'opacity-92'
            }`}
          />
          <CloudPuff
            className={`absolute pix-cloud-drift-mid bottom-[22%] right-[4%] w-36 sm:w-44 ${
              isStudio ? 'opacity-65' : 'opacity-92'
            }`}
          />
        </>
      )}

      {/* Bobbing cel-shaded 4-point sparkle stars */}
      <SparkleStar
        fill="#ffd500"
        className={`absolute pix-float-bob ${
          compact
            ? 'top-[6%] left-[21%] w-4 h-4'
            : 'top-[16%] left-[19%] w-6 h-6 sm:w-7 sm:h-7'
        }`}
      />
      <SparkleStar
        fill="#ffffff"
        className={`absolute pix-float-bob-delayed ${
          compact
            ? 'top-[14%] right-[25%] w-3.5 h-3.5'
            : 'top-[14%] right-[24%] w-5 h-5 sm:w-6 sm:h-6'
        }`}
      />
      {!compact && (
        <>
          <SparkleStar
            fill="#ffd500"
            className="absolute pix-float-bob bottom-[31%] right-[18%] w-5 h-5 sm:w-6 sm:h-6"
          />
          <SparkleStar
            fill="#ffffff"
            className="absolute pix-float-bob-delayed bottom-[36%] left-[12%] w-5 h-5"
          />
        </>
      )}

      {/* Grounding Cumulus Cloud Horizon (anchored top via xMidYMin slice so peaks never clip) */}
      <div
        className={`absolute -bottom-px inset-x-0 w-full overflow-hidden ${
          compact ? 'h-11 sm:h-12' : 'h-20 sm:h-24 [@media(max-height:560px)]:h-11'
        }`}
      >
        <svg
          viewBox="0 0 1440 120"
          preserveAspectRatio="xMidYMin slice"
          className="w-full h-full block"
        >
          <path
            d={`${CLOUD_RIDGE} L 1480 140 L -40 140 Z`}
            fill="#fff9ec"
            stroke="none"
          />
          <path
            d={CLOUD_RIDGE}
            fill="none"
            stroke="#111111"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
    </div>
  );
});
