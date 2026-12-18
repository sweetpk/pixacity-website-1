import { getSignalingUrl, isServerlessSignalingMode } from '../config/networkConfig.js';
import { PeerJSSignalingAdapter } from './PeerJSSignalingAdapter.js';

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
const SIGNALING_REQUEST_TIMEOUT_MS = 15000;

export class SignalingClient {
  constructor() {
    this.ws = null;
    this.listeners = new Map();
    this._earlyQueue = [];
    this._flushScheduled = false;
    this.connected = false;
    this.peerAdapter = isServerlessSignalingMode() ? new PeerJSSignalingAdapter() : null;
  }

  flushEarlyEvents() {
    if (this.peerAdapter) {
      return this.peerAdapter.flushEarlyEvents();
    }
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
    if (this.peerAdapter) {
      return this.peerAdapter.on(type, fn);
    }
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
          console.error('[SignalingClient listener error]', err);
        }
      }
      return;
    }
    if (BUFFERED_EVENTS.has(type) && this._earlyQueue.length < 200) {
      this._earlyQueue.push({ type, payload });
    }
  }

  connect() {
    if (this.peerAdapter) {
      return this.peerAdapter.connect().then(() => {
        this.connected = true;
      });
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const url = getSignalingUrl();
      const ws = new WebSocket(url);
      this.ws = ws;
      let settled = false;

      ws.onopen = () => {
        this.connected = true;
        settled = true;
        this._emit('OPEN', {});
        resolve();
      };

      ws.onmessage = (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        this._emit(msg.type, msg);
        this._emit('*', msg);
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error('Could not connect to the Pixacity room server.'));
        }
      };

      ws.onclose = (event) => {
        this.connected = false;
        if (!settled) {
          settled = true;
          reject(new Error('Connection closed while joining room.'));
        }
        this._emit('CLOSE', { code: event.code, reason: event.reason });
      };
    });
  }

  send(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  createRoom(profile) {
    if (this.peerAdapter) {
      return this.peerAdapter.createRoom(profile);
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };
      const timer = setTimeout(() => {
        fail(new Error('Timed out creating room.'));
      }, SIGNALING_REQUEST_TIMEOUT_MS);
      const offOk = this.on('ROOM_CREATED', (msg) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(msg);
      });
      const offErr = this.on('ERROR', (msg) => {
        fail(new Error(msg.message || 'Failed to create room.'));
      });
      const offClose = this.on('CLOSE', () => {
        fail(new Error('Signaling connection closed before room was created.'));
      });
      const cleanup = () => {
        clearTimeout(timer);
        offOk();
        offErr();
        offClose();
      };

      if (!this.send({ type: 'CREATE_ROOM', profile })) {
        fail(new Error('Signaling connection is not open.'));
      }
    });
  }

  joinRoom(roomId, profile) {
    if (this.peerAdapter) {
      return this.peerAdapter.joinRoom(roomId, profile);
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };
      const timer = setTimeout(() => {
        fail(new Error('Timed out joining room.'));
      }, SIGNALING_REQUEST_TIMEOUT_MS);
      const offOk = this.on('ROOM_JOINED', (msg) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(msg);
      });
      const offRej = this.on('JOIN_REJECTED', (msg) => {
        const err = new Error(msg.message || 'Unable to join room.');
        err.code = msg.code;
        fail(err);
      });
      const offErr = this.on('ERROR', (msg) => {
        fail(new Error(msg.message || 'Unable to join room.'));
      });
      const offClose = this.on('CLOSE', () => {
        fail(new Error('Signaling connection closed while joining room.'));
      });
      const cleanup = () => {
        clearTimeout(timer);
        offOk();
        offRej();
        offErr();
        offClose();
      };

      if (!this.send({ type: 'JOIN_ROOM', roomId, profile })) {
        fail(new Error('Signaling connection is not open.'));
      }
    });
  }

  sendSignal(to, data) {
    if (this.peerAdapter) return this.peerAdapter.sendSignal(to, data);
    return this.send({ type: 'SIGNAL', to, data });
  }

  sendRelayPacket(packet, to = null, options = {}) {
    if (this.peerAdapter) return this.peerAdapter.sendRelayPacket(packet, to, options);
    return this.send({ type: 'RELAY_PACKET', to, packet });
  }

  updateRoomSettings(settings) {
    if (this.peerAdapter) return this.peerAdapter.updateRoomSettings(settings);
    return this.send({ type: 'UPDATE_ROOM_SETTINGS', settings });
  }

  kickPeer(targetPeerId) {
    if (this.peerAdapter) return this.peerAdapter.kickPeer(targetPeerId);
    return this.send({ type: 'KICK_PEER', targetPeerId });
  }

  closeRoom() {
    if (this.peerAdapter) return this.peerAdapter.closeRoom();
    return this.send({ type: 'CLOSE_ROOM' });
  }

  leaveRoom() {
    if (this.peerAdapter) return this.peerAdapter.leaveRoom();
    return this.send({ type: 'LEAVE_ROOM' });
  }

  disconnect() {
    this._earlyQueue.length = 0;
    this._flushScheduled = false;
    if (this.peerAdapter) {
      this.peerAdapter.disconnect();
      this.connected = false;
      return;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'Client disconnect');
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.connected = false;
  }
}
