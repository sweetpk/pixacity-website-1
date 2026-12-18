import { Peer } from 'peerjs';
import { getIceServers, MAX_ROOM_PARTICIPANTS } from '../config/networkConfig.js';

const ROOM_WORDS = ['SUN', 'SKY', 'LOFT', 'CHAI', 'GLOW', 'WAVE', 'STAR', 'COZY', 'NOVA', 'PIXA'];
const PEER_PREFIX = 'pixacity-v1-';
const OPEN_TIMEOUT_MS = 15000;
const PING_INTERVAL_MS = 5000;
const JOIN_RETRY_MS = 1500;
const HEARTBEAT_MS = 2000;
const RELAY_STATE_MAX_BUFFERED = 4096;
const BUFFERED_EVENTS = new Set([
  'SIGNAL',
  'RELAY_PACKET',
  'PEER_JOINED',
  'PEER_LEFT',
  'HOST_CHANGED',
  'ROOM_SETTINGS_UPDATED',
  'ROOM_CLOSED',
  'KICKED',
  'CLOSE',
]);

function randomInt(max) {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % max;
  }
  return Math.floor(Math.random() * max);
}

function randomHex(byteCount = 5) {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(byteCount);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Math.random().toString(16).slice(2, 2 + byteCount * 2).padEnd(byteCount * 2, '0');
}

function generateRoomCode() {
  const word = ROOM_WORDS[randomInt(ROOM_WORDS.length)];
  const num = 1000 + randomInt(9000);
  return `${word}-${num}`;
}

function generatePeerId() {
  return `p_${randomHex(5)}`;
}

function sanitizeDisplayName(name) {
  const cleaned = String(name || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  return cleaned || 'Guest';
}

function sanitizeDeviceInfo(rawDevice) {
  const validTypes = new Set(['desktop', 'mobile', 'tablet']);
  const type = validTypes.has(rawDevice?.type) ? rawDevice.type : 'desktop';
  const label = String(rawDevice?.label || 'Desktop').slice(0, 24);
  return { type, label };
}

function sanitizeProfile(raw) {
  return {
    name: sanitizeDisplayName(raw?.name),
    avatar: raw?.avatar || null,
    micEnabled: Boolean(raw?.micEnabled),
    device: sanitizeDeviceInfo(raw?.device),
  };
}

/**
 * Serverless PeerJS signaling adapter for static hosts such as GitHub Pages.
 * Host runs the authoritative room broker under PeerJS ID `pixacity-v1-<ROOM_CODE>`,
 * mirroring `server/signalingServer.js` message contracts cleanly.
 */
export class PeerJSSignalingAdapter {
  constructor() {
    this.listeners = new Map();
    this.connected = false;
    this.peer = null;
    this.isHost = false;
    this.roomId = null;
    this.localPeerId = null;
    this.hostId = null;
    this.roomSettings = {
      locked: false,
      voiceMode: 'proximity',
      allowScreenShare: true,
    };

    // Host state: peerId -> { peerId, conn, joinedAt, profile }
    this.peers = new Map();
    // Guest state: DataConnection to host
    this.hostConn = null;
    this.closedCleanly = false;
    this.joinedAsGuest = false;
    this._unloadHandler = null;
    this._earlyQueue = [];
    this._flushScheduled = false;
    this._heartbeatTimer = null;
    this._joinRetryTimer = null;
    this._recoveryBound = false;
    this._onVisibilityOrOnline = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState &&
        document.visibilityState !== 'visible'
      ) {
        return;
      }
      if (
        !this.closedCleanly &&
        this.isHost &&
        this.peer &&
        !this.peer.destroyed &&
        this.peer.disconnected
      ) {
        try {
          this.peer.reconnect();
        } catch {
          // Ignore PeerJS signaling reconnect errors
        }
      }
    };
  }

  _bindRecoveryListeners() {
    if (this._recoveryBound) return;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibilityOrOnline);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this._onVisibilityOrOnline);
    }
    this._recoveryBound = true;
  }

  _unbindRecoveryListeners() {
    if (!this._recoveryBound) return;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisibilityOrOnline);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this._onVisibilityOrOnline);
    }
    this._recoveryBound = false;
  }

  _startHostHeartbeat() {
    if (this._heartbeatTimer) {
      clearInterval(this._heartbeatTimer);
    }
    this._heartbeatTimer = setInterval(() => {
      if (!this.isHost || this.closedCleanly) return;
      if (this.peer && !this.peer.destroyed && this.peer.disconnected) {
        try {
          this.peer.reconnect();
        } catch {
          // Ignore PeerJS signaling reconnect errors
        }
      }
      const now = Date.now();
      for (const [peerId, entry] of this.peers.entries()) {
        if (peerId === this.localPeerId || !entry.conn?.open) continue;
        try {
          entry.conn.send({ type: 'KEEPALIVE_PING', t: now });
        } catch {
          // Ignore keepalive send errors on closing channels
        }
      }
    }, HEARTBEAT_MS);
  }

  _canSendOnConn(conn, dropIfCongested) {
    if (!conn?.open) return false;
    if (!dropIfCongested) return true;
    return (conn.dataChannel?.bufferedAmount || 0) <= RELAY_STATE_MAX_BUFFERED;
  }

  flushEarlyEvents() {
    if (this._earlyQueue.length === 0) return;
    const pending = this._earlyQueue.splice(0, this._earlyQueue.length);
    for (const item of pending) {
      const set = this.listeners.get(item.type);
      if (set && set.size > 0) {
        this._emit(item.type, item.payload);
      } else if (this._earlyQueue.length < 200) {
        this._earlyQueue.push(item);
      }
    }
  }

  on(type, fn) {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type).add(fn);

    if (this._earlyQueue.some((item) => item.type === type) && !this._flushScheduled) {
      this._flushScheduled = true;
      queueMicrotask(() => {
        this._flushScheduled = false;
        this.flushEarlyEvents();
      });
    }

    return () => this.listeners.get(type)?.delete(fn);
  }

  _emit(type, payload) {
    const set = this.listeners.get(type);
    if (set && set.size > 0) {
      for (const fn of set) {
        try {
          fn(payload);
        } catch (err) {
          console.error('[PeerJSSignalingAdapter listener error]', err);
        }
      }
    } else if (BUFFERED_EVENTS.has(type) && this._earlyQueue.length < 200) {
      this._earlyQueue.push({ type, payload });
    }
    if (type !== '*') {
      const anySet = this.listeners.get('*');
      if (anySet) {
        for (const fn of anySet) {
          try {
            fn(payload);
          } catch (err) {
            console.error('[PeerJSSignalingAdapter * listener error]', err);
          }
        }
      }
    }
  }

  connect() {
    this.connected = true;
    this._emit('OPEN', {});
    return Promise.resolve();
  }

  _bindUnloadCleanup() {
    if (typeof window === 'undefined' || this._unloadHandler) return;
    this._unloadHandler = () => {
      if (this.isHost && this.roomId) {
        this._broadcastToGuests({
          type: 'ROOM_CLOSED',
          message: 'The host ended this hangout session.',
        });
      } else if (!this.isHost && this.hostConn?.open) {
        try {
          this.hostConn.send({ type: 'LEAVE_ROOM' });
        } catch {
          // Ignore unload send errors
        }
      }
    };
    window.addEventListener('beforeunload', this._unloadHandler);
  }

  _unbindUnloadCleanup() {
    if (typeof window !== 'undefined' && this._unloadHandler) {
      window.removeEventListener('beforeunload', this._unloadHandler);
      this._unloadHandler = null;
    }
  }

  _serializePeers() {
    return Array.from(this.peers.values()).map((p) => ({
      peerId: p.peerId,
      isHost: p.peerId === this.hostId,
      joinedAt: p.joinedAt,
      profile: p.profile,
    }));
  }

  _broadcastToGuests(payload, excludePeerId = null) {
    for (const [peerId, entry] of this.peers.entries()) {
      if (peerId === this.localPeerId || peerId === excludePeerId) continue;
      if (entry.conn?.open) {
        try {
          entry.conn.send(payload);
        } catch {
          // Ignore broken guest channel during cleanup
        }
      }
    }
  }

  _removeGuestPeer(peerId, reason = 'disconnected') {
    const existing = this.peers.get(peerId);
    if (!existing || peerId === this.localPeerId) return;
    this.peers.delete(peerId);

    const payload = {
      type: 'PEER_LEFT',
      peerId,
      reason,
    };
    this._emit('PEER_LEFT', payload);
    this._broadcastToGuests(payload);
  }

  _openHostPeer(roomId) {
    return new Promise((resolve, reject) => {
      const peer = new Peer(`${PEER_PREFIX}${roomId}`, {
        debug: 0,
        pingInterval: PING_INTERVAL_MS,
        config: { iceServers: getIceServers() },
      });

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            peer.destroy();
          } catch {
            // Ignore destroy errors
          }
          reject(new Error('Timed out connecting to Pixacity room directory.'));
        }
      }, OPEN_TIMEOUT_MS);

      peer.on('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(peer);
      });

    peer.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          peer.destroy();
        } catch {
          // Ignore destroy errors
        }
        const wrapped = new Error(err?.message || 'Failed to open room signaling peer.');
        wrapped.peerErrorType = err?.type;
        reject(wrapped);
      });
    });
  }

  _attachHostHandlers(peer) {
    peer.on('connection', (conn) => {
      let boundPeerId = null;

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'KEEPALIVE_PONG') {
          return;
        }

        if (msg.type === 'JOIN_ROOM') {
          if (boundPeerId && this.peers.has(boundPeerId)) {
            const existing = this.peers.get(boundPeerId);
            try {
              conn.send({
                type: 'ROOM_JOINED',
                roomId: this.roomId,
                peerId: boundPeerId,
                hostId: this.hostId,
                roomSettings: this.roomSettings,
                peers: this._serializePeers(),
                profile: existing?.profile,
              });
            } catch {
              // Ignore idempotent retry errors
            }
            return;
          }
          if (this.roomSettings.locked) {
            try {
              conn.send({
                type: 'JOIN_REJECTED',
                code: 'ROOM_LOCKED',
                message: 'This room is locked by the host.',
              });
            } catch {
              // Ignore send errors
            }
            setTimeout(() => conn.close(), 50);
            return;
          }

          if (this.peers.size >= MAX_ROOM_PARTICIPANTS) {
            try {
              conn.send({
                type: 'JOIN_REJECTED',
                code: 'ROOM_FULL',
                message: `This room has reached its ${MAX_ROOM_PARTICIPANTS}-participant limit.`,
              });
            } catch {
              // Ignore send errors
            }
            setTimeout(() => conn.close(), 50);
            return;
          }

          const peerId = generatePeerId();
          const profile = sanitizeProfile(msg.profile);
          const entry = {
            peerId,
            conn,
            joinedAt: Date.now(),
            profile,
          };

          boundPeerId = peerId;
          this.peers.set(peerId, entry);

          try {
            conn.send({
              type: 'ROOM_JOINED',
              roomId: this.roomId,
              peerId,
              hostId: this.hostId,
              roomSettings: this.roomSettings,
              peers: this._serializePeers(),
            });
          } catch {
            this.peers.delete(peerId);
            boundPeerId = null;
            return;
          }

          const peerJoinedMsg = {
            type: 'PEER_JOINED',
            peer: {
              peerId,
              isHost: false,
              joinedAt: entry.joinedAt,
              profile,
            },
          };

          this._emit('PEER_JOINED', peerJoinedMsg);
          this._broadcastToGuests(peerJoinedMsg, peerId);
          return;
        }

        if (!boundPeerId || !this.peers.has(boundPeerId)) return;

        if (msg.type === 'SIGNAL') {
          const routed = {
            type: 'SIGNAL',
            from: boundPeerId,
            data: msg.data,
          };
          if (msg.to === this.localPeerId) {
            this._emit('SIGNAL', routed);
          } else if (msg.to) {
            const target = this.peers.get(msg.to);
            if (target?.conn?.open) {
              try {
                target.conn.send(routed);
              } catch {
                // Ignore broken guest channel
              }
            }
          }
          return;
        }

        if (msg.type === 'RELAY_PACKET') {
          const routed = {
            type: 'RELAY_PACKET',
            from: boundPeerId,
            packet: msg.packet,
          };
          if (msg.to === this.localPeerId) {
            this._emit('RELAY_PACKET', routed);
          } else if (msg.to) {
            const target = this.peers.get(msg.to);
            if (target?.conn?.open) {
              try {
                target.conn.send(routed);
              } catch {
                // Ignore broken guest channel
              }
            }
          } else {
            this._emit('RELAY_PACKET', routed);
            this._broadcastToGuests(routed, boundPeerId);
          }
          return;
        }

        if (msg.type === 'LEAVE_ROOM') {
          const leavingId = boundPeerId;
          boundPeerId = null;
          this._removeGuestPeer(leavingId, 'left');
          try {
            conn.close();
          } catch {
            // Ignore close errors
          }
        }
      });

      conn.on('close', () => {
        if (boundPeerId) {
          const leavingId = boundPeerId;
          boundPeerId = null;
          this._removeGuestPeer(leavingId, 'disconnected');
        }
      });

      conn.on('error', () => {
        if (boundPeerId) {
          const leavingId = boundPeerId;
          boundPeerId = null;
          this._removeGuestPeer(leavingId, 'error');
        }
      });
    });

    peer.on('disconnected', () => {
      if (!this.closedCleanly && this.isHost && !peer.destroyed) {
        try {
          peer.reconnect();
        } catch {
          // Ignore PeerJS signaling reconnect errors
        }
      }
    });

    peer.on('error', (err) => {
      console.warn('[PeerJSSignalingAdapter host warning]', err?.type || err?.message);
    });
  }

  async createRoom(rawProfile) {
    this.disconnect();
    this.closedCleanly = false;
    this.isHost = true;

    let openedPeer = null;
    let chosenRoomId = null;
    let lastError = null;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = generateRoomCode();
      try {
        openedPeer = await this._openHostPeer(candidate);
        chosenRoomId = candidate;
        break;
      } catch (err) {
        lastError = err;
        if (err?.peerErrorType !== 'unavailable-id') {
          throw err;
        }
      }
    }

    if (!openedPeer || !chosenRoomId) {
      throw lastError || new Error('Could not allocate a unique room code. Please try again.');
    }

    this.peer = openedPeer;
    this.connected = true;
    this.roomId = chosenRoomId;
    this.localPeerId = generatePeerId();
    this.hostId = this.localPeerId;
    this.roomSettings = {
      locked: false,
      voiceMode: 'proximity',
      allowScreenShare: true,
    };

    const profile = sanitizeProfile(rawProfile);
    this.peers.clear();
    this.peers.set(this.localPeerId, {
      peerId: this.localPeerId,
      conn: null,
      joinedAt: Date.now(),
      profile,
    });

    this._attachHostHandlers(openedPeer);
    this._bindRecoveryListeners();
    this._startHostHeartbeat();
    this._bindUnloadCleanup();

    const payload = {
      type: 'ROOM_CREATED',
      roomId: this.roomId,
      peerId: this.localPeerId,
      hostId: this.hostId,
      roomSettings: { ...this.roomSettings },
      peers: this._serializePeers(),
    };
    this._emit('ROOM_CREATED', payload);
    return payload;
  }

  joinRoom(rawRoomId, rawProfile) {
    const roomId = String(rawRoomId || '').trim().toUpperCase();
    if (!roomId) {
      return Promise.reject(new Error('Please enter a valid room code.'));
    }

    this.disconnect();
    this.closedCleanly = false;
    this.isHost = false;
    this.roomId = roomId;
    this.joinedAsGuest = false;

    const profile = sanitizeProfile(rawProfile);

    return new Promise((resolve, reject) => {
      const peer = new Peer(undefined, {
        debug: 0,
        pingInterval: PING_INTERVAL_MS,
        config: { iceServers: getIceServers() },
      });
      this.peer = peer;

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          clearTimeout(this._joinRetryTimer);
          this._joinRetryTimer = null;
          this.disconnect();
          const err = new Error(
            `Could not find room ${roomId}. Ask the host to verify the invite link.`
          );
          err.code = 'ROOM_NOT_FOUND';
          reject(err);
        }
      }, OPEN_TIMEOUT_MS);

      const fail = (message, code = 'JOIN_FAILED') => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearTimeout(this._joinRetryTimer);
        this._joinRetryTimer = null;
        this.disconnect();
        const err = new Error(message);
        err.code = code;
        reject(err);
      };

      peer.on('open', () => {
        const conn = peer.connect(`${PEER_PREFIX}${roomId}`, {
          reliable: true,
          serialization: 'json',
        });
        this.hostConn = conn;

        conn.on('open', () => {
          this.connected = true;
          conn.send({
            type: 'JOIN_ROOM',
            roomId,
            profile,
          });
          clearTimeout(this._joinRetryTimer);
          this._joinRetryTimer = setTimeout(() => {
            if (!settled && conn.open) {
              try {
                conn.send({
                  type: 'JOIN_ROOM',
                  roomId,
                  profile,
                });
              } catch {
                // Ignore retry errors on closing channel
              }
            }
          }, JOIN_RETRY_MS);
        });

        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;

          if (msg.type === 'KEEPALIVE_PING') {
            try {
              conn.send({ type: 'KEEPALIVE_PONG', t: msg.t });
            } catch {
              // Ignore keepalive errors
            }
            return;
          }

          if (msg.type === 'ROOM_JOINED' && !settled) {
            settled = true;
            clearTimeout(timer);
            clearTimeout(this._joinRetryTimer);
            this._joinRetryTimer = null;
            this.joinedAsGuest = true;
            this.localPeerId = msg.peerId;
            this.hostId = msg.hostId;
            this.roomSettings = { ...this.roomSettings, ...(msg.roomSettings || {}) };
            this._bindUnloadCleanup();
            this._emit('ROOM_JOINED', msg);
            resolve(msg);
            return;
          }

          if (msg.type === 'JOIN_REJECTED' && !settled) {
            this.closedCleanly = true;
            fail(msg.message || 'Unable to join room.', msg.code || 'JOIN_REJECTED');
            return;
          }

          if (msg.type === 'KICKED' || msg.type === 'ROOM_CLOSED') {
            this.closedCleanly = true;
          }

          this._emit(msg.type, msg);
        });

        conn.on('close', () => {
          if (!settled) {
            fail('Connection closed while joining room.', 'CONNECTION_CLOSED');
            return;
          }
          if (!this.closedCleanly && this.joinedAsGuest) {
            this.closedCleanly = true;
            this._emit('ROOM_CLOSED', {
              type: 'ROOM_CLOSED',
              message: 'The host disconnected and this hangout session has ended.',
            });
          }
        });

        conn.on('error', () => {
          if (!settled) {
            fail(
              `Could not connect to room ${roomId}. Check the invite link and try again.`,
              'ROOM_NOT_FOUND'
            );
          }
        });
      });

      peer.on('error', (err) => {
        if (!settled) {
          if (err?.type === 'peer-unavailable') {
            fail('This room does not exist or has already ended.', 'ROOM_NOT_FOUND');
          } else {
            fail(err?.message || 'Unable to reach room host.', err?.type || 'SIGNAL_ERROR');
          }
        }
      });
    });
  }

  sendSignal(to, data) {
    if (!to) return false;
    if (this.isHost) {
      const target = this.peers.get(to);
      if (!target?.conn?.open) return false;
      try {
        target.conn.send({
          type: 'SIGNAL',
          from: this.localPeerId,
          data,
        });
        return true;
      } catch {
        return false;
      }
    }

    if (this.hostConn?.open) {
      try {
        this.hostConn.send({ type: 'SIGNAL', to, data });
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  sendRelayPacket(packet, to = null, options = {}) {
    const dropIfCongested = Boolean(options?.dropIfCongested);
    if (this.isHost) {
      const routed = {
        type: 'RELAY_PACKET',
        from: this.localPeerId,
        packet,
      };
      if (to) {
        const target = this.peers.get(to);
        if (!this._canSendOnConn(target?.conn, dropIfCongested)) return false;
        try {
          target.conn.send(routed);
          return true;
        } catch {
          return false;
        }
      }
      for (const [peerId, entry] of this.peers.entries()) {
        if (peerId === this.localPeerId) continue;
        if (this._canSendOnConn(entry.conn, dropIfCongested)) {
          try {
            entry.conn.send(routed);
          } catch {
            // Ignore broken guest channel during cleanup
          }
        }
      }
      return true;
    }

    if (this._canSendOnConn(this.hostConn, dropIfCongested)) {
      try {
        this.hostConn.send({ type: 'RELAY_PACKET', to, packet });
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  updateRoomSettings(settings) {
    if (!this.isHost) return false;

    if (typeof settings?.locked === 'boolean') {
      this.roomSettings.locked = settings.locked;
    }
    if (settings?.voiceMode === 'proximity' || settings?.voiceMode === 'global') {
      this.roomSettings.voiceMode = settings.voiceMode;
    }
    if (typeof settings?.allowScreenShare === 'boolean') {
      this.roomSettings.allowScreenShare = settings.allowScreenShare;
    }

    const msg = {
      type: 'ROOM_SETTINGS_UPDATED',
      settings: { ...this.roomSettings },
    };
    this._emit('ROOM_SETTINGS_UPDATED', msg);
    this._broadcastToGuests(msg);
    return true;
  }

  kickPeer(targetPeerId) {
    if (!this.isHost || !targetPeerId || targetPeerId === this.localPeerId) return false;
    const target = this.peers.get(targetPeerId);
    if (!target) return false;

    if (target.conn?.open) {
      try {
        target.conn.send({
          type: 'KICKED',
          message: 'You were removed from the room by the host.',
        });
      } catch {
        // Ignore send errors
      }
    }

    this._removeGuestPeer(targetPeerId, 'kicked');
    setTimeout(() => {
      try {
        target.conn?.close();
      } catch {
        // Ignore close errors
      }
    }, 50);
    return true;
  }

  closeRoom() {
    if (!this.isHost) return false;
    this.closedCleanly = true;

    this._broadcastToGuests({
      type: 'ROOM_CLOSED',
      message: 'The host has ended this hangout session.',
    });

    for (const [peerId, entry] of this.peers.entries()) {
      if (peerId !== this.localPeerId && entry.conn) {
        setTimeout(() => {
          try {
            entry.conn.close();
          } catch {
            // Ignore close errors
          }
        }, 50);
      }
    }
    this.peers.clear();
    return true;
  }

  leaveRoom() {
    this.closedCleanly = true;
    if (!this.isHost && this.hostConn?.open) {
      try {
        this.hostConn.send({ type: 'LEAVE_ROOM' });
      } catch {
        // Ignore leave errors
      }
      return true;
    }
    return false;
  }

  disconnect() {
    this._unbindUnloadCleanup();
    this._unbindRecoveryListeners();
    if (this._heartbeatTimer) {
      clearInterval(this._heartbeatTimer);
      this._heartbeatTimer = null;
    }
    if (this._joinRetryTimer) {
      clearTimeout(this._joinRetryTimer);
      this._joinRetryTimer = null;
    }
    this._earlyQueue.length = 0;
    this._flushScheduled = false;
    this.closedCleanly = true;

    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // Ignore close errors
      }
      this.hostConn = null;
    }

    for (const entry of this.peers.values()) {
      if (entry.conn) {
        try {
          entry.conn.close();
        } catch {
          // Ignore close errors
        }
      }
    }
    this.peers.clear();

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // Ignore destroy errors
      }
      this.peer = null;
    }

    this.connected = false;
    this.joinedAsGuest = false;
    this.roomId = null;
    this.localPeerId = null;
    this.hostId = null;
  }
}
