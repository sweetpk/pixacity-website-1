import { PROXIMITY_VOICE_CONFIG } from '../config/networkConfig.js';

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function isEarpieceLabel(label) {
  return /\b(earpiece|handset|receiver)\b/i.test(label || '');
}

function isSpeakerphoneLabel(label) {
  return /\b(speakerphone|speaker)\b/i.test(label || '');
}

function isHeadsetLabel(label) {
  return /\b(headset|headphone|bluetooth|buds|airpods|earbuds|wired)\b/i.test(label || '');
}

/**
 * Web Audio + WebRTC Voice Engine
 *
 * Handles:
 *  - Microphone capture & device switching
 *  - Smooth spatial proximity attenuation + stereo panning
 *  - Global voice mode override
 *  - Local & remote speaking RMS detection
 *  - Master volume & speaker deafen + output sinkId where supported
 */
export class VoiceEngine {
  constructor() {
    this.audioContext = null;
    this.masterGain = null;

    this.localStream = null;
    this.localSource = null;
    this.localAnalyser = null;
    this.localDataArray = null;

    this.micEnabled = true;
    this.speakerMuted = false;
    this.masterVolume = 1.0;
    this.selectedMicId = '';
    this.selectedSpeakerId = '';
    this.permissionStatus = 'prompt'; // 'granted' | 'denied' | 'unavailable' | 'prompt'

    /** @type {Map<string, { stream: MediaStream, audioEl: HTMLAudioElement, source: MediaStreamAudioSourceNode, gainNode: GainNode, pannerNode: StereoPannerNode, analyser: AnalyserNode, dataArray: Uint8Array }>} */
    this.remotePeers = new Map();
    this._peerAttachSeq = new Map();
    this.localMutedPeers = new Set();
    this._disposed = false;

    /** @type {{ stream: MediaStream, audioOnlyStream: MediaStream, audioEl: HTMLAudioElement, audioTrack: MediaStreamTrack, trackId: string } | null} */
    this.screenAudio = null;
    this._pendingScreenStream = null;
    this._pendingScreenAddTrack = null;
    this._unlockHandler = null;
    this._deviceChangeHandler = null;
    this._recoveryTimers = [];
  }

  _bindAudioUnlock() {
    if (typeof window === 'undefined' || this._unlockHandler) return;
    this._unlockHandler = () => {
      if (
        this.audioContext &&
        (this.audioContext.state === 'suspended' || this.audioContext.state === 'interrupted')
      ) {
        this.audioContext.resume().catch(() => {});
      }
      this.screenAudio?.audioEl?.play?.().catch(() => {});
      for (const entry of this.remotePeers.values()) {
        entry.audioEl?.play?.().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', this._unlockHandler, { passive: true });
    window.addEventListener('touchstart', this._unlockHandler, { passive: true });
    window.addEventListener('touchend', this._unlockHandler, { passive: true });
    window.addEventListener('click', this._unlockHandler, { passive: true });
    window.addEventListener('keydown', this._unlockHandler, { passive: true });
  }

  _unbindAudioUnlock() {
    if (typeof window === 'undefined' || !this._unlockHandler) return;
    window.removeEventListener('pointerdown', this._unlockHandler);
    window.removeEventListener('touchstart', this._unlockHandler);
    window.removeEventListener('touchend', this._unlockHandler);
    window.removeEventListener('click', this._unlockHandler);
    window.removeEventListener('keydown', this._unlockHandler);
    this._unlockHandler = null;
  }

  _bindDeviceChange() {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.addEventListener ||
      this._deviceChangeHandler
    ) {
      return;
    }
    this._deviceChangeHandler = () => {
      this._scheduleRecovery();
    };
    navigator.mediaDevices.addEventListener('devicechange', this._deviceChangeHandler);
  }

  _unbindDeviceChange() {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.removeEventListener ||
      !this._deviceChangeHandler
    ) {
      return;
    }
    navigator.mediaDevices.removeEventListener('devicechange', this._deviceChangeHandler);
    this._deviceChangeHandler = null;
  }

  _clearRecoveryTimers() {
    for (const tid of this._recoveryTimers) {
      clearTimeout(tid);
    }
    this._recoveryTimers = [];
  }

  recoverPlayback(forceRebind = false) {
    if (
      this.audioContext &&
      (this.audioContext.state === 'suspended' || this.audioContext.state === 'interrupted')
    ) {
      this.audioContext.resume().catch(() => {});
    }

    if (this.screenAudio?.audioEl) {
      const el = this.screenAudio.audioEl;
      if (forceRebind || el.paused) {
        if (forceRebind && this.screenAudio.audioOnlyStream) {
          el.srcObject = this.screenAudio.audioOnlyStream;
        }
        el.muted = this.speakerMuted;
        el.volume = Math.max(0, Math.min(1, this.masterVolume));
        el.play?.().catch(() => {});
      }
    }

    for (const entry of this.remotePeers.values()) {
      const el = entry.audioEl;
      if (!el) continue;
      if (forceRebind || el.paused) {
        if (forceRebind && entry.stream) {
          el.srcObject = entry.stream;
        }
        el.play?.().catch(() => {});
      }
    }
  }

  _scheduleRecovery() {
    this._clearRecoveryTimers();
    this.recoverPlayback(false);
    if (typeof setTimeout === 'function') {
      this._recoveryTimers.push(
        setTimeout(() => this.recoverPlayback(true), 280),
        setTimeout(() => this.recoverPlayback(true), 900)
      );
    }
  }

  async ensureAudioContext() {
    if (!this.audioContext) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.audioContext = new AudioCtx();
      this.audioContext.onstatechange = () => {
        if (
          this.audioContext &&
          (this.audioContext.state === 'suspended' || this.audioContext.state === 'interrupted')
        ) {
          this.audioContext.resume().catch(() => {});
        }
      };
      this.masterGain = this.audioContext.createGain();
      this.masterGain.gain.value = this.speakerMuted ? 0 : this.masterVolume;
      this.masterGain.connect(this.audioContext.destination);
      if (this.selectedSpeakerId && typeof this.audioContext.setSinkId === 'function') {
        this.audioContext.setSinkId(this.selectedSpeakerId).catch(() => {});
      }
      this._bindAudioUnlock();
      this._bindDeviceChange();
    }
    if (this.audioContext.state === 'suspended' || this.audioContext.state === 'interrupted') {
      await this.audioContext.resume().catch(() => {});
    }
    return this.audioContext;
  }

  async acquireMicrophone(deviceId = '', options = {}) {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.permissionStatus = 'unavailable';
      return { stream: null, error: 'Microphone API is not supported in this browser.' };
    }

    try {
      let chosenId = deviceId || '';
      const constraints = {
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(chosenId ? { deviceId: { exact: chosenId } } : {}),
        },
        video: false,
      };
      let nextStream = await navigator.mediaDevices.getUserMedia(constraints);

      if (!chosenId && options?.preferSpeakerphone && navigator.mediaDevices?.enumerateDevices) {
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const audioInputs = devices.filter((d) => d.kind === 'audioinput');
          const currentLabel = nextStream.getAudioTracks()[0]?.label || '';
          const hasHeadset = audioInputs.some((d) => isHeadsetLabel(d.label));
          const speakerMic = audioInputs.find((d) => isSpeakerphoneLabel(d.label));
          if (!hasHeadset && speakerMic && !isSpeakerphoneLabel(currentLabel)) {
            const spkStream = await navigator.mediaDevices.getUserMedia({
              audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
                deviceId: { exact: speakerMic.deviceId },
              },
              video: false,
            });
            for (const t of nextStream.getTracks()) t.stop();
            nextStream = spkStream;
            chosenId = speakerMic.deviceId;
          }
        } catch {
          // Keep initially acquired microphone stream if speakerphone selection fails
        }
      }

      if (this.localStream) {
        for (const t of this.localStream.getTracks()) t.stop();
      }
      this.localStream = nextStream;
      this.selectedMicId =
        chosenId || nextStream.getAudioTracks()[0]?.getSettings()?.deviceId || 'default';
      this.permissionStatus = 'granted';

      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = this.micEnabled;
      }

      const ctx = await this.ensureAudioContext();
      this.localSource?.disconnect();
      this.localSource = ctx.createMediaStreamSource(this.localStream);
      this.localAnalyser = ctx.createAnalyser();
      this.localAnalyser.fftSize = 256;
      this.localDataArray = new Uint8Array(this.localAnalyser.frequencyBinCount);
      this.localSource.connect(this.localAnalyser);

      // Recover playback across mobile OS audio route switches (e.g., Samsung OneUI HAL)
      this._scheduleRecovery();

      return { stream: this.localStream, error: null };
    } catch (err) {
      const isDenied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      this.permissionStatus = isDenied ? 'denied' : 'unavailable';
      this.micEnabled = false;
      return {
        stream: null,
        error: isDenied
          ? 'Microphone permission was denied. You can still listen and explore.'
          : 'No usable microphone detected.',
      };
    }
  }

  async enumerateDevices(options = {}) {
    if (!navigator.mediaDevices?.enumerateDevices) {
      return { microphones: [], speakers: [], supportsSinkId: false };
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    let microphones = devices.filter((d) => d.kind === 'audioinput');
    if (options?.isMobile) {
      const nonEarpiece = microphones.filter(
        (d) => !(isEarpieceLabel(d.label) && !isHeadsetLabel(d.label))
      );
      if (nonEarpiece.length > 0) {
        microphones = nonEarpiece;
      }
    }
    const speakers = devices.filter((d) => d.kind === 'audiooutput');
    const supportsSinkId =
      typeof HTMLMediaElement !== 'undefined' &&
      'setSinkId' in HTMLMediaElement.prototype;
    return { microphones, speakers, supportsSinkId };
  }

  setMicEnabled(enabled) {
    this.micEnabled = Boolean(enabled) && Boolean(this.localStream);
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = this.micEnabled;
      }
    }
    return this.micEnabled;
  }

  setSpeakerMuted(muted) {
    this.speakerMuted = Boolean(muted);
    if (this.masterGain && this.audioContext) {
      this.masterGain.gain.setTargetAtTime(
        this.speakerMuted ? 0 : this.masterVolume,
        this.audioContext.currentTime,
        0.04
      );
    }
    if (this.screenAudio?.audioEl) {
      this.screenAudio.audioEl.muted = this.speakerMuted;
    }
  }

  setMasterVolume(vol) {
    const n = Number(vol);
    this.masterVolume = Number.isFinite(n) ? Math.max(0, Math.min(1.5, n)) : 1;
    if (this.masterGain && this.audioContext && !this.speakerMuted) {
      this.masterGain.gain.setTargetAtTime(
        this.masterVolume,
        this.audioContext.currentTime,
        0.04
      );
    }
    if (this.screenAudio?.audioEl) {
      this.screenAudio.audioEl.volume = Math.max(0, Math.min(1, this.masterVolume));
    }
  }

  async setSpeakerDevice(deviceId) {
    this.selectedSpeakerId = deviceId || '';
    if (this.audioContext && typeof this.audioContext.setSinkId === 'function' && deviceId) {
      try {
        await this.audioContext.setSinkId(deviceId);
      } catch {
        // Fallback silently if browser blocks sink switching
      }
    }
    if (
      this.screenAudio?.audioEl &&
      typeof this.screenAudio.audioEl.setSinkId === 'function' &&
      deviceId
    ) {
      this.screenAudio.audioEl.setSinkId(deviceId).catch(() => {});
    }
  }

  setPeerLocalMuted(peerId, muted) {
    if (!peerId) return;
    if (muted) {
      this.localMutedPeers.add(peerId);
    } else {
      this.localMutedPeers.delete(peerId);
    }
    const entry = this.remotePeers.get(peerId);
    if (entry && this.audioContext) {
      const now = this.audioContext.currentTime;
      entry.gainNode.gain.setTargetAtTime(
        muted ? 0 : 1.0,
        now,
        PROXIMITY_VOICE_CONFIG.smoothingSeconds
      );
    }
  }

  isPeerLocalMuted(peerId) {
    return this.localMutedPeers.has(peerId);
  }

  getLocalMutedPeers() {
    return Array.from(this.localMutedPeers);
  }

  async attachRemotePeer(peerId, stream) {
    if (!peerId || this._disposed) return;
    if (!stream) {
      this.detachRemotePeer(peerId);
      return;
    }
    this.detachRemotePeer(peerId, { clearLocalMute: false });
    const seq = (this._peerAttachSeq.get(peerId) || 0) + 1;
    this._peerAttachSeq.set(peerId, seq);

    const ctx = await this.ensureAudioContext();
    if (this._disposed || ctx.state === 'closed' || this._peerAttachSeq.get(peerId) !== seq) {
      return;
    }

    // Critical Chrome WebRTC AudioContext workaround: attach to a muted <audio> element
    const audioEl = document.createElement('audio');
    audioEl.srcObject = stream;
    audioEl.muted = true;
    audioEl.playsInline = true;
    audioEl.play().catch(() => {});

    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const dataArray = new Uint8Array(analyser.frequencyBinCount);

    const gainNode = ctx.createGain();
    gainNode.gain.value = this.localMutedPeers.has(peerId) ? 0 : 1.0;

    const pannerNode = ctx.createStereoPanner();
    pannerNode.pan.value = 0.0;

    source.connect(analyser);
    analyser.connect(gainNode);
    gainNode.connect(pannerNode);
    pannerNode.connect(this.masterGain);

    this.remotePeers.set(peerId, {
      stream,
      audioEl,
      source,
      gainNode,
      pannerNode,
      analyser,
      dataArray,
    });
  }

  detachRemotePeer(peerId, { clearLocalMute = true } = {}) {
    if (peerId) {
      this._peerAttachSeq.set(peerId, (this._peerAttachSeq.get(peerId) || 0) + 1);
    }
    if (clearLocalMute) {
      this.localMutedPeers.delete(peerId);
    }
    const entry = this.remotePeers.get(peerId);
    if (!entry) return;
    try {
      entry.audioEl.srcObject = null;
      entry.source.disconnect();
      entry.analyser.disconnect();
      entry.gainNode.disconnect();
      entry.pannerNode.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    this.remotePeers.delete(peerId);
  }

  detachAllRemotePeers() {
    for (const peerId of Array.from(this.remotePeers.keys())) {
      this.detachRemotePeer(peerId);
    }
    this.localMutedPeers.clear();
  }

  releaseMicrophone() {
    try {
      this.localSource?.disconnect();
    } catch {
      // Ignore disconnect error
    }
    try {
      this.localAnalyser?.disconnect();
    } catch {
      // Ignore disconnect error
    }
    this.localSource = null;
    this.localAnalyser = null;
    this.localDataArray = null;
    if (this.localStream) {
      for (const t of this.localStream.getTracks()) {
        try {
          t.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      this.localStream = null;
    }
    this.micEnabled = false;
  }

  async attachScreenAudio(stream) {
    if (!stream) {
      this.detachScreenAudio();
      return;
    }

    const audioTrack =
      typeof stream.getAudioTracks === 'function'
        ? stream.getAudioTracks().find((t) => t.readyState !== 'ended')
        : null;

    if (!audioTrack) {
      this.detachScreenAudio();
      if (typeof stream.addEventListener === 'function') {
        const onAddTrack = () => {
          this.attachScreenAudio(stream);
        };
        this._pendingScreenStream = stream;
        this._pendingScreenAddTrack = onAddTrack;
        stream.addEventListener('addtrack', onAddTrack);
      }
      return;
    }

    if (
      this.screenAudio &&
      this.screenAudio.stream === stream &&
      this.screenAudio.trackId === audioTrack.id
    ) {
      return;
    }

    this.detachScreenAudio();

    const audioOnlyStream =
      typeof MediaStream !== 'undefined' ? new MediaStream([audioTrack]) : stream;

    this._bindAudioUnlock();
    this._bindDeviceChange();

    // Play non-spatial screen audio directly via DOM-mounted <audio> for reliable mobile/Safari output
    const audioEl = typeof document !== 'undefined' ? document.createElement('audio') : null;
    if (audioEl) {
      audioEl.playsInline = true;
      audioEl.autoplay = true;
      audioEl.setAttribute('playsinline', '');
      audioEl.setAttribute('webkit-playsinline', '');
      audioEl.style.cssText =
        'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-9999px;top:-9999px;';
      audioEl.muted = this.speakerMuted;
      audioEl.volume = Math.max(0, Math.min(1, this.masterVolume));
      if (this.selectedSpeakerId && typeof audioEl.setSinkId === 'function') {
        audioEl.setSinkId(this.selectedSpeakerId).catch(() => {});
      }
      if (document.body) {
        document.body.appendChild(audioEl);
      }
      audioEl.onloadedmetadata = () => {
        audioEl.play?.().catch(() => {});
      };
      audioEl.onpause = () => {
        if (this.screenAudio?.audioEl === audioEl && !this.speakerMuted) {
          setTimeout(() => {
            if (this.screenAudio?.audioEl === audioEl && !this.speakerMuted) {
              audioEl.play?.().catch(() => {});
            }
          }, 150);
        }
      };
      audioEl.srcObject = audioOnlyStream;
      audioEl.play?.().catch(() => {});
    }

    audioTrack.onunmute = () => {
      audioEl?.play?.().catch(() => {});
    };

    this.screenAudio = {
      stream,
      audioOnlyStream,
      audioEl,
      audioTrack,
      trackId: audioTrack.id,
    };
  }

  detachScreenAudio() {
    if (this._pendingScreenStream && this._pendingScreenAddTrack) {
      try {
        this._pendingScreenStream.removeEventListener('addtrack', this._pendingScreenAddTrack);
      } catch {
        // Ignore cleanup errors
      }
    }
    this._pendingScreenStream = null;
    this._pendingScreenAddTrack = null;

    const entry = this.screenAudio;
    if (!entry) return;
    try {
      if (entry.audioTrack) entry.audioTrack.onunmute = null;
      if (entry.audioEl) {
        entry.audioEl.onloadedmetadata = null;
        entry.audioEl.onpause = null;
        entry.audioEl.srcObject = null;
        if (entry.audioEl.parentNode) {
          entry.audioEl.parentNode.removeChild(entry.audioEl);
        }
      }
    } catch {
      // Ignore disconnect errors
    }
    this.screenAudio = null;
  }

  updateSpatialAudio(localPose, remotePositions, roomVoiceMode = 'proximity') {
    if (!this.audioContext) return;
    const now = this.audioContext.currentTime;
    const { refDistance, maxDistance, smoothingSeconds } = PROXIMITY_VOICE_CONFIG;

    const rightX = Math.cos(localPose.listenerYaw);
    const rightZ = -Math.sin(localPose.listenerYaw);

    for (const [peerId, entry] of this.remotePeers.entries()) {
      if (this.localMutedPeers.has(peerId)) {
        entry.gainNode.gain.setTargetAtTime(0, now, smoothingSeconds);
        entry.pannerNode.pan.setTargetAtTime(0.0, now, smoothingSeconds);
        continue;
      }
      if (roomVoiceMode === 'global') {
        entry.gainNode.gain.setTargetAtTime(1.0, now, smoothingSeconds);
        entry.pannerNode.pan.setTargetAtTime(0.0, now, smoothingSeconds);
        continue;
      }

      const rPos = remotePositions.get(peerId);
      if (!rPos) {
        entry.gainNode.gain.setTargetAtTime(0.6, now, smoothingSeconds);
        entry.pannerNode.pan.setTargetAtTime(0.0, now, smoothingSeconds);
        continue;
      }

      const dx = rPos.x - localPose.x;
      const dy = (rPos.y - localPose.y) * 0.5;
      const dz = rPos.z - localPose.z;
      const dist = Math.hypot(dx, dy, dz);

      const atten = 1.0 - smoothstep(refDistance, maxDistance, dist);
      const gain = atten * atten;

      const lateral = dist > 0.2 ? (dx * rightX + dz * rightZ) / dist : 0;
      const pan = Math.max(-0.85, Math.min(0.85, lateral * 0.85));

      entry.gainNode.gain.setTargetAtTime(gain, now, smoothingSeconds);
      entry.pannerNode.pan.setTargetAtTime(pan, now, smoothingSeconds);
    }
  }

  sampleSpeakingLevels() {
    const levels = { localLevel: 0, localSpeaking: false, remoteSpeaking: new Map() };

    if (this.localAnalyser && this.localDataArray && this.micEnabled) {
      this.localAnalyser.getByteTimeDomainData(this.localDataArray);
      let sum = 0;
      for (let i = 0; i < this.localDataArray.length; i += 1) {
        const norm = (this.localDataArray[i] - 128) / 128;
        sum += norm * norm;
      }
      const rms = Math.sqrt(sum / this.localDataArray.length);
      levels.localLevel = Math.min(1, rms * 5.0);
      levels.localSpeaking = rms > 0.025;
    }

    for (const [peerId, entry] of this.remotePeers.entries()) {
      entry.analyser.getByteTimeDomainData(entry.dataArray);
      let sum = 0;
      for (let i = 0; i < entry.dataArray.length; i += 1) {
        const norm = (entry.dataArray[i] - 128) / 128;
        sum += norm * norm;
      }
      const rms = Math.sqrt(sum / entry.dataArray.length);
      levels.remoteSpeaking.set(peerId, rms > 0.022);
    }

    return levels;
  }

  dispose() {
    this._disposed = true;
    this._unbindAudioUnlock();
    this._unbindDeviceChange();
    this._clearRecoveryTimers();
    this.detachScreenAudio();
    this.detachAllRemotePeers();
    this.releaseMicrophone();
    try {
      this.masterGain?.disconnect();
    } catch {
      // Ignore disconnect error
    }
    this.masterGain = null;
    if (this.audioContext) {
      this.audioContext.onstatechange = null;
      this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
  }
}
