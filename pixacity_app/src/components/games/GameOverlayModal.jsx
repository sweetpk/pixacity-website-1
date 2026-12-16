import React, { useEffect, useRef } from 'react';
import { Eye, Gamepad2, Mic, MicOff, Trophy, Users, X } from 'lucide-react';
import { GAME_STATION_MAP } from '../../config/hangoutSpaceConfig.js';
import { CarromGame } from './CarromGame.jsx';
import { SnakesLaddersGame } from './SnakesLaddersGame.jsx';
import { SpaceInvadersGame } from './SpaceInvadersGame.jsx';
import { BrickBreakerGame } from './BrickBreakerGame.jsx';

export function GameOverlayModal({
  activeGame,
  roomState,
  micEnabled,
  isMobile,
  subscribeGamePackets,
  onSendGamePacket,
  onStartMatch,
  onResetTable,
  onSubmitArcadeScore,
  onToggleMic,
  onClose,
}) {
  const onToggleMicRef = useRef(onToggleMic);
  onToggleMicRef.current = onToggleMic;

  const isOpen = Boolean(activeGame);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = document.activeElement;
      const tag = el?.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (tag === 'INPUT') {
        const type = String(el.getAttribute('type') || 'text').toLowerCase();
        if (type !== 'range' && type !== 'button' && type !== 'checkbox') return;
      }

      if (e.code === 'KeyM' || e.code === 'KeyV') {
        e.preventDefault();
        onToggleMicRef.current?.();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  if (!activeGame) return null;
  const station = GAME_STATION_MAP[activeGame.stationId];
  if (!station) return null;

  const table = roomState.gameTables?.[station.id] || {
    players: [],
    spectators: [],
    status: 'lobby',
  };
  const players = table.players || [];
  const spectators = table.spectators || [];
  const tableStatus = table.status === 'playing' ? 'playing' : 'lobby';
  const localPeerId = roomState.localPeerId;
  const playerSlot = players.indexOf(localPeerId);
  const role = playerSlot >= 0 ? 'player' : 'spectator';

  const getName = (pid) =>
    roomState.participants.find((p) => p.peerId === pid)?.name || 'Player';

  let statusLabel = 'Solo Arcade';
  let badgeTone = 'bg-[#e0e7ff] text-[#3730a3] border-[#6366f1]/40';
  let liveDot = false;

  if (station.mode === 'multiplayer') {
    const minP = station.minPlayers || 2;
    const maxP = station.maxPlayers || 4;
    if (role === 'spectator') {
      badgeTone = 'bg-[#e0f2fe] text-[#0369a1] border-[#0284c7]/40';
      if (tableStatus === 'playing') {
        statusLabel = `Watching · ${players.length}P Live`;
        liveDot = true;
      } else {
        statusLabel =
          players.length > 0
            ? `Watching Lobby (${players.length}/${maxP})`
            : 'Table Empty';
      }
    } else if (tableStatus !== 'playing') {
      badgeTone = 'bg-[#dcfce7] text-[#15803d] border-[#22c55e]/40';
      statusLabel =
        players.length < minP
          ? `Lobby ${players.length}/${maxP} · Waiting`
          : `Lobby ${players.length}/${maxP} · Ready`;
    } else {
      badgeTone = 'bg-[#ffedd5] text-[#c2410c] border-[#f97316]/45';
      liveDot = true;
      statusLabel = isMobile
        ? `Live · ${players.length}P`
        : `Live · ${players.map(getName).join(' · ')}`;
    }
  }

  const highScores = roomState.highScores?.[station.id] || [];

  const renderGame = () => {
    if (station.id === 'carrom') {
      return (
        <CarromGame
          stationId={station.id}
          localPeerId={localPeerId}
          playerSlot={playerSlot}
          players={players}
          participants={roomState.participants}
          tableStatus={tableStatus}
          minPlayers={station.minPlayers || 2}
          maxPlayers={station.maxPlayers || 4}
          isMobile={isMobile}
          subscribeGamePackets={subscribeGamePackets}
          onSendPacket={(payload, ch) => onSendGamePacket(station.id, payload, ch)}
          onStartMatch={() => onStartMatch?.(station.id)}
          onResetTable={() => onResetTable?.(station.id)}
        />
      );
    }
    if (station.id === 'snakes_ladders') {
      return (
        <SnakesLaddersGame
          stationId={station.id}
          localPeerId={localPeerId}
          playerSlot={playerSlot}
          players={players}
          participants={roomState.participants}
          tableStatus={tableStatus}
          minPlayers={station.minPlayers || 2}
          maxPlayers={station.maxPlayers || 4}
          isMobile={isMobile}
          subscribeGamePackets={subscribeGamePackets}
          onSendPacket={(payload, ch) => onSendGamePacket(station.id, payload, ch)}
          onStartMatch={() => onStartMatch?.(station.id)}
          onResetTable={() => onResetTable?.(station.id)}
        />
      );
    }
    if (station.id === 'arcade_invaders') {
      return (
        <SpaceInvadersGame
          highScores={highScores}
          isMobile={isMobile}
          onSubmitScore={(score) => onSubmitArcadeScore(station.id, score)}
        />
      );
    }
    return (
      <BrickBreakerGame
        highScores={highScores}
        isMobile={isMobile}
        onSubmitScore={(score) => onSubmitArcadeScore(station.id, score)}
      />
    );
  };

  return (
    <div
      style={
        isMobile
          ? {
              paddingTop: 'max(4px, env(safe-area-inset-top, 0px))',
              paddingBottom: 'max(4px, env(safe-area-inset-bottom, 0px))',
              paddingLeft: 'max(6px, env(safe-area-inset-left, 0px))',
              paddingRight: 'max(6px, env(safe-area-inset-right, 0px))',
            }
          : undefined
      }
      className={`fixed inset-0 z-40 flex items-center justify-center bg-[#07264d]/82 touch-none-strict ${
        isMobile ? '' : 'p-3 sm:p-4 safe-px safe-pt safe-pb'
      }`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={station.label}
        className={`pix-card flex flex-col overflow-hidden ${
          isMobile
            ? 'w-full h-full max-w-none max-h-none rounded-xl p-1.5 gap-1'
            : 'w-full max-w-5xl h-[min(92svh,700px)] rounded-3xl p-3.5 sm:p-4 gap-2.5'
        }`}
      >
        {/* Top Game Header */}
        <div
          className={`shrink-0 flex items-center justify-between gap-2 ${
            isMobile ? 'h-7' : ''
          }`}
        >
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <span
              className={`${
                isMobile ? 'w-6 h-6 rounded-md' : 'w-8 h-8 rounded-xl'
              } bg-[#ffd500] border-2 border-[#111111] flex items-center justify-center shrink-0`}
            >
              {station.mode === 'singleplayer' ? (
                <Trophy className={isMobile ? 'w-3.5 h-3.5 text-[#111111]' : 'w-4 h-4 text-[#111111]'} />
              ) : role === 'spectator' ? (
                <Eye className={isMobile ? 'w-3.5 h-3.5 text-[#0662d1]' : 'w-4 h-4 text-[#0662d1]'} />
              ) : (
                <Gamepad2 className={isMobile ? 'w-3.5 h-3.5 text-[#111111]' : 'w-4 h-4 text-[#111111]'} />
              )}
            </span>
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-[#111111] truncate">
                {station.label}
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] sm:text-[11px] font-extrabold truncate max-w-[190px] sm:max-w-xs ${badgeTone}`}
              >
                {liveDot && (
                  <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse shrink-0" />
                )}
                <span className="truncate">{statusLabel}</span>
              </span>
              {station.mode === 'multiplayer' && spectators.length > 0 && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#475569] shrink-0">
                  <Users className="w-3 h-3" /> {spectators.length}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              title="Toggle microphone (M)"
              onPointerDown={(e) => {
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onToggleMic();
              }}
              className={`pix-btn ${
                isMobile ? 'h-6 px-2' : 'h-8 px-2.5'
              } rounded-full text-[11px] font-extrabold flex items-center gap-1 touch-none-strict cursor-pointer ${
                micEnabled && !roomState.localMutedByHost
                  ? 'bg-[#bae6fd] text-[#111111]'
                  : 'bg-[#fee2e2] text-[#b91c1c]'
              }`}
            >
              {micEnabled && !roomState.localMutedByHost ? (
                <Mic className="w-3.5 h-3.5" />
              ) : (
                <MicOff className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {micEnabled && !roomState.localMutedByHost ? 'Mic' : 'Muted'}
              </span>
              {!isMobile && (
                <kbd className="hidden sm:inline-block rounded bg-black/10 px-1 py-0 text-[9px] font-mono">
                  M
                </kbd>
              )}
            </button>

            <button
              type="button"
              title="Leave game (ESC)"
              onPointerDown={(e) => {
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onClose();
              }}
              className={`pix-btn ${
                isMobile ? 'h-6 px-2' : 'h-8 px-3'
              } rounded-full bg-[#fee2e2] hover:bg-[#fecaca] text-[#b91c1c] text-[11px] font-extrabold flex items-center gap-1 touch-none-strict cursor-pointer`}
            >
              <X className="w-3.5 h-3.5" />
              <span>Exit</span>
            </button>
          </div>
        </div>

        {/* Game Body */}
        <div className="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden">
          {renderGame()}
        </div>
      </div>
    </div>
  );
}
