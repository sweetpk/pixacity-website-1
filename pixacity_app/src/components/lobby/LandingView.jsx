import React, { useState } from 'react';
import { ArrowRight, Plus, Users } from 'lucide-react';
import { extractRoomCode, isServerlessSignalingMode } from '../../config/networkConfig.js';

export function LandingView({ device, onStartCreate, onStartJoin }) {
  const [joinInput, setJoinInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const isCompact = Boolean(device?.isCompactLandscape);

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
      <div className="fixed inset-0 overflow-hidden pix-sky-bg safe-px safe-pt safe-pb flex items-center justify-center p-2.5">
        <div className="w-full max-w-3xl max-h-full pix-card rounded-2xl p-3.5 grid grid-cols-[1.05fr_1fr] gap-3.5 items-center my-auto overflow-y-auto pix-scroll">
          {/* Left Column: Brand + Primary Create CTA */}
          <div className="flex flex-col gap-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="./logo_transparent.png"
                  alt="Pixacity Logo"
                  className="w-10 h-10 object-contain shrink-0 drop-shadow-[2px_2px_0_rgba(17,17,17,0.22)]"
                />
                <div className="min-w-0">
                  <h1 className="font-display text-xl font-extrabold tracking-tight text-[#111111] leading-tight">
                    Pixacity
                  </h1>
                  <p className="text-[11px] font-bold text-[#444444] truncate">
                    Private 3D Hangout Space
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-1 rounded-full bg-[#eaf5ff] border-2 border-[#111111] text-[#111111] shrink-0">
                <Users className="w-3 h-3 text-[#0662d1]" />
                Invite-Only
              </span>
            </div>

            <p className="text-xs font-semibold text-[#222222] leading-snug">
              Open a private 3D loft room in seconds. Meet as custom avatars with spatial voice
              chat and sunset lounging.
            </p>

            <button
              type="button"
              onClick={onStartCreate}
              className="pix-btn w-full min-h-[44px] px-4 py-2.5 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create a Private Room
            </button>
          </div>

          {/* Right Column: Invite Join Panel */}
          <div className="rounded-2xl bg-[#eaf5ff] border-2 border-[#111111] p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0662d1]">
                Join with Invite
              </span>
              <span className="text-[10px] font-bold text-[#555555]">Up to 15 guests</span>
            </div>

            <form onSubmit={handleJoinSubmit} className="flex flex-col gap-2">
              <input
                id="landing-room-input"
                type="text"
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value)}
                placeholder="Room code (SUN-4829) or link"
                autoComplete="off"
                aria-label="Room Code or Invite Link"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-full bg-white border-2 border-[#111111] focus:bg-white outline-none text-xs font-bold text-[#111111] placeholder:text-[#666666]"
              />
              <button
                type="submit"
                disabled={checking}
                className="pix-btn w-full min-h-[42px] px-4 py-2 rounded-full bg-white hover:bg-[#fff9d6] text-[#111111] font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <span>{checking ? 'Checking...' : 'Continue'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>

            {errorMsg ? (
              <p className="text-[11px] font-bold text-[#b91c1c] bg-[#fee2e2] border-2 border-[#111111] rounded-xl px-2.5 py-1.5 leading-snug">
                {errorMsg}
              </p>
            ) : (
              <p className="text-[10px] font-semibold text-[#555555] text-center">
                No account needed · Temporary private sessions
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 overflow-hidden pix-sky-bg safe-px safe-pt safe-pb flex items-center justify-center p-4 sm:p-5">
      <div className="w-full max-w-lg max-h-[94dvh] pix-card rounded-3xl p-5 sm:p-6 flex flex-col gap-4 overflow-y-auto pix-scroll">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="./logo_transparent.png"
              alt="Pixacity Logo"
              className="w-12 h-12 object-contain shrink-0 drop-shadow-[2px_2px_0_rgba(17,17,17,0.22)]"
            />
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111111]">
                Pixacity
              </h1>
              <p className="text-xs font-bold text-[#444444]">
                Private 3D Hangout Space
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold px-3 py-1 rounded-full bg-[#eaf5ff] border-2 border-[#111111] text-[#111111]">
            <Users className="w-3.5 h-3.5 text-[#0662d1]" />
            Invite-Only
          </span>
        </div>

        <p className="text-sm sm:text-base font-medium text-[#222222] leading-relaxed">
          Create a private 3D loft room in seconds. Meet as custom avatars, talk with smooth
          proximity voice, lounge on the sunset balcony, and share screens together.
        </p>

        <button
          type="button"
          onClick={onStartCreate}
          className="pix-btn w-full min-h-[52px] px-5 py-3.5 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] font-extrabold text-base flex items-center justify-center gap-2.5 cursor-pointer"
        >
          <Plus className="w-5 h-5" />
          Create a Private Room
        </button>

        <div className="flex items-center gap-3 text-[11px] font-extrabold uppercase tracking-widest text-[#555555]">
          <span className="h-[2px] flex-1 bg-[#111111]/15" />
          <span>or join with invite</span>
          <span className="h-[2px] flex-1 bg-[#111111]/15" />
        </div>

        <form onSubmit={handleJoinSubmit} className="flex flex-col gap-2.5">
          <label
            htmlFor="landing-room-input"
            className="text-xs font-extrabold uppercase tracking-wider text-[#222222]"
          >
            Room Code or Invite Link
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="landing-room-input"
              type="text"
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value)}
              placeholder="e.g. SUN-4829 or paste link"
              autoComplete="off"
              className="flex-1 min-h-[48px] px-4 py-2.5 rounded-full bg-[#f4f9ff] border-2 border-[#111111] focus:bg-white outline-none text-sm font-bold text-[#111111] placeholder:text-[#666666]"
            />
            <button
              type="submit"
              disabled={checking}
              className="pix-btn min-h-[48px] px-6 py-2.5 rounded-full bg-white hover:bg-[#eaf5ff] text-[#111111] font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <span>{checking ? 'Checking...' : 'Continue'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          {errorMsg && (
            <p className="text-xs font-bold text-[#b91c1c] bg-[#fee2e2] border-2 border-[#111111] rounded-2xl px-3.5 py-2">
              {errorMsg}
            </p>
          )}
        </form>

        <p className="text-[11px] font-semibold text-[#555555] text-center">
          No account required · Desktop &amp; mobile browsers · Temporary private sessions
        </p>
      </div>
    </div>
  );
}
