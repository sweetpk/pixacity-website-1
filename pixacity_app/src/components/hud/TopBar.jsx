import React from 'react';
import { Lock, Menu, Mic, MicOff, Radio, Users } from 'lucide-react';
import { MAX_ROOM_PARTICIPANTS } from '../../config/networkConfig.js';

export const TopBar = React.memo(function TopBar({
  roomId,
  participantCount,
  isLocked,
  micEnabled,
  mutedByHost,
  isSpeaking,
  voiceMode,
  isHost,
  isMobile,
  onToggleMic,
  onToggleVoiceMode,
  onOpenMenu,
}) {
  return (
    <header className="fixed top-0 left-0 right-0 z-30 pointer-events-none safe-pt safe-px">
      <div className="flex items-center justify-between gap-2">
        {/* Top-Left: Ultra-minimal Mic + Voice Status Pill */}
        <div className="pointer-events-auto pix-hud-pill rounded-full px-2 py-1 flex items-center gap-1.5">
          {isMobile ? (
            <button
              type="button"
              onClick={onToggleMic}
              aria-label={micEnabled && !mutedByHost ? 'Mute mic' : 'Unmute mic'}
              className={`w-9 h-9 rounded-full border-2 border-[#111111] flex items-center justify-center cursor-pointer transition ${
                micEnabled && !mutedByHost
                  ? `bg-[#bae6fd] text-[#111111] ${isSpeaking ? 'speaking-pulse' : ''}`
                  : 'bg-[#fee2e2] text-[#b91c1c]'
              }`}
            >
              {micEnabled && !mutedByHost ? (
                <Mic className="w-4 h-4" />
              ) : (
                <MicOff className="w-4 h-4" />
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleMic}
              title="Toggle microphone (M)"
              className={`inline-flex items-center gap-1.5 text-[11px] font-extrabold px-2.5 py-1 rounded-full border border-[#111111] cursor-pointer transition ${
                micEnabled && !mutedByHost
                  ? `bg-[#bae6fd] hover:bg-[#93dcff] text-[#111111] ${isSpeaking ? 'speaking-pulse' : ''}`
                  : 'bg-[#fee2e2] hover:bg-[#fecaca] text-[#b91c1c]'
              }`}
            >
              {micEnabled && !mutedByHost ? (
                <Mic className="w-3 h-3" />
              ) : (
                <MicOff className="w-3 h-3" />
              )}
              <span>{mutedByHost ? 'Muted by Host' : micEnabled ? 'M · On' : 'M · Muted'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleVoiceMode}
            title={
              isHost
                ? 'Switch between Proximity and Global voice'
                : 'Voice mode (Host controlled)'
            }
            aria-label={
              voiceMode === 'global'
                ? 'Voice mode: Global'
                : 'Voice mode: Proximity'
            }
            className={`inline-flex items-center gap-1 text-[11px] font-extrabold rounded-full border border-[#111111] cursor-pointer transition ${
              isMobile ? 'h-9 px-2.5' : 'min-h-[28px] px-2.5 py-1'
            } ${
              voiceMode === 'global'
                ? 'bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111]'
                : 'bg-white hover:bg-[#eaf5ff] text-[#111111]'
            }`}
          >
            <Radio className="w-3 h-3 text-[#0662d1]" />
            <span>{voiceMode === 'global' ? 'Global' : 'Prox'}</span>
          </button>

          {isLocked && (
            <span
              title="Room is locked"
              className="w-6 h-6 rounded-full bg-[#ffd500] border border-[#111111] flex items-center justify-center text-[#111111]"
            >
              <Lock className="w-3 h-3" />
            </span>
          )}
        </div>

        {/* Top-Right: Compact Room Count & ESC / Menu Pill */}
        <button
          type="button"
          onClick={onOpenMenu}
          className="pointer-events-auto pix-btn rounded-full min-h-[38px] px-3 py-1.5 bg-white hover:bg-[#eaf5ff] flex items-center gap-2 text-xs font-extrabold text-[#111111] cursor-pointer"
          aria-label="Open Room Menu"
        >
          <Users className="w-3.5 h-3.5 text-[#ff6b1a]" />
          <span>
            {participantCount}/{MAX_ROOM_PARTICIPANTS}
          </span>
          <span className="h-3 w-px bg-[#111111]/20" />
          {isMobile ? (
            <Menu className="w-4 h-4" />
          ) : (
            <span className="text-[11px] font-extrabold text-[#0662d1]">
              ESC · {roomId}
            </span>
          )}
        </button>
      </div>
    </header>
  );
});
