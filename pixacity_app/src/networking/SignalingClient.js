import { getSignalingUrl, isServerlessSignalingMode } from '../config/networkConfig.js';
import { PeerJSSignalingAdapter } from './PeerJSSignalingAdapter.js';

const BUFFERED_EVENTS = new Set([
  'SIGNAL',
  'RELAY_PACKET',
  'PEER_JOINED',
  'PEER_LEFT',
  'HOST_CHANGED',
  'ROOM_SETTINGS_UPDATED',
]);

export class SignalingClient {
  constructor() {
    this.ws = null;
    this.listeners = new Map();
    this._earlyBuffers = new Map();
    this.connected = false;
    this.peerAdapter = isServerlessSignalingMode() ? new PeerJSSignalingAdapter() : null;
  }

  on(type, fn) {
    if (this.peerAdapter) {
      return this.peerAdapter.on(type, fn);
    }
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type).add(fn);

    if (this._earlyBuffers.has(type)) {
      const queued = this._earlyBuffers.get(type);
      this._earlyBuffers.delete(type);
      if (queued.length > 0) {
        queueMicrotask(() => {
          for (const item of queued) {
            this._emit(type, item);
          }
        });
      }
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
    if (BUFFERED_EVENTS.has(type)) {
      let buf = this._earlyBuffers.get(type);
      if (!buf) {
        buf = [];
        this._earlyBuffers.set(type, buf);
      }
      if (buf.length < 200) {
        buf.push(payload);
      }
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
      const offOk = this.on('ROOM_CREATED', (msg) => {
        cleanup();
        resolve(msg);
      });
      const offErr = this.on('ERROR', (msg) => {
        cleanup();
        reject(new Error(msg.message || 'Failed to create room.'));
      });
      const cleanup = () => {
        offOk();
        offErr();
      };

      if (!this.send({ type: 'CREATE_ROOM', profile })) {
        cleanup();
        reject(new Error('Signaling connection is not open.'));
      }
    });
  }

  joinRoom(roomId, profile) {
    if (this.peerAdapter) {
      return this.peerAdapter.joinRoom(roomId, profile);
    }
    return new Promise((resolve, reject) => {
      const offOk = this.on('ROOM_JOINED', (msg) => {
        cleanup();
        resolve(msg);
      });
      const offRej = this.on('JOIN_REJECTED', (msg) => {
        cleanup();
        const err = new Error(msg.message || 'Unable to join room.');
        err.code = msg.code;
        reject(err);
      });
      const cleanup = () => {
        offOk();
        offRej();
      };

      if (!this.send({ type: 'JOIN_ROOM', roomId, profile })) {
        cleanup();
        reject(new Error('Signaling connection is not open.'));
      }
    });
  }

  sendSignal(to, data) {
    if (this.peerAdapter) return this.peerAdapter.sendSignal(to, data);
    return this.send({ type: 'SIGNAL', to, data });
  }

  sendRelayPacket(packet, to = null) {
    if (this.peerAdapter) return this.peerAdapter.sendRelayPacket(packet, to);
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
    this._earlyBuffers.clear();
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
