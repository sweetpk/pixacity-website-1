import { GAME_STATIONS, GAME_STATION_MAP, SPAWN_POINTS, SEAT_MAP } from '../config/hangoutSpaceConfig.js';
import { TRANSFORM_HEARTBEAT_MS, TRANSFORM_SEND_HZ } from '../config/networkConfig.js';
import { PeerManager } from './PeerManager.js';

function createEmptyGameTables() {
  const tables = {};
  for (const s of GAME_STATIONS) {
    tables[s.id] = { players: [], spectators: [], playerSpots: {}, status: 'lobby' };
  }
  return tables;
}

function createIdlePartySession() {
  return {
    phase: 'idle', // 'idle' | 'choosing' | 'voting' | 'lobby' | 'playing' | 'post_match'
    selectedGame: null,
    vote: {
      active: false,
      options: ['arena_shooter', 'obstacle_rush'],
      votes: {},
      endsAt: 0,
      tieBreak: false,
      winner: null,
    },
    settings: {
      bloodEnabled: true,
      fillBots: true,
      botDifficulty: 'hard',
      scoreLimit: 20,
      matchDurationSec: 300,
      rushDifficulty: 'standard',
      rushPushEnabled: true,
      rushFillBots: true,
      rushBotDifficulty: 'spicy',
      rushDurationSec: 150,
    },
    matchPayload: null,
    standings: null,
  };
}

function normalizePartySession(incoming, useRemainingMs = false) {
  const base = createIdlePartySession();
  if (!incoming || typeof incoming !== 'object') return base;
  const vote = incoming.vote && typeof incoming.vote === 'object' ? incoming.vote : {};
  const settings = incoming.settings && typeof incoming.settings === 'object' ? incoming.settings : {};
  const active = Boolean(vote.active);
  const rawEndsAt = Number(vote.endsAt) || 0;
  const resolvedEndsAt = useRemainingMs && active && typeof vote.remainingMs === 'number'
    ? Date.now() + Math.max(0, vote.remainingMs)
    : rawEndsAt;
  return {
    phase: ['idle', 'choosing', 'voting', 'lobby', 'playing', 'post_match'].includes(incoming.phase)
      ? incoming.phase
      : 'idle',
    selectedGame: incoming.selectedGame || null,
    vote: {
      active,
      options: Array.isArray(vote.options) && vote.options.length > 0
        ? [...vote.options]
        : ['arena_shooter', 'obstacle_rush'],
      votes: { ...(vote.votes || {}) },
      endsAt: resolvedEndsAt,
      tieBreak: Boolean(vote.tieBreak),
      winner: vote.winner || null,
    },
    settings: {
      bloodEnabled: settings.bloodEnabled !== false,
      fillBots: settings.fillBots !== false,
      botDifficulty: ['normal', 'hard', 'nightmare'].includes(settings.botDifficulty)
        ? settings.botDifficulty
        : 'hard',
      scoreLimit: [15, 20, 30].includes(Number(settings.scoreLimit))
        ? Number(settings.scoreLimit)
        : 20,
      matchDurationSec: Number(settings.matchDurationSec) || 300,
      rushDifficulty: settings.rushDifficulty === 'chaos' ? 'chaos' : 'standard',
      rushPushEnabled: settings.rushPushEnabled !== false,
      rushFillBots: settings.rushFillBots !== false,
      rushBotDifficulty: ['casual', 'spicy', 'ruthless'].includes(settings.rushBotDifficulty)
        ? settings.rushBotDifficulty
        : 'spicy',
      rushDurationSec: [120, 150, 180].includes(Number(settings.rushDurationSec))
        ? Number(settings.rushDurationSec)
        : 150,
    },
    matchPayload: incoming.matchPayload ? { ...incoming.matchPayload } : null,
    standings: Array.isArray(incoming.standings)
      ? incoming.standings.map((row) => ({ ...row }))
      : null,
  };
}

/**
 * Coordinates room membership, host-authoritative state (seats, locks, permissions,
 * presenter arbitration), and real-time transform synchronization.
 */
export class RoomController {
  constructor(signalingClient, callbacks = {}) {
    this.signaling = signalingClient;
    this.callbacks = callbacks;

    this.roomId = null;
    this.localPeerId = null;
    this.hostId = null;
    this.roomSettings = {
      locked: false,
      voiceMode: 'proximity',
      allowScreenShare: true,
    };

    /** @type {Map<string, object>} */
    this.participants = new Map();
    /** @type {Record<string, string>} seatId -> peerId */
    this.seats = {};
    this.gameTables = createEmptyGameTables();
    this.highScores = { arcade_invaders: [], arcade_breaker: [] };
    this.partySession = createIdlePartySession();
    this._partyVoteTimer = null;
    this.presenterId = null;
    this.localSeatId = null;
    this.localMutedByHost = false;

    this.peerManager = null;
    this.unsubs = [];
    this.lastTransformSentAt = 0;
    this.lastSentSignature = '';
  }

  get isHost() {
    return Boolean(this.localPeerId && this.hostId === this.localPeerId);
  }

  initSession(joinPayload, localProfile) {
    this.roomId = joinPayload.roomId;
    this.localPeerId = joinPayload.peerId;
    this.hostId = joinPayload.hostId;
    this.roomSettings = { ...this.roomSettings, ...(joinPayload.roomSettings || {}) };

    const peers = joinPayload.peers || [];
    const spawnIdx = Math.max(0, peers.length - 1) % SPAWN_POINTS.length;
    const spawn = SPAWN_POINTS[spawnIdx];

    this.participants.clear();
    for (const p of peers) {
      this.participants.set(p.peerId, {
        peerId: p.peerId,
        name: p.profile?.name || 'Guest',
        avatar: p.profile?.avatar,
        device: p.profile?.device || { type: 'desktop', label: 'Desktop' },
        isHost: p.peerId === this.hostId,
        micEnabled: Boolean(p.profile?.micEnabled),
        mutedByHost: false,
        isSpeaking: false,
        seatId: null,
        position: { x: spawn.x, y: spawn.y, z: spawn.z },
        yaw: spawn.yaw,
        animState: 'idle',
      });
    }

    this.peerManager = new PeerManager(this.signaling, this.localPeerId, {
      onPeerChannelOpen: (remotePeerId, chType) => {
        if (chType === 'control') {
          const local = this.participants.get(this.localPeerId);
          if (local) {
            this.peerManager.sendToPeer(
              remotePeerId,
              {
                type: 'PROFILE_SYNC',
                participant: local,
              },
              'control'
            );
          }
          if (this.isHost) {
            this._sendStateSnapshot(remotePeerId);
          }
        }
      },
      onDataPacket: (fromPeerId, packet) => this._handleDataPacket(fromPeerId, packet),
      onRemoteAudioStream: (fromPeerId, stream) =>
        this.callbacks.onRemoteAudioStream?.(fromPeerId, stream),
      onRemoteScreenStream: (fromPeerId, stream) =>
        this.callbacks.onRemoteScreenStream?.(fromPeerId, stream),
    });

    this._bindSignalingEvents();
    this.signaling.flushEarlyEvents?.();

    // Connect WebRTC mesh to existing peers
    for (const p of peers) {
      if (p.peerId !== this.localPeerId) {
        this.peerManager.connectToPeer(p.peerId);
      }
    }

    this._emitSnapshot();
    return {
      spawn,
      localParticipant: this.participants.get(this.localPeerId),
      profile: {
        ...localProfile,
        isHost: this.isHost,
      },
    };
  }

  _bindSignalingEvents() {
    this.unsubs.push(
      this.signaling.on('SIGNAL', ({ from, data }) => {
        if (!from || !this.participants.has(from)) return;
        this.peerManager?.handleSignal(from, data);
      }),
      this.signaling.on('RELAY_PACKET', ({ from, packet }) => {
        if (from && packet) {
          this._handleDataPacket(from, packet);
        }
      }),
      this.signaling.on('PEER_JOINED', ({ peer }) => {
        if (!peer || peer.peerId === this.localPeerId) return;
        const pIndex = this.participants.size % SPAWN_POINTS.length;
        const sp = SPAWN_POINTS[pIndex];
        const entry = {
          peerId: peer.peerId,
          name: peer.profile?.name || 'Guest',
          avatar: peer.profile?.avatar,
          device: peer.profile?.device || { type: 'desktop', label: 'Desktop' },
          isHost: peer.peerId === this.hostId,
          micEnabled: Boolean(peer.profile?.micEnabled),
          mutedByHost: false,
          isSpeaking: false,
          seatId: null,
          position: { x: sp.x, y: sp.y, z: sp.z },
          yaw: sp.yaw,
          animState: 'idle',
        };
        this.participants.set(peer.peerId, entry);
        this.peerManager?.connectToPeer(peer.peerId);
        this.callbacks.onParticipantJoined?.(entry);
        this.callbacks.onToast?.(`${entry.name} joined the room`, 'info');
        if (this.isHost) {
          this._sendStateSnapshot(peer.peerId);
        }
        this._emitSnapshot();
      }),
      this.signaling.on('PEER_LEFT', ({ peerId }) => {
        const leaving = this.participants.get(peerId);
        if (!leaving) return;
        this.participants.delete(peerId);
        this.peerManager?.disconnectPeer(peerId);

        let seatsChanged = false;
        for (const [seatId, occupantId] of Object.entries(this.seats)) {
          if (occupantId === peerId) {
            delete this.seats[seatId];
            seatsChanged = true;
          }
        }
        if (seatsChanged) {
          this.callbacks.onSeatsUpdated?.(this.seats);
        }

        const { changed: gamesChanged, lostOpponentStations } = this._removePeerFromAllGames(peerId);
        if (gamesChanged) {
          if (this.isHost) {
            this.peerManager?.broadcast(
              { type: 'GAME_TABLES_SYNC', gameTables: this._cloneGameTables() },
              'control'
            );
            for (const sid of lostOpponentStations) {
              const evt = {
                type: 'GAME_EVENT',
                stationId: sid,
                event: 'opponent_left',
                name: leaving.name,
              };
              this.peerManager?.broadcast(evt, 'control');
              this.callbacks.onGameEvent?.(evt);
            }
          }
          this.callbacks.onGameTablesUpdated?.(this._cloneGameTables());
        }

        if (this.presenterId === peerId) {
          this.presenterId = null;
          this.callbacks.onPresenterChanged?.(null, null);
        }

        this.callbacks.onParticipantLeft?.(peerId);
        this.callbacks.onPartyPeerLeft?.(peerId);
        if (this.isHost && this.partySession.phase === 'voting') {
          if (Object.prototype.hasOwnProperty.call(this.partySession.vote.votes, peerId)) {
            delete this.partySession.vote.votes[peerId];
            this._checkVoteCompletionAsHost();
            this._broadcastPartySession();
          } else {
            this._checkVoteCompletionAsHost();
          }
        }
        this.callbacks.onToast?.(`${leaving.name} left the room`, 'info');
        this._emitSnapshot();
      }),
      this.signaling.on('HOST_CHANGED', ({ hostId }) => {
        this.hostId = hostId;
        for (const [pid, p] of this.participants.entries()) {
          p.isHost = pid === hostId;
        }
        const newHost = this.participants.get(hostId);
        if (this.isHost) {
          if (this.partySession.phase === 'voting') {
            for (const voterId of Object.keys(this.partySession.vote.votes || {})) {
              if (!this.participants.has(voterId)) {
                delete this.partySession.vote.votes[voterId];
              }
            }
            this._checkVoteCompletionAsHost();
          }
          if (this.partySession.phase === 'playing' || this.partySession.phase === 'post_match') {
            this.callbacks.onToast?.(
              'Previous host disconnected — returned to Match Lobby so you can relaunch.',
              'warning'
            );
            this.returnPartyToLobbyAsHost();
          } else {
            this.callbacks.onToast?.('Previous host disconnected. You are now the room host.', 'warning');
          }
          this._broadcastStateSnapshot();
          if (this.partySession.phase === 'voting' && this.partySession.vote.active) {
            this._armPartyVoteTimer();
          }
        } else if (newHost) {
          this._clearPartyVoteTimer();
          this.callbacks.onToast?.(`${newHost.name} is now the room host.`, 'info');
        }
        this.callbacks.onParticipantsUpdated?.(this.getParticipantList());
        this._emitSnapshot();
      }),
      this.signaling.on('ROOM_SETTINGS_UPDATED', ({ settings }) => {
        const prevVoice = this.roomSettings.voiceMode;
        this.roomSettings = { ...this.roomSettings, ...settings };
        if (settings?.voiceMode && settings.voiceMode !== prevVoice) {
          this.callbacks.onToast?.(
            settings.voiceMode === 'global'
              ? 'Host switched room voice to Global mode.'
              : 'Host switched room voice to Proximity mode.',
            'info'
          );
        }
        if (!this.roomSettings.allowScreenShare && this.presenterId === this.localPeerId && !this.isHost) {
          this.callbacks.onForceStopScreenShare?.();
        }
        this._emitSnapshot();
      }),
      this.signaling.on('KICKED', ({ message }) => {
        this.callbacks.onRoomEnded?.('kicked', message || 'You were removed by the host.');
      }),
      this.signaling.on('ROOM_CLOSED', ({ message }) => {
        this.callbacks.onRoomEnded?.('closed', message || 'The host ended this hangout room.');
      }),
      this.signaling.on('CLOSE', ({ code }) => {
        if (code !== 1000 && code !== 4001 && code !== 4002) {
          this.callbacks.onRoomEnded?.('disconnected', 'Lost connection to the room server.');
        }
      })
    );
  }

  _sendStateSnapshot(targetPeerId) {
    const participantsObj = {};
    for (const [pid, p] of this.participants.entries()) {
      participantsObj[pid] = {
        seatId: p.seatId,
        micEnabled: p.micEnabled,
        mutedByHost: p.mutedByHost,
        device: p.device,
        position: p.position,
        yaw: p.yaw,
        animState: p.animState,
      };
    }

    this.peerManager?.sendToPeer(
      targetPeerId,
      {
        type: 'STATE_SNAPSHOT',
        seats: this.seats,
        gameTables: this._cloneGameTables(),
        highScores: this._cloneHighScores(),
        partySession: this._clonePartySession(),
        presenterId: this.presenterId,
        roomSettings: this.roomSettings,
        participants: participantsObj,
      },
      'control'
    );
  }

  _cloneGameTables() {
    const out = {};
    for (const s of GAME_STATIONS) {
      const t = this.gameTables[s.id] || {
        players: [],
        spectators: [],
        playerSpots: {},
        status: 'lobby',
      };
      out[s.id] = {
        players: [...(t.players || [])],
        spectators: [...(t.spectators || [])],
        playerSpots: { ...(t.playerSpots || {}) },
        status: t.status === 'playing' ? 'playing' : 'lobby',
      };
    }
    return out;
  }

  _cloneHighScores() {
    return {
      arcade_invaders: (this.highScores.arcade_invaders || []).map((e) => ({ ...e })),
      arcade_breaker: (this.highScores.arcade_breaker || []).map((e) => ({ ...e })),
    };
  }

  _removePeerFromAllGames(peerId, onlyStationId = null) {
    let changed = false;
    const lostOpponentStations = [];
    for (const station of GAME_STATIONS) {
      if (onlyStationId && station.id !== onlyStationId) continue;
      const t = this.gameTables[station.id];
      if (!t) continue;
      const wasPlayer = t.players.includes(peerId);
      const wasSpec = t.spectators.includes(peerId);
      if (wasPlayer) {
        t.players = t.players.filter((id) => id !== peerId);
        if (t.playerSpots && Object.prototype.hasOwnProperty.call(t.playerSpots, peerId)) {
          delete t.playerSpots[peerId];
        }
        changed = true;
        if (station.mode === 'multiplayer') {
          if (t.players.length === 0) {
            t.status = 'lobby';
          }
          if (t.players.length > 0) {
            lostOpponentStations.push(station.id);
          }
        }
      }
      if (wasSpec) {
        t.spectators = t.spectators.filter((id) => id !== peerId);
        changed = true;
      }
    }
    return { changed, lostOpponentStations };
  }

  _clonePartySession() {
    const cloned = normalizePartySession(this.partySession);
    cloned.vote.remainingMs = cloned.vote.active
      ? Math.max(0, (cloned.vote.endsAt || 0) - Date.now())
      : 0;
    return cloned;
  }

  _clearPartyVoteTimer() {
    if (this._partyVoteTimer) {
      clearTimeout(this._partyVoteTimer);
      this._partyVoteTimer = null;
    }
  }

  _armPartyVoteTimer() {
    this._clearPartyVoteTimer();
    const remainingMs = Math.max(250, (this.partySession.vote.endsAt || Date.now()) - Date.now());
    this._partyVoteTimer = setTimeout(() => {
      this._partyVoteTimer = null;
      if (this.isHost && this.partySession.phase === 'voting' && this.partySession.vote.active) {
        this._resolvePartyVoteAsHost();
      }
    }, remainingMs);
  }

  _broadcastPartySession() {
    const copy = this._clonePartySession();
    this.peerManager?.broadcast({ type: 'PARTY_SESSION_SYNC', partySession: copy }, 'control');
    this.callbacks.onPartySessionUpdated?.(copy);
    this._emitSnapshot();
  }

  _checkVoteCompletionAsHost() {
    if (!this.isHost || this.partySession.phase !== 'voting' || !this.partySession.vote.active) return;
    const participantIds = Array.from(this.participants.keys());
    if (participantIds.length === 0) return;
    const allVoted = participantIds.every((pid) => Boolean(this.partySession.vote.votes[pid]));
    if (allVoted) {
      this._resolvePartyVoteAsHost();
    }
  }

  _resolvePartyVoteAsHost() {
    this._clearPartyVoteTimer();
    const v = this.partySession.vote;
    v.active = false;
    const counts = { arena_shooter: 0, obstacle_rush: 0 };
    for (const [pid, opt] of Object.entries(v.votes)) {
      if (!this.participants.has(pid)) continue;
      if (opt === 'arena_shooter' || opt === 'obstacle_rush') {
        counts[opt] += 1;
      }
    }
    if (counts.arena_shooter > counts.obstacle_rush) {
      v.tieBreak = false;
      v.winner = 'arena_shooter';
      this.partySession.selectedGame = 'arena_shooter';
      this.partySession.phase = 'lobby';
      this.callbacks.onToast?.('Party voted for Arena Shooter!', 'success');
    } else if (counts.obstacle_rush > counts.arena_shooter) {
      v.tieBreak = false;
      v.winner = 'obstacle_rush';
      this.partySession.selectedGame = 'obstacle_rush';
      this.partySession.phase = 'lobby';
      this.callbacks.onToast?.('Party voted for Obstacle Rush!', 'success');
    } else {
      v.tieBreak = true;
      v.winner = null;
      this.callbacks.onToast?.('Vote tied! Host must choose the game.', 'warning');
    }
    this._broadcastPartySession();
  }

  _broadcastStateSnapshot() {
    this.peerManager?.broadcast(
      {
        type: 'SEAT_STATE_SYNC',
        seats: this.seats,
      },
      'control'
    );
    this.peerManager?.broadcast(
      {
        type: 'GAME_TABLES_SYNC',
        gameTables: this._cloneGameTables(),
      },
      'control'
    );
    this.peerManager?.broadcast(
      {
        type: 'PARTY_SESSION_SYNC',
        partySession: this._clonePartySession(),
      },
      'control'
    );
  }

  _handleDataPacket(fromPeerId, packet) {
    switch (packet.type) {
      case 'TRANSFORM': {
        const p = this.participants.get(fromPeerId);
        if (p && packet.transform) {
          p.position = packet.transform.position || p.position;
          p.yaw = packet.transform.yaw ?? p.yaw;
          p.animState = packet.transform.animState || p.animState;
          this.callbacks.onRemoteTransform?.(fromPeerId, packet.transform);
        }
        break;
      }

      case 'PROFILE_SYNC': {
        const existing = this.participants.get(fromPeerId);
        if (existing && packet.participant) {
          Object.assign(existing, {
            name: packet.participant.name || existing.name,
            avatar: packet.participant.avatar || existing.avatar,
            device: packet.participant.device || existing.device,
            micEnabled: Boolean(packet.participant.micEnabled),
            seatId: packet.participant.seatId ?? existing.seatId,
          });
          this.callbacks.onParticipantUpdated?.(existing);
          this._emitSnapshot();
        }
        break;
      }

      case 'STATE_SNAPSHOT': {
        if (fromPeerId !== this.hostId) break;
        this.seats = { ...(packet.seats || {}) };
        if (packet.gameTables) {
          const normalized = createEmptyGameTables();
          for (const s of GAME_STATIONS) {
            const incoming = packet.gameTables[s.id];
            if (incoming) {
              normalized[s.id] = {
                players: [...(incoming.players || [])],
                spectators: [...(incoming.spectators || [])],
                playerSpots: { ...(incoming.playerSpots || {}) },
                status: incoming.status === 'playing' ? 'playing' : 'lobby',
              };
            }
          }
          this.gameTables = normalized;
        }
        if (packet.highScores) {
          this.highScores = {
            arcade_invaders: packet.highScores.arcade_invaders || [],
            arcade_breaker: packet.highScores.arcade_breaker || [],
          };
        }
        if (packet.partySession) {
          this.partySession = normalizePartySession(packet.partySession, true);
          this.callbacks.onPartySessionUpdated?.(this._clonePartySession());
        }
        this.presenterId = packet.presenterId || null;
        if (packet.roomSettings) {
          this.roomSettings = { ...this.roomSettings, ...packet.roomSettings };
        }
        if (packet.participants) {
          for (const [pid, meta] of Object.entries(packet.participants)) {
            if (pid === this.localPeerId) continue;
            const p = this.participants.get(pid);
            if (!p || !meta) continue;
            Object.assign(p, meta);
            this.callbacks.onParticipantUpdated?.(p);
            if (meta.position) {
              this.callbacks.onRemoteTransform?.(pid, {
                position: p.position,
                yaw: p.yaw,
                animState: p.animState,
              });
            }
          }
        }
        this.callbacks.onSeatsUpdated?.(this.seats);
        this.callbacks.onGameTablesUpdated?.(this._cloneGameTables());
        this.callbacks.onHighScoresUpdated?.(this._cloneHighScores());
        this.callbacks.onPresenterChanged?.(
          this.presenterId,
          this.participants.get(this.presenterId)?.name || null
        );
        this._emitSnapshot();
        break;
      }

      case 'VOICE_STATE': {
        const p = this.participants.get(fromPeerId);
        if (p) {
          if (typeof packet.micEnabled === 'boolean') p.micEnabled = packet.micEnabled;
          if (typeof packet.mutedByHost === 'boolean') p.mutedByHost = packet.mutedByHost;
          this.callbacks.onParticipantUpdated?.(p);
          this._emitSnapshot();
        }
        break;
      }

      case 'SEAT_CLAIM_REQUEST': {
        if (!this.isHost) break;
        this._processSeatClaimAsHost(fromPeerId, packet.seatId);
        break;
      }

      case 'SEAT_LEAVE': {
        if (this.isHost) {
          this._releaseSeatAsHost(fromPeerId);
        }
        break;
      }

      case 'SEAT_STATE_SYNC': {
        if (fromPeerId !== this.hostId) break;
        this.seats = { ...(packet.seats || {}) };
        for (const p of this.participants.values()) {
          p.seatId = null;
        }
        for (const [seatId, occupantId] of Object.entries(this.seats)) {
          const p = this.participants.get(occupantId);
          if (p) p.seatId = seatId;
        }

        const myAssignedSeat = Object.entries(this.seats).find(
          ([, occupantId]) => occupantId === this.localPeerId
        )?.[0] || null;

        if (myAssignedSeat !== this.localSeatId) {
          const prev = this.localSeatId;
          this.localSeatId = myAssignedSeat;
          this.callbacks.onLocalSeatChanged?.(myAssignedSeat, prev);
        }

        this.callbacks.onSeatsUpdated?.(this.seats);
        this._emitSnapshot();
        break;
      }

      case 'SEAT_CLAIM_DENIED': {
        this.callbacks.onToast?.('That seat was just taken by someone else.', 'warning');
        break;
      }

      case 'HOST_MUTE_PEER': {
        if (fromPeerId !== this.hostId) break;
        const targetMuted = Boolean(packet.muted);
        const target = this.participants.get(packet.targetPeerId);
        if (target) {
          target.mutedByHost = targetMuted;
          this.callbacks.onParticipantUpdated?.(target);
        }
        if (packet.targetPeerId === this.localPeerId) {
          this.localMutedByHost = targetMuted;
          this.callbacks.onHostMuteCommand?.(this.localMutedByHost);
          this.callbacks.onToast?.(
            this.localMutedByHost
              ? 'You were muted by the room host.'
              : 'The room host unmuted your microphone.',
            'warning'
          );
        }
        this._emitSnapshot();
        break;
      }

      case 'SCREEN_SHARE_STATE': {
        if (packet.active) {
          if (!this.roomSettings.allowScreenShare && fromPeerId !== this.hostId) {
            if (this.isHost) {
              this.peerManager?.sendToPeer(
                fromPeerId,
                { type: 'HOST_STOP_SCREEN_SHARE', clearPresenter: false },
                'control'
              );
            }
            break;
          }
          this.presenterId = fromPeerId;
          const name = this.participants.get(fromPeerId)?.name || 'Participant';
          this.callbacks.onPresenterChanged?.(fromPeerId, name);
          this.callbacks.onToast?.(`${name} started sharing their screen.`, 'info');
        } else if (this.presenterId === fromPeerId) {
          this.presenterId = null;
          this.callbacks.onPresenterChanged?.(null, null);
        }
        this._emitSnapshot();
        break;
      }

      case 'HOST_STOP_SCREEN_SHARE': {
        if (fromPeerId !== this.hostId) break;
        if (this.presenterId === this.localPeerId) {
          this.callbacks.onForceStopScreenShare?.();
          this.callbacks.onToast?.('Host stopped screen sharing.', 'warning');
        }
        if (packet.clearPresenter) {
          this.presenterId = null;
          this.callbacks.onPresenterChanged?.(null, null);
          this._emitSnapshot();
        }
        break;
      }

      case 'GAME_JOIN_REQUEST': {
        if (!this.isHost) break;
        this._processGameJoinAsHost(
          fromPeerId,
          packet.stationId,
          packet.role || 'player',
          packet.spotIdx ?? null
        );
        break;
      }

      case 'GAME_LEAVE': {
        if (this.isHost) {
          this._processGameLeaveAsHost(fromPeerId, packet.stationId || null);
        }
        break;
      }

      case 'GAME_START_REQUEST': {
        if (this.isHost) {
          this._processGameStartAsHost(fromPeerId, packet.stationId);
        }
        break;
      }

      case 'GAME_RESET_REQUEST': {
        if (this.isHost) {
          this._processGameResetAsHost(fromPeerId, packet.stationId);
        }
        break;
      }

      case 'GAME_TABLES_SYNC': {
        if (fromPeerId !== this.hostId || !packet.gameTables) break;
        const normalized = createEmptyGameTables();
        for (const s of GAME_STATIONS) {
          const incoming = packet.gameTables[s.id];
          if (incoming) {
            normalized[s.id] = {
              players: [...(incoming.players || [])],
              spectators: [...(incoming.spectators || [])],
              playerSpots: { ...(incoming.playerSpots || {}) },
              status: incoming.status === 'playing' ? 'playing' : 'lobby',
            };
          }
        }
        this.gameTables = normalized;
        this.callbacks.onGameTablesUpdated?.(this._cloneGameTables());
        this._emitSnapshot();
        break;
      }

      case 'GAME_JOIN_DENIED': {
        if (fromPeerId !== this.hostId) break;
        this.callbacks.onToast?.(
          packet.reason || 'This game station is currently occupied.',
          'warning'
        );
        this.callbacks.onGameJoinDenied?.(packet.stationId, packet.reason);
        break;
      }

      case 'GAME_EVENT': {
        if (fromPeerId !== this.hostId) break;
        this.callbacks.onGameEvent?.(packet);
        break;
      }

      case 'GAME_PACKET': {
        if (packet.stationId && packet.payload) {
          this.callbacks.onGamePacket?.(fromPeerId, packet.stationId, packet.payload);
        }
        break;
      }

      case 'ARCADE_SCORE_SUBMIT': {
        if (!this.isHost) break;
        const submitterName =
          this.participants.get(fromPeerId)?.name || packet.name || 'Guest';
        this._processArcadeScoreAsHost(
          packet.stationId,
          packet.score,
          submitterName,
          fromPeerId
        );
        break;
      }

      case 'HIGHSCORES_SYNC': {
        if (fromPeerId !== this.hostId || !packet.highScores) break;
        this.highScores = {
          arcade_invaders: packet.highScores.arcade_invaders || [],
          arcade_breaker: packet.highScores.arcade_breaker || [],
        };
        if (packet.newRecord) {
          const stLabel =
            GAME_STATION_MAP[packet.newRecord.stationId]?.label || 'Arcade';
          this.callbacks.onToast?.(
            `New ${stLabel} record! ${packet.newRecord.name}: ${packet.newRecord.score}`,
            'success'
          );
        }
        this.callbacks.onHighScoresUpdated?.(this._cloneHighScores());
        this._emitSnapshot();
        break;
      }

      case 'PARTY_SESSION_SYNC': {
        if (fromPeerId !== this.hostId || !packet.partySession) break;
        this.partySession = normalizePartySession(packet.partySession, true);
        this.callbacks.onPartySessionUpdated?.(this._clonePartySession());
        this._emitSnapshot();
        break;
      }

      case 'PARTY_VOTE_CAST': {
        if (!this.isHost) break;
        if (this.partySession.phase !== 'voting' || !this.partySession.vote.active) break;
        const opt = packet.optionId;
        if (opt !== 'arena_shooter' && opt !== 'obstacle_rush') break;
        this.partySession.vote.votes[fromPeerId] = opt;
        this._checkVoteCompletionAsHost();
        if (this.partySession.phase === 'voting') {
          this._broadcastPartySession();
        }
        break;
      }

      case 'PARTY_GAME_PACKET': {
        if (packet.payload) {
          this.callbacks.onPartyGamePacket?.(fromPeerId, packet.payload);
        }
        break;
      }

      default:
        break;
    }
  }

  _processSeatClaimAsHost(requesterId, seatId) {
    if (!this.participants.has(requesterId)) return;
    if (!SEAT_MAP[seatId]) return;
    const currentOccupant = this.seats[seatId];
    if (currentOccupant && currentOccupant !== requesterId) {
      this.peerManager?.sendToPeer(requesterId, { type: 'SEAT_CLAIM_DENIED', seatId }, 'control');
      return;
    }

    for (const [sid, occ] of Object.entries(this.seats)) {
      if (occ === requesterId) delete this.seats[sid];
    }
    this.seats[seatId] = requesterId;

    for (const p of this.participants.values()) {
      p.seatId = null;
    }
    for (const [sid, occ] of Object.entries(this.seats)) {
      const p = this.participants.get(occ);
      if (p) p.seatId = sid;
    }

    if (requesterId === this.localPeerId) {
      const prev = this.localSeatId;
      this.localSeatId = seatId;
      this.callbacks.onLocalSeatChanged?.(seatId, prev);
    }

    this.peerManager?.broadcast({ type: 'SEAT_STATE_SYNC', seats: this.seats }, 'control');
    this.callbacks.onSeatsUpdated?.(this.seats);
    this._emitSnapshot();
  }

  _releaseSeatAsHost(peerId) {
    let changed = false;
    for (const [sid, occ] of Object.entries(this.seats)) {
      if (occ === peerId) {
        delete this.seats[sid];
        changed = true;
      }
    }
    const p = this.participants.get(peerId);
    if (p && p.seatId) {
      p.seatId = null;
      changed = true;
    }
    if (!changed) return;

    if (peerId === this.localPeerId) {
      const prev = this.localSeatId;
      this.localSeatId = null;
      this.callbacks.onLocalSeatChanged?.(null, prev);
    }

    this.peerManager?.broadcast({ type: 'SEAT_STATE_SYNC', seats: this.seats }, 'control');
    this.callbacks.onSeatsUpdated?.(this.seats);
    this._emitSnapshot();
  }

  requestSeat(seatId) {
    if (this.seats[seatId] && this.seats[seatId] !== this.localPeerId) {
      this.callbacks.onToast?.('That seat is already occupied.', 'warning');
      return;
    }
    if (this.isHost) {
      this._processSeatClaimAsHost(this.localPeerId, seatId);
    } else {
      this.peerManager?.sendToPeer(
        this.hostId,
        { type: 'SEAT_CLAIM_REQUEST', seatId },
        'control'
      );
    }
  }

  leaveSeat() {
    if (!this.localSeatId) return;
    if (this.isHost) {
      this._releaseSeatAsHost(this.localPeerId);
    } else {
      const prev = this.localSeatId;
      this.localSeatId = null;
      const local = this.participants.get(this.localPeerId);
      if (local) local.seatId = null;
      this.callbacks.onLocalSeatChanged?.(null, prev);
      this.peerManager?.sendToPeer(this.hostId, { type: 'SEAT_LEAVE' }, 'control');
      this._emitSnapshot();
    }
  }

  _processGameJoinAsHost(requesterId, stationId, requestedRole = 'player', preferredSpotIdx = null) {
    if (!this.participants.has(requesterId)) return;
    const station = GAME_STATION_MAP[stationId];
    if (!station) return;
    const targetTable = this.gameTables[stationId];
    const role = requestedRole === 'spectator' ? 'spectator' : 'player';

    if (role === 'spectator' && !station.allowSpectate) {
      const denial = {
        type: 'GAME_JOIN_DENIED',
        stationId,
        reason: `${station.label} does not allow spectating.`,
      };
      if (requesterId === this.localPeerId) {
        this.callbacks.onToast?.(denial.reason, 'warning');
        this.callbacks.onGameJoinDenied?.(stationId, denial.reason);
      } else {
        this.peerManager?.sendToPeer(requesterId, denial, 'control');
      }
      return;
    }

    if (
      role === 'player' &&
      !targetTable.players.includes(requesterId) &&
      targetTable.players.length >= station.maxPlayers &&
      !station.allowSpectate
    ) {
      const occName = this.participants.get(targetTable.players[0])?.name || 'another player';
      const denial = {
        type: 'GAME_JOIN_DENIED',
        stationId,
        reason: `${station.label} is currently in use by ${occName}.`,
      };
      if (requesterId === this.localPeerId) {
        this.callbacks.onToast?.(denial.reason, 'warning');
        this.callbacks.onGameJoinDenied?.(stationId, denial.reason);
      } else {
        this.peerManager?.sendToPeer(requesterId, denial, 'control');
      }
      return;
    }

    if (role === 'player' && targetTable.players.includes(requesterId)) {
      return;
    }

    const matchLocked = station.mode === 'multiplayer' && targetTable.status === 'playing';
    const { lostOpponentStations } = this._removePeerFromAllGames(requesterId);
    const table = this.gameTables[stationId];

    if (role === 'spectator' || matchLocked || table.players.length >= station.maxPlayers) {
      if (station.allowSpectate && !table.spectators.includes(requesterId)) {
        table.spectators.push(requesterId);
      }
    } else {
      if (!table.playerSpots) table.playerSpots = {};
      const occupiedSpots = new Set();
      for (const pid of table.players) {
        const sIdx = table.playerSpots[pid];
        if (Number.isInteger(sIdx)) occupiedSpots.add(sIdx);
      }
      const spotCount = Math.max(1, station.playerSpots?.length || 1);
      let assignedSpot = 0;
      if (
        Number.isInteger(preferredSpotIdx) &&
        preferredSpotIdx >= 0 &&
        preferredSpotIdx < spotCount &&
        !occupiedSpots.has(preferredSpotIdx)
      ) {
        assignedSpot = preferredSpotIdx;
      } else {
        for (let i = 0; i < spotCount; i += 1) {
          if (!occupiedSpots.has(i)) {
            assignedSpot = i;
            break;
          }
        }
      }
      table.players.push(requesterId);
      table.playerSpots[requesterId] = assignedSpot;
    }

    const tablesCopy = this._cloneGameTables();
    this.peerManager?.broadcast({ type: 'GAME_TABLES_SYNC', gameTables: tablesCopy }, 'control');
    for (const sid of lostOpponentStations) {
      const leaverName = this.participants.get(requesterId)?.name || 'Player';
      const evt = { type: 'GAME_EVENT', stationId: sid, event: 'opponent_left', name: leaverName };
      this.peerManager?.broadcast(evt, 'control');
      this.callbacks.onGameEvent?.(evt);
    }
    this.callbacks.onGameTablesUpdated?.(tablesCopy);
    this._emitSnapshot();
  }

  _processGameStartAsHost(requesterId, stationId) {
    const station = GAME_STATION_MAP[stationId];
    const table = this.gameTables[stationId];
    if (!station || station.mode !== 'multiplayer' || !table) return;
    if (table.status !== 'lobby') return;
    if (table.players[0] !== requesterId) return;
    if (table.players.length < (station.minPlayers || 2)) return;

    table.status = 'playing';
    const tablesCopy = this._cloneGameTables();
    this.peerManager?.broadcast({ type: 'GAME_TABLES_SYNC', gameTables: tablesCopy }, 'control');
    this.callbacks.onGameTablesUpdated?.(tablesCopy);
    this._emitSnapshot();
  }

  _processGameResetAsHost(requesterId, stationId) {
    const station = GAME_STATION_MAP[stationId];
    const table = this.gameTables[stationId];
    if (!station || station.mode !== 'multiplayer' || !table) return;
    if (table.players[0] !== requesterId) return;
    if (table.status === 'lobby') return;

    table.status = 'lobby';
    const tablesCopy = this._cloneGameTables();
    this.peerManager?.broadcast({ type: 'GAME_TABLES_SYNC', gameTables: tablesCopy }, 'control');
    this.callbacks.onGameTablesUpdated?.(tablesCopy);
    this._emitSnapshot();
  }

  _processGameLeaveAsHost(peerId, stationId = null) {
    const { changed, lostOpponentStations } = this._removePeerFromAllGames(peerId, stationId);
    if (!changed) return;
    const tablesCopy = this._cloneGameTables();
    this.peerManager?.broadcast({ type: 'GAME_TABLES_SYNC', gameTables: tablesCopy }, 'control');
    const leaverName = this.participants.get(peerId)?.name || 'Player';
    for (const sid of lostOpponentStations) {
      const evt = { type: 'GAME_EVENT', stationId: sid, event: 'opponent_left', name: leaverName };
      this.peerManager?.broadcast(evt, 'control');
      this.callbacks.onGameEvent?.(evt);
    }
    this.callbacks.onGameTablesUpdated?.(tablesCopy);
    this._emitSnapshot();
  }

  _processArcadeScoreAsHost(stationId, rawScore, name, peerId) {
    if (stationId !== 'arcade_invaders' && stationId !== 'arcade_breaker') return;
    const score = Math.max(0, Math.floor(Number(rawScore) || 0));
    if (score <= 0) return;

    const list = [...(this.highScores[stationId] || [])];
    const prevTop = list[0]?.score || 0;
    const cleanName = String(name || 'Guest').slice(0, 24);
    list.push({ name: cleanName, score, peerId, at: Date.now() });
    list.sort((a, b) => b.score - a.score || a.at - b.at);
    this.highScores[stationId] = list.slice(0, 5);

    const newRecord = score > prevTop ? { stationId, name: cleanName, score } : null;
    const copy = this._cloneHighScores();
    this.peerManager?.broadcast(
      { type: 'HIGHSCORES_SYNC', highScores: copy, newRecord },
      'control'
    );
    if (newRecord) {
      const stLabel = GAME_STATION_MAP[stationId]?.label || 'Arcade';
      this.callbacks.onToast?.(`New ${stLabel} record! ${cleanName}: ${score}`, 'success');
    }
    this.callbacks.onHighScoresUpdated?.(copy);
    this._emitSnapshot();
  }

  requestJoinGame(stationId, role = 'player', preferredSpotIdx = null) {
    if (!GAME_STATION_MAP[stationId]) return;
    if (this.isHost) {
      this._processGameJoinAsHost(this.localPeerId, stationId, role, preferredSpotIdx);
    } else {
      this.peerManager?.sendToPeer(
        this.hostId,
        { type: 'GAME_JOIN_REQUEST', stationId, role, spotIdx: preferredSpotIdx },
        'control'
      );
    }
  }

  leaveGame(stationId = null) {
    if (this.isHost) {
      this._processGameLeaveAsHost(this.localPeerId, stationId);
    } else {
      this.peerManager?.sendToPeer(
        this.hostId,
        { type: 'GAME_LEAVE', stationId },
        'control'
      );
    }
  }

  requestStartGame(stationId) {
    if (!GAME_STATION_MAP[stationId]) return;
    if (this.isHost) {
      this._processGameStartAsHost(this.localPeerId, stationId);
    } else {
      this.peerManager?.sendToPeer(
        this.hostId,
        { type: 'GAME_START_REQUEST', stationId },
        'control'
      );
    }
  }

  requestResetGame(stationId) {
    if (!GAME_STATION_MAP[stationId]) return;
    if (this.isHost) {
      this._processGameResetAsHost(this.localPeerId, stationId);
    } else {
      this.peerManager?.sendToPeer(
        this.hostId,
        { type: 'GAME_RESET_REQUEST', stationId },
        'control'
      );
    }
  }

  sendGamePacket(stationId, payload, channelType = 'control') {
    const table = this.gameTables[stationId];
    if (!table) return;
    const recipients = new Set([...(table.players || []), ...(table.spectators || [])]);
    recipients.delete(this.localPeerId);
    if (recipients.size === 0) return;

    const packet = { type: 'GAME_PACKET', stationId, payload };
    for (const targetPeerId of recipients) {
      this.peerManager?.sendToPeer(targetPeerId, packet, channelType);
    }
  }

  getGameTransportMode(stationId) {
    const table = this.gameTables[stationId];
    if (!table) return 'LOCAL';
    const opponentId = (table.players || []).find((pid) => pid !== this.localPeerId);
    if (!opponentId) return 'LOCAL';
    return this.peerManager?.getTransportMode(opponentId) || 'RELAY';
  }

  submitArcadeScore(stationId, score) {
    const cleanScore = Math.max(0, Math.floor(Number(score) || 0));
    if (cleanScore <= 0) return;
    const localName = this.participants.get(this.localPeerId)?.name || 'Guest';
    if (this.isHost) {
      this._processArcadeScoreAsHost(stationId, cleanScore, localName, this.localPeerId);
    } else {
      this.peerManager?.sendToPeer(
        this.hostId,
        { type: 'ARCADE_SCORE_SUBMIT', stationId, score: cleanScore, name: localName },
        'control'
      );
    }
  }

  sendTransformIfDue(transform, nowMs, force = false) {
    const local = this.participants.get(this.localPeerId);
    if (local) {
      local.position = transform.position;
      local.yaw = transform.yaw;
      local.animState = transform.animState;
    }

    const sig = `${transform.position.x},${transform.position.y},${transform.position.z},${transform.yaw},${transform.animState}`;
    if (!force) {
      const elapsed = nowMs - this.lastTransformSentAt;
      const minInterval = 1000 / TRANSFORM_SEND_HZ;

      if (sig === this.lastSentSignature && elapsed < TRANSFORM_HEARTBEAT_MS) return;
      if (elapsed < minInterval) return;
    }

    this.lastTransformSentAt = nowMs;
    this.lastSentSignature = sig;
    this.peerManager?.broadcast({ type: 'TRANSFORM', transform }, 'state');
  }

  updateLocalVoiceState({ micEnabled }) {
    const local = this.participants.get(this.localPeerId);
    if (local) {
      if (typeof micEnabled === 'boolean') local.micEnabled = micEnabled;
      this.callbacks.onParticipantUpdated?.(local);
    }
    this.peerManager?.broadcast(
      {
        type: 'VOICE_STATE',
        micEnabled: local?.micEnabled,
      },
      'control'
    );
    this._emitSnapshot();
  }

  setSpeakingState(peerId, isSpeaking) {
    const p = this.participants.get(peerId);
    if (!p || p.isSpeaking === isSpeaking) return;
    p.isSpeaking = isSpeaking;
    this.callbacks.onParticipantUpdated?.(p);
    this._emitSnapshot();
  }

  notifyScreenShareState(active) {
    if (active) {
      this.presenterId = this.localPeerId;
    } else if (this.presenterId === this.localPeerId) {
      this.presenterId = null;
    }
    this.peerManager?.broadcast({ type: 'SCREEN_SHARE_STATE', active }, 'control');
    this._emitSnapshot();
  }

  // Party Game Session (Portal -> Vote -> Lobby -> Arena Shooter)
  openPartyChooserAsHost() {
    if (!this.isHost) return;
    this._clearPartyVoteTimer();
    const keepSettings = { ...this.partySession.settings };
    this.partySession = createIdlePartySession();
    this.partySession.settings = keepSettings;
    this.partySession.phase = 'choosing';
    this._broadcastPartySession();
  }

  selectPartyGameAsHost(gameId) {
    if (!this.isHost) return;
    if (gameId !== 'arena_shooter' && gameId !== 'obstacle_rush') return;
    this._clearPartyVoteTimer();
    this.partySession.phase = 'lobby';
    this.partySession.selectedGame = gameId;
    this.partySession.vote.active = false;
    this.partySession.vote.tieBreak = false;
    this.partySession.standings = null;
    this.partySession.matchPayload = null;
    this._broadcastPartySession();
  }

  startPartyVoteAsHost(durationSec = 15) {
    if (!this.isHost) return;
    this._clearPartyVoteTimer();
    this.partySession.phase = 'voting';
    this.partySession.selectedGame = null;
    this.partySession.standings = null;
    this.partySession.matchPayload = null;
    this.partySession.vote = {
      active: true,
      options: ['arena_shooter', 'obstacle_rush'],
      votes: {},
      endsAt: Date.now() + durationSec * 1000,
      tieBreak: false,
      winner: null,
    };
    this._armPartyVoteTimer();
    this._broadcastPartySession();
  }

  castPartyVote(optionId) {
    if (optionId !== 'arena_shooter' && optionId !== 'obstacle_rush') return;
    if (this.partySession.phase !== 'voting' || !this.partySession.vote.active) return;
    if (this.isHost) {
      this.partySession.vote.votes[this.localPeerId] = optionId;
      this._checkVoteCompletionAsHost();
      if (this.partySession.phase === 'voting') {
        this._broadcastPartySession();
      }
    } else {
      this.partySession.vote.votes[this.localPeerId] = optionId;
      this.peerManager?.sendToPeer(
        this.hostId,
        { type: 'PARTY_VOTE_CAST', optionId },
        'control'
      );
      this._emitSnapshot();
    }
  }

  updatePartySettingsAsHost(partialSettings) {
    if (!this.isHost || !partialSettings) return;
    this.partySession.settings = {
      ...this.partySession.settings,
      ...partialSettings,
    };
    this._broadcastPartySession();
  }

  launchPartyMatchAsHost(matchPayload) {
    if (!this.isHost) return;
    if (this.partySession.phase === 'playing') return;
    if (this.presenterId) {
      this.stopPresenterAsHost();
    }
    this._clearPartyVoteTimer();
    this.partySession.phase = 'playing';
    this.partySession.selectedGame =
      matchPayload?.gameId || this.partySession.selectedGame || 'arena_shooter';
    this.partySession.matchPayload = matchPayload
      ? {
          ...matchPayload,
          matchId: matchPayload.matchId || `match_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        }
      : null;
    this.partySession.standings = null;
    this._broadcastPartySession();
  }

  finishPartyMatchAsHost(standings) {
    if (!this.isHost) return;
    this.partySession.phase = 'post_match';
    this.partySession.standings = Array.isArray(standings) ? standings : [];
    this._broadcastPartySession();
  }

  returnPartyToLobbyAsHost() {
    if (!this.isHost) return;
    this._clearPartyVoteTimer();
    this.partySession.phase = 'lobby';
    this.partySession.selectedGame = this.partySession.selectedGame || 'arena_shooter';
    this.partySession.matchPayload = null;
    this.partySession.standings = null;
    this._broadcastPartySession();
  }

  closePartySessionAsHost() {
    if (!this.isHost) return;
    this._clearPartyVoteTimer();
    const keepSettings = { ...this.partySession.settings };
    this.partySession = createIdlePartySession();
    this.partySession.settings = keepSettings;
    this._broadcastPartySession();
  }

  sendPartyGamePacket(payload, channelType = 'control', targetPeerId = null) {
    const packet = { type: 'PARTY_GAME_PACKET', payload };
    if (targetPeerId) {
      this.peerManager?.sendToPeer(targetPeerId, packet, channelType);
    } else {
      this.peerManager?.broadcast(packet, channelType);
    }
  }

  // Host moderation actions
  setRoomSettings(nextSettings) {
    if (!this.isHost) return;
    this.signaling.updateRoomSettings(nextSettings);
  }

  mutePeerAsHost(targetPeerId, muted) {
    if (!this.isHost || targetPeerId === this.localPeerId) return;
    const nextMuted = Boolean(muted);
    const target = this.participants.get(targetPeerId);
    if (target) {
      target.mutedByHost = nextMuted;
      this.callbacks.onParticipantUpdated?.(target);
    }
    this.peerManager?.broadcast(
      { type: 'HOST_MUTE_PEER', targetPeerId, muted: nextMuted },
      'control'
    );
    this._emitSnapshot();
  }

  stopPresenterAsHost() {
    if (!this.isHost || !this.presenterId) return;
    if (this.presenterId === this.localPeerId) {
      this.callbacks.onForceStopScreenShare?.();
      return;
    }
    this.peerManager?.broadcast(
      { type: 'HOST_STOP_SCREEN_SHARE', clearPresenter: true },
      'control'
    );
    this.presenterId = null;
    this.callbacks.onPresenterChanged?.(null, null);
    this._emitSnapshot();
  }

  kickPeerAsHost(targetPeerId) {
    if (!this.isHost || targetPeerId === this.localPeerId) return;
    this.signaling.kickPeer(targetPeerId);
  }

  closeRoomAsHost() {
    if (!this.isHost) return;
    this.signaling.closeRoom();
  }

  leaveRoom() {
    this.signaling.leaveRoom();
  }

  getParticipantList() {
    return Array.from(this.participants.values()).sort((a, b) => {
      if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  _emitSnapshot() {
    this.callbacks.onStateChanged?.({
      roomId: this.roomId,
      localPeerId: this.localPeerId,
      hostId: this.hostId,
      isHost: this.isHost,
      roomSettings: { ...this.roomSettings },
      participants: this.getParticipantList(),
      seats: { ...this.seats },
      localSeatId: this.localSeatId,
      gameTables: this._cloneGameTables(),
      highScores: this._cloneHighScores(),
      partySession: this._clonePartySession(),
      presenterId: this.presenterId,
      presenterName: this.participants.get(this.presenterId)?.name || null,
      localVoiceMode: this.roomSettings.voiceMode || 'proximity',
      localMutedByHost: this.localMutedByHost,
    });
  }

  dispose() {
    this._clearPartyVoteTimer();
    for (const unsub of this.unsubs) unsub();
    this.unsubs = [];
    this.peerManager?.dispose();
    this.peerManager = null;
  }
}
