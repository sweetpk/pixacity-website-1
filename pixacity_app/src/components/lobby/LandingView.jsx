import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ClipboardPaste,
  Gamepad2,
  Mic,
  Plus,
  Sparkles,
  Users,
} from 'lucide-react';
import { extractRoomCode, isServerlessSignalingMode } from '../../config/networkConfig.js';
import { preloadAllAvatars } from '../../engine/avatars/AvatarFactory.js';
import { SkyStageBackdrop } from './SkyStageBackdrop.jsx';

export function LandingView({ device, onStartCreate, onStartJoin }) {
  const [joinInput, setJoinInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pasteFeedback, setPasteFeedback] = useState('');

  const isCompact = Boolean(device?.isCompactLandscape);
  const showBackHome =
    typeof window !== 'undefined' && window.location.pathname.includes('pixacity_app');

  // Warm 3D avatar models during idle time so entrance animations stay silky smooth
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      if (!cancelled) preloadAllAvatars().catch(() => {});
    };
    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(load, { timeout: 1200 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback?.(idleId);
      };
    }
    const tid = window.setTimeout(load, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(tid);
    };
  }, []);

  const handlePasteCode = async () => {
    setErrorMsg('');
    try {
      const text = await navigator.clipboard?.readText?.();
      if (text && text.trim()) {
        setJoinInput(text.trim());
        setPasteFeedback('Pasted!');
        window.setTimeout(() => setPasteFeedback(''), 1500);
      } else {
        setPasteFeedback('Clipboard empty');
        window.setTimeout(() => setPasteFeedback(''), 1500);
      }
    } catch {
      setErrorMsg('Clipboard access blocked — paste directly into the field.');
    }
  };

  const handleJoinSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    const code = extractRoomCode(joinInput);
    if (!code) {
      setErrorMsg('Enter a valid room code or paste an invitation link.');
      return;
    }

    if (isServerlessSignalingMode()) {
      onStartJoin(code);
      return;
    }

    setChecking(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
      const info = await res.json();
      if (!info.exists) {
        setErrorMsg(`No active room found for "${code}". Check the invite link and try again.`);
        return;
      }
      if (info.locked) {
        setErrorMsg('This room is currently locked by its host.');
        return;
      }
      if (info.full) {
        setErrorMsg(`This room is full (${info.participantCount}/${info.maxParticipants} participants).`);
        return;
      }
      onStartJoin(code);
    } catch {
      onStartJoin(code);
    } finally {
      setChecking(false);
    }
  };

  if (isCompact) {
    return (
      <div className="fixed inset-0 overflow-hidden safe-px safe-pt safe-pb flex flex-col items-center justify-center p-2">
        <SkyStageBackdrop variant="lobby" compact />

        <div className="relative z-10 w-full max-w-3xl max-h-full flex flex-col gap-2 my-auto overflow-y-auto pix-scroll pl-1 pr-2.5 pt-0.5 pb-2.5">
          {/* Compact Top Brand Bar */}
          <div className="shrink-0 flex items-center justify-between gap-2 pix-enter-up">
            <div className="flex items-center gap-2 min-w-0">
              {showBackHome && (
                <a
                  href="../"
                  aria-label="Back to Pixacity website"
                  className="pix-btn h-8 px-2.5 rounded-full bg-white hover:bg-[#fff9ec] text-[11px] font-extrabold text-[#111111] inline-flex items-center gap-1 no-underline shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Home
                </a>
              )}
              <img
                src="./logo_transparent.png"
                alt="Pixacity Logo"
                className="w-9 h-9 object-contain shrink-0 drop-shadow-[2px_2px_0_rgba(17,17,17,0.35)] pix-float-bob"
              />
              <h1 className="font-display pix-display-ink text-2xl font-black tracking-tight leading-none">
                Pixacity
              </h1>
              <span className="hidden min-[560px]:inline-block bg-[#ffd500] text-[#111111] border-2 border-[#111111] shadow-[2px_2px_0_#111111] -rotate-[1.5deg] rounded-full px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide whitespace-nowrap">
                3D Hangout &amp; Games
              </span>
            </div>

            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-1 rounded-full bg-white/95 border-2 border-[#111111] shadow-[2px_2px_0_#111111] text-[#111111] shrink-0">
              <Users className="w-3 h-3 text-[#0662d1]" />
              Invite-Only · Up to 15
            </span>
          </div>

          {/* 2-Column Entry Portal */}
          <div className="grid grid-cols-[1.05fr_1fr] gap-3 items-stretch min-w-0">
            {/* Left Card: Host a Room */}
            <div className="pix-card pix-stage-yellow rounded-2xl bg-[#fff9ec]/97 p-3 flex flex-col justify-between gap-2 min-w-0 pix-enter-up pix-enter-delay-1">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#ff6b1a] border-2 border-[#111111] text-[10px] font-extrabold uppercase tracking-wider text-white">
                    <Sparkles className="w-2.5 h-2.5" />
                    New Room
                  </span>
                  <span className="text-[10px] font-extrabold text-[#475569]">Free · Instant</span>
                </div>

                <div>
                  <h2 className="font-display text-lg font-black text-[#111111] leading-tight">
                    Host a Room
                  </h2>
                  <p className="text-[11px] font-semibold text-[#334155] leading-snug mt-0.5">
                    Open a private 3D loft with voice chat, sunset lounging &amp; games.
                  </p>
                </div>

                <div className="flex flex-wrap gap-1">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-[#111111] text-[10px] font-extrabold text-[#111111]">
                    <Sparkles className="w-2.5 h-2.5 text-[#ff6b1a]" />
                    3D Loft
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-[#111111] text-[10px] font-extrabold text-[#111111]">
                    <Mic className="w-2.5 h-2.5 text-[#0662d1]" />
                    Voice
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-[#111111] text-[10px] font-extrabold text-[#111111]">
                    <Gamepad2 className="w-2.5 h-2.5 text-[#0ea5e9]" />
                    Party Games
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onStartCreate}
                className="pix-btn w-full min-h-[44px] px-4 py-2 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] font-extrabold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[2.6]" />
                Create Private Room
              </button>
            </div>

            {/* Right Card: Join Friends */}
            <div className="pix-card pix-stage-blue rounded-2xl bg-[#eaf5ff]/97 p-3 flex flex-col justify-between gap-2 min-w-0 pix-enter-up pix-enter-delay-2">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#2a9aff] border-2 border-[#111111] text-[10px] font-extrabold uppercase tracking-wider text-white">
                    Join with Invite
                  </span>
                  <span className="text-[10px] font-extrabold text-[#475569]">
                    {pasteFeedback || 'Code or Link'}
                  </span>
                </div>

                <div>
                  <h2 className="font-display text-lg font-black text-[#111111] leading-tight">
                    Join Friends
                  </h2>
                  <p className="text-[11px] font-semibold text-[#334155] leading-snug mt-0.5">
                    Got an invite code or link? Jump straight into the loft.
                  </p>
                </div>
              </div>

              <form onSubmit={handleJoinSubmit} className="flex flex-col gap-2">
                <div className="relative flex items-center">
                  <input
                    id="landing-room-input"
                    type="text"
                    value={joinInput}
                    onChange={(e) => setJoinInput(e.target.value)}
                    placeholder="SUN-4829 or invite link"
                    autoComplete="off"
                    aria-label="Room Code or Invite Link"
                    className="w-full min-h-[42px] pl-3.5 pr-11 py-1.5 rounded-full bg-white border-2 border-[#111111] focus:ring-2 focus:ring-[#2a9aff] outline-none text-xs font-extrabold uppercase tracking-wide text-[#111111] placeholder:text-[#64748b] placeholder:normal-case placeholder:font-bold placeholder:tracking-normal"
                  />
                  <button
                    type="button"
                    onClick={handlePasteCode}
                    title="Paste from clipboard"
                    aria-label="Paste room code from clipboard"
                    className="absolute right-1.5 w-8 h-8 rounded-full bg-[#eaf5ff] hover:bg-[#dbeafe] border-[1.5px] border-[#111111] flex items-center justify-center text-[#111111] cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                  </button>
                </div>

                {errorMsg && (
                  <p className="text-[10px] font-bold text-[#b91c1c] bg-[#fee2e2] border-2 border-[#111111] rounded-xl px-2.5 py-1 leading-snug">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={checking}
                  className="pix-btn w-full min-h-[42px] px-4 py-1.5 rounded-full bg-white hover:bg-[#fff9d6] text-[#111111] font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <span>{checking ? 'Checking...' : 'Enter Room'}</span>
                  <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 overflow-hidden safe-px safe-pt safe-pb flex flex-col items-center justify-center p-4 sm:p-6">
      <SkyStageBackdrop variant="lobby" />

      {showBackHome && (
        <a
          href="../"
          className="pix-btn fixed top-4 left-4 z-20 min-h-[38px] px-3.5 py-1.5 rounded-full bg-white hover:bg-[#fff9ec] text-xs font-extrabold text-[#111111] inline-flex items-center gap-1.5 no-underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Home
        </a>
      )}

      <div className="relative z-10 w-full max-w-3xl max-h-[94dvh] overflow-y-auto pix-scroll flex flex-col items-center gap-5 sm:gap-6 pl-1 pr-2.5 pt-2 pb-3">
        {/* Open-Sky Hero Lockup */}
        <div className="flex flex-col items-center text-center gap-2.5 pix-enter-up">
          <div className="flex items-center justify-center gap-3 flex-wrap">
            <img
              src="./logo_transparent.png"
              alt="Pixacity Logo"
              className="w-14 h-14 sm:w-16 sm:h-16 object-contain shrink-0 drop-shadow-[3px_3px_0_rgba(17,17,17,0.35)] pix-float-bob"
            />
            <h1 className="font-display pix-display-ink text-4xl sm:text-5xl font-black tracking-[-0.03em] leading-none">
              Pixacity
            </h1>
            <span className="inline-block bg-[#ffd500] text-[#111111] border-[2.5px] border-[#111111] shadow-[4px_4px_0_#111111] -rotate-[1.5deg] rounded-2xl px-3.5 py-1 text-xs sm:text-sm font-black tracking-tight">
              3D Hangout &amp; Party Games
            </span>
          </div>

          <p className="text-xs sm:text-sm font-bold text-[#111111] bg-[#fff9ec]/96 border-2 border-[#111111] shadow-[3px_3px_0_#111111] rounded-full px-4 py-1.5 max-w-xl">
            Step into a private 3D loft with friends — custom avatars, proximity voice &amp; mini-games.
          </p>
        </div>

        {/* 2-Column Cel-Shaded Portal Cards */}
        <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 items-stretch">
          {/* Left Card: Host a Loft */}
          <div className="pix-card pix-stage-yellow rounded-3xl bg-[#fff9ec]/97 p-5 sm:p-6 flex flex-col justify-between gap-4 pix-enter-up pix-enter-delay-1">
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ff6b1a] border-2 border-[#111111] shadow-[2px_2px_0_#111111] text-[11px] font-extrabold uppercase tracking-wider text-white">
                  <Sparkles className="w-3 h-3" />
                  Host a Loft
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#475569]">
                  <Users className="w-3.5 h-3.5 text-[#0662d1]" />
                  Up to 15
                </span>
              </div>

              <div>
                <h2 className="font-display text-2xl font-black text-[#111111] tracking-tight leading-tight">
                  Create a Private Room
                </h2>
                <p className="mt-1.5 text-sm font-medium text-[#334155] leading-relaxed">
                  Launch a sunlit hangout loft in seconds, pick your avatar look, and share a one-tap invite link.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-0.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border-2 border-[#111111] text-[11px] font-extrabold text-[#111111]">
                  <Sparkles className="w-3 h-3 text-[#ff6b1a]" />
                  Custom Avatars
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border-2 border-[#111111] text-[11px] font-extrabold text-[#111111]">
                  <Mic className="w-3 h-3 text-[#0662d1]" />
                  Proximity Voice
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border-2 border-[#111111] text-[11px] font-extrabold text-[#111111]">
                  <Gamepad2 className="w-3 h-3 text-[#0ea5e9]" />
                  Party Games
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onStartCreate}
              className="pix-btn w-full min-h-[52px] px-5 py-3 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] font-extrabold text-base flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-5 h-5 stroke-[2.6]" />
              Create a Private Room
            </button>
          </div>

          {/* Right Card: Join with Invite */}
          <div className="pix-card pix-stage-blue rounded-3xl bg-[#eaf5ff]/97 p-5 sm:p-6 flex flex-col justify-between gap-4 pix-enter-up pix-enter-delay-2">
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2a9aff] border-2 border-[#111111] shadow-[2px_2px_0_#111111] text-[11px] font-extrabold uppercase tracking-wider text-white">
                  Got a Code?
                </span>
                <span className="text-[11px] font-extrabold text-[#0662d1]">
                  {pasteFeedback || 'Invite-Only'}
                </span>
              </div>

              <div>
                <h2 className="font-display text-2xl font-black text-[#111111] tracking-tight leading-tight">
                  Join with Invite
                </h2>
                <p className="mt-1.5 text-sm font-medium text-[#334155] leading-relaxed">
                  Paste your friend’s room code or invite URL to customize your avatar and jump right in.
                </p>
              </div>
            </div>

            <form onSubmit={handleJoinSubmit} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="landing-room-input"
                  className="text-[11px] font-extrabold uppercase tracking-wider text-[#222222]"
                >
                  Room Code or Invite Link
                </label>
                <div className="relative flex items-center">
                  <input
                    id="landing-room-input"
                    type="text"
                    value={joinInput}
                    onChange={(e) => setJoinInput(e.target.value)}
                    placeholder="e.g. SUN-4829 or paste link"
                    autoComplete="off"
                    className="w-full min-h-[48px] pl-4 pr-12 py-2.5 rounded-full bg-white border-2 border-[#111111] focus:ring-2 focus:ring-[#2a9aff] outline-none text-sm font-extrabold uppercase tracking-wide text-[#111111] placeholder:text-[#64748b] placeholder:normal-case placeholder:font-bold placeholder:tracking-normal"
                  />
                  <button
                    type="button"
                    onClick={handlePasteCode}
                    title="Paste from clipboard"
                    aria-label="Paste room code from clipboard"
                    className="absolute right-1.5 w-9 h-9 rounded-full bg-[#eaf5ff] hover:bg-[#dbeafe] border-2 border-[#111111] flex items-center justify-center text-[#111111] cursor-pointer transition"
                  >
                    <ClipboardPaste className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {errorMsg && (
                <p className="text-xs font-bold text-[#b91c1c] bg-[#fee2e2] border-2 border-[#111111] rounded-2xl px-3.5 py-2 leading-snug">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={checking}
                className="pix-btn w-full min-h-[48px] px-5 py-2.5 rounded-full bg-white hover:bg-[#fff9d6] text-[#111111] font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <span>{checking ? 'Checking room...' : 'Continue to Avatar Studio'}</span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
              </button>
            </form>
          </div>
        </div>

        {/* Subtle Bottom Strip */}
        <p className="text-[11px] sm:text-xs font-bold text-[#111111] bg-white/85 border-2 border-[#111111] shadow-[2px_2px_0_#111111] rounded-full px-4 py-1 text-center pix-enter-up pix-enter-delay-2">
          No account needed · Free in your browser · Private temporary rooms
        </p>
      </div>
    </div>
  );
}
