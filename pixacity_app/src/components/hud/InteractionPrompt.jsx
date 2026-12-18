import React from 'react';
import { Armchair, Eye, Gamepad2, Lock, LogOut, Monitor, MonitorOff, MonitorUp } from 'lucide-react';

export const InteractionPrompt = React.memo(function InteractionPrompt({
  nearestSeat,
  nearestGame,
  gameTables,
  participants,
  nearPodium,
  nearPortal,
  isHost,
  isLocalPresenter,
  canShareScreen,
  seatedSeat,
  presentationFreeLook,
  isMobile,
  onSit,
  onStand,
  onOpenGame,
  onOpenPortal,
  onShareAtPodium,
  onToggleFreeLook,
}) {
  if (seatedSeat) {
    return (
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 pointer-events-auto flex items-center gap-2 px-2">
        <div className="pix-hud-pill rounded-full px-3 py-1.5 flex items-center gap-2 text-xs font-extrabold text-[#111111]">
          <Armchair className="w-4 h-4 text-[#ff6b1a] shrink-0" />
          <span className="hidden sm:inline">{seatedSeat.label}</span>

          {seatedSeat.isPresentationSeat && (
            <button
              type="button"
              onClick={onToggleFreeLook}
              className="px-3 py-1 rounded-full bg-[#eaf5ff] hover:bg-[#dbeafe] border-2 border-[#111111] text-[#111111] font-extrabold cursor-pointer transition flex items-center gap-1.5"
            >
              {presentationFreeLook ? (
                <>
                  <Monitor className="w-3.5 h-3.5 text-[#0662d1]" />
                  <span>F · Focus Screen</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5 text-[#0662d1]" />
                  <span>F · Free Look</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onStand}
            className="px-3.5 py-1 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] border-2 border-[#111111] text-[#111111] font-extrabold cursor-pointer transition flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>E · Stand Up</span>
          </button>
        </div>
      </div>
    );
  }

  if (nearPortal && isHost) {
    return (
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
        <button
          type="button"
          onClick={onOpenPortal}
          className="pix-btn rounded-full px-4 py-2 bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] flex items-center gap-2 text-xs font-extrabold cursor-pointer"
        >
          <Gamepad2 className="w-4 h-4 text-[#ff6b1a]" />
          <span>{isMobile ? 'Tap to initiate a game session' : 'Press E to initiate a game session'}</span>
        </button>
      </div>
    );
  }

  if (nearPodium) {
    return (
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
        <button
          type="button"
          onClick={onShareAtPodium}
          disabled={!canShareScreen && !isLocalPresenter}
          className={`pix-btn rounded-full px-4 py-2 flex items-center gap-2 text-xs font-extrabold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
            isLocalPresenter
              ? 'bg-[#fee2e2] text-[#b91c1c]'
              : 'bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111]'
          }`}
        >
          {isLocalPresenter ? (
            <>
              <MonitorOff className="w-4 h-4" />
              <span>{isMobile ? 'Tap to stop sharing' : 'Press E to stop sharing'}</span>
            </>
          ) : canShareScreen ? (
            <>
              <MonitorUp className="w-4 h-4 text-[#0662d1]" />
              <span>
                {isMobile
                  ? 'Tap to share screen — Podium'
                  : 'Press E to share screen — Presenter Podium'}
              </span>
            </>
          ) : (
            <>
              <Monitor className="w-4 h-4" />
              <span>Screen sharing restricted by host</span>
            </>
          )}
        </button>
      </div>
    );
  }

  if (nearestGame) {
    const table = gameTables?.[nearestGame.id] || { players: [], spectators: [] };
    const players = table.players || [];
    const getName = (pid) =>
      participants?.find((p) => p.peerId === pid)?.name || 'Player';

    let label = `Press E to play ${nearestGame.label}`;
    let icon = <Gamepad2 className="w-4 h-4 text-[#ff6b1a]" />;
    let btnClass = 'bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111]';
    let disabled = false;

    if (nearestGame.mode === 'multiplayer') {
      const isPlaying = table.status === 'playing';
      const isFull = players.length >= nearestGame.maxPlayers;
      if (isPlaying) {
        label = `Press E to watch ${nearestGame.label} (${players.length}P live)`;
        icon = <Eye className="w-4 h-4 text-[#0662d1]" />;
        btnClass = 'bg-white hover:bg-[#eaf5ff] text-[#111111]';
      } else if (isFull) {
        label = `Press E to watch ${nearestGame.label} (Full)`;
        icon = <Eye className="w-4 h-4 text-[#0662d1]" />;
        btnClass = 'bg-white hover:bg-[#eaf5ff] text-[#111111]';
      } else if (players.length > 0) {
        label = `Press E to join ${nearestGame.label} (${players.length}/${nearestGame.maxPlayers})`;
      }
    } else if (players.length >= nearestGame.maxPlayers) {
      label = `${nearestGame.label} · In Use (${getName(players[0])})`;
      icon = <Lock className="w-4 h-4 text-[#b91c1c]" />;
      btnClass = 'bg-[#fee2e2] text-[#b91c1c]';
      disabled = true;
    }

    return (
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
        <button
          type="button"
          onClick={() => onOpenGame?.(nearestGame)}
          disabled={disabled}
          className={`pix-btn rounded-full px-4 py-2 flex items-center gap-2 text-xs font-extrabold cursor-pointer disabled:opacity-80 disabled:cursor-not-allowed ${btnClass}`}
        >
          {icon}
          <span>{label}</span>
        </button>
      </div>
    );
  }

  if (!nearestSeat) return null;

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
      <button
        type="button"
        onClick={onSit}
        className="pix-btn rounded-full px-4 py-2 bg-white hover:bg-[#eaf5ff] flex items-center gap-2 text-xs font-extrabold text-[#111111] cursor-pointer"
      >
        <Armchair
          className={`w-4 h-4 ${
            nearestSeat.isPresentationSeat ? 'text-[#0662d1]' : 'text-[#ff6b1a]'
          }`}
        />
        <span>
          {isMobile ? 'Tap to sit' : 'Press E to sit'} — {nearestSeat.label}
        </span>
      </button>
    </div>
  );
});
