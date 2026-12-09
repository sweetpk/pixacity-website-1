import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STATIC_DIR = path.resolve(__dirname, '..');

const PORT = Number(process.env.PORT || 3001);
const MAX_PARTICIPANTS = 15;
const HEARTBEAT_MS = 20000;

const ROOM_WORDS = ['SUN', 'SKY', 'LOFT', 'CHAI', 'GLOW', 'WAVE', 'STAR', 'COZY', 'NOVA', 'PIXA'];

/** @type {Map<string, { id: string, hostId: string, createdAt: number, settings: { locked: boolean, allowGlobalVoice: boolean, allowScreenShare: boolean }, peers: Map<string, { peerId: string, ws: WebSocket, joinedAt: number, profile: object }> }>} */
const rooms = new Map();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
};

function generateRoomCode() {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const word = ROOM_WORDS[crypto.randomInt(0, ROOM_WORDS.length)];
    const num = crypto.randomInt(1000, 9999);
    const code = `${word}-${num}`;
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

function generatePeerId() {
  return `p_${crypto.randomBytes(5).toString('hex')}`;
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

function sendJson(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToRoom(room, payload, excludePeerId = null) {
  const encoded = JSON.stringify(payload);
  for (const [peerId, peer] of room.peers.entries()) {
    if (peerId !== excludePeerId && peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(encoded);
    }
  }
}

function serializeRoomPeers(room) {
  return Array.from(room.peers.values()).map((p) => ({
    peerId: p.peerId,
    isHost: p.peerId === room.hostId,
    joinedAt: p.joinedAt,
    profile: p.profile,
  }));
}

function removePeerFromRoom(ws, reason = 'left') {
  const roomId = ws.roomId;
  const peerId = ws.peerId;
  if (!roomId || !peerId) return;

  ws.roomId = null;
  ws.peerId = null;

  const room = rooms.get(roomId);
  if (!room || !room.peers.has(peerId)) return;

  const wasHost = room.hostId === peerId;
  room.peers.delete(peerId);

  if (room.peers.size === 0) {
    rooms.delete(roomId);
    return;
  }

  let newHostId = room.hostId;
  if (wasHost) {
    const sorted = Array.from(room.peers.values()).sort((a, b) => a.joinedAt - b.joinedAt);
    newHostId = sorted[0].peerId;
    room.hostId = newHostId;
  }

  broadcastToRoom(room, {
    type: 'PEER_LEFT',
    peerId,
    reason,
  });

  if (wasHost && newHostId) {
    broadcastToRoom(room, {
      type: 'HOST_CHANGED',
      hostId: newHostId,
      previousHostId: peerId,
    });
  }
}

function isAllowedStaticPath(relPath) {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized === 'index.html') return true;
  if (normalized === 'logo_transparent.png') return true;
  if (normalized.startsWith('assets/') || normalized.startsWith('models/')) return true;
  return false;
}

function serveStaticFile(reqPath, res) {
  if (!fs.existsSync(path.join(STATIC_DIR, 'index.html'))) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
    return;
  }

  const safePath = path.posix.normalize(reqPath || '/').replace(/^(\.\.\/)+/, '');
  const cleanRel = safePath === '/' ? 'index.html' : safePath.replace(/^\/+/, '');

  if (!isAllowedStaticPath(cleanRel)) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }

  let filePath = path.join(STATIC_DIR, cleanRel);

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(STATIC_DIR, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (reqUrl.pathname === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        uptimeSeconds: Math.floor(process.uptime()),
        activeRooms: rooms.size,
      })
    );
    return;
  }

  const roomMatch = reqUrl.pathname.match(/^\/api\/rooms\/([A-Za-z0-9-]+)$/);
  if (roomMatch) {
    const code = roomMatch[1].toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          exists: false,
          locked: false,
          full: false,
          participantCount: 0,
          maxParticipants: MAX_PARTICIPANTS,
        })
      );
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        exists: true,
        locked: room.settings.locked,
        full: room.peers.size >= MAX_PARTICIPANTS,
        participantCount: room.peers.size,
        maxParticipants: MAX_PARTICIPANTS,
      })
    );
    return;
  }

  serveStaticFile(reqUrl.pathname, res);
});

const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.roomId = null;
  ws.peerId = null;

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (rawData) => {
    let msg;
    try {
      msg = JSON.parse(rawData.toString());
    } catch {
      sendJson(ws, { type: 'ERROR', code: 'BAD_JSON', message: 'Invalid JSON payload.' });
      return;
    }

    switch (msg.type) {
      case 'CREATE_ROOM': {
        if (ws.roomId) {
          removePeerFromRoom(ws, 'recreated');
        }

        const roomId = generateRoomCode();
        const peerId = generatePeerId();
        const profile = {
          name: sanitizeDisplayName(msg.profile?.name),
          avatar: msg.profile?.avatar || null,
          micEnabled: Boolean(msg.profile?.micEnabled),
          device: sanitizeDeviceInfo(msg.profile?.device),
        };

        const room = {
          id: roomId,
          hostId: peerId,
          createdAt: Date.now(),
          settings: {
            locked: false,
            voiceMode: 'proximity',
            allowScreenShare: true,
          },
          peers: new Map(),
        };

        room.peers.set(peerId, {
          peerId,
          ws,
          joinedAt: Date.now(),
          profile,
        });

        rooms.set(roomId, room);
        ws.roomId = roomId;
        ws.peerId = peerId;

        sendJson(ws, {
          type: 'ROOM_CREATED',
          roomId,
          peerId,
          hostId: peerId,
          roomSettings: room.settings,
          peers: serializeRoomPeers(room),
        });
        break;
      }

      case 'JOIN_ROOM': {
        const roomId = String(msg.roomId || '').trim().toUpperCase();
        const room = rooms.get(roomId);

        if (!room) {
          sendJson(ws, {
            type: 'JOIN_REJECTED',
            code: 'ROOM_NOT_FOUND',
            message: 'This room does not exist or has already ended.',
          });
          return;
        }

        if (room.settings.locked) {
          sendJson(ws, {
            type: 'JOIN_REJECTED',
            code: 'ROOM_LOCKED',
            message: 'This room is locked by the host.',
          });
          return;
        }

        if (room.peers.size >= MAX_PARTICIPANTS) {
          sendJson(ws, {
            type: 'JOIN_REJECTED',
            code: 'ROOM_FULL',
            message: `This room has reached its ${MAX_PARTICIPANTS}-participant limit.`,
          });
          return;
        }

        if (ws.roomId) {
          removePeerFromRoom(ws, 'switched');
        }

        const peerId = generatePeerId();
        const profile = {
          name: sanitizeDisplayName(msg.profile?.name),
          avatar: msg.profile?.avatar || null,
          micEnabled: Boolean(msg.profile?.micEnabled),
          device: sanitizeDeviceInfo(msg.profile?.device),
        };

        const newPeer = {
          peerId,
          ws,
          joinedAt: Date.now(),
          profile,
        };

        room.peers.set(peerId, newPeer);
        ws.roomId = roomId;
        ws.peerId = peerId;

        sendJson(ws, {
          type: 'ROOM_JOINED',
          roomId,
          peerId,
          hostId: room.hostId,
          roomSettings: room.settings,
          peers: serializeRoomPeers(room),
        });

        broadcastToRoom(
          room,
          {
            type: 'PEER_JOINED',
            peer: {
              peerId,
              isHost: false,
              joinedAt: newPeer.joinedAt,
              profile,
            },
          },
          peerId
        );
        break;
      }

      case 'SIGNAL': {
        const room = rooms.get(ws.roomId);
        if (!room || !msg.to) return;
        const target = room.peers.get(msg.to);
        if (!target) return;

        sendJson(target.ws, {
          type: 'SIGNAL',
          from: ws.peerId,
          data: msg.data,
        });
        break;
      }

      case 'RELAY_PACKET': {
        const room = rooms.get(ws.roomId);
        if (!room) return;
        const packet = {
          type: 'RELAY_PACKET',
          from: ws.peerId,
          packet: msg.packet,
        };

        if (msg.to) {
          const target = room.peers.get(msg.to);
          if (target) sendJson(target.ws, packet);
        } else {
          broadcastToRoom(room, packet, ws.peerId);
        }
        break;
      }

      case 'UPDATE_ROOM_SETTINGS': {
        const room = rooms.get(ws.roomId);
        if (!room || room.hostId !== ws.peerId) return;

        if (typeof msg.settings?.locked === 'boolean') {
          room.settings.locked = msg.settings.locked;
        }
        if (msg.settings?.voiceMode === 'proximity' || msg.settings?.voiceMode === 'global') {
          room.settings.voiceMode = msg.settings.voiceMode;
        }
        if (typeof msg.settings?.allowScreenShare === 'boolean') {
          room.settings.allowScreenShare = msg.settings.allowScreenShare;
        }

        broadcastToRoom(room, {
          type: 'ROOM_SETTINGS_UPDATED',
          settings: room.settings,
        });
        break;
      }

      case 'KICK_PEER': {
        const room = rooms.get(ws.roomId);
        if (!room || room.hostId !== ws.peerId) return;
        const targetId = msg.targetPeerId;
        if (!targetId || targetId === ws.peerId) return;

        const target = room.peers.get(targetId);
        if (!target) return;

        sendJson(target.ws, {
          type: 'KICKED',
          message: 'You were removed from the room by the host.',
        });
        removePeerFromRoom(target.ws, 'kicked');
        target.ws.close(4001, 'Kicked by host');
        break;
      }

      case 'CLOSE_ROOM': {
        const room = rooms.get(ws.roomId);
        if (!room || room.hostId !== ws.peerId) return;

        broadcastToRoom(room, {
          type: 'ROOM_CLOSED',
          message: 'The host has ended this hangout session.',
        });

        for (const peer of room.peers.values()) {
          peer.ws.roomId = null;
          peer.ws.peerId = null;
          if (peer.peerId !== ws.peerId) {
            peer.ws.close(4002, 'Room closed by host');
          }
        }
        rooms.delete(room.id);
        break;
      }

      case 'LEAVE_ROOM': {
        removePeerFromRoom(ws, 'left');
        break;
      }

      default:
        break;
    }
  });

  ws.on('close', () => {
    removePeerFromRoom(ws, 'disconnected');
  });

  ws.on('error', () => {
    removePeerFromRoom(ws, 'error');
  });
});

const heartbeatTimer = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      removePeerFromRoom(ws, 'timeout');
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, HEARTBEAT_MS);

wss.on('close', () => {
  clearInterval(heartbeatTimer);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[Pixacity Signaling] Listening on http://0.0.0.0:${PORT} (ws path: /ws)`);
});
