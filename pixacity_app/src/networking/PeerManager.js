import { getIceServers } from '../config/networkConfig.js';

function serializeDescription(desc) {
  return desc ? { type: desc.type, sdp: desc.sdp } : null;
}

function serializeCandidate(cand) {
  if (!cand) return null;
  if (typeof cand.toJSON === 'function') return cand.toJSON();
  return {
    candidate: cand.candidate,
    sdpMid: cand.sdpMid,
    sdpMLineIndex: cand.sdpMLineIndex,
  };
}

/**
 * WebRTC Peer-to-Peer Mesh Manager (Perfect Negotiation + Dual DataChannels)
 *
 * Uses polite/impolite negotiation based on peerId ordering so two peers
 * never collide on simultaneous offers, and separates unreliable state updates
 * from reliable control/seat events.
 */
export class PeerManager {
  constructor(signalingClient, localPeerId, callbacks = {}) {
    this.signaling = signalingClient;
    this.localPeerId = localPeerId;
    this.callbacks = callbacks;

    this.iceServers = getIceServers();
    this.localMicStream = null;
    this.localScreenStream = null;

    /** @type {Map<string, { pc: RTCPeerConnection, polite: boolean, makingOffer: boolean, ignoreOffer: boolean, isSettingRemoteAnswerPending: boolean, controlCh: RTCDataChannel | null, stateCh: RTCDataChannel | null, micSenders: RTCRtpSender[], screenSenders: RTCRtpSender[], remoteStreamKinds: Map<string, string>, remoteTrackKinds: Map<string, string>, remoteStreamsById: Map<string, MediaStream>, screenStream: MediaStream | null, audioStream: MediaStream | null }>} */
    this.peers = new Map();
  }

  setLocalMicStream(stream) {
    this.localMicStream = stream || null;
    const audioTrack = this.localMicStream?.getAudioTracks()[0] || null;

    for (const [remotePeerId, entry] of this.peers.entries()) {
      this._syncMicTrackForPeer(remotePeerId, entry, audioTrack);
    }
  }

  setLocalScreenStream(stream) {
    this.localScreenStream = stream || null;

    for (const [remotePeerId, entry] of this.peers.entries()) {
      this._syncScreenTracksForPeer(remotePeerId, entry);
    }
  }

  _syncMicTrackForPeer(remotePeerId, entry, audioTrack) {
    if (entry.micSenders.length > 0 && audioTrack) {
      entry.micSenders[0].replaceTrack(audioTrack).catch(() => {});
      this._sendStreamMeta(remotePeerId, this.localMicStream, 'mic');
      return;
    }

    if (entry.micSenders.length > 0 && !audioTrack) {
      for (const sender of entry.micSenders) {
        try {
          entry.pc.removeTrack(sender);
        } catch {
          // Ignore removeTrack errors
        }
      }
      entry.micSenders = [];
      this._scheduleNegotiation(remotePeerId, entry);
      return;
    }

    if (audioTrack && this.localMicStream) {
      this._sendStreamMeta(remotePeerId, this.localMicStream, 'mic');
      const sender = entry.pc.addTrack(audioTrack, this.localMicStream);
      entry.micSenders.push(sender);
      this._scheduleNegotiation(remotePeerId, entry);
    }
  }

  _syncScreenTracksForPeer(remotePeerId, entry) {
    const hadSenders = entry.screenSenders.length > 0;
    const transceivers = entry.pc.getTransceivers?.() || [];
    for (const sender of entry.screenSenders) {
      try {
        entry.pc.removeTrack(sender);
      } catch {
        // Ignore removeTrack errors
      }
      try {
        const tr = transceivers.find((t) => t.sender === sender);
        if (tr && typeof tr.stop === 'function') {
          tr.stop();
        }
      } catch {
        // Ignore transceiver stop errors
      }
    }
    entry.screenSenders = [];

    if (!this.localScreenStream) {
      if (hadSenders) {
        this._scheduleNegotiation(remotePeerId, entry);
      }
      return;
    }

    this._sendStreamMeta(remotePeerId, this.localScreenStream, 'screen');
    for (const track of this.localScreenStream.getTracks()) {
      const sender = entry.pc.addTrack(track, this.localScreenStream);
      entry.screenSenders.push(sender);
    }
    this._applyScreenBitrateLimitsForPeer(entry);
    this._scheduleNegotiation(remotePeerId, entry);
  }

  _applyScreenBitrateLimits() {
    for (const entry of this.peers.values()) {
      this._applyScreenBitrateLimitsForPeer(entry);
    }
  }

  _applyScreenBitrateLimitsForPeer(entry) {
    if (!entry || entry.screenSenders.length === 0) return;
    const peerCount = Math.max(1, this.peers.size);
    const maxBitrate =
      peerCount <= 1
        ? 4_000_000
        : peerCount <= 2
          ? 2_800_000
          : peerCount <= 4
            ? 1_800_000
            : 1_100_000;

    for (const sender of entry.screenSenders) {
      if (sender.track?.kind !== 'video') continue;
      if (
        typeof sender.getParameters !== 'function' ||
        typeof sender.setParameters !== 'function'
      ) {
        continue;
      }
      try {
        const params = sender.getParameters() || {};
        if (!Array.isArray(params.encodings) || params.encodings.length === 0) {
          params.encodings = [{}];
        }
        params.encodings[0].maxBitrate = maxBitrate;
        params.encodings[0].maxFramerate = 30;
        params.encodings[0].scaleResolutionDownBy = 1.0;
        params.degradationPreference = 'maintain-resolution';
        sender.setParameters(params).catch(() => {});
      } catch {
        // Ignore setParameters errors
      }
    }
  }

  _scheduleNegotiation(remotePeerId, entry) {
    if (!entry || entry.negotiationScheduled || !this.peers.has(remotePeerId)) return;
    if (entry.pc.signalingState === 'closed') return;
    entry.negotiationScheduled = true;
    queueMicrotask(() => {
      entry.negotiationScheduled = false;
      this._negotiate(remotePeerId, entry);
    });
  }

  async _negotiate(remotePeerId, entry) {
    if (!entry || !this.peers.has(remotePeerId)) return;
    const { pc } = entry;
    if (pc.signalingState === 'closed') return;

    if (entry.makingOffer || pc.signalingState !== 'stable') {
      entry.pendingNegotiation = true;
      return;
    }

    try {
      entry.makingOffer = true;
      entry.pendingNegotiation = false;
      await pc.setLocalDescription();
      this.signaling.sendSignal(remotePeerId, {
        kind: 'description',
        description: serializeDescription(pc.localDescription),
      });
    } catch (err) {
      console.warn('[PeerManager] negotiation error:', err);
    } finally {
      entry.makingOffer = false;
      if (entry.pendingNegotiation && pc.signalingState === 'stable') {
        this._scheduleNegotiation(remotePeerId, entry);
      }
    }
  }

  _sendStreamMeta(remotePeerId, stream, kind) {
    if (!stream) return;
    this.signaling.sendSignal(remotePeerId, {
      kind: 'stream-meta',
      streamId: stream.id,
      streamKind: kind,
      trackIds: stream.getTracks().map((t) => t.id),
    });
  }

  connectToPeer(remotePeerId) {
    if (!remotePeerId || remotePeerId === this.localPeerId || this.peers.has(remotePeerId)) {
      return;
    }

    const polite = this.localPeerId < remotePeerId;
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });

    const entry = {
      pc,
      polite,
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      pendingNegotiation: false,
      negotiationScheduled: false,
      connectWatchdog: null,
      signalQueue: Promise.resolve(),
      pendingCandidates: [],
      controlCh: null,
      stateCh: null,
      lastRelayStateAt: 0,
      micSenders: [],
      screenSenders: [],
      remoteStreamKinds: new Map(),
      remoteTrackKinds: new Map(),
      remoteStreamsById: new Map(),
      screenStream: null,
      audioStream: null,
    };

    this.peers.set(remotePeerId, entry);

    const wireChannel = (ch, channelType) => {
      ch.onopen = () => {
        this.callbacks.onPeerChannelOpen?.(remotePeerId, channelType);
      };
      ch.onmessage = (event) => {
        let packet;
        try {
          packet = JSON.parse(event.data);
        } catch {
          return;
        }
        this.callbacks.onDataPacket?.(remotePeerId, packet, channelType);
      };
      ch.onclose = () => {
        if (channelType === 'control' && entry.controlCh === ch) entry.controlCh = null;
        if (channelType === 'state' && entry.stateCh === ch) entry.stateCh = null;
      };
    };

    if (!polite) {
      const controlCh = pc.createDataChannel('control', { ordered: true });
      const stateCh = pc.createDataChannel('state', { ordered: false, maxRetransmits: 0 });
      entry.controlCh = controlCh;
      entry.stateCh = stateCh;
      wireChannel(controlCh, 'control');
      wireChannel(stateCh, 'state');
    }

    pc.ondatachannel = (event) => {
      const ch = event.channel;
      if (ch.label === 'control') {
        entry.controlCh = ch;
        wireChannel(ch, 'control');
      } else if (ch.label === 'state') {
        entry.stateCh = ch;
        wireChannel(ch, 'state');
      }
    };

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) {
        this.signaling.sendSignal(remotePeerId, {
          kind: 'ice-candidate',
          candidate: serializeCandidate(candidate),
        });
      }
    };

    pc.onnegotiationneeded = () => {
      this._scheduleNegotiation(remotePeerId, entry);
    };

    pc.onconnectionstatechange = () => {
      this.callbacks.onPeerConnectionState?.(remotePeerId, pc.connectionState);
      if (pc.connectionState === 'connected' && entry.connectWatchdog) {
        clearTimeout(entry.connectWatchdog);
        entry.connectWatchdog = null;
      }
      if (pc.connectionState === 'failed') {
        try {
          pc.restartIce?.();
        } catch {
          // Ignore restartIce errors
        }
      }
    };

    entry.connectWatchdog = setTimeout(() => {
      entry.connectWatchdog = null;
      if (!this.peers.has(remotePeerId)) return;
      const st = pc.connectionState;
      if ((st === 'new' || st === 'disconnected') && pc.signalingState === 'stable') {
        this._scheduleNegotiation(remotePeerId, entry);
      }
    }, 3500);

    pc.ontrack = (event) => {
      const eventStream = event.streams?.[0] || null;
      const streamId = eventStream?.id || null;
      if (eventStream) {
        entry.remoteStreamsById.set(eventStream.id, eventStream);
      }

      const metaKind =
        (streamId && entry.remoteStreamKinds.get(streamId)) ||
        entry.remoteTrackKinds.get(event.track.id);
      const isScreen =
        metaKind === 'screen' ||
        event.track.kind === 'video' ||
        Boolean(eventStream && eventStream.getVideoTracks().length > 0) ||
        Boolean(entry.screenStream && streamId && entry.screenStream.id === streamId);

      if (isScreen) {
        let targetStream = eventStream;
        if (!targetStream) {
          if (!entry.screenStream) {
            entry.screenStream = new MediaStream();
          }
          if (!entry.screenStream.getTracks().some((t) => t.id === event.track.id)) {
            entry.screenStream.addTrack(event.track);
          }
          targetStream = entry.screenStream;
        } else {
          entry.screenStream = targetStream;
        }

        this.callbacks.onRemoteScreenStream?.(remotePeerId, targetStream);
        event.track.onunmute = () => {
          if (entry.screenStream === targetStream) {
            this.callbacks.onRemoteScreenStream?.(remotePeerId, targetStream);
          }
        };
        if (event.track.kind === 'video') {
          event.track.onended = () => {
            if (entry.screenStream === targetStream) {
              const hasLiveVideo = targetStream
                .getVideoTracks()
                .some((t) => t.readyState === 'live');
              if (!hasLiveVideo) {
                entry.screenStream = null;
                this.callbacks.onRemoteScreenStream?.(remotePeerId, null);
              }
            }
          };
        }
      } else if (event.track.kind === 'audio') {
        const targetAudio = eventStream || new MediaStream([event.track]);
        entry.remoteStreamsById.set(targetAudio.id, targetAudio);
        if (metaKind === 'mic' || !entry.audioStream || entry.audioStream.id === targetAudio.id) {
          entry.audioStream = targetAudio;
          this.callbacks.onRemoteAudioStream?.(remotePeerId, targetAudio);
        }
      }
    };

    // Attach existing local media tracks
    const audioTrack = this.localMicStream?.getAudioTracks()[0] || null;
    if (audioTrack) {
      this._syncMicTrackForPeer(remotePeerId, entry, audioTrack);
    }
    if (this.localScreenStream) {
      this._syncScreenTracksForPeer(remotePeerId, entry);
      this._applyScreenBitrateLimits();
    }
  }

  getRemoteScreenStream(remotePeerId) {
    const entry = this.peers.get(remotePeerId);
    if (!entry) return null;
    if (entry.screenStream) {
      const liveVideo = entry.screenStream
        .getVideoTracks()
        .some((t) => t.readyState === 'live');
      if (liveVideo) return entry.screenStream;
    }
    const receivers = entry.pc.getReceivers?.() || [];
    const liveTracks = [];
    for (const r of receivers) {
      const t = r.track;
      if (!t || t.readyState !== 'live') continue;
      if (t.kind === 'video') {
        liveTracks.push(t);
      } else if (t.kind === 'audio' && entry.remoteTrackKinds.get(t.id) === 'screen') {
        liveTracks.push(t);
      }
    }
    if (liveTracks.some((t) => t.kind === 'video')) {
      const stream = new MediaStream(liveTracks);
      entry.screenStream = stream;
      return stream;
    }
    return null;
  }

  handleSignal(fromPeerId, data) {
    if (!fromPeerId || !data) return Promise.resolve();
    if (!this.peers.has(fromPeerId)) {
      this.connectToPeer(fromPeerId);
    }
    const entry = this.peers.get(fromPeerId);
    if (!entry) return Promise.resolve();

    entry.signalQueue = (entry.signalQueue || Promise.resolve()).then(() =>
      this._processSignal(fromPeerId, entry, data)
    );
    return entry.signalQueue;
  }

  async _processSignal(fromPeerId, entry, data) {
    if (!entry || this.peers.get(fromPeerId) !== entry) return;

    if (data.kind === 'stream-meta') {
      if (data.streamId && data.streamKind) {
        entry.remoteStreamKinds.set(data.streamId, data.streamKind);
      }
      if (Array.isArray(data.trackIds) && data.streamKind) {
        for (const tid of data.trackIds) {
          entry.remoteTrackKinds.set(tid, data.streamKind);
        }
      }

      if (data.streamKind === 'screen') {
        let existingStream = data.streamId
          ? entry.remoteStreamsById.get(data.streamId)
          : null;
        if (!existingStream && Array.isArray(data.trackIds)) {
          for (const candidateStream of entry.remoteStreamsById.values()) {
            const hasTrack = candidateStream
              .getTracks()
              .some((t) => data.trackIds.includes(t.id));
            if (hasTrack) {
              existingStream = candidateStream;
              break;
            }
          }
        }
        if (existingStream) {
          if (entry.audioStream?.id === existingStream.id) {
            entry.audioStream = null;
            this.callbacks.onRemoteAudioStream?.(fromPeerId, null);
          }
          if (entry.screenStream !== existingStream) {
            entry.screenStream = existingStream;
            this.callbacks.onRemoteScreenStream?.(fromPeerId, existingStream);
          }
        }
      }
      return;
    }

    const { pc, polite } = entry;

    try {
      if (data.kind === 'description' && data.description) {
        const desc = data.description;
        const readyForOffer =
          !entry.makingOffer &&
          (pc.signalingState === 'stable' || entry.isSettingRemoteAnswerPending);
        const offerCollision = desc.type === 'offer' && !readyForOffer;

        entry.ignoreOffer = !polite && offerCollision;
        if (entry.ignoreOffer) return;

        entry.isSettingRemoteAnswerPending = desc.type === 'answer';
        await pc.setRemoteDescription(desc);
        entry.isSettingRemoteAnswerPending = false;

        if (entry.pendingCandidates.length > 0) {
          const queued = entry.pendingCandidates.splice(0, entry.pendingCandidates.length);
          for (const cand of queued) {
            try {
              await pc.addIceCandidate(cand);
            } catch (err) {
              if (!entry.ignoreOffer) {
                console.warn('[PeerManager] flush addIceCandidate warning:', err);
              }
            }
          }
        }

        if (desc.type === 'offer') {
          await pc.setLocalDescription();
          this.signaling.sendSignal(fromPeerId, {
            kind: 'description',
            description: serializeDescription(pc.localDescription),
          });
        }

        if (entry.pendingNegotiation && pc.signalingState === 'stable') {
          this._scheduleNegotiation(fromPeerId, entry);
        }
      } else if (data.kind === 'ice-candidate' && data.candidate) {
        if (!pc.remoteDescription) {
          if (entry.pendingCandidates.length < 128) {
            entry.pendingCandidates.push(data.candidate);
          }
        } else {
          try {
            await pc.addIceCandidate(data.candidate);
          } catch (err) {
            if (!entry.ignoreOffer) {
              console.warn('[PeerManager] addIceCandidate warning:', err);
            }
          }
        }
      }
    } catch (err) {
      entry.isSettingRemoteAnswerPending = false;
      console.warn('[PeerManager] handleSignal error:', err);
    }
  }

  getTransportMode(remotePeerId) {
    const entry = this.peers.get(remotePeerId);
    return entry?.stateCh?.readyState === 'open' ? 'UDP' : 'RELAY';
  }

  sendToPeer(remotePeerId, packet, channelType = 'control') {
    const entry = this.peers.get(remotePeerId);
    const ch = channelType === 'state' ? entry?.stateCh : entry?.controlCh;
    if (
      ch &&
      ch.readyState === 'open' &&
      (channelType === 'state'
        ? (ch.bufferedAmount || 0) < 16384
        : entry?.pc?.connectionState === 'connected')
    ) {
      try {
        ch.send(JSON.stringify(packet));
        return true;
      } catch {
        // Fall through to relay fallback if channel is closing
      }
    }
    const isState = channelType === 'state';
    if (isState && entry) {
      const now = performance.now();
      if (now - entry.lastRelayStateAt < 50) return false;
      entry.lastRelayStateAt = now;
    }
    // Fallback over signaling relay while P2P DataChannel connects or behind strict NAT
    return this.signaling.sendRelayPacket(packet, remotePeerId, { dropIfCongested: isState });
  }

  broadcast(packet, channelType = 'control') {
    const encoded = JSON.stringify(packet);
    let anyFallback = false;
    const isState = channelType === 'state';
    const now = isState ? performance.now() : 0;

    for (const [remotePeerId, entry] of this.peers.entries()) {
      const ch = isState ? entry.stateCh : entry.controlCh;
      let sentViaDc = false;
      if (
        ch &&
        ch.readyState === 'open' &&
        (isState
          ? (ch.bufferedAmount || 0) < 16384
          : entry.pc?.connectionState === 'connected')
      ) {
        try {
          ch.send(encoded);
          sentViaDc = true;
        } catch {
          sentViaDc = false;
        }
      }
      if (!sentViaDc) {
        anyFallback = true;
        if (isState) {
          if (now - entry.lastRelayStateAt < 50) continue;
          entry.lastRelayStateAt = now;
        }
        this.signaling.sendRelayPacket(packet, remotePeerId, { dropIfCongested: isState });
      }
    }
    return !anyFallback;
  }

  disconnectPeer(remotePeerId) {
    const entry = this.peers.get(remotePeerId);
    if (!entry) return;
    if (entry.connectWatchdog) {
      clearTimeout(entry.connectWatchdog);
      entry.connectWatchdog = null;
    }
    try {
      entry.controlCh?.close();
      entry.stateCh?.close();
      entry.pc.close();
    } catch {
      // Ignore close errors
    }
    this.peers.delete(remotePeerId);
    if (this.localScreenStream) {
      this._applyScreenBitrateLimits();
    }
  }

  dispose() {
    for (const peerId of Array.from(this.peers.keys())) {
      this.disconnectPeer(peerId);
    }
  }
}
