import { getIceServers } from '../config/networkConfig.js';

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
      return;
    }

    if (audioTrack && this.localMicStream) {
      this._sendStreamMeta(remotePeerId, this.localMicStream, 'mic');
      const sender = entry.pc.addTrack(audioTrack, this.localMicStream);
      entry.micSenders.push(sender);
    }
  }

  _syncScreenTracksForPeer(remotePeerId, entry) {
    for (const sender of entry.screenSenders) {
      try {
        entry.pc.removeTrack(sender);
      } catch {
        // Ignore removeTrack errors
      }
    }
    entry.screenSenders = [];

    if (!this.localScreenStream) return;

    this._sendStreamMeta(remotePeerId, this.localScreenStream, 'screen');
    for (const track of this.localScreenStream.getTracks()) {
      const sender = entry.pc.addTrack(track, this.localScreenStream);
      entry.screenSenders.push(sender);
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
      controlCh: null,
      stateCh: null,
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
        this.signaling.sendSignal(remotePeerId, { kind: 'ice-candidate', candidate });
      }
    };

    pc.onnegotiationneeded = async () => {
      try {
        entry.makingOffer = true;
        await pc.setLocalDescription();
        this.signaling.sendSignal(remotePeerId, {
          kind: 'description',
          description: pc.localDescription,
        });
      } catch (err) {
        console.warn('[PeerManager] negotiation error:', err);
      } finally {
        entry.makingOffer = false;
      }
    };

    pc.onconnectionstatechange = () => {
      this.callbacks.onPeerConnectionState?.(remotePeerId, pc.connectionState);
      if (pc.connectionState === 'failed') {
        try {
          pc.restartIce?.();
        } catch {
          // Ignore restartIce errors
        }
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams?.[0] || new MediaStream([event.track]);
      entry.remoteStreamsById.set(stream.id, stream);

      const metaKind =
        entry.remoteStreamKinds.get(stream.id) || entry.remoteTrackKinds.get(event.track.id);
      const isScreen =
        metaKind === 'screen' ||
        event.track.kind === 'video' ||
        stream.getVideoTracks().length > 0 ||
        (entry.screenStream && entry.screenStream.id === stream.id);

      if (isScreen) {
        entry.screenStream = stream;
        this.callbacks.onRemoteScreenStream?.(remotePeerId, stream);
        if (event.track.kind === 'video') {
          event.track.onended = () => {
            if (entry.screenStream === stream) {
              entry.screenStream = null;
              this.callbacks.onRemoteScreenStream?.(remotePeerId, null);
            }
          };
        }
      } else if (event.track.kind === 'audio') {
        entry.audioStream = stream;
        this.callbacks.onRemoteAudioStream?.(remotePeerId, stream);
      }
    };

    // Attach existing local media tracks
    const audioTrack = this.localMicStream?.getAudioTracks()[0] || null;
    if (audioTrack) {
      this._syncMicTrackForPeer(remotePeerId, entry, audioTrack);
    }
    if (this.localScreenStream) {
      this._syncScreenTracksForPeer(remotePeerId, entry);
    }
  }

  async handleSignal(fromPeerId, data) {
    if (!fromPeerId || !data) return;
    if (!this.peers.has(fromPeerId)) {
      this.connectToPeer(fromPeerId);
    }
    const entry = this.peers.get(fromPeerId);
    if (!entry) return;

    if (data.kind === 'stream-meta') {
      if (data.streamId && data.streamKind) {
        entry.remoteStreamKinds.set(data.streamId, data.streamKind);
      }
      if (Array.isArray(data.trackIds) && data.streamKind) {
        for (const tid of data.trackIds) {
          entry.remoteTrackKinds.set(tid, data.streamKind);
        }
      }

      if (data.streamKind === 'screen' && data.streamId) {
        const existingStream = entry.remoteStreamsById.get(data.streamId);
        if (existingStream && entry.audioStream?.id === data.streamId) {
          entry.audioStream = null;
          entry.screenStream = existingStream;
          this.callbacks.onRemoteAudioStream?.(fromPeerId, null);
          this.callbacks.onRemoteScreenStream?.(fromPeerId, existingStream);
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

        if (desc.type === 'offer') {
          await pc.setLocalDescription();
          this.signaling.sendSignal(fromPeerId, {
            kind: 'description',
            description: pc.localDescription,
          });
        }
      } else if (data.kind === 'ice-candidate' && data.candidate) {
        try {
          await pc.addIceCandidate(data.candidate);
        } catch (err) {
          if (!entry.ignoreOffer) {
            console.warn('[PeerManager] addIceCandidate warning:', err);
          }
        }
      }
    } catch (err) {
      entry.isSettingRemoteAnswerPending = false;
      console.warn('[PeerManager] handleSignal error:', err);
    }
  }

  sendToPeer(remotePeerId, packet, channelType = 'control') {
    const entry = this.peers.get(remotePeerId);
    const ch = channelType === 'state' ? entry?.stateCh : entry?.controlCh;
    if (ch && ch.readyState === 'open') {
      ch.send(JSON.stringify(packet));
      return true;
    }
    // Fallback over signaling relay while P2P DataChannel connects or behind strict NAT
    return this.signaling.sendRelayPacket(packet, remotePeerId);
  }

  broadcast(packet, channelType = 'control') {
    const encoded = JSON.stringify(packet);
    let anyFallback = false;

    for (const [remotePeerId, entry] of this.peers.entries()) {
      const ch = channelType === 'state' ? entry.stateCh : entry.controlCh;
      if (ch && ch.readyState === 'open') {
        ch.send(encoded);
      } else {
        anyFallback = true;
        this.signaling.sendRelayPacket(packet, remotePeerId);
      }
    }
    return !anyFallback;
  }

  disconnectPeer(remotePeerId) {
    const entry = this.peers.get(remotePeerId);
    if (!entry) return;
    try {
      entry.controlCh?.close();
      entry.stateCh?.close();
      entry.pc.close();
    } catch {
      // Ignore close errors
    }
    this.peers.delete(remotePeerId);
  }

  dispose() {
    for (const peerId of Array.from(this.peers.keys())) {
      this.disconnectPeer(peerId);
    }
  }
}
