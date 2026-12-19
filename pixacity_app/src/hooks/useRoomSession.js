import { useCallback, useEffect, useRef, useState } from 'react';
import { GAME_STATION_MAP, SEAT_MAP } from '../config/hangoutSpaceConfig.js';
import { HangoutEngine } from '../engine/HangoutEngine.js';
import { VoiceEngine } from '../media/VoiceEngine.js';
import { ScreenShareEngine, isScreenShareSupported } from '../media/ScreenShareEngine.js';
import { SignalingClient } from '../networking/SignalingClient.js';
import { RoomController } from '../networking/RoomController.js';
import { ArenaEngine } from '../engine/arena/ArenaEngine.js';
import { ARENA_SPAWN_POINTS } from '../engine/arena/arenaConfig.js';
import { ObstacleEngine } from '../engine/obstacle/ObstacleEngine.js';
import { appSound } from '../media/AppSoundEngine.js';
import { trackEvent } from '../utils/analytics.js';

const INITIAL_ROOM_STATE = {
  roomId: '',
  localPeerId: '',
  hostId: '',
  isHost: false,
  roomSettings: { locked: false, voiceMode: 'proximity', allowScreenShare: true },
  participants: [],
  seats: {},
  localSeatId: null,
  gameTables: {},
  highScores: { arcade_invaders: [], arcade_breaker: [] },
  partySession: {
    phase: 'idle',
    selectedGame: null,
    vote: { active: false, options: ['arena_shooter', 'obstacle_rush'], votes: {}, endsAt: 0, tieBreak: false, winner: null },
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
  },
  presenterId: null,
  presenterName: null,
  localVoiceMode: 'proximity',
  localMutedByHost: false,
};

export function useRoomSession(deviceProfile) {
  const [phase, setPhase] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('room') ? 'lobby_join' : 'landing';
  });
  const [targetRoomId, setTargetRoomId] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').trim().toUpperCase();
  });

  const [loading, setLoading] = useState(false);
  const [loadingState, setLoadingState] = useState({ pct: 0, text: 'Preparing Hangout Space...' });
  const [errorState, setErrorState] = useState(null);
  const [lobbyError, setLobbyError] = useState('');

  const [nearestSeat, setNearestSeat] = useState(null);
  const [nearestGame, setNearestGame] = useState(null);
  const [activeGame, setActiveGame] = useState(null);
  const [nearPodium, setNearPodium] = useState(false);
  const [nearPortal, setNearPortal] = useState(false);
  const [presentationFreeLook, setPresentationFreeLook] = useState(false);
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [localMutedPeers, setLocalMutedPeers] = useState([]);

  const [roomState, setRoomState] = useState(INITIAL_ROOM_STATE);

  const [micEnabled, setMicEnabled] = useState(true);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [masterVolume, setMasterVolume] = useState(1.0);
  const [arenaGameVolume, setArenaGameVolume] = useState(0.8);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [quality, setQuality] = useState(deviceProfile.isMobileLayout ? 'medium' : 'high');
  const [sensitivity, setSensitivity] = useState(1.0);
  const [toasts, setToasts] = useState([]);
  const [selectedMicId, setSelectedMicId] = useState('');
  const [selectedSpeakerId, setSelectedSpeakerId] = useState('');

  const canvasContainerRef = useRef(null);
  const voiceEngineRef = useRef(null);
  if (!voiceEngineRef.current) {
    voiceEngineRef.current = new VoiceEngine();
  }
  const screenShareEngineRef = useRef(null);
  if (!screenShareEngineRef.current) {
    screenShareEngineRef.current = new ScreenShareEngine();
  }

  const signalingRef = useRef(null);
  const controllerRef = useRef(null);
  const engineRef = useRef(null);
  const pendingJoinRef = useRef(null);
  const sessionGenRef = useRef(0);
  const transformTimerRef = useRef(null);
  const speakingTimerRef = useRef(null);
  const roomStateRef = useRef(roomState);
  roomStateRef.current = roomState;

  const suppressNextUnlockMenuRef = useRef(false);
  const lastUnlockMenuAtRef = useRef(0);
  const presentationFreeLookRef = useRef(presentationFreeLook);
  presentationFreeLookRef.current = presentationFreeLook;
  const activeGameRef = useRef(activeGame);
  activeGameRef.current = activeGame;
  const gamePacketListenersRef = useRef(new Map());
  const partyPacketListenersRef = useRef(new Set());
  const partyPeerLeftListenersRef = useRef(new Set());
  const partyPhaseRef = useRef('idle');
  partyPhaseRef.current = roomState.partySession?.phase || 'idle';
  const snappedGameKeyRef = useRef('');
  const lastGameClosedAtRef = useRef(0);
  const sessionStatsRef = useRef({
    isHost: false,
    startedAt: 0,
    peakPlayers: 0,
    uniquePeers: new Set(),
    reported: false,
  });

  const formatDurationBucket = (ms) => {
    const mins = ms / 60000;
    if (mins < 1) return '<1m';
    if (mins < 5) return '1-5m';
    if (mins < 15) return '5-15m';
    if (mins < 30) return '15-30m';
    return '30m+';
  };

  const resetSessionStats = useCallback(() => {
    sessionStatsRef.current = {
      isHost: false,
      startedAt: 0,
      peakPlayers: 0,
      uniquePeers: new Set(),
      reported: false,
    };
  }, []);

  const flushSessionSummary = useCallback(() => {
    const stats = sessionStatsRef.current;
    if (stats.reported || !stats.isHost || stats.peakPlayers <= 0) return;
    stats.reported = true;
    const durationMs = stats.startedAt > 0 ? Math.max(0, Date.now() - stats.startedAt) : 0;
    trackEvent('room_session_summary', {
      peakPlayers: stats.peakPlayers,
      uniquePlayers: stats.uniquePeers.size || stats.peakPlayers,
      duration: formatDurationBucket(durationMs),
    });
  }, []);

  const toggleMicRef = useRef(null);
  const toggleScreenShareRef = useRef(null);
  const openGameStationRef = useRef(null);
  const openPartyPortalRef = useRef(null);

  const pushToast = useCallback((message, kind = 'info') => {
    appSound.playToast(kind);
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const cleanupRoom = useCallback(() => {
    flushSessionSummary();
    resetSessionStats();
    sessionGenRef.current += 1;
    if (transformTimerRef.current) {
      clearInterval(transformTimerRef.current);
      transformTimerRef.current = null;
    }
    if (speakingTimerRef.current) {
      clearInterval(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    screenShareEngineRef.current?.stop(false);
    voiceEngineRef.current?.detachScreenAudio();
    voiceEngineRef.current?.detachAllRemotePeers();
    controllerRef.current?.dispose();
    controllerRef.current = null;
    signalingRef.current?.disconnect();
    signalingRef.current = null;
    engineRef.current?.dispose();
    engineRef.current = null;
    pendingJoinRef.current = null;

    setNearestSeat(null);
    setNearestGame(null);
    setActiveGame(null);
    snappedGameKeyRef.current = '';
    gamePacketListenersRef.current.clear();
    partyPacketListenersRef.current.clear();
    partyPeerLeftListenersRef.current.clear();
    setNearPodium(false);
    setNearPortal(false);
    setLocalMutedPeers([]);
    setRoomState(INITIAL_ROOM_STATE);
    setPresentationFreeLook(false);
    setIsPointerLocked(false);
    setMenuOpen(false);
  }, [flushSessionSummary, resetSessionStats]);

  useEffect(() => {
    const handlePageHide = () => flushSessionSummary();
    window.addEventListener('pagehide', handlePageHide);
    return () => window.removeEventListener('pagehide', handlePageHide);
  }, [flushSessionSummary]);

  useEffect(() => {
    appSound.attachGlobalUIHooks();
    appSound.setMuted(speakerMuted);
    appSound.setVolume(masterVolume);
  }, [speakerMuted, masterVolume]);

  useEffect(() => {
    return () => {
      cleanupRoom();
      voiceEngineRef.current?.dispose();
    };
  }, [cleanupRoom]);

  const enterSession = useCallback(async (mode, roomIdInput, profile) => {
    setLobbyError('');
    const signaling = new SignalingClient();
    try {
      await signaling.connect();

      const enrichedProfile = {
        ...profile,
        device: {
          type: deviceProfile.deviceType,
          label: deviceProfile.deviceLabel,
        },
      };

      let payload;
      if (mode === 'create') {
        payload = await signaling.createRoom(enrichedProfile);
        const url = new URL(window.location.href);
        url.searchParams.set('room', payload.roomId);
        window.history.replaceState({}, '', url.toString());
      } else {
        payload = await signaling.joinRoom(roomIdInput, enrichedProfile);
      }

      signalingRef.current = signaling;
      pendingJoinRef.current = { payload, profile: enrichedProfile };
      setMicEnabled(Boolean(enrichedProfile.micEnabled));
      setSelectedMicId(voiceEngineRef.current?.selectedMicId || '');
      setSelectedSpeakerId(voiceEngineRef.current?.selectedSpeakerId || '');
      setLoading(true);
      setLoadingState({ pct: 10, text: 'Connecting to Hangout Space...' });
      setPhase('in_room');
      trackEvent('room_entered', {
        mode,
        device: deviceProfile.deviceType || 'unknown',
        micEnabled: Boolean(enrichedProfile.micEnabled),
      });
    } catch (err) {
      signaling.disconnect();
      throw err;
    }
  }, [deviceProfile.deviceLabel, deviceProfile.deviceType]);

  const toggleMic = useCallback(async () => {
    const ctrl = controllerRef.current;
    const voice = voiceEngineRef.current;
    if (!ctrl || !voice) return;

    if (ctrl.localMutedByHost) {
      pushToast('You were muted by the room host.', 'warning');
      return;
    }

    if (!voice.localStream) {
      const gen = sessionGenRef.current;
      const res = await voice.acquireMicrophone(voice.selectedMicId, {
        preferSpeakerphone: Boolean(deviceProfile.isMobileDevice),
      });
      if (sessionGenRef.current !== gen || controllerRef.current !== ctrl) {
        if (res.stream) voice.releaseMicrophone();
        return;
      }
      if (!res.stream) {
        pushToast(res.error || 'Microphone permission denied.', 'warning');
        return;
      }
      setSelectedMicId(voice.selectedMicId || '');
      ctrl.peerManager?.setLocalMicStream(res.stream);
      voice.setMicEnabled(true);
      setMicEnabled(true);
      appSound.playToggle(true);
      ctrl.updateLocalVoiceState({ micEnabled: true });
      return;
    }

    const next = voice.setMicEnabled(!voice.micEnabled);
    setMicEnabled(next);
    appSound.playToggle(next);
    ctrl.updateLocalVoiceState({ micEnabled: next });
  }, [deviceProfile.isMobileDevice, pushToast]);
  toggleMicRef.current = toggleMic;

  const toggleScreenShare = useCallback(
    async (requirePodium = true) => {
      const ctrl = controllerRef.current;
      const eng = engineRef.current;
      const screen = screenShareEngineRef.current;
      if (!ctrl || !eng) return;

      const isLocalPresenter = ctrl.presenterId === ctrl.localPeerId;
      if (isLocalPresenter) {
        screen.stop(false);
        ctrl.peerManager?.setLocalScreenStream(null);
        ctrl.notifyScreenShareState(false);
        eng.setScreenStream(null, '');
        appSound.playScreenShare(false);
        return;
      }

      if (requirePodium && !eng.isNearPodium()) {
        pushToast('Walk up to the Presenter Podium on stage to share your screen.', 'warning');
        return;
      }

      if (!ctrl.roomSettings.allowScreenShare && !ctrl.isHost) {
        pushToast('Only the host can share their screen right now.', 'warning');
        return;
      }

      if (!isScreenShareSupported(deviceProfile.isMobileDevice || deviceProfile.isTouchDevice)) {
        pushToast(
          'Screen sharing is only available on desktop devices.',
          'warning'
        );
        return;
      }

      if (ctrl.presenterId && ctrl.presenterId !== ctrl.localPeerId && !ctrl.isHost) {
        pushToast(
          `${roomStateRef.current.presenterName || 'Someone'} is already presenting.`,
          'warning'
        );
        return;
      }

      if (ctrl.presenterId && ctrl.presenterId !== ctrl.localPeerId && ctrl.isHost) {
        ctrl.stopPresenterAsHost();
      }

      // Release pointer lock cleanly before browser screen-share picker opens
      if (document.pointerLockElement) {
        suppressNextUnlockMenuRef.current = true;
        eng.exitPointerLock();
      }

      const gen = sessionGenRef.current;
      const res = await screen.start(() => {
        if (controllerRef.current !== ctrl) return;
        ctrl.peerManager?.setLocalScreenStream(null);
        ctrl.notifyScreenShareState(false);
        if (engineRef.current === eng) {
          eng.setScreenStream(null, '');
        }
      }, deviceProfile.isMobileDevice || deviceProfile.isTouchDevice);

      window.setTimeout(() => {
        suppressNextUnlockMenuRef.current = false;
      }, 200);

      if (sessionGenRef.current !== gen || controllerRef.current !== ctrl || engineRef.current !== eng) {
        if (res.stream) {
          screen.stop(false);
        }
        return;
      }

      if (!res.stream) {
        if (res.error && !res.cancelled) {
          pushToast(res.error, 'warning');
        }
        return;
      }

      ctrl.peerManager?.setLocalScreenStream(res.stream);
      ctrl.notifyScreenShareState(true);
      appSound.playScreenShare(true);
      trackEvent('screen_share_started', { hasAudio: Boolean(res.hasAudio) });
      const localName =
        roomStateRef.current.participants.find((p) => p.peerId === ctrl.localPeerId)?.name || 'You';
      eng.setScreenStream(res.stream, localName);
      pushToast(
        res.hasAudio
          ? 'Screen sharing started with audio.'
          : 'Screen sharing started (no audio track — check "Share audio" in browser picker to share sound).',
        'info'
      );
    },
    [pushToast]
  );
  toggleScreenShareRef.current = toggleScreenShare;

  const subscribeGamePackets = useCallback((stationId, handler) => {
    if (!gamePacketListenersRef.current.has(stationId)) {
      gamePacketListenersRef.current.set(stationId, new Set());
    }
    const set = gamePacketListenersRef.current.get(stationId);
    set.add(handler);
    return () => set.delete(handler);
  }, []);

  const sendGamePacket = useCallback((stationId, payload, channelType = 'control') => {
    controllerRef.current?.sendGamePacket(stationId, payload, channelType);
  }, []);

  const getGameTransportMode = useCallback((stationId) => {
    return controllerRef.current?.getGameTransportMode(stationId) || 'LOCAL';
  }, []);

  const submitArcadeScore = useCallback((stationId, score) => {
    controllerRef.current?.submitArcadeScore(stationId, score);
  }, []);

  const openGameStation = useCallback(
    (station) => {
      const ctrl = controllerRef.current;
      const eng = engineRef.current;
      if (!station || !ctrl || !eng) return;

      const table = roomStateRef.current.gameTables?.[station.id] || {
        players: [],
        spectators: [],
        status: 'lobby',
      };
      const players = table.players || [];
      const isLockedOrFull =
        (station.mode === 'multiplayer' && table.status === 'playing') ||
        players.length >= station.maxPlayers;
      let role = 'player';
      if (!players.includes(ctrl.localPeerId) && isLockedOrFull) {
        if (station.allowSpectate) {
          role = 'spectator';
        } else {
          const occName =
            roomStateRef.current.participants.find((p) => p.peerId === players[0])?.name ||
            'someone else';
          pushToast(`${station.label} is currently in use by ${occName}.`, 'warning');
          return;
        }
      }

      if (document.pointerLockElement) {
        suppressNextUnlockMenuRef.current = true;
        eng.exitPointerLock();
      }
      window.setTimeout(() => {
        suppressNextUnlockMenuRef.current = false;
      }, 200);

      const spotIdx = eng.getNearestGameSpotIdx?.();
      snappedGameKeyRef.current = '';
      eng.setInputDisabled(true);
      eng.setRenderPaused(true);
      ctrl.requestJoinGame(station.id, role, spotIdx);
      setActiveGame({ stationId: station.id, role });
      appSound.playModalOpen();
      trackEvent(`game_${station.id}_opened`, { role });
    },
    [pushToast]
  );
  openGameStationRef.current = openGameStation;

  const startGameMatch = useCallback((stationId) => {
    controllerRef.current?.requestStartGame(stationId);
  }, []);

  const resetGameTable = useCallback((stationId) => {
    controllerRef.current?.requestResetGame(stationId);
  }, []);

  const closeActiveGame = useCallback(() => {
    const cur = activeGameRef.current;
    if (!cur) return;
    lastGameClosedAtRef.current = performance.now();
    controllerRef.current?.leaveGame(cur.stationId);
    snappedGameKeyRef.current = '';
    setActiveGame(null);
    appSound.playModalClose();
    engineRef.current?.setRenderPaused(false);
    engineRef.current?.setInputDisabled(menuOpen);
  }, [menuOpen]);

  const subscribePartyGamePackets = useCallback((handler) => {
    partyPacketListenersRef.current.add(handler);
    return () => partyPacketListenersRef.current.delete(handler);
  }, []);

  const sendPartyGamePacket = useCallback((payload, channelType = 'control', targetPeerId = null) => {
    controllerRef.current?.sendPartyGamePacket(payload, channelType, targetPeerId);
  }, []);

  const registerPartyPeerLeftHandler = useCallback((handler) => {
    partyPeerLeftListenersRef.current.add(handler);
    return () => partyPeerLeftListenersRef.current.delete(handler);
  }, []);

  const openPartyPortal = useCallback(() => {
    const ctrl = controllerRef.current;
    const eng = engineRef.current;
    if (!ctrl?.isHost || !eng) return;
    if (document.pointerLockElement) {
      suppressNextUnlockMenuRef.current = true;
      eng.exitPointerLock();
    }
    window.setTimeout(() => {
      suppressNextUnlockMenuRef.current = false;
    }, 200);
    setMenuOpen(false);
    ctrl.openPartyChooserAsHost();
    appSound.playModalOpen();
  }, []);
  openPartyPortalRef.current = openPartyPortal;

  const selectPartyGame = useCallback((gameId) => {
    controllerRef.current?.selectPartyGameAsHost(gameId);
  }, []);

  const startPartyVote = useCallback((durationSec = 15) => {
    controllerRef.current?.startPartyVoteAsHost(durationSec);
  }, []);

  const castPartyVote = useCallback((optionId) => {
    controllerRef.current?.castPartyVote(optionId);
  }, []);

  const updatePartySettings = useCallback((partial) => {
    controllerRef.current?.updatePartySettingsAsHost(partial);
  }, []);

  const launchPartyArenaMatch = useCallback((spawns) => {
    const ctrl = controllerRef.current;
    if (!ctrl?.isHost) return;
    const spawnList = Array.isArray(spawns) && spawns.length > 0 ? spawns : ARENA_SPAWN_POINTS;
    const payload = ArenaEngine.buildMatchPayload(
      ctrl.getParticipantList(),
      ctrl.partySession.settings,
      spawnList
    );
    ctrl.launchPartyMatchAsHost(payload);
    trackEvent('arena_shooter_started', {
      players: ctrl.getParticipantList().length,
    });
  }, []);

  const launchPartyObstacleRushMatch = useCallback(() => {
    const ctrl = controllerRef.current;
    if (!ctrl?.isHost) return;
    const payload = ObstacleEngine.buildMatchPayload(
      ctrl.getParticipantList(),
      ctrl.partySession.settings
    );
    ctrl.launchPartyMatchAsHost(payload);
    trackEvent('obstacle_rush_started', {
      players: ctrl.getParticipantList().length,
    });
  }, []);

  const finishPartyMatch = useCallback((standings) => {
    controllerRef.current?.finishPartyMatchAsHost(standings);
  }, []);

  const returnPartyToLobby = useCallback(() => {
    controllerRef.current?.returnPartyToLobbyAsHost();
  }, []);

  const closePartySession = useCallback(() => {
    controllerRef.current?.closePartySessionAsHost();
  }, []);

  const toggleLocalMutePeer = useCallback((peerId) => {
    const voice = voiceEngineRef.current;
    if (!voice || !peerId) return;
    const nextMuted = !voice.isPeerLocalMuted(peerId);
    voice.setPeerLocalMuted(peerId, nextMuted);
    setLocalMutedPeers(voice.getLocalMutedPeers());
  }, []);

  // Mount and run HangoutEngine once phase === 'in_room'
  useEffect(() => {
    if (phase !== 'in_room' || !pendingJoinRef.current || !canvasContainerRef.current) {
      return undefined;
    }

    let cancelled = false;
    const { payload, profile } = pendingJoinRef.current;
    pendingJoinRef.current = null;

    const voiceEngine = voiceEngineRef.current;
    const screenEngine = screenShareEngineRef.current;
    const signaling = signalingRef.current;

    const engine = new HangoutEngine(canvasContainerRef.current, {
      isTouchDevice: deviceProfile.isTouchDevice,
      isMobile: deviceProfile.isMobileLayout,
      isMobileDevice: deviceProfile.isMobileDevice || deviceProfile.isTouchDevice,
      quality,
      onNearestSeatChanged: (seat) => setNearestSeat(seat),
      onNearestGameChanged: (station) => setNearestGame(station),
      onNearPodiumChanged: (near) => setNearPodium(near),
      onNearPortalChanged: (near) => setNearPortal(near),
      onFreeLookChanged: (fl) => setPresentationFreeLook(fl),
      onPointerLockChange: (locked) => {
        setIsPointerLocked(locked);
        if (!locked) {
          if (suppressNextUnlockMenuRef.current) {
            suppressNextUnlockMenuRef.current = false;
            return;
          }
          lastUnlockMenuAtRef.current = performance.now();
          setMenuOpen(true);
        } else {
          setMenuOpen(false);
        }
      },
      onToggleMicRequested: () => toggleMicRef.current?.(),
      onToggleFreeLookRequested: () => {
        engineRef.current?.setPresentationFreeLook(!presentationFreeLookRef.current);
      },
      onInteractRequested: () => {
        const ctrl = controllerRef.current;
        if (!ctrl) return;
        if (ctrl.localSeatId) {
          ctrl.leaveSeat();
          return;
        }
        if (engine.isNearPortal() && ctrl.isHost) {
          openPartyPortalRef.current?.();
          return;
        }
        if (engine.isNearPodium()) {
          toggleScreenShareRef.current?.(true);
          return;
        }
        const gameStation = engine.getNearestGameStation();
        if (gameStation) {
          openGameStationRef.current?.(gameStation);
          return;
        }
        const seat = engine.getNearestAvailableSeat();
        if (seat) ctrl.requestSeat(seat.id);
      },
      onStandRequested: () => {
        controllerRef.current?.leaveSeat();
      },
      onFrameSpatialUpdate: (localPose, remotePositions) => {
        const st = roomStateRef.current;
        const pPhase = partyPhaseRef.current;
        const effectiveVoiceMode =
          pPhase === 'lobby' || pPhase === 'playing' || pPhase === 'post_match'
            ? 'global'
            : st.roomSettings.voiceMode || 'proximity';
        voiceEngine.updateSpatialAudio(
          localPose,
          remotePositions,
          effectiveVoiceMode
        );
      },
    });
    engineRef.current = engine;

    const controller = new RoomController(signaling, {
      onStateChanged: (next) => {
        if (next.isHost && next.participants.length > 0) {
          const stats = sessionStatsRef.current;
          stats.isHost = true;
          if (!stats.startedAt) stats.startedAt = Date.now();
          if (next.participants.length > stats.peakPlayers) {
            stats.peakPlayers = next.participants.length;
          }
          for (const p of next.participants) {
            if (p?.peerId) stats.uniquePeers.add(p.peerId);
          }
        }
        setRoomState(next);
      },
      onToast: (msg, kind) => pushToast(msg, kind),
      onParticipantJoined: (p) => engine.syncRemoteParticipant(p),
      onParticipantUpdated: (p) => engine.syncRemoteParticipant(p),
      onParticipantLeft: (peerId) => {
        engine.removeRemoteParticipant(peerId);
        voiceEngine.detachRemotePeer(peerId);
        setLocalMutedPeers(voiceEngine.getLocalMutedPeers());
      },
      onRemoteTransform: (peerId, t) => engine.updateRemoteTransform(peerId, t),
      onSeatsUpdated: (seats) => engine.setSeatOccupancy(seats),
      onGameTablesUpdated: (tables) => {
        engine.setGameStationsState(
          tables,
          controller.highScores,
          controller.getParticipantList()
        );
      },
      onHighScoresUpdated: (scores) => {
        engine.setGameStationsState(
          controller.gameTables,
          scores,
          controller.getParticipantList()
        );
      },
      onGameJoinDenied: (stationId) => {
        if (activeGameRef.current?.stationId === stationId) {
          snappedGameKeyRef.current = '';
          setActiveGame(null);
          engine.setRenderPaused(false);
          engine.setInputDisabled(false);
        }
      },
      onGameEvent: (evt) => {
        if (evt?.event === 'opponent_left' && activeGameRef.current?.stationId === evt.stationId) {
          pushToast(`${evt.name || 'A player'} left the game.`, 'info');
        }
      },
      onGamePacket: (fromPeerId, stationId, payload) => {
        const set = gamePacketListenersRef.current.get(stationId);
        if (set) {
          for (const fn of set) fn(fromPeerId, payload);
        }
      },
      onPartySessionUpdated: (nextSession) => {
        if (nextSession?.phase && nextSession.phase !== 'idle') {
          if (nextSession.phase === 'playing') {
            const ctrl = controllerRef.current;
            const isLocalPresenter =
              ctrl && (ctrl.presenterId === ctrl.localPeerId || Boolean(screenEngine.stream));
            if (isLocalPresenter) {
              screenEngine.stop(false);
              ctrl.peerManager?.setLocalScreenStream(null);
              if (ctrl.presenterId === ctrl.localPeerId) {
                ctrl.notifyScreenShareState(false);
              }
            }
            engine.setScreenStream(null, '');
            voiceEngine.detachScreenAudio();
          }
          if (activeGameRef.current) {
            controllerRef.current?.leaveGame(activeGameRef.current.stationId);
            snappedGameKeyRef.current = '';
            setActiveGame(null);
          }
          if (document.pointerLockElement) {
            suppressNextUnlockMenuRef.current = true;
            engine.exitPointerLock();
            window.setTimeout(() => {
              suppressNextUnlockMenuRef.current = false;
            }, 200);
          }
          setMenuOpen(false);
        }
      },
      onPartyGamePacket: (fromPeerId, payload) => {
        for (const fn of partyPacketListenersRef.current) {
          fn(fromPeerId, payload);
        }
      },
      onPartyPeerLeft: (peerId) => {
        for (const fn of partyPeerLeftListenersRef.current) {
          fn(peerId);
        }
      },
      onLocalSeatChanged: (seatId, prevSeatId) => {
        if (seatId) {
          engine.enterSeat(seatId);
          appSound.playSit(true);
        } else {
          engine.exitSeat(prevSeatId);
          appSound.playSit(false);
        }
      },
      onRemoteAudioStream: (peerId, stream) => {
        voiceEngine.attachRemotePeer(peerId, stream);
      },
      onRemoteScreenStream: (peerId, stream) => {
        const ctrl = controllerRef.current;
        if (!ctrl || (ctrl.presenterId && ctrl.presenterId !== peerId)) return;
        const pName = ctrl.participants.get(peerId)?.name || 'Presenter';
        engine.setScreenStream(stream, pName);
        voiceEngine.attachScreenAudio(stream);
      },
      onPresenterChanged: (presenterId, presenterName) => {
        if (!presenterId) {
          engine.setScreenStream(null, '');
          voiceEngine.detachScreenAudio();
        } else if (presenterId === controllerRef.current?.localPeerId && screenEngine.stream) {
          engine.setScreenStream(screenEngine.stream, presenterName || profile.name);
        } else if (presenterId !== controllerRef.current?.localPeerId) {
          const remoteStream = controllerRef.current?.peerManager?.getRemoteScreenStream(presenterId);
          if (remoteStream) {
            engine.setScreenStream(remoteStream, presenterName || 'Presenter');
            voiceEngine.attachScreenAudio(remoteStream);
          }
        }
      },
      onHostMuteCommand: (muted) => {
        if (muted) {
          voiceEngine.setMicEnabled(false);
          setMicEnabled(false);
        }
        controllerRef.current?.updateLocalVoiceState({
          micEnabled: muted ? false : voiceEngine.micEnabled,
        });
      },
      onForceStopScreenShare: () => {
        screenEngine.stop(false);
        controllerRef.current?.peerManager?.setLocalScreenStream(null);
        controllerRef.current?.notifyScreenShareState(false);
        engine.setScreenStream(null, '');
      },
      onRoomEnded: (reason, message) => {
        cleanupRoom();
        setErrorState({
          title:
            reason === 'kicked'
              ? 'Removed from Room'
              : reason === 'closed'
                ? 'Room Closed'
                : 'Disconnected',
          message,
        });
      },
    });
    controllerRef.current = controller;

    const gen = sessionGenRef.current;

    (async () => {
      try {
        await engine.load((pct, text) => {
          if (!cancelled && sessionGenRef.current === gen) setLoadingState({ pct, text });
        });
        if (cancelled || sessionGenRef.current !== gen) return;

        const { spawn, profile: fullProfile } = controller.initSession(payload, profile);
        await engine.spawnLocalPlayer({
          peerId: payload.peerId,
          spawn,
          profile: fullProfile,
        });
        if (cancelled || sessionGenRef.current !== gen) return;

        if (voiceEngine.localStream) {
          controller.peerManager?.setLocalMicStream(voiceEngine.localStream);
        }

        for (const p of controller.getParticipantList()) {
          if (p.peerId !== payload.peerId) {
            await engine.syncRemoteParticipant(p);
            if (cancelled || sessionGenRef.current !== gen) return;
          }
        }

        engine.setCameraSensitivity(sensitivity);
        engine.start();
        setLoading(false);
        appSound.playRoomJoin();

        transformTimerRef.current = window.setInterval(() => {
          if (sessionGenRef.current !== gen) return;
          const pPhase = partyPhaseRef.current;
          if (activeGameRef.current || pPhase === 'playing' || pPhase === 'post_match') return;
          const ctrl = controllerRef.current;
          const eng = engineRef.current;
          if (!ctrl || !eng) return;
          ctrl.sendTransformIfDue(eng.getLocalTransform(), performance.now());
        }, 50);

        speakingTimerRef.current = window.setInterval(() => {
          if (sessionGenRef.current !== gen) return;
          const ctrl = controllerRef.current;
          const eng = engineRef.current;
          if (!ctrl || !eng) return;
          const { localSpeaking, remoteSpeaking } = voiceEngine.sampleSpeakingLevels();
          const effectiveLocalSpeaking = localSpeaking && !ctrl.localMutedByHost;
          setIsSpeaking(effectiveLocalSpeaking);
          ctrl.setSpeakingState(ctrl.localPeerId, effectiveLocalSpeaking);
          const pPhase = partyPhaseRef.current;
          if (pPhase !== 'playing' && pPhase !== 'post_match') {
            eng.updateLocalProfileMeta({
              isHost: ctrl.isHost,
              micEnabled: voiceEngine.micEnabled,
              mutedByHost: ctrl.localMutedByHost,
              isSpeaking: effectiveLocalSpeaking,
            });
          }

          for (const [pid, speaking] of remoteSpeaking.entries()) {
            ctrl.setSpeakingState(pid, speaking);
          }
        }, 120);
      } catch (err) {
        if (!cancelled && sessionGenRef.current === gen) {
          cleanupRoom();
          setLoading(false);
          setErrorState({
            title: 'Failed to Load Hangout Space',
            message: err?.message || 'Unable to load 3D environment assets.',
          });
        }
      }
    })();

    return () => {
      cancelled = true;
      cleanupRoom();
    };
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle ESC key when pointer lock was not active (or closing active mini-game / menu)
  useEffect(() => {
    if (phase !== 'in_room' || loading) return undefined;

    const handleEsc = (e) => {
      if (e.key !== 'Escape' || e.repeat) return;
      if (performance.now() - lastUnlockMenuAtRef.current < 180) return;
      if (document.pointerLockElement) return;
      if (partyPhaseRef.current !== 'idle') return;
      if (activeGameRef.current) {
        closeActiveGame();
        return;
      }
      setMenuOpen((prev) => !prev);
    };

    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [closeActiveGame, phase, loading]);

  // Centralized KeyM mic mute across Hangout, ESC menus, Games Portal, and Arena Shooter
  useEffect(() => {
    if (phase !== 'in_room') return undefined;
    const onGlobalKeyDown = (e) => {
      if (e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = document.activeElement;
      const tag = el?.tagName;
      if (
        (tag === 'INPUT' && el?.type !== 'range' && el?.type !== 'checkbox' && el?.type !== 'button') ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        el?.isContentEditable
      ) {
        return;
      }
      toggleMicRef.current?.();
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [phase]);

  // Disable Hangout movement/rendering appropriately during party portal or Arena match
  const partyPhase = roomState.partySession?.phase || 'idle';
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    const isArena = partyPhase === 'playing' || partyPhase === 'post_match';
    const isPortalModal = partyPhase === 'choosing' || partyPhase === 'voting' || partyPhase === 'lobby';
    eng.setRenderPaused(Boolean(activeGame) || isArena);
    eng.setInputDisabled(menuOpen || Boolean(activeGame) || isArena || isPortalModal);
  }, [activeGame, menuOpen, partyPhase]);

  // Keep 3D game station signs updated & snap local avatar cleanly to station spot when playing
  useEffect(() => {
    const eng = engineRef.current;
    const isArena = partyPhase === 'playing' || partyPhase === 'post_match';
    if (eng && !isArena) {
      eng.setGameStationsState(roomState.gameTables, roomState.highScores, roomState.participants);
    }

    if (!activeGame) {
      snappedGameKeyRef.current = '';
      return;
    }

    const station = GAME_STATION_MAP[activeGame.stationId];
    const table = roomState.gameTables?.[activeGame.stationId];
    if (!station || !table || !eng) return;

    const assignedSpot = table.playerSpots?.[roomState.localPeerId];
    const slotIdx = Number.isInteger(assignedSpot)
      ? assignedSpot
      : (table.players || []).indexOf(roomState.localPeerId);
    if (slotIdx >= 0 && station.playerSpots?.[slotIdx]) {
      // Key by station ID only so remaining player stays on their exact assigned side
      const snapKey = station.id;
      if (snappedGameKeyRef.current !== snapKey) {
        snappedGameKeyRef.current = snapKey;
        eng.snapLocalToSpot(station.playerSpots[slotIdx]);
        controllerRef.current?.sendTransformIfDue(eng.getLocalTransform(), performance.now(), true);
      }
    }
  }, [
    activeGame,
    partyPhase,
    roomState.gameTables,
    roomState.highScores,
    roomState.localPeerId,
    roomState.participants,
  ]);

  const openMenu = useCallback(() => {
    if (performance.now() - lastGameClosedAtRef.current < 350) return;
    if (document.pointerLockElement) {
      suppressNextUnlockMenuRef.current = true;
      engineRef.current?.exitPointerLock();
    }
    setMenuOpen(true);
    appSound.playModalOpen();
  }, []);

  const resumeGameplay = useCallback(() => {
    setMenuOpen(false);
    appSound.playModalClose();
    if (!deviceProfile.isTouchDevice) {
      engineRef.current?.setInputDisabled(false);
      engineRef.current?.requestPointerLock();
    }
  }, [deviceProfile.isTouchDevice]);

  const toggleSpeaker = useCallback(() => {
    const voice = voiceEngineRef.current;
    const next = !voice.speakerMuted;
    voice.setSpeakerMuted(next);
    appSound.setMuted(next);
    setSpeakerMuted(next);
    if (!next) appSound.playToggle(true);
  }, []);

  const changeMasterVolume = useCallback((vol) => {
    voiceEngineRef.current.setMasterVolume(vol);
    appSound.setVolume(vol);
    setMasterVolume(vol);
  }, []);

  const switchMicDevice = useCallback(
    async (deviceId) => {
      setSelectedMicId(deviceId);
      const res = await voiceEngineRef.current.acquireMicrophone(deviceId);
      setSelectedMicId(voiceEngineRef.current.selectedMicId || deviceId);
      if (res.stream && controllerRef.current) {
        controllerRef.current.peerManager?.setLocalMicStream(res.stream);
        voiceEngineRef.current.setMicEnabled(micEnabled);
      }
    },
    [micEnabled]
  );

  const switchSpeakerDevice = useCallback(async (deviceId) => {
    setSelectedSpeakerId(deviceId);
    await voiceEngineRef.current.setSpeakerDevice(deviceId);
  }, []);

  const refreshAudio = useCallback(() => {
    voiceEngineRef.current?.recoverPlayback(true);
    pushToast('Audio output refreshed.', 'info');
  }, [pushToast]);

  const toggleVoiceMode = useCallback(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (!ctrl.isHost) {
      pushToast('Only the room host can switch between Proximity and Global voice.', 'warning');
      return;
    }
    const current = ctrl.roomSettings.voiceMode || 'proximity';
    const next = current === 'proximity' ? 'global' : 'proximity';
    ctrl.setRoomSettings({ voiceMode: next });
  }, [pushToast]);

  const sitNearest = useCallback(() => {
    const ctrl = controllerRef.current;
    const eng = engineRef.current;
    if (!ctrl || !eng) return;
    const seat = eng.getNearestAvailableSeat();
    if (seat) ctrl.requestSeat(seat.id);
  }, []);

  const standUp = useCallback(() => {
    controllerRef.current?.leaveSeat();
  }, []);

  const togglePresentationFreeLook = useCallback(() => {
    const next = !presentationFreeLook;
    engineRef.current?.setPresentationFreeLook(next);
  }, [presentationFreeLook]);

  const leaveRoom = useCallback(() => {
    appSound.playRoomLeave();
    const sig = signalingRef.current;
    const isPeerJs = Boolean(sig?.peerAdapter);
    controllerRef.current?.leaveRoom();
    if (isPeerJs && sig) {
      signalingRef.current = null;
    }
    cleanupRoom();
    voiceEngineRef.current?.releaseMicrophone();
    if (isPeerJs && sig) {
      window.setTimeout(() => sig.disconnect(), 80);
    }
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
    setErrorState(null);
    setPhase('landing');
  }, [cleanupRoom]);

  const closeRoom = useCallback(() => {
    appSound.playRoomLeave();
    const sig = signalingRef.current;
    const isPeerJs = Boolean(sig?.peerAdapter);
    controllerRef.current?.closeRoomAsHost();
    if (isPeerJs && sig) {
      signalingRef.current = null;
    }
    cleanupRoom();
    voiceEngineRef.current?.releaseMicrophone();
    if (isPeerJs && sig) {
      window.setTimeout(() => sig.disconnect(), 80);
    }
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
    setErrorState(null);
    setPhase('landing');
  }, [cleanupRoom]);

  const seatedSeat = roomState.localSeatId ? SEAT_MAP[roomState.localSeatId] || null : null;

  return {
    phase,
    setPhase,
    targetRoomId,
    setTargetRoomId,
    loading,
    loadingState,
    errorState,
    setErrorState,
    lobbyError,
    setLobbyError,
    canvasContainerRef,
    voiceEngine: voiceEngineRef.current,
    engineRef,
    controllerRef,
    roomState,
    nearestSeat,
    nearestGame,
    activeGame,
    nearPodium,
    nearPortal,
    seatedSeat,
    localMutedPeers,
    presentationFreeLook,
    isPointerLocked,
    menuOpen,
    openMenu,
    resumeGameplay,
    micEnabled,
    speakerMuted,
    masterVolume,
    arenaGameVolume,
    setArenaGameVolume,
    selectedMicId,
    selectedSpeakerId,
    isSpeaking,
    quality,
    setQuality: (q) => {
      setQuality(q);
      engineRef.current?.setQuality(q);
    },
    sensitivity,
    setSensitivity: (s) => {
      setSensitivity(s);
      engineRef.current?.setCameraSensitivity(s);
    },
    toasts,
    enterSession,
    toggleMic,
    toggleSpeaker,
    changeMasterVolume,
    switchMicDevice,
    switchSpeakerDevice,
    refreshAudio,
    toggleVoiceMode,
    toggleScreenShare,
    sitNearest,
    standUp,
    openGameStation,
    closeActiveGame,
    startGameMatch,
    resetGameTable,
    subscribeGamePackets,
    sendGamePacket,
    getGameTransportMode,
    submitArcadeScore,
    subscribePartyGamePackets,
    sendPartyGamePacket,
    registerPartyPeerLeftHandler,
    openPartyPortal,
    selectPartyGame,
    startPartyVote,
    castPartyVote,
    updatePartySettings,
    launchPartyArenaMatch,
    launchPartyObstacleRushMatch,
    finishPartyMatch,
    returnPartyToLobby,
    closePartySession,
    toggleLocalMutePeer,
    togglePresentationFreeLook,
    leaveRoom,
    closeRoom,
  };
}
