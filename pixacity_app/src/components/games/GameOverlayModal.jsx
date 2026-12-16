import React from 'react';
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
  if (station.mode === 'multiplayer') {
    const minP = station.minPlayers || 2;
    const maxP = station.maxPlayers || 4;
    if (role === 'spectator') {
      if (tableStatus === 'playing') {
        statusLabel = `Watching ${players.length}P Match`;
      } else {
        statusLabel =
          players.length > 0
            ? `Watching Lobby (${players.length}/${maxP})`
            : 'Table Empty';
      }
    } else if (tableStatus !== 'playing') {
      statusLabel =
        players.length < minP
          ? `Lobby (${players.length}/${maxP}) · Waiting for players`
          : `Lobby (${players.length}/${maxP}) · Ready to start`;
    } else {
      statusLabel = `Live Match · ${players.map(getName).join(' · ')}`;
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
      className="fixed inset-0 z-40 flex items-center justify-center p-2 sm:p-4 bg-[#07264d]/80 safe-px safe-pt safe-pb touch-none-strict"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={station.label}
        className="w-full max-w-5xl max-h-[96svh] pix-card rounded-2xl sm:rounded-3xl p-2.5 sm:p-4 flex flex-col gap-2 overflow-hidden"
      >
        {/* Top Game Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-[#ffd500] border-2 border-[#111111] flex items-center justify-center shrink-0">
              {station.mode === 'singleplayer' ? (
                <Trophy className="w-4 h-4 text-[#111111]" />
              ) : role === 'spectator' ? (
                <Eye className="w-4 h-4 text-[#0662d1]" />
              ) : (
                <Gamepad2 className="w-4 h-4 text-[#111111]" />
              )}
            </span>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-[#111111] truncate">
                {station.label}
              </div>
              <div className="text-[11px] font-bold text-[#0662d1] truncate flex items-center gap-1.5">
                <span>{statusLabel}</span>
                {station.mode === 'multiplayer' && spectators.length > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-[#555555]">
                    · <Users className="w-3 h-3" /> {spectators.length}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onToggleMic();
              }}
              className={`pix-btn h-8 px-2.5 rounded-full text-[11px] font-extrabold flex items-center gap-1 touch-none-strict cursor-pointer ${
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
                {micEnabled && !roomState.localMutedByHost ? 'Mic On' : 'Muted'}
              </span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onClose();
              }}
              className="pix-btn h-8 px-3 rounded-full bg-[#fee2e2] hover:bg-[#fecaca] text-[#b91c1c] text-[11px] font-extrabold flex items-center gap-1 touch-none-strict cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Exit</span>
            </button>
          </div>
        </div>

        {/* Game Body */}
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center overflow-hidden">
          {renderGame()}
        </div>
      </div>
    </div>
  );
}
