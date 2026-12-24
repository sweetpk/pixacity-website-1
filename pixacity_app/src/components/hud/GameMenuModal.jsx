import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Lock,
  LogOut,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  MonitorUp,
  Play,
  Radio,
  ShieldAlert,
  Sliders,
  Smartphone,
  Tablet,
  Unlock,
  UserMinus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { MAX_ROOM_PARTICIPANTS, buildInviteLink } from '../../config/networkConfig.js';
import { SEAT_MAP } from '../../config/hangoutSpaceConfig.js';
import {
  exitAppFullscreen,
  lockLandscapeOrientation,
  requestAppFullscreen,
} from '../../utils/fullscreen.js';

function DeviceBadgeIcon({ device }) {
  const type = device?.type || 'desktop';
  const label = device?.label || 'Desktop';
  if (type === 'tablet') {
    return <Tablet className="w-3.5 h-3.5 text-[#0662d1] shrink-0" title={label} />;
  }
  if (type === 'mobile') {
    return <Smartphone className="w-3.5 h-3.5 text-[#ff6b1a] shrink-0" title={label} />;
  }
  return <Monitor className="w-3.5 h-3.5 text-[#555555] shrink-0" title={label} />;
}

export function GameMenuModal({
  isOpen,
  device,
  roomState,
  micEnabled,
  speakerMuted,
  masterVolume,
  selectedMicId,
  selectedSpeakerId,
  voiceEngine,
  quality,
  sensitivity,
  onResume,
  onToggleMic,
  onToggleSpeaker,
  onToggleVoiceMode,
  onStopPresenter,
  onMasterVolumeChange,
  onMicDeviceChange,
  onSpeakerDeviceChange,
  onRefreshAudio,
  onQualityChange,
  onSensitivityChange,
  onToggleLock,
  onToggleAllowScreenShare,
  onMutePeer,
  onToggleLocalMutePeer,
  localMutedPeers,
  onKickPeer,
  onLeaveRoom,
  onCloseRoom,
}) {
  const [activeTab, setActiveTab] = useState('room');
  const [copied, setCopied] = useState(false);
  const [microphones, setMicrophones] = useState([]);
  const [speakers, setSpeakers] = useState([]);
  const [supportsSinkId, setSupportsSinkId] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;
    const isMob = Boolean(device?.isMobileDevice);

    const loadDevices = () => {
      voiceEngine.enumerateDevices({ isMobile: isMob }).then((res) => {
        if (!active) return;
        setMicrophones(res.microphones);
        setSpeakers(res.speakers);
        setSupportsSinkId(res.supportsSinkId);
      });
    };

    loadDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', loadDevices);
    return () => {
      active = false;
      navigator.mediaDevices?.removeEventListener?.('devicechange', loadDevices);
    };
  }, [device?.isMobileDevice, isOpen, voiceEngine]);

  if (!isOpen) return null;

  const {
    roomId,
    localPeerId,
    isHost,
    roomSettings,
    participants,
    presenterId,
    presenterName,
    localMutedByHost,
  } = roomState;

  const activeMicId = selectedMicId ?? voiceEngine.selectedMicId ?? '';
  const activeSpeakerId = selectedSpeakerId ?? voiceEngine.selectedSpeakerId ?? '';
  const resolvedMicValue = microphones.some((m) => m.deviceId === activeMicId)
    ? activeMicId
    : microphones.some((m) => m.deviceId === 'default')
      ? 'default'
      : microphones[0]?.deviceId || '';
  const resolvedSpeakerValue = speakers.some((s) => s.deviceId === activeSpeakerId)
    ? activeSpeakerId
    : speakers.some((s) => s.deviceId === 'default')
      ? 'default'
      : speakers[0]?.deviceId || '';

  const currentVoiceMode = roomSettings.voiceMode || 'proximity';
  const isLocalPresenter = Boolean(presenterId) && presenterId === localPeerId;
  const isMobile = device.isMobileLayout;
  const isCompact = Boolean(device?.isCompactLandscape);

  const handleCopyInvite = async () => {
    const link = buildInviteLink(roomId);
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy your Pixacity invite link:', link);
    }
  };

  const handleToggleFullscreen = async () => {
    if (device.isFullscreen) {
      await exitAppFullscreen();
    } else {
      await requestAppFullscreen();
      if (device.isMobileDevice) {
        await lockLandscapeOrientation();
      }
    }
  };

  const renderTabContent = () => {
    if (activeTab === 'room') {
      return (
        <>
          {isHost && (
            <div className="rounded-2xl bg-[#eaf5ff] border-2 border-[#111111] p-3 flex flex-col gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0662d1]">
                Host Controls
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onToggleLock(!roomSettings.locked)}
                  className="px-3 py-2 rounded-xl bg-white hover:bg-[#f4f9ff] border-2 border-[#111111] flex items-center justify-between text-[11px] font-extrabold text-[#111111] cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    {roomSettings.locked ? (
                      <Lock className="w-3.5 h-3.5 text-[#ff6b1a]" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5 text-[#0662d1]" />
                    )}
                    Lock Room
                  </span>
                  <span className="text-[#555555]">
                    {roomSettings.locked ? 'Locked' : 'Open'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleAllowScreenShare(!roomSettings.allowScreenShare)}
                  className="px-3 py-2 rounded-xl bg-white hover:bg-[#f4f9ff] border-2 border-[#111111] flex items-center justify-between text-[11px] font-extrabold text-[#111111] cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <MonitorUp className="w-3.5 h-3.5 text-[#ff6b1a]" />
                    Podium Share
                  </span>
                  <span className="text-[#555555]">
                    {roomSettings.allowScreenShare ? 'Everyone' : 'Host Only'}
                  </span>
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2">
            {participants.map((p) => {
              const isSelf = p.peerId === localPeerId;
              const seatLabel = p.seatId ? SEAT_MAP[p.seatId]?.label || 'Seated' : null;
              const shirtColor = p.avatar?.colors?.overshirt || '#ac3230';
              const hairColor = p.avatar?.colors?.hair || '#60382b';
              const isMuted = !p.micEnabled || p.mutedByHost;

              return (
                <div
                  key={p.peerId}
                  className={`rounded-2xl px-3 py-2 border-2 border-[#111111] flex items-center justify-between gap-2.5 ${
                    p.isSpeaking ? 'bg-[#fff9d6]' : 'bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-8 h-8 rounded-xl border-2 border-[#111111] flex items-center justify-center shrink-0 relative overflow-hidden"
                      style={{ backgroundColor: shirtColor }}
                    >
                      <span
                        className="w-full h-2 absolute top-0 left-0 border-b border-[#111111]/40"
                        style={{ backgroundColor: hairColor }}
                      />
                      <span className="text-[11px] font-extrabold text-white drop-shadow mt-1">
                        {p.name.slice(0, 1).toUpperCase()}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-extrabold text-[#111111] truncate">
                          {p.name} {isSelf ? '(You)' : ''}
                        </span>
                        {p.isHost && (
                          <Crown className="w-3.5 h-3.5 text-[#eab308] shrink-0" title="Host" />
                        )}
                        {isHost && <DeviceBadgeIcon device={p.device} />}
                      </div>
                      <div className="text-[11px] font-semibold text-[#555555] truncate">
                        {seatLabel ? `Seated · ${seatLabel}` : 'Walking around'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className={`w-7 h-7 rounded-lg border border-[#111111] flex items-center justify-center ${
                        isMuted ? 'text-[#b91c1c] bg-[#fee2e2]' : 'text-[#0662d1] bg-[#bae6fd]'
                      }`}
                    >
                      {isMuted ? (
                        <MicOff className="w-3.5 h-3.5" />
                      ) : (
                        <Mic className="w-3.5 h-3.5" />
                      )}
                    </span>

                    {!isSelf && onToggleLocalMutePeer && (() => {
                      const isLocallyMuted = (localMutedPeers || []).includes(p.peerId);
                      return (
                        <button
                          type="button"
                          onClick={() => onToggleLocalMutePeer(p.peerId)}
                          title={isLocallyMuted ? 'Unmute for me' : 'Mute for me'}
                          className={`w-7 h-7 rounded-lg border border-[#111111] flex items-center justify-center cursor-pointer ${
                            isLocallyMuted
                              ? 'bg-[#fee2e2] text-[#b91c1c]'
                              : 'bg-white hover:bg-[#eaf5ff] text-[#111111]'
                          }`}
                        >
                          {isLocallyMuted ? (
                            <VolumeX className="w-3.5 h-3.5" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      );
                    })()}

                    {isHost && !isSelf && (
                      <>
                        <button
                          type="button"
                          onClick={() => onMutePeer(p.peerId, !p.mutedByHost)}
                          title={p.mutedByHost ? 'Allow mic' : 'Mute participant'}
                          className="w-7 h-7 rounded-lg bg-white hover:bg-[#eaf5ff] border border-[#111111] flex items-center justify-center cursor-pointer"
                        >
                          {p.mutedByHost ? (
                            <Mic className="w-3.5 h-3.5 text-[#16a34a]" />
                          ) : (
                            <MicOff className="w-3.5 h-3.5 text-[#b91c1c]" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onKickPeer(p.peerId)}
                          title="Remove from room"
                          className="w-7 h-7 rounded-lg bg-[#fee2e2] hover:bg-[#fecaca] border border-[#111111] text-[#b91c1c] flex items-center justify-center cursor-pointer"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      );
    }

    return (
      <div className="flex flex-col gap-2.5">
        {/* Fullscreen Toggle (Desktop & Supported Mobile) */}
        <div className="rounded-2xl bg-[#fff9d6] border-2 border-[#111111] p-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[#111111]">Display Mode</div>
            <div className="text-[11px] font-semibold text-[#444444]">
              {device.supportsFullscreen
                ? device.isFullscreen
                  ? 'Currently in fullscreen'
                  : 'Expand Pixacity to fullscreen'
                : 'Safari manages fullscreen automatically on iPhone'}
            </div>
          </div>
          {device.supportsFullscreen && (
            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="pix-btn px-3.5 py-2 rounded-full bg-white hover:bg-[#eaf5ff] text-xs font-extrabold text-[#111111] flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              {device.isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5 text-[#0662d1]" />
                  <span>Exit Fullscreen</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5 text-[#0662d1]" />
                  <span>Fullscreen</span>
                </>
              )}
            </button>
          )}
        </div>

        <div className="rounded-2xl bg-[#eaf5ff] border-2 border-[#111111] p-3 flex flex-col gap-2.5">
          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-xs font-bold text-[#222222]">
              <span>Master Volume</span>
              <span>{Math.round(masterVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1.5"
              step="0.05"
              value={masterVolume}
              onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
              className="pix-slider w-full"
            />
          </div>

          {microphones.length > 0 && (
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-extrabold text-[#333333]">Microphone</label>
              <select
                value={resolvedMicValue}
                onChange={(e) => onMicDeviceChange(e.target.value)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border-2 border-[#111111] text-xs font-bold text-[#111111] outline-none"
              >
                {microphones.map((m, idx) => (
                  <option key={m.deviceId || idx} value={m.deviceId}>
                    {m.label || `Microphone ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!device?.isMobileDevice && supportsSinkId && speakers.length > 0 ? (
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-extrabold text-[#333333]">Speaker Output</label>
              <select
                value={resolvedSpeakerValue}
                onChange={(e) => onSpeakerDeviceChange(e.target.value)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border-2 border-[#111111] text-xs font-bold text-[#111111] outline-none"
              >
                {speakers.map((s, idx) => (
                  <option key={s.deviceId || idx} value={s.deviceId}>
                    {s.label || `Speaker ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-white border-2 border-[#111111] px-3 py-2">
              <div className="min-w-0">
                <div className="text-[11px] font-extrabold text-[#111111]">Speaker Output</div>
                <div className="text-[10px] font-semibold text-[#555555] truncate">
                  {device?.isMobileDevice
                    ? 'Speakerphone / Connected Headset (phone-managed)'
                    : 'Default System Output'}
                </div>
              </div>
              {onRefreshAudio && (
                <button
                  type="button"
                  onClick={onRefreshAudio}
                  className="px-2.5 py-1 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] border border-[#111111] text-[10px] font-extrabold text-[#111111] cursor-pointer shrink-0"
                >
                  Refresh Audio
                </button>
              )}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-white border-2 border-[#111111] p-3 flex flex-col gap-2.5">
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-extrabold text-[#333333]">Graphics Quality</span>
            <div className="grid grid-cols-3 gap-2">
              {['low', 'medium', 'high'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onQualityChange(preset)}
                  className={`py-1.5 rounded-full text-xs font-extrabold capitalize border-2 border-[#111111] cursor-pointer transition ${
                    quality === preset
                      ? 'bg-[#ffd500] text-[#111111] shadow-[2px_2px_0_#111111]'
                      : 'bg-white hover:bg-[#eaf5ff] text-[#222222]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-xs font-bold text-[#222222]">
              <span>Camera Look Sensitivity</span>
              <span>{sensitivity.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min="0.4"
              max="2.2"
              step="0.1"
              value={sensitivity}
              onChange={(e) => onSensitivityChange(Number(e.target.value))}
              className="pix-slider w-full"
            />
          </div>
        </div>

        {isHost && (
          <div className="rounded-2xl bg-white border-2 border-[#111111] p-3 flex flex-col gap-1.5">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0662d1]">
              Connected Devices (Host View)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {participants.map((p) => (
                <span
                  key={p.peerId}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#f4f9ff] border border-[#111111] text-[11px] font-bold text-[#111111]"
                >
                  <DeviceBadgeIcon device={p.device} />
                  <span>{p.name}</span>
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="rounded-2xl bg-white border-2 border-[#111111] p-3 text-[11px] font-bold text-[#333333] leading-relaxed">
          {isMobile ? (
            <span>
              Touch: Left thumbstick moves (push rim to sprint) · Drag right/background to look ·
              Tap Jump or Sit near furniture.
            </span>
          ) : (
            <span>
              Controls: <strong>WASD</strong> Move · <strong>Shift</strong> Sprint ·{' '}
              <strong>Space</strong> Jump · <strong>M</strong> Mute Mic · <strong>E</strong> Sit /
              Stand / Share at Podium · <strong>F</strong> Free Look on Couch ·{' '}
              <strong>ESC</strong> Menu
            </span>
          )}
        </div>
      </div>
    );
  };

  if (isCompact) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-2.5 bg-[#07264d]/55 safe-px safe-pt safe-pb"
        onClick={onResume}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pixacity Room Menu"
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-3xl h-full max-h-[372px] pix-card rounded-2xl p-2.5 flex flex-col gap-2 overflow-hidden"
        >
          {/* Compact Top Header Strip */}
          <div className="shrink-0 flex items-center justify-between gap-2 pb-1 pr-1">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={onResume}
                className="pix-btn h-9 px-3.5 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] font-extrabold text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Resume</span>
              </button>

              <button
                type="button"
                onClick={handleCopyInvite}
                className="pix-btn h-9 px-3 rounded-full bg-[#eaf5ff] hover:bg-[#dbeafe] text-[#111111] font-extrabold text-xs flex items-center gap-1.5 cursor-pointer truncate"
                title="Copy room invite link"
              >
                <span className="font-mono tracking-wider">{roomId}</span>
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-[#16a34a]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#0662d1]" />
                )}
                <span className="text-[#0662d1]">{copied ? 'Copied!' : 'Invite'}</span>
              </button>

              {presenterName && (isLocalPresenter || isHost) && (
                <button
                  type="button"
                  onClick={onStopPresenter}
                  className="h-9 px-3 rounded-full bg-[#fee2e2] hover:bg-[#fecaca] border-2 border-[#111111] text-[11px] font-extrabold text-[#b91c1c] flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <MonitorOff className="w-3 h-3" />
                  <span>Stop Share</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onResume}
              aria-label="Close menu"
              className="w-9 h-9 rounded-full border-2 border-[#111111] bg-[#f4f9ff] hover:bg-[#eaf5ff] flex items-center justify-center text-[#111111] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 2-Column Split Body */}
          <div className="flex-1 min-h-0 grid grid-cols-[192px_1fr] gap-2.5">
            {/* Left Sidebar: Nav + Quick Toggles + Leave */}
            <div className="flex flex-col gap-1 min-h-0 overflow-y-auto pix-scroll pr-1.5 pb-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('room')}
                className={`min-h-[30px] px-2.5 rounded-xl text-xs font-extrabold border-2 border-[#111111] flex items-center justify-start gap-1.5 cursor-pointer transition shrink-0 ${
                  activeTab === 'room'
                    ? 'bg-[#ffd500] text-[#111111] shadow-[2px_2px_0_#111111]'
                    : 'bg-[#f4f9ff] text-[#333333]'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Room ({participants.length}/{MAX_ROOM_PARTICIPANTS})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className={`min-h-[30px] px-2.5 rounded-xl text-xs font-extrabold border-2 border-[#111111] flex items-center justify-start gap-1.5 cursor-pointer transition shrink-0 ${
                  activeTab === 'settings'
                    ? 'bg-[#ffd500] text-[#111111] shadow-[2px_2px_0_#111111]'
                    : 'bg-[#f4f9ff] text-[#333333]'
                }`}
              >
                <Sliders className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Settings</span>
              </button>

              <div className="pt-1 border-t border-[#111111]/12 flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={onToggleMic}
                  className={`pix-btn py-1.5 px-2.5 rounded-xl text-[11px] font-extrabold flex items-center justify-start gap-1.5 cursor-pointer ${
                    micEnabled && !localMutedByHost
                      ? 'bg-[#bae6fd] text-[#111111]'
                      : 'bg-[#fee2e2] text-[#b91c1c]'
                  }`}
                >
                  {micEnabled && !localMutedByHost ? (
                    <Mic className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <MicOff className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {localMutedByHost ? 'Host Muted' : micEnabled ? 'Mic On' : 'Mic Off'}
                  </span>
                </button>

                {isHost ? (
                  <button
                    type="button"
                    onClick={onToggleVoiceMode}
                    className={`pix-btn py-1.5 px-2.5 rounded-xl text-[11px] font-extrabold flex items-center justify-start gap-1.5 cursor-pointer ${
                      currentVoiceMode === 'global'
                        ? 'bg-[#ffd500] text-[#111111]'
                        : 'bg-white text-[#111111]'
                    }`}
                  >
                    <Radio className="w-3.5 h-3.5 text-[#0662d1] shrink-0" />
                    <span className="truncate">
                      {currentVoiceMode === 'global' ? 'Global Voice' : 'Proximity'}
                    </span>
                  </button>
                ) : (
                  <div
                    className={`py-1.5 px-2.5 rounded-xl text-[11px] font-extrabold border-2 border-[#111111]/40 flex items-center justify-start gap-1.5 ${
                      currentVoiceMode === 'global'
                        ? 'bg-[#fff9d6] text-[#111111]'
                        : 'bg-[#f4f9ff] text-[#444444]'
                    }`}
                  >
                    <Radio className="w-3.5 h-3.5 text-[#0662d1] shrink-0" />
                    <span className="truncate">
                      {currentVoiceMode === 'global' ? 'Global (Host)' : 'Proximity'}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={onToggleSpeaker}
                  className={`pix-btn py-1.5 px-2.5 rounded-xl text-[11px] font-extrabold flex items-center justify-start gap-1.5 cursor-pointer ${
                    speakerMuted ? 'bg-[#fee2e2] text-[#b91c1c]' : 'bg-white text-[#111111]'
                  }`}
                >
                  {speakerMuted ? (
                    <VolumeX className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">{speakerMuted ? 'Audio Off' : 'Audio On'}</span>
                </button>
              </div>

              <div className="mt-auto pt-1.5 border-t border-[#111111]/12 flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="pix-btn h-8 px-2.5 rounded-full bg-white hover:bg-[#eaf5ff] text-[11px] font-extrabold text-[#111111] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{isHost ? 'Leave (Transfer)' : 'Leave Room'}</span>
                </button>

                {isHost && (
                  <button
                    type="button"
                    onClick={onCloseRoom}
                    className="pix-btn h-8 px-2.5 rounded-full bg-[#fee2e2] hover:bg-[#fecaca] text-[11px] font-extrabold text-[#b91c1c] flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">End Session</span>
                  </button>
                )}
              </div>
            </div>

            {/* Right Dedicated Scrollable Pane */}
            <div className="flex-1 min-h-0 overflow-y-auto pix-scroll rounded-2xl bg-[#f4f9ff] border-2 border-[#111111]/15 p-2.5 flex flex-col gap-2">
              {renderTabContent()}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#07264d]/55 safe-px safe-pt safe-pb"
      onClick={onResume}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pixacity Room Menu"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl pix-card rounded-3xl p-4 sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-hidden"
      >
        {/* Header + Resume CTA */}
        <div className="flex items-center justify-between gap-2 pb-1 pr-1">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onResume}
              className="pix-btn px-4 py-2 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] font-extrabold text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Resume</span>
            </button>

            <button
              type="button"
              onClick={handleCopyInvite}
              className="pix-btn px-3 py-2 rounded-full bg-[#eaf5ff] hover:bg-[#dbeafe] text-[#111111] font-extrabold text-xs flex items-center gap-1.5 cursor-pointer truncate"
              title="Copy room invite link"
            >
              <span className="font-mono tracking-wider">{roomId}</span>
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[#16a34a]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#0662d1]" />
              )}
              <span className="hidden sm:inline text-[#0662d1]">
                {copied ? 'Copied!' : 'Invite'}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={onResume}
            aria-label="Close menu"
            className="w-9 h-9 rounded-full border-2 border-[#111111] bg-[#f4f9ff] hover:bg-[#eaf5ff] flex items-center justify-center text-[#111111] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Audio & Host-Only Voice Mode Bar */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onToggleMic}
            className={`pix-btn py-2 px-2.5 rounded-2xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
              micEnabled && !localMutedByHost
                ? 'bg-[#bae6fd] text-[#111111]'
                : 'bg-[#fee2e2] text-[#b91c1c]'
            }`}
          >
            {micEnabled && !localMutedByHost ? (
              <Mic className="w-3.5 h-3.5" />
            ) : (
              <MicOff className="w-3.5 h-3.5" />
            )}
            <span>{localMutedByHost ? 'Host Muted' : micEnabled ? 'Mic On' : 'Mic Off'}</span>
          </button>

          {isHost ? (
            <button
              type="button"
              onClick={onToggleVoiceMode}
              title="Toggle room voice mode between Proximity and Global"
              className={`pix-btn py-2 px-2.5 rounded-2xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                currentVoiceMode === 'global'
                  ? 'bg-[#ffd500] text-[#111111]'
                  : 'bg-white text-[#111111]'
              }`}
            >
              <Radio className="w-3.5 h-3.5 text-[#0662d1]" />
              <span>{currentVoiceMode === 'global' ? 'Global Voice' : 'Proximity'}</span>
            </button>
          ) : (
            <div
              title="Controlled by the room host"
              className={`py-2 px-2.5 rounded-2xl text-xs font-extrabold border-2 border-[#111111]/40 flex items-center justify-center gap-1.5 ${
                currentVoiceMode === 'global'
                  ? 'bg-[#fff9d6] text-[#111111]'
                  : 'bg-[#f4f9ff] text-[#444444]'
              }`}
            >
              <Radio className="w-3.5 h-3.5 text-[#0662d1]" />
              <span>{currentVoiceMode === 'global' ? 'Global (Host)' : 'Proximity'}</span>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleSpeaker}
            className={`pix-btn py-2 px-2.5 rounded-2xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
              speakerMuted ? 'bg-[#fee2e2] text-[#b91c1c]' : 'bg-white text-[#111111]'
            }`}
          >
            {speakerMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span>{speakerMuted ? 'Audio Off' : 'Audio On'}</span>
          </button>
        </div>

        {/* Active Presenter Stop Option */}
        {presenterName && (isLocalPresenter || isHost) && (
          <div className="rounded-2xl bg-[#eaf5ff] border-2 border-[#111111] px-3.5 py-2 flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#111111] flex items-center gap-1.5 truncate">
              <Monitor className="w-4 h-4 text-[#0662d1] shrink-0" />
              {isLocalPresenter ? 'You are sharing your screen' : `${presenterName} is sharing`}
            </span>
            <button
              type="button"
              onClick={onStopPresenter}
              className="px-3 py-1 rounded-full bg-[#fee2e2] hover:bg-[#fecaca] border-2 border-[#111111] text-[11px] font-extrabold text-[#b91c1c] flex items-center gap-1 cursor-pointer shrink-0"
            >
              <MonitorOff className="w-3 h-3" />
              Stop Share
            </button>
          </div>
        )}

        {/* Section Tabs */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('room')}
            className={`py-2 rounded-full text-xs font-extrabold border-2 border-[#111111] flex items-center justify-center gap-1.5 cursor-pointer transition ${
              activeTab === 'room'
                ? 'bg-[#ffd500] text-[#111111] shadow-[2px_2px_0_#111111]'
                : 'bg-[#f4f9ff] text-[#333333]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>
              Room &amp; People ({participants.length}/{MAX_ROOM_PARTICIPANTS})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`py-2 rounded-full text-xs font-extrabold border-2 border-[#111111] flex items-center justify-center gap-1.5 cursor-pointer transition ${
              activeTab === 'settings'
                ? 'bg-[#ffd500] text-[#111111] shadow-[2px_2px_0_#111111]'
                : 'bg-[#f4f9ff] text-[#333333]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Settings &amp; Controls</span>
          </button>
        </div>

        {/* Scrollable Tab Body */}
        <div className="flex-1 min-h-0 overflow-y-auto pix-scroll pr-1.5 pb-1.5 flex flex-col gap-2.5">
          {renderTabContent()}
        </div>

        {/* Footer Leave / End Session */}
        <div className="flex flex-col sm:flex-row gap-2 pt-1 pb-1 pr-1 border-t-2 border-[#111111]/10">
          <button
            type="button"
            onClick={onLeaveRoom}
            className="pix-btn flex-1 min-h-[42px] px-4 rounded-full bg-white hover:bg-[#eaf5ff] text-xs font-extrabold text-[#111111] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{isHost ? 'Leave (Transfer Host)' : 'Leave Room'}</span>
          </button>

          {isHost && (
            <button
              type="button"
              onClick={onCloseRoom}
              className="pix-btn flex-1 min-h-[42px] px-4 rounded-full bg-[#fee2e2] hover:bg-[#fecaca] text-xs font-extrabold text-[#b91c1c] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ShieldAlert className="w-4 h-4" />
              <span>End Session for All</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
