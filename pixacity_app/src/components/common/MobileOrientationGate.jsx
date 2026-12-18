import React, { useState } from 'react';
import { Maximize2, RotateCw } from 'lucide-react';
import {
  lockLandscapeOrientation,
  requestAppFullscreen,
} from '../../utils/fullscreen.js';

/**
 * Mandatory Mobile Gate:
 * - Blocks mobile access completely in Portrait orientation.
 * - On Android, also mandates Fullscreen mode via a one-tap button.
 * - On Apple devices: iPhone prompts cleanly to rotate sideways (no unsupported fullscreen API);
 *   iPad requires landscape and recommends fullscreen with a clean one-tap option.
 */
export function MobileOrientationGate({ device }) {
  const [ipadDismissed, setIpadDismissed] = useState(false);

  if (!device.isMobileDevice) return null;

  const needsLandscape = !device.isLandscape;
  const needsMandatoryFullscreen = device.isAndroid && !device.isFullscreen;
  const recommendIpadFullscreen = device.isIPad && !device.isFullscreen && !ipadDismissed;

  if (!needsLandscape && !needsMandatoryFullscreen && !recommendIpadFullscreen) {
    return null;
  }

  const handleEnterFullscreenAndLandscape = async () => {
    await requestAppFullscreen();
    await lockLandscapeOrientation();
  };

  let title = 'Rotate to Landscape';
  let subtitle = 'Pixacity requires landscape mode on mobile devices.';
  let showFullscreenBtn = device.supportsFullscreen;
  let btnLabel = needsLandscape ? 'Enter Fullscreen & Landscape' : 'Enter Fullscreen to Continue';

  if (device.isIPhone) {
    title = 'Rotate Your iPhone';
    subtitle =
      'Turn your iPhone sideways into landscape orientation to enter Pixacity. For the cleanest view, hide the Safari toolbar or add Pixacity to your Home Screen.';
    showFullscreenBtn = false;
  } else if (device.isIPad && !needsLandscape) {
    title = 'Recommended: Fullscreen';
    subtitle = 'Tap below for the best full-viewport 3D Hangout experience on your iPad.';
    btnLabel = 'Enter Fullscreen';
  } else if (device.isAndroid && !needsLandscape) {
    title = 'Fullscreen Required';
    subtitle = 'Tap below to enter fullscreen mode and continue in Pixacity.';
    btnLabel = 'Enter Fullscreen to Continue';
  }

  return (
    <div className="fixed inset-0 z-[100] pix-sky-bg safe-px safe-pt safe-pb flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-sm max-h-[92dvh] overflow-y-auto pix-scroll pix-card rounded-3xl p-4 sm:p-6 text-center flex flex-col items-center gap-3">
        <div className="flex items-center gap-2.5">
          <img
            src="./logo_transparent.png"
            alt="Pixacity Logo"
            className="w-10 h-10 object-contain"
          />
          <span className="font-display text-2xl font-extrabold text-[#111111]">
            Pixacity
          </span>
        </div>

        <div className="w-14 h-14 rounded-2xl bg-[#eaf5ff] border-2 border-[#111111] shadow-[3px_3px_0_#111111] flex items-center justify-center text-[#0662d1]">
          {needsLandscape ? (
            <RotateCw className="w-7 h-7" />
          ) : (
            <Maximize2 className="w-7 h-7" />
          )}
        </div>

        <div>
          <h2 className="font-display text-xl font-extrabold text-[#111111]">{title}</h2>
          <p className="mt-1.5 text-xs font-semibold text-[#333333] leading-relaxed">
            {subtitle}
          </p>
        </div>

        {showFullscreenBtn && (
          <button
            type="button"
            onClick={handleEnterFullscreenAndLandscape}
            className="pix-btn w-full min-h-[48px] px-5 py-3 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
            <span>{btnLabel}</span>
          </button>
        )}

        {device.isIPad && !needsLandscape && !device.isFullscreen && (
          <button
            type="button"
            onClick={() => setIpadDismissed(true)}
            className="text-xs font-extrabold text-[#0662d1] underline underline-offset-4 cursor-pointer"
          >
            Continue without Fullscreen
          </button>
        )}
      </div>
    </div>
  );
}
