import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Dices,
  Mic,
  MicOff,
  Palette,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  AVATAR_MODELS,
  CUSTOMIZATION_SLOTS,
} from '../../config/avatars.js';
import { appSound } from '../../media/AppSoundEngine.js';
import { AvatarPreviewCanvas } from './AvatarPreviewCanvas.jsx';
import { SkyStageBackdrop } from './SkyStageBackdrop.jsx';
import {
  OUTFIT_PRESETS,
  generateRandomAvatarColors,
  loadSavedProfile,
  savePlayerProfile,
} from './avatarPresets.js';

function isLightHex(hex) {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 165;
}

function MicEqualizer({ level = 0, active = false, compact = false }) {
  const weights = [0.5, 0.85, 1.0, 0.78, 0.45];
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-end ${compact ? 'gap-[2px] h-3.5' : 'gap-[3px] h-5'} shrink-0`}
    >
      {weights.map((w, idx) => {
        const pct = active ? Math.max(22, Math.min(100, Math.round(level * 135 * w))) : 18;
        const barColor = !active
          ? '#cbd5e1'
          : level > 0.14
            ? idx % 2 === 0
              ? '#0ea5e9'
              : '#22c55e'
            : '#64748b';
        return (
          <span
            key={idx}
            className={`pix-eq-bar rounded-full border border-[#111111]/25 ${compact ? 'w-[3px]' : 'w-[4px]'}`}
            style={{
              height: `${pct}%`,
              backgroundColor: barColor,
            }}
          />
        );
      })}
    </span>
  );
}

function isPresetActive(colors, presetColors) {
  return CUSTOMIZATION_SLOTS.every(
    (s) => (colors[s.key] || '').toLowerCase() === (presetColors[s.key] || '').toLowerCase()
  );
}

export function PreJoinLobby({
  mode = 'create',
  roomId = '',
  device,
  voiceEngine,
  onBack,
  onEnterRoom,
  initialError = '',
}) {
  const savedProfileRef = useRef(null);
  if (!savedProfileRef.current) {
    savedProfileRef.current = loadSavedProfile();
  }

  const [displayName, setDisplayName] = useState(savedProfileRef.current.name);
  const [avatarConfig, setAvatarConfig] = useState(savedProfileRef.current.avatar);
  const [activeSlotKey, setActiveSlotKey] = useState('hair');
  const [studioTab, setStudioTab] = useState('colors');
  const [reactionKey, setReactionKey] = useState(0);
  const [micEnabled, setMicEnabled] = useState(true);
  const [microphones, setMicrophones] = useState([]);
  const [selectedMicId, setSelectedMicId] = useState('');
  const [micStatusText, setMicStatusText] = useState('Checking microphone...');
  const [micLevel, setMicLevel] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(initialError);

  const meterTimerRef = useRef(null);
  const micEnabledRef = useRef(micEnabled);
  micEnabledRef.current = micEnabled;
  const isCompact = Boolean(device?.isCompactLandscape);
  const isSpeaking = micEnabled && micLevel > 0.12;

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
      if (!micEnabledRef.current) {
        setMicLevel((prev) => (prev === 0 ? prev : 0));
        return;
      }
      const { localLevel } = voiceEngine.sampleSpeakingLevels();
      const quantized = Math.round(Math.min(1, Math.max(0, localLevel)) * 20) / 20;
      setMicLevel((prev) => (prev === quantized ? prev : quantized));
    }, 80);

    return () => {
      active = false;
      if (meterTimerRef.current) clearInterval(meterTimerRef.current);
    };
  }, [device?.isMobileDevice, voiceEngine]);

  // Debounce profile persistence so typing / dragging color picker never stalls low-end phones
  useEffect(() => {
    const tid = window.setTimeout(() => {
      savePlayerProfile({ name: displayName, avatar: avatarConfig });
    }, 300);
    return () => window.clearTimeout(tid);
  }, [avatarConfig, displayName]);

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

  const handleModelSwitch = (modelId) => {
    if (avatarConfig.modelId === modelId) return;
    setAvatarConfig((prev) => ({ ...prev, modelId }));
    setReactionKey((k) => k + 1);
    appSound.playToggle(true);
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

  const handleApplyPreset = (preset) => {
    setAvatarConfig((prev) => ({
      ...prev,
      colors: { ...preset.colors },
    }));
    setReactionKey((k) => k + 1);
    appSound.playToggle(true);
  };

  const handleRandomize = () => {
    setAvatarConfig((prev) => ({
      ...prev,
      colors: generateRandomAvatarColors(),
    }));
    setReactionKey((k) => k + 1);
    appSound.playToggle(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    const trimmed = displayName.trim();
    if (!trimmed) {
      setErrorMsg('Please enter a display name before entering the room.');
      return;
    }

    savePlayerProfile({ name: trimmed.slice(0, 24), avatar: avatarConfig });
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
  const activeSwatchName =
    activeSlot.swatches.find((sw) => sw.hex.toLowerCase() === currentHex.toLowerCase())?.name ||
    currentHex.toUpperCase();

  if (isCompact) {
    return (
      <div className="fixed inset-0 safe-px safe-pt safe-pb p-2 pb-3 pr-2.5 flex items-center justify-center overflow-hidden">
        <SkyStageBackdrop variant="studio" compact />

        <div className="relative z-10 w-full max-w-4xl h-full max-h-[386px] pix-card pix-stage-yellow rounded-2xl bg-[#fff9ec]/97 p-2.5 flex flex-col gap-1.5 overflow-hidden pix-enter-up">
          {/* Compact Single-Line Header */}
          <div className="shrink-0 flex items-center justify-between gap-2 pb-0.5 pr-0.5">
            <button
              type="button"
              onClick={onBack}
              className="pix-btn h-8 inline-flex items-center gap-1 text-xs font-extrabold text-[#111111] px-3 rounded-full bg-white hover:bg-[#eaf5ff] cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>

            <h2 className="font-display text-base font-black text-[#111111] truncate">
              {mode === 'create' ? 'Avatar Studio' : `Join ${roomId}`}
            </h2>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleToggleMic}
                title={micStatusText}
                aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
                className={`h-8 px-2.5 rounded-full border-2 border-[#111111] shadow-[2px_2px_0_#111111] inline-flex items-center gap-1.5 cursor-pointer transition ${
                  micEnabled ? 'bg-[#bae6fd] text-[#111111]' : 'bg-[#fee2e2] text-[#b91c1c]'
                }`}
              >
                {micEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                <MicEqualizer level={micLevel} active={micEnabled} compact />
              </button>

              <span
                className={`inline-flex items-center px-2.5 h-8 rounded-full border-2 border-[#111111] text-[10px] font-extrabold shrink-0 ${
                  mode === 'create'
                    ? 'bg-[#ffd500] text-[#111111]'
                    : 'bg-[#2a9aff] text-white'
                }`}
              >
                {mode === 'create' ? 'New Loft' : roomId}
              </span>
            </div>
          </div>

          {/* 2-Column Studio Body */}
          <form
            onSubmit={handleSubmit}
            className="flex-1 min-h-0 min-w-0 grid grid-cols-[0.82fr_1.18fr] gap-2.5 pb-1 pr-1"
          >
            {/* Left: Live 3D Avatar Preview + Boy/Girl Toggle */}
            <div className="flex flex-col gap-1.5 min-h-0 min-w-0">
              <div className="flex-1 min-h-0 min-w-0 overflow-hidden">
                <AvatarPreviewCanvas
                  avatarConfig={avatarConfig}
                  compact
                  displayName={displayName}
                  isHost={mode === 'create'}
                  micEnabled={micEnabled}
                  isSpeaking={isSpeaking}
                  reactionKey={reactionKey}
                  onRandomize={handleRandomize}
                />
              </div>

              <div className="shrink-0 grid grid-cols-2 gap-1.5">
                {AVATAR_MODELS.map((model) => {
                  const selected = avatarConfig.modelId === model.id;
                  return (
                    <button
                      key={model.id}
                      type="button"
                      data-no-sfx
                      onClick={() => handleModelSwitch(model.id)}
                      className={`pix-btn h-9 rounded-full font-extrabold text-xs flex items-center justify-center gap-1 cursor-pointer ${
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

            {/* Right: Name + Tabbed Appearance Card + Sticky Submit */}
            <div className="flex flex-col min-h-0 min-w-0 gap-1.5">
              {/* Name Input */}
              <div className="shrink-0 min-w-0 flex items-center gap-1.5">
                <input
                  id="lobby-display-name"
                  type="text"
                  maxLength={24}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your display name..."
                  aria-label="Display Name"
                  className="flex-1 min-w-0 h-9 px-3.5 rounded-full bg-white border-2 border-[#111111] focus:ring-2 focus:ring-[#2a9aff] outline-none text-xs font-extrabold text-[#111111] placeholder:text-[#64748b] placeholder:font-bold"
                />

                {microphones.length > 1 && (
                  <select
                    value={selectedMicId}
                    onChange={(e) => handleMicDeviceChange(e.target.value)}
                    aria-label="Select microphone"
                    className="w-[128px] min-[740px]:w-[152px] h-9 pl-2.5 pr-4 py-0 rounded-full bg-white border-2 border-[#111111] text-[10px] font-bold text-[#111111] outline-none shrink-0 whitespace-nowrap overflow-hidden text-ellipsis leading-[32px]"
                  >
                    {microphones.map((m, idx) => {
                      const raw = m.label || `Mic ${idx + 1}`;
                      const short = raw.length > 17 ? `${raw.slice(0, 15)}…` : raw;
                      return (
                        <option key={m.deviceId || idx} value={m.deviceId} title={raw}>
                          {short}
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>

              {/* Tabbed Appearance Card (Colors | Vibes) */}
              <div className="flex-1 min-h-0 rounded-2xl bg-[#eaf5ff] border-2 border-[#111111] p-2 flex flex-col gap-1.5 overflow-hidden">
                <div className="shrink-0 flex items-center justify-between gap-2">
                  {/* Segmented Toggle */}
                  <div className="inline-flex items-center p-0.5 rounded-full bg-white border-2 border-[#111111]">
                    <button
                      type="button"
                      onClick={() => setStudioTab('colors')}
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                        studioTab === 'colors'
                          ? 'bg-[#ffd500] text-[#111111]'
                          : 'text-[#475569] hover:text-[#111111]'
                      }`}
                    >
                      <Palette className="w-3 h-3" />
                      Colors
                    </button>
                    <button
                      type="button"
                      onClick={() => setStudioTab('presets')}
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                        studioTab === 'presets'
                          ? 'bg-[#ffd500] text-[#111111]'
                          : 'text-[#475569] hover:text-[#111111]'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      Outfits
                    </button>
                  </div>

                  {studioTab === 'colors' ? (
                    <label className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#111111] cursor-pointer">
                      <span>{activeSwatchName}</span>
                      <input
                        type="color"
                        value={currentHex}
                        onChange={(e) => handleColorSelect(activeSlot.key, e.target.value)}
                        aria-label={`Custom ${activeSlot.label} color`}
                        className="w-6 h-6 rounded-lg bg-white border-2 border-[#111111] cursor-pointer"
                      />
                    </label>
                  ) : (
                    <button
                      type="button"
                      data-no-sfx
                      onClick={handleRandomize}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#ffd500] border-[1.5px] border-[#111111] text-[10px] font-extrabold text-[#111111] cursor-pointer"
                    >
                      <Dices className="w-3 h-3" />
                      Surprise Me!
                    </button>
                  )}
                </div>

                {studioTab === 'colors' ? (
                  <div className="flex-1 min-h-0 flex flex-col justify-center gap-2 overflow-y-auto pix-scroll pr-0.5">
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
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold flex items-center gap-1 border-2 border-[#111111] cursor-pointer transition ${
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
                        const light = isLightHex(swatch.hex);
                        return (
                          <button
                            key={swatch.hex}
                            type="button"
                            title={swatch.name}
                            aria-label={`${activeSlot.label}: ${swatch.name}`}
                            onClick={() => handleColorSelect(activeSlot.key, swatch.hex)}
                            className={`h-7 rounded-lg border-2 flex items-center justify-center cursor-pointer transition transform ${
                              selected
                                ? 'border-[#111111] ring-2 ring-[#ffd500] scale-105 shadow-[1.5px_1.5px_0_#111111]'
                                : 'border-[#111111]/45 hover:scale-105'
                            }`}
                            style={{ backgroundColor: swatch.hex }}
                          >
                            {selected && (
                              <Check
                                className={`w-3.5 h-3.5 stroke-[3] ${
                                  light ? 'text-[#111111]' : 'text-white'
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 min-h-0 grid grid-cols-3 gap-1.5 overflow-y-auto pix-scroll pr-0.5 content-center">
                    {OUTFIT_PRESETS.map((preset, idx) => {
                      const active = isPresetActive(avatarConfig.colors, preset.colors);
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-no-sfx
                          aria-label={`Outfit preset ${idx + 1}`}
                          onClick={() => handleApplyPreset(preset)}
                          className={`rounded-xl border-2 border-[#111111] h-11 px-2 flex items-center justify-center gap-1 cursor-pointer transition ${
                            active
                              ? 'bg-[#ffd500] shadow-[2px_2px_0_#111111]'
                              : 'bg-white hover:bg-[#fff9d6]'
                          }`}
                        >
                          {['hair', 'overshirt', 'undershirt', 'pants', 'shoes'].map((k) => (
                            <span
                              key={k}
                              className="w-3.5 h-3.5 rounded-full border border-[#111111] shrink-0"
                              style={{ backgroundColor: preset.colors[k] }}
                            />
                          ))}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Sticky Action Footer */}
              <div className="shrink-0 flex flex-col gap-1 pb-0.5 pr-0.5">
                {errorMsg && (
                  <p className="text-[10px] font-bold text-[#b91c1c] bg-[#fee2e2] border-2 border-[#111111] rounded-xl px-2.5 py-1 leading-snug">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="pix-btn w-full h-10 px-5 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <span>
                    {submitting
                      ? 'Entering Hangout Space...'
                      : mode === 'create'
                        ? 'Create & Enter Loft'
                        : 'Join Room'}
                  </span>
                  {!submitting && <ArrowRight className="w-4 h-4 stroke-[2.5]" />}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 overflow-hidden safe-px safe-pt safe-pb p-3 sm:p-5 flex items-center justify-center">
      <SkyStageBackdrop variant="studio" />

      <div className="relative z-10 w-full max-w-5xl max-h-[94dvh] pix-card pix-stage-yellow rounded-3xl bg-[#fff9ec]/97 p-4 sm:p-6 flex flex-col gap-4 overflow-hidden pix-enter-up">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="pix-btn inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-[#111111] px-3.5 py-1.5 rounded-full bg-white hover:bg-[#eaf5ff] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>

          <div className="text-center min-w-0">
            <h2 className="font-display text-xl sm:text-2xl font-black text-[#111111] leading-tight truncate">
              {mode === 'create' ? 'Customize Your Avatar' : `Join Room ${roomId}`}
            </h2>
            <p className="text-[11px] sm:text-xs font-semibold text-[#475569] truncate">
              {mode === 'create'
                ? 'Style your look and check your mic before opening the loft'
                : 'Pick your avatar and name before stepping into the Hangout Space'}
            </p>
          </div>

          <span
            className={`hidden sm:inline-flex items-center px-3 py-1.5 rounded-full border-2 border-[#111111] shadow-[2px_2px_0_#111111] text-[11px] font-extrabold shrink-0 ${
              mode === 'create'
                ? 'bg-[#ffd500] text-[#111111]'
                : 'bg-[#2a9aff] text-white'
            }`}
          >
            {mode === 'create' ? 'New Private Loft' : `Room ${roomId}`}
          </span>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden pix-scroll grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5 items-stretch pb-1.5 pr-1"
        >
          {/* Left: Live 3D Avatar Preview Stage */}
          <div className="md:col-span-5 flex flex-col gap-2.5 min-h-0">
            <div className="h-[250px] sm:h-[320px] flex-1 min-h-[250px]">
              <AvatarPreviewCanvas
                avatarConfig={avatarConfig}
                displayName={displayName}
                isHost={mode === 'create'}
                micEnabled={micEnabled}
                isSpeaking={isSpeaking}
                reactionKey={reactionKey}
              />
            </div>

            {/* Character Model Switcher */}
            <div className="shrink-0 grid grid-cols-2 gap-2.5">
              {AVATAR_MODELS.map((model) => {
                const selected = avatarConfig.modelId === model.id;
                return (
                  <button
                    key={model.id}
                    type="button"
                    data-no-sfx
                    onClick={() => handleModelSwitch(model.id)}
                    className={`pix-btn min-h-[42px] rounded-full font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer ${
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

            {/* Surprise Me Randomizer */}
            <button
              type="button"
              data-no-sfx
              onClick={handleRandomize}
              className="pix-btn shrink-0 min-h-[40px] rounded-full bg-[#eaf5ff] hover:bg-[#bae6fd] text-[#111111] font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Dices className="w-4 h-4 text-[#0662d1]" />
              Surprise Me! Randomize Outfit
            </button>
          </div>

          {/* Right: Name, Vibe Presets, Color Studio & Mic Check */}
          <div className="md:col-span-7 min-h-0 overflow-y-auto pix-scroll pr-1.5 pb-1.5 flex flex-col gap-3">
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
                className="w-full min-h-[44px] px-4 py-2 rounded-full bg-white border-2 border-[#111111] focus:ring-2 focus:ring-[#2a9aff] outline-none text-sm font-extrabold text-[#111111] placeholder:text-[#64748b] placeholder:font-bold"
              />
            </div>

            {/* Outfit Presets Strip */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#222222] flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-[#ff6b1a]" />
                Outfit Presets
              </span>
              <div className="flex flex-wrap gap-2">
                {OUTFIT_PRESETS.map((preset, idx) => {
                  const active = isPresetActive(avatarConfig.colors, preset.colors);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-no-sfx
                      aria-label={`Outfit preset ${idx + 1}`}
                      onClick={() => handleApplyPreset(preset)}
                      className={`px-2.5 py-1.5 rounded-full border-2 border-[#111111] inline-flex items-center gap-1 cursor-pointer transition ${
                        active
                          ? 'bg-[#ffd500] shadow-[2px_2px_0_#111111] scale-[1.03]'
                          : 'bg-white hover:bg-[#fff9d6]'
                      }`}
                    >
                      {['hair', 'overshirt', 'undershirt', 'pants', 'shoes'].map((k) => (
                        <span
                          key={k}
                          className="w-3.5 h-3.5 rounded-full border border-[#111111]"
                          style={{ backgroundColor: preset.colors[k] }}
                        />
                      ))}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Avatar Color Customizer */}
            <div className="rounded-2xl bg-[#eaf5ff] border-2 border-[#111111] p-3 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#111111] flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-[#0662d1]" />
                  Appearance Colors
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-white border border-[#111111]/30 text-[#334155]">
                    {activeSwatchName}
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#111111] cursor-pointer">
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

              {/* Curated Swatches */}
              <div className="grid grid-cols-8 gap-1.5 pt-0.5">
                {activeSlot.swatches.map((swatch) => {
                  const selected = currentHex.toLowerCase() === swatch.hex.toLowerCase();
                  const light = isLightHex(swatch.hex);
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      title={swatch.name}
                      aria-label={`${activeSlot.label}: ${swatch.name}`}
                      onClick={() => handleColorSelect(activeSlot.key, swatch.hex)}
                      className={`h-8 rounded-xl border-2 flex items-center justify-center cursor-pointer transition transform ${
                        selected
                          ? 'border-[#111111] ring-2 ring-[#ffd500] scale-105 shadow-[2px_2px_0_#111111]'
                          : 'border-[#111111]/45 hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    >
                      {selected && (
                        <Check
                          className={`w-4 h-4 stroke-[3] ${
                            light ? 'text-[#111111]' : 'text-white'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Microphone Check Card */}
            <div className="rounded-2xl bg-white border-2 border-[#111111] p-3 flex flex-col gap-2">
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
                    <div className="text-[11px] font-semibold text-[#555555] truncate">
                      {micStatusText}
                    </div>
                  </div>
                </div>

                <div className="px-2.5 py-1.5 rounded-xl bg-[#f4f9ff] border border-[#111111]/25">
                  <MicEqualizer level={micLevel} active={micEnabled} />
                </div>
              </div>

              {microphones.length > 0 && (
                <select
                  value={selectedMicId}
                  onChange={(e) => handleMicDeviceChange(e.target.value)}
                  aria-label="Select microphone"
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-[#f4f9ff] border-2 border-[#111111] text-xs font-bold text-[#111111] outline-none"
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
              className="pix-btn mt-auto w-full min-h-[48px] px-6 py-3 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <span>
                {submitting
                  ? 'Entering Hangout Space...'
                  : mode === 'create'
                    ? 'Create & Enter Hangout'
                    : 'Step Into Room'}
              </span>
              {!submitting && <ArrowRight className="w-4 h-4 stroke-[2.6]" />}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
