import { PROXIMITY_VOICE_CONFIG } from '../config/networkConfig.js';

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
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

    /** @type {{ stream: MediaStream, audioOnlyStream: MediaStream, audioEl: HTMLAudioElement, audioTrack: MediaStreamTrack, trackId: string } | null} */
    this.screenAudio = null;
    this._pendingScreenStream = null;
    this._pendingScreenAddTrack = null;
    this._unlockHandler = null;
  }

  _bindAudioUnlock() {
    if (typeof window === 'undefined' || this._unlockHandler) return;
    this._unlockHandler = () => {
      if (this.audioContext && this.audioContext.state === 'suspended') {
        this.audioContext.resume().catch(() => {});
      }
      this.screenAudio?.audioEl?.play?.().catch(() => {});
      for (const entry of this.remotePeers.values()) {
        entry.audioEl?.play?.().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', this._unlockHandler, { passive: true });
    window.addEventListener('touchstart', this._unlockHandler, { passive: true });
    window.addEventListener('keydown', this._unlockHandler, { passive: true });
  }

  _unbindAudioUnlock() {
    if (typeof window === 'undefined' || !this._unlockHandler) return;
    window.removeEventListener('pointerdown', this._unlockHandler);
    window.removeEventListener('touchstart', this._unlockHandler);
    window.removeEventListener('keydown', this._unlockHandler);
    this._unlockHandler = null;
  }

  async ensureAudioContext() {
    if (!this.audioContext) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.audioContext = new AudioCtx();
      this.masterGain = this.audioContext.createGain();
      this.masterGain.gain.value = this.speakerMuted ? 0 : this.masterVolume;
      this.masterGain.connect(this.audioContext.destination);
      this._bindAudioUnlock();
    }
    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume().catch(() => {});
    }
    return this.audioContext;
  }

  async acquireMicrophone(deviceId = '') {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.permissionStatus = 'unavailable';
      return { stream: null, error: 'Microphone API is not supported in this browser.' };
    }

    try {
      const constraints = {
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        },
        video: false,
      };
      const nextStream = await navigator.mediaDevices.getUserMedia(constraints);

      if (this.localStream) {
        for (const t of this.localStream.getTracks()) t.stop();
      }
      this.localStream = nextStream;
      this.selectedMicId = deviceId || nextStream.getAudioTracks()[0]?.getSettings()?.deviceId || '';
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

  async enumerateDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) {
      return { microphones: [], speakers: [], supportsSinkId: false };
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    const microphones = devices.filter((d) => d.kind === 'audioinput');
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
    this.masterVolume = Math.max(0, Math.min(1.5, Number(vol) || 1));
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

  async attachRemotePeer(peerId, stream) {
    if (!stream) {
      this.detachRemotePeer(peerId);
      return;
    }
    this.detachRemotePeer(peerId);

    const ctx = await this.ensureAudioContext();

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
    gainNode.gain.value = 1.0;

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

  detachRemotePeer(peerId) {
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
    this._unbindAudioUnlock();
    this.detachScreenAudio();
    for (const peerId of Array.from(this.remotePeers.keys())) {
      this.detachRemotePeer(peerId);
    }
    if (this.localStream) {
      for (const t of this.localStream.getTracks()) t.stop();
      this.localStream = null;
    }
    if (this.audioContext) {
      this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
  }
}
