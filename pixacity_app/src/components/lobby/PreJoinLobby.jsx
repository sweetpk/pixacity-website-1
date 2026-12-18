import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Mic, MicOff, Sparkles, UserCheck } from 'lucide-react';
import {
  AVATAR_MODELS,
  CUSTOMIZATION_SLOTS,
  DEFAULT_AVATAR_CONFIG,
} from '../../config/avatars.js';
import { AvatarPreviewCanvas } from './AvatarPreviewCanvas.jsx';

export function PreJoinLobby({
  mode = 'create',
  roomId = '',
  device,
  voiceEngine,
  onBack,
  onEnterRoom,
  initialError = '',
}) {
  const [displayName, setDisplayName] = useState('');
  const [avatarConfig, setAvatarConfig] = useState(DEFAULT_AVATAR_CONFIG);
  const [activeSlotKey, setActiveSlotKey] = useState('hair');
  const [micEnabled, setMicEnabled] = useState(true);
  const [microphones, setMicrophones] = useState([]);
  const [selectedMicId, setSelectedMicId] = useState('');
  const [micStatusText, setMicStatusText] = useState('Checking microphone...');
  const [micLevel, setMicLevel] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(initialError);

  const meterTimerRef = useRef(null);
  const isCompact = Boolean(device?.isCompactLandscape);

  useEffect(() => {
    setErrorMsg(initialError);
  }, [initialError]);

  useEffect(() => {
    let active = true;

    async function initMic() {
      const result = await voiceEngine.acquireMicrophone('', {
        preferSpeakerphone: Boolean(device?.isMobileDevice),
      });
      if (!active) return;

      if (result.stream) {
        setMicEnabled(true);
        setMicStatusText('Microphone ready');
        const devices = await voiceEngine.enumerateDevices({
          isMobile: Boolean(device?.isMobileDevice),
        });
        if (!active) return;
        setMicrophones(devices.microphones);
        const resolved = devices.microphones.some((m) => m.deviceId === voiceEngine.selectedMicId)
          ? voiceEngine.selectedMicId
          : devices.microphones[0]?.deviceId || '';
        setSelectedMicId(resolved);
      } else {
        setMicEnabled(false);
        setMicStatusText(result.error || 'Microphone unavailable (listen-only mode)');
      }
    }

    initMic();

    meterTimerRef.current = window.setInterval(() => {
      const { localLevel } = voiceEngine.sampleSpeakingLevels();
      setMicLevel(localLevel);
    }, 80);

    return () => {
      active = false;
      if (meterTimerRef.current) clearInterval(meterTimerRef.current);
    };
  }, [device?.isMobileDevice, voiceEngine]);

  const handleToggleMic = async () => {
    if (!voiceEngine.localStream) {
      const res = await voiceEngine.acquireMicrophone(selectedMicId, {
        preferSpeakerphone: Boolean(device?.isMobileDevice),
      });
      if (res.stream) {
        voiceEngine.setMicEnabled(true);
        setMicEnabled(true);
        setMicStatusText('Microphone ready');
        const devices = await voiceEngine.enumerateDevices({
          isMobile: Boolean(device?.isMobileDevice),
        });
        setMicrophones(devices.microphones);
        if (voiceEngine.selectedMicId) {
          setSelectedMicId(voiceEngine.selectedMicId);
        }
      } else {
        setMicStatusText(res.error || 'Microphone permission denied.');
      }
      return;
    }

    const next = !micEnabled;
    voiceEngine.setMicEnabled(next);
    setMicEnabled(next);
  };

  const handleMicDeviceChange = async (deviceId) => {
    setSelectedMicId(deviceId);
    const res = await voiceEngine.acquireMicrophone(deviceId);
    if (res.stream) {
      voiceEngine.setMicEnabled(micEnabled);
      setMicStatusText('Microphone ready');
    } else {
      setMicStatusText(res.error || 'Could not switch microphone.');
    }
  };

  const handleColorSelect = (slotKey, hex) => {
    setAvatarConfig((prev) => ({
      ...prev,
      colors: {
        ...prev.colors,
        [slotKey]: hex,
      },
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    const trimmed = displayName.trim();
    if (!trimmed) {
      setErrorMsg('Please enter a display name before entering the room.');
      return;
    }

    setSubmitting(true);
    try {
      await onEnterRoom({
        name: trimmed.slice(0, 24),
        avatar: avatarConfig,
        micEnabled: micEnabled && Boolean(voiceEngine.localStream),
      });
    } catch (err) {
      setErrorMsg(err?.message || 'Unable to enter room.');
      setSubmitting(false);
    }
  };

  const activeSlot = CUSTOMIZATION_SLOTS.find((s) => s.key === activeSlotKey) || CUSTOMIZATION_SLOTS[0];
  const currentHex = avatarConfig.colors[activeSlot.key];

  if (isCompact) {
    return (
      <div className="fixed inset-0 pix-sky-bg safe-px safe-pt safe-pb p-2 flex items-center justify-center overflow-hidden">
        <div className="w-full max-w-4xl h-full max-h-[372px] pix-card rounded-2xl p-2.5 flex flex-col gap-1.5 overflow-hidden">
          {/* Compact Single-Line Header */}
          <div className="shrink-0 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onBack}
              className="pix-btn h-8 inline-flex items-center gap-1.5 text-xs font-extrabold text-[#111111] px-3 rounded-full bg-white hover:bg-[#eaf5ff] cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>

            <h2 className="font-display text-base font-extrabold text-[#111111] truncate">
              {mode === 'create' ? 'Customize & Create Room' : `Join Room ${roomId}`}
            </h2>

            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#eaf5ff] border-2 border-[#111111] text-[10px] font-extrabold text-[#0662d1] shrink-0">
              {mode === 'create' ? 'New Loft' : roomId}
            </span>
          </div>

          {/* 2-Column Studio Body */}
          <form
            onSubmit={handleSubmit}
            className="flex-1 min-h-0 grid grid-cols-[0.76fr_1.24fr] gap-3"
          >
            {/* Left: Live 3D Avatar Preview + Boy/Girl Toggle */}
            <div className="flex flex-col gap-2 min-h-0">
              <div className="flex-1 min-h-0">
                <AvatarPreviewCanvas avatarConfig={avatarConfig} compact />
              </div>

              <div className="shrink-0 grid grid-cols-2 gap-2">
                {AVATAR_MODELS.map((model) => {
                  const selected = avatarConfig.modelId === model.id;
                  return (
                    <button
                      key={model.id}
                      type="button"
                      onClick={() =>
                        setAvatarConfig((prev) => ({ ...prev, modelId: model.id }))
                      }
                      className={`pix-btn h-9 rounded-full font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer ${
                        selected
                          ? 'bg-[#ffd500] text-[#111111]'
                          : 'bg-white hover:bg-[#eaf5ff] text-[#111111]'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      {model.label}
                    </button>
                  );
                })}
              </div>
            </div>

              {/* Right: Scrollable Form Controls + Sticky Submit Footer */}
            <div className="flex flex-col min-h-0 gap-1.5">
              <div className="flex-1 min-h-0 overflow-y-auto pix-scroll pr-1 flex flex-col gap-1.5">
                {/* Name + Quick Mic Toggle Row */}
                <div className="flex items-center gap-2">
                  <input
                    id="lobby-display-name"
                    type="text"
                    maxLength={24}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Your display name..."
                    aria-label="Display Name"
                    className="flex-1 min-w-0 h-9 px-3.5 rounded-full bg-[#f4f9ff] border-2 border-[#111111] focus:bg-white outline-none text-xs font-bold text-[#111111] placeholder:text-[#666666]"
                  />

                  <button
                    type="button"
                    onClick={handleToggleMic}
                    title={micStatusText}
                    aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
                    className={`h-9 px-3 rounded-full border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center gap-1.5 cursor-pointer shrink-0 transition ${
                      micEnabled
                        ? 'bg-[#bae6fd] text-[#111111]'
                        : 'bg-[#fee2e2] text-[#b91c1c]'
                    }`}
                  >
                    {micEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                    <span className="text-[11px] font-extrabold">
                      {micEnabled ? 'Mic' : 'Muted'}
                    </span>
                    <span className="w-8 h-2 rounded-full bg-white border border-[#111111] overflow-hidden shrink-0">
                      <span
                        className="block h-full bg-[#22c55e] transition-all duration-75"
                        style={{ width: `${micEnabled ? Math.round(micLevel * 100) : 0}%` }}
                      />
                    </span>
                  </button>
                </div>

                {microphones.length > 1 && (
                  <select
                    value={selectedMicId}
                    onChange={(e) => handleMicDeviceChange(e.target.value)}
                    aria-label="Select microphone"
                    className="w-full h-8 px-3 rounded-xl bg-white border-2 border-[#111111] text-[11px] font-bold text-[#111111] outline-none"
                  >
                    {microphones.map((m, idx) => (
                      <option key={m.deviceId || idx} value={m.deviceId}>
                        {m.label || `Microphone ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                )}

                {/* Appearance Colors Studio */}
                <div className="rounded-xl bg-[#eaf5ff] border-2 border-[#111111] p-2.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#111111] flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-[#ff6b1a]" />
                      Appearance
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#111111] cursor-pointer">
                      <span>Custom</span>
                      <input
                        type="color"
                        value={currentHex}
                        onChange={(e) => handleColorSelect(activeSlot.key, e.target.value)}
                        aria-label={`Custom ${activeSlot.label} color`}
                        className="w-6 h-6 rounded-lg bg-white border-2 border-[#111111] cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* Category Chips */}
                  <div className="flex flex-wrap gap-1">
                    {CUSTOMIZATION_SLOTS.map((slot) => {
                      const isActive = slot.key === activeSlot.key;
                      const slotColor = avatarConfig.colors[slot.key];
                      return (
                        <button
                          key={slot.key}
                          type="button"
                          onClick={() => setActiveSlotKey(slot.key)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold flex items-center gap-1 border-2 border-[#111111] cursor-pointer transition ${
                            isActive
                              ? 'bg-[#ffd500] text-[#111111] shadow-[1.5px_1.5px_0_#111111]'
                              : 'bg-white hover:bg-[#f4f9ff] text-[#222222]'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-[#111111] shrink-0"
                            style={{ backgroundColor: slotColor }}
                          />
                          {slot.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Swatch Row */}
                  <div className="grid grid-cols-8 gap-1.5">
                    {activeSlot.swatches.map((swatch) => {
                      const selected = currentHex.toLowerCase() === swatch.hex.toLowerCase();
                      return (
                        <button
                          key={swatch.hex}
                          type="button"
                          title={swatch.name}
                          aria-label={`${activeSlot.label}: ${swatch.name}`}
                          onClick={() => handleColorSelect(activeSlot.key, swatch.hex)}
                          className={`h-6 rounded-lg border-2 cursor-pointer transition transform ${
                            selected
                              ? 'border-[#111111] ring-2 ring-[#ffd500] scale-105 shadow-[1.5px_1.5px_0_#111111]'
                              : 'border-[#111111]/45 hover:scale-105'
                          }`}
                          style={{ backgroundColor: swatch.hex }}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Sticky Action Footer */}
              <div className="shrink-0 flex flex-col gap-1 pt-0.5">
                {errorMsg && (
                  <p className="text-[11px] font-bold text-[#b91c1c] bg-[#fee2e2] border-2 border-[#111111] rounded-xl px-3 py-1 leading-snug">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="pix-btn w-full h-9 px-5 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] font-extrabold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
                >
                  {submitting
                    ? 'Entering Hangout Space...'
                    : mode === 'create'
                      ? 'Create & Enter Hangout'
                      : 'Join Hangout'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 overflow-hidden pix-sky-bg safe-px safe-pt safe-pb p-3 sm:p-5 flex items-center justify-center">
      <div className="w-full max-w-4xl max-h-[94dvh] pix-card rounded-3xl p-4 sm:p-5 flex flex-col gap-3.5 overflow-hidden">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="pix-btn inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-[#111111] px-3.5 py-1.5 rounded-full bg-white hover:bg-[#eaf5ff] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>

          <div className="text-center">
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#111111] leading-tight">
              {mode === 'create' ? 'Customize & Create Room' : `Join Room ${roomId}`}
            </h2>
            <p className="text-[11px] font-semibold text-[#444444]">
              {mode === 'create'
                ? 'Choose your avatar look and mic setup before opening the loft'
                : 'Pick your avatar and name before stepping into the Hangout Space'}
            </p>
          </div>

          <div className="w-16 hidden sm:block" />
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden pix-scroll grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch"
        >
          {/* Left: Live 3D Avatar Preview */}
          <div className="md:col-span-5 flex flex-col gap-2.5">
            <div className="h-[240px] sm:h-[295px] flex-1 min-h-[220px]">
              <AvatarPreviewCanvas avatarConfig={avatarConfig} />
            </div>

            {/* Character Model Switcher */}
            <div className="shrink-0 grid grid-cols-2 gap-2.5">
              {AVATAR_MODELS.map((model) => {
                const selected = avatarConfig.modelId === model.id;
                return (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() =>
                      setAvatarConfig((prev) => ({ ...prev, modelId: model.id }))
                    }
                    className={`pix-btn min-h-[40px] rounded-full font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer ${
                      selected
                        ? 'bg-[#ffd500] text-[#111111]'
                        : 'bg-white hover:bg-[#eaf5ff] text-[#111111]'
                    }`}
                  >
                    <UserCheck className="w-4 h-4" />
                    {model.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Name, Color Customization & Microphone */}
          <div className="md:col-span-7 min-h-0 overflow-y-auto pix-scroll pr-1 flex flex-col gap-2.5">
            {/* Display Name */}
            <div className="flex flex-col gap-1">
              <label
                htmlFor="lobby-display-name"
                className="text-[11px] font-extrabold uppercase tracking-wider text-[#222222]"
              >
                Display Name
              </label>
              <input
                id="lobby-display-name"
                type="text"
                maxLength={24}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Enter your name..."
                className="min-h-[42px] px-4 py-2 rounded-full bg-[#f4f9ff] border-2 border-[#111111] focus:bg-white outline-none text-sm font-bold text-[#111111] placeholder:text-[#666666]"
              />
            </div>

            {/* Avatar Color Customizer (Hair, Overshirt, Undershirt, Pants, Shoes) */}
            <div className="rounded-2xl bg-[#eaf5ff] border-2 border-[#111111] p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#111111] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#ff6b1a]" />
                  Appearance Colors
                </span>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-[#111111] cursor-pointer">
                  <span>Custom</span>
                  <input
                    type="color"
                    value={currentHex}
                    onChange={(e) => handleColorSelect(activeSlot.key, e.target.value)}
                    aria-label={`Custom ${activeSlot.label} color`}
                    className="w-7 h-7 rounded-lg bg-white border-2 border-[#111111] cursor-pointer"
                  />
                </label>
              </div>

              {/* Category Tabs */}
              <div className="flex flex-wrap gap-1.5">
                {CUSTOMIZATION_SLOTS.map((slot) => {
                  const isActive = slot.key === activeSlot.key;
                  const slotColor = avatarConfig.colors[slot.key];
                  return (
                    <button
                      key={slot.key}
                      type="button"
                      onClick={() => setActiveSlotKey(slot.key)}
                      className={`px-3 py-1.5 rounded-full text-xs font-extrabold flex items-center gap-1.5 border-2 border-[#111111] cursor-pointer transition ${
                        isActive
                          ? 'bg-[#ffd500] text-[#111111] shadow-[2px_2px_0_#111111]'
                          : 'bg-white hover:bg-[#f4f9ff] text-[#222222]'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-[#111111] shrink-0"
                        style={{ backgroundColor: slotColor }}
                      />
                      {slot.label}
                    </button>
                  );
                })}
              </div>

              {/* Curated Swatches for Selected Category */}
              <div className="grid grid-cols-8 gap-1.5 pt-0.5">
                {activeSlot.swatches.map((swatch) => {
                  const selected = currentHex.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      title={swatch.name}
                      aria-label={`${activeSlot.label}: ${swatch.name}`}
                      onClick={() => handleColorSelect(activeSlot.key, swatch.hex)}
                      className={`h-8 rounded-xl border-2 cursor-pointer transition transform ${
                        selected
                          ? 'border-[#111111] ring-2 ring-[#ffd500] scale-105 shadow-[2px_2px_0_#111111]'
                          : 'border-[#111111]/45 hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Microphone Preferences */}
            <div className="rounded-2xl bg-[#f4f9ff] border-2 border-[#111111] p-2.5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    className={`w-10 h-10 rounded-xl flex items-center justify-center border-2 border-[#111111] shadow-[2px_2px_0_#111111] cursor-pointer transition shrink-0 ${
                      micEnabled
                        ? 'bg-[#bae6fd] text-[#111111]'
                        : 'bg-[#fee2e2] text-[#b91c1c]'
                    }`}
                    aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
                  >
                    {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                  </button>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[#111111]">
                      {micEnabled ? 'Microphone On' : 'Microphone Muted'}
                    </div>
                    <div className="text-[11px] font-semibold text-[#555555] truncate">{micStatusText}</div>
                  </div>
                </div>

                {/* Live Input Meter */}
                <div className="w-20 h-2.5 rounded-full bg-white border border-[#111111] overflow-hidden shrink-0">
                  <div
                    className="h-full bg-[#22c55e] transition-all duration-75"
                    style={{ width: `${micEnabled ? Math.round(micLevel * 100) : 0}%` }}
                  />
                </div>
              </div>

              {microphones.length > 0 && (
                <select
                  value={selectedMicId}
                  onChange={(e) => handleMicDeviceChange(e.target.value)}
                  aria-label="Select microphone"
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white border-2 border-[#111111] text-xs font-bold text-[#111111] outline-none"
                >
                  {microphones.map((m, idx) => (
                    <option key={m.deviceId || idx} value={m.deviceId}>
                      {m.label || `Microphone ${idx + 1}`}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {errorMsg && (
              <p className="text-xs font-bold text-[#b91c1c] bg-[#fee2e2] border-2 border-[#111111] rounded-2xl px-3.5 py-2.5">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="pix-btn mt-auto w-full min-h-[44px] px-6 py-2.5 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] font-extrabold text-sm sm:text-base cursor-pointer disabled:opacity-50"
            >
              {submitting
                ? 'Entering Hangout Space...'
                : mode === 'create'
                  ? 'Create & Enter Hangout'
                  : 'Join Hangout'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
