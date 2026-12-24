import React, { useEffect, useState } from 'react';
import {
  Bot,
  Crosshair,
  Crown,
  Droplets,
  Flame,
  Gamepad2,
  Hand,
  Mic,
  MicOff,
  Play,
  ShieldCheck,
  Sparkles,
  Timer,
  Trophy,
  Users,
  Vote,
  X,
} from 'lucide-react';

export function GamePortalModal({
  partySession,
  roomState,
  micEnabled = true,
  mutedByHost = false,
  onToggleMic,
  onOpenMenu,
  onSelectGame,
  onStartVote,
  onCastVote,
  onUpdateSettings,
  onLaunchArena,
  onLaunchObstacleRush,
  onClosePortal,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const phase = partySession?.phase || 'idle';
  const isHost = Boolean(roomState?.isHost);
  const participants = roomState?.participants || [];
  const localPeerId = roomState?.localPeerId;
  const vote = partySession?.vote || {};
  const selectedGame = partySession?.selectedGame || 'arena_shooter';
  const isObstacleRush = selectedGame === 'obstacle_rush';
  const settings = partySession?.settings || {
    bloodEnabled: true,
    fillBots: true,
    botDifficulty: 'hard',
    scoreLimit: 20,
    rushDifficulty: 'standard',
    rushPushEnabled: true,
    rushFillBots: true,
    rushBotDifficulty: 'spicy',
    rushDurationSec: 150,
  };

  useEffect(() => {
    if (phase !== 'voting' || !vote.active) return undefined;
    setNowMs(Date.now());
    const tid = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(tid);
  }, [phase, vote.active, vote.endsAt]);

  if (!['choosing', 'voting', 'lobby'].includes(phase)) return null;

  const remainingSec = Math.max(0, Math.ceil(((vote.endsAt || 0) - nowMs) / 1000));
  const voteMap = vote.votes || {};
  const arenaVoters = participants.filter((p) => voteMap[p.peerId] === 'arena_shooter');
  const rushVoters = participants.filter((p) => voteMap[p.peerId] === 'obstacle_rush');
  const myVote = voteMap[localPeerId] || null;
  const effectiveMicOn = micEnabled && !mutedByHost;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 safe-px safe-pt safe-pb bg-black/45 backdrop-blur-sm">
      <div className="pix-card rounded-3xl w-full max-w-2xl max-h-[92dvh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 pt-3.5 pb-2.5 border-b-2 border-[#111111]/12">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[#ffd500] border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-center justify-center shrink-0">
              <Gamepad2 className="w-4.5 h-4.5 text-[#111111]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-xl font-extrabold text-[#111111] leading-tight truncate">
                {phase === 'choosing'
                  ? 'Initiate Game Session'
                  : phase === 'voting'
                    ? 'Party Game Vote'
                    : isObstacleRush
                      ? 'Obstacle Rush · Race Lobby'
                      : 'Arena Shooter · Match Lobby'}
              </h2>
              <p className="text-[11px] sm:text-xs text-[#475569] font-semibold truncate">
                {phase === 'choosing'
                  ? 'Pick a game directly or let the whole party vote'
                  : phase === 'voting'
                    ? vote.active
                      ? `Majority wins · ${remainingSec}s remaining`
                      : vote.tieBreak
                        ? 'It is a draw — host breaks the tie!'
                        : 'Vote finished'
                    : isObstacleRush
                      ? 'Customize chaos & shoving rules before the Sky Stadium race'
                      : 'Customize rules before dropping into the Chowk'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleMic && (
              <button
                type="button"
                onClick={onToggleMic}
                aria-label={effectiveMicOn ? 'Mute microphone' : 'Unmute microphone'}
                className={`h-8 px-2.5 rounded-full border-2 border-[#111111] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${
                  effectiveMicOn ? 'bg-[#bae6fd] text-[#111111]' : 'bg-[#fee2e2] text-[#b91c1c]'
                }`}
              >
                {effectiveMicOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{mutedByHost ? 'Host Muted' : effectiveMicOn ? 'Mic' : 'Muted'}</span>
              </button>
            )}
            {!isHost && onOpenMenu && (
              <button
                type="button"
                onClick={onOpenMenu}
                aria-label="Room Menu"
                className="h-8 px-2.5 rounded-full bg-white hover:bg-[#f1f5f9] border-2 border-[#111111] text-[11px] font-extrabold text-[#111111] cursor-pointer"
              >
                Menu
              </button>
            )}
            {isHost && (
              <button
                type="button"
                onClick={onClosePortal}
                aria-label="Close Games Portal"
                className="w-8 h-8 rounded-full bg-[#f1f5f9] hover:bg-[#e2e8f0] border-2 border-[#111111] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4 text-[#111111]" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Inner Body */}
        <div className="flex-1 min-h-0 overflow-y-auto pix-scroll px-4 pt-3 pb-3.5 flex flex-col gap-2.5 sm:gap-3">

        {/* PHASE 1: HOST CHOOSER */}
        {phase === 'choosing' && (
          <>
            {!isHost ? (
              <div className="rounded-2xl bg-[#eaf5ff] border-2 border-[#111111] p-5 text-center">
                <p className="text-sm font-extrabold text-[#111111]">
                  The room host is initiating a game session...
                </p>
                <p className="text-xs text-[#475569] font-semibold mt-1">
                  Hang tight — you will join automatically or be asked to vote.
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Arena Shooter Card */}
                  <button
                    type="button"
                    onClick={() => onSelectGame('arena_shooter')}
                    className="pix-btn text-left rounded-2xl bg-[#fff9d6] hover:bg-[#fff2ad] p-4 flex flex-col justify-between gap-3 cursor-pointer"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#ff6b1a] text-white text-[11px] font-extrabold border border-[#111111]">
                          <Crosshair className="w-3 h-3" />
                          LIVE NOW
                        </span>
                        <span className="text-[11px] font-extrabold text-[#475569]">FFA · 3D</span>
                      </div>
                      <h3 className="font-display text-lg font-extrabold text-[#111111] mt-2.5">
                        Arena Shooter
                      </h3>
                      <p className="text-xs text-[#334155] font-semibold mt-1 leading-relaxed">
                        Fast-paced Free-For-All across the sunlit Indian Chowk. Rifle, Knife &amp; Frag Grenades, ragdolls &amp; pickups.
                      </p>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[#111111]/15">
                      <span className="text-xs font-extrabold text-[#111111]">Open Match Lobby</span>
                      <span className="text-sm font-extrabold">→</span>
                    </div>
                  </button>

                  {/* Obstacle Rush Card */}
                  <button
                    type="button"
                    onClick={() => onSelectGame('obstacle_rush')}
                    className="pix-btn text-left rounded-2xl bg-[#e0f2fe] hover:bg-[#bae6fd] p-4 flex flex-col justify-between gap-3 cursor-pointer"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#0ea5e9] text-white text-[11px] font-extrabold border border-[#111111]">
                          <Sparkles className="w-3 h-3" />
                          LIVE NOW
                        </span>
                        <span className="text-[11px] font-extrabold text-[#0369a1]">PARKOUR · 3D</span>
                      </div>
                      <h3 className="font-display text-lg font-extrabold text-[#111111] mt-2.5">
                        Obstacle Rush
                      </h3>
                      <p className="text-xs text-[#334155] font-semibold mt-1 leading-relaxed">
                        165m Sky Stadium knockout race! Crumbling stones, spinning sweepers, swinging pendulums &amp; chaotic shoving.
                      </p>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[#111111]/15">
                      <span className="text-xs font-extrabold text-[#111111]">Open Race Lobby</span>
                      <span className="text-sm font-extrabold">→</span>
                    </div>
                  </button>
                </div>

                {/* Party Vote Action */}
                <div className="rounded-2xl bg-[#eaf5ff] border-2 border-[#111111] p-3.5 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Vote className="w-5 h-5 text-[#0662d1] shrink-0" />
                    <div>
                      <div className="text-xs font-extrabold text-[#111111]">
                        Ask the Party ({participants.length} in room)
                      </div>
                      <div className="text-[11px] text-[#475569] font-semibold">
                        Start a 15s live vote — majority wins, host breaks ties.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartVote(15)}
                    className="pix-btn w-full sm:w-auto px-4 py-2 rounded-full bg-[#0ea5e9] hover:bg-[#38bdf8] text-white text-xs font-extrabold cursor-pointer shrink-0"
                  >
                    Start Party Vote
                  </button>
                </div>
              </>
            )}
          </>
        )}

        {/* PHASE 2: LIVE PARTY VOTE */}
        {phase === 'voting' && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Option A: Arena Shooter */}
              <button
                type="button"
                disabled={!vote.active}
                onClick={() => onCastVote('arena_shooter')}
                className={`pix-btn text-left rounded-2xl p-4 flex flex-col gap-2.5 cursor-pointer disabled:cursor-default ${
                  myVote === 'arena_shooter'
                    ? 'bg-[#ffd500]'
                    : 'bg-[#fff9d6] hover:bg-[#fff2ad]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-base font-extrabold text-[#111111]">
                    Arena Shooter
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#111111] text-white text-xs font-extrabold">
                    {arenaVoters.length} {arenaVoters.length === 1 ? 'vote' : 'votes'}
                  </span>
                </div>
                <p className="text-xs text-[#334155] font-semibold">
                  FFA 3D Shooter · Rifle, Knife &amp; Frag
                </p>
                <div className="flex flex-wrap gap-1 min-h-[22px]">
                  {arenaVoters.map((p) => (
                    <span
                      key={p.peerId}
                      className="px-2 py-0.5 rounded-full bg-white border border-[#111111] text-[10px] font-extrabold text-[#111111]"
                    >
                      {p.name}
                    </span>
                  ))}
                </div>
                {vote.active && (
                  <div className="text-[11px] font-extrabold text-[#0662d1]">
                    {myVote === 'arena_shooter' ? '✓ Your current vote' : 'Tap to vote'}
                  </div>
                )}
              </button>

              {/* Option B: Obstacle Rush */}
              <button
                type="button"
                disabled={!vote.active}
                onClick={() => onCastVote('obstacle_rush')}
                className={`pix-btn text-left rounded-2xl p-4 flex flex-col gap-2.5 cursor-pointer disabled:cursor-default ${
                  myVote === 'obstacle_rush'
                    ? 'bg-[#bae6fd]'
                    : 'bg-[#f8fafc] hover:bg-[#eaf5ff]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-base font-extrabold text-[#111111]">
                    Obstacle Rush
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#111111] text-white text-xs font-extrabold">
                    {rushVoters.length} {rushVoters.length === 1 ? 'vote' : 'votes'}
                  </span>
                </div>
                <p className="text-xs text-[#475569] font-semibold">
                  Sky Stadium Race · Parkour &amp; Shoving
                </p>
                <div className="flex flex-wrap gap-1 min-h-[22px]">
                  {rushVoters.map((p) => (
                    <span
                      key={p.peerId}
                      className="px-2 py-0.5 rounded-full bg-white border border-[#111111] text-[10px] font-extrabold text-[#111111]"
                    >
                      {p.name}
                    </span>
                  ))}
                </div>
                {vote.active && (
                  <div className="text-[11px] font-extrabold text-[#0662d1]">
                    {myVote === 'obstacle_rush' ? '✓ Your current vote' : 'Tap to vote'}
                  </div>
                )}
              </button>
            </div>

            {/* Tie-break outcome */}
            {!vote.active && vote.tieBreak && (
              <div className="rounded-2xl bg-[#fef3c7] border-2 border-[#111111] p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="text-xs font-extrabold text-[#111111]">
                  Vote tied ({arenaVoters.length} - {rushVoters.length})!{' '}
                  {isHost ? 'Choose which game to launch:' : 'Waiting for host to break the tie...'}
                </div>
                {isHost && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectGame('arena_shooter')}
                      className="pix-btn px-3.5 py-1.5 rounded-full bg-[#ffd500] text-xs font-extrabold cursor-pointer"
                    >
                      Pick Arena Shooter
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectGame('obstacle_rush')}
                      className="pix-btn px-3.5 py-1.5 rounded-full bg-[#bae6fd] text-xs font-extrabold cursor-pointer"
                    >
                      Pick Obstacle Rush
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* PHASE 3: PRE-GAME LOBBY */}
        {phase === 'lobby' && (
          <div className="flex flex-col gap-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Party Roster */}
              <div className="rounded-2xl bg-[#f8fafc] border-2 border-[#111111] p-2.5 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[#111111]">
                    <Users className="w-3.5 h-3.5 text-[#0662d1]" />
                    Party Roster ({participants.length})
                  </span>
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#dbeafe] text-[#0662d1]">
                    Global Voice Active
                  </span>
                </div>
                <div className="flex flex-col gap-1.5 max-h-32 sm:max-h-40 overflow-y-auto pix-scroll pr-1">
                  {participants.map((p) => (
                    <div
                      key={p.peerId}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white border border-[#111111]/20"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {p.isHost && <Crown className="w-3.5 h-3.5 text-[#f59e0b] shrink-0" />}
                        <span className="text-xs font-extrabold text-[#111111] truncate">
                          {p.name}
                          {p.peerId === localPeerId ? ' (You)' : ''}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#475569] shrink-0">
                        {p.micEnabled && !p.mutedByHost ? (
                          <Mic className={`w-3 h-3 ${p.isSpeaking ? 'text-[#0ea5e9]' : 'text-[#16a34a]'}`} />
                        ) : (
                          <MicOff className="w-3 h-3 text-[#ef4444]" />
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Match Settings (Host Controls / Client Live View) */}
              <div className="rounded-2xl bg-[#fff9d6] border-2 border-[#111111] p-2.5 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wide text-[#111111]">
                    {isObstacleRush ? 'Race Rules' : 'Match Rules'}
                  </span>
                  <span className="text-[10px] font-extrabold text-[#64748b]">
                    {isHost ? 'Host Controls' : 'Host Controlled'}
                  </span>
                </div>

                {isObstacleRush ? (
                  <>
                    {/* Shoving / Pushing Toggle */}
                    <div className="flex items-center justify-between gap-2 bg-white rounded-xl border border-[#111111]/25 p-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Hand className="w-4 h-4 text-[#ff5c7a] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-[#111111]">Player Shoving</div>
                          <div className="text-[10px] font-semibold text-[#475569]">
                            {settings.rushPushEnabled
                              ? 'Push rivals off platforms & into sweepers'
                              : 'Clean parkour race (no pushing)'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateSettings({ rushPushEnabled: !settings.rushPushEnabled })}
                        className={`px-3 py-1 rounded-full border-2 border-[#111111] text-[11px] font-extrabold shrink-0 cursor-pointer disabled:opacity-75 disabled:cursor-default ${
                          settings.rushPushEnabled
                            ? 'bg-[#ffedd5] text-[#c2410c]'
                            : 'bg-[#f1f5f9] text-[#475569]'
                        }`}
                      >
                        {settings.rushPushEnabled ? 'ON' : 'OFF'}
                      </button>
                    </div>

                    {/* Course Intensity */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-[#111111] inline-flex items-center gap-1">
                        <Flame className="w-3.5 h-3.5 text-[#ff6b1a]" />
                        Course Speed
                      </span>
                      <div className="flex items-center gap-1">
                        {[
                          ['standard', 'Standard'],
                          ['chaos', 'Turbo Chaos'],
                        ].map(([val, lbl]) => (
                          <button
                            key={val}
                            type="button"
                            disabled={!isHost}
                            onClick={() => onUpdateSettings({ rushDifficulty: val })}
                            className={`px-2.5 py-1 rounded-full border border-[#111111] text-[11px] font-extrabold cursor-pointer disabled:cursor-default ${
                              settings.rushDifficulty === val
                                ? 'bg-[#111111] text-white'
                                : 'bg-white text-[#111111]'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Fill with AI Bot Racers */}
                    <div className="flex items-center justify-between gap-2 bg-white rounded-xl border border-[#111111]/25 p-2">
                      <div className="flex items-center gap-2">
                        <Bot className="w-4 h-4 text-[#0662d1] shrink-0" />
                        <div>
                          <div className="text-xs font-extrabold text-[#111111]">AI Bot Racers</div>
                          <div className="text-[10px] font-semibold text-[#475569]">
                            Fills grid up to 6+ chaotic runners
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateSettings({ rushFillBots: !settings.rushFillBots })}
                        className={`px-3 py-1 rounded-full border-2 border-[#111111] text-[11px] font-extrabold shrink-0 cursor-pointer disabled:opacity-75 disabled:cursor-default ${
                          settings.rushFillBots ? 'bg-[#ffd500] text-[#111111]' : 'bg-[#f1f5f9] text-[#475569]'
                        }`}
                      >
                        {settings.rushFillBots ? 'ON' : 'OFF'}
                      </button>
                    </div>

                    {/* Bot Aggression */}
                    {settings.rushFillBots && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-[#111111] inline-flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5 text-[#ff5c7a]" />
                          Bot Attitude
                        </span>
                        <div className="flex items-center gap-1">
                          {[
                            ['casual', 'Chill'],
                            ['spicy', 'Mean'],
                            ['ruthless', 'Chaos'],
                          ].map(([val, lbl]) => (
                            <button
                              key={val}
                              type="button"
                              disabled={!isHost}
                              onClick={() => onUpdateSettings({ rushBotDifficulty: val })}
                              className={`px-2.5 py-1 rounded-full border border-[#111111] text-[11px] font-extrabold cursor-pointer disabled:cursor-default ${
                                settings.rushBotDifficulty === val
                                  ? 'bg-[#111111] text-white'
                                  : 'bg-white text-[#111111]'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Round Time Limit */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-[#111111] inline-flex items-center gap-1">
                        <Timer className="w-3.5 h-3.5 text-[#0662d1]" />
                        Time Limit
                      </span>
                      <div className="flex items-center gap-1">
                        {[120, 150, 180].map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            disabled={!isHost}
                            onClick={() => onUpdateSettings({ rushDurationSec: sec })}
                            className={`px-2.5 py-1 rounded-full border border-[#111111] text-[11px] font-extrabold cursor-pointer disabled:cursor-default ${
                              settings.rushDurationSec === sec
                                ? 'bg-[#111111] text-white'
                                : 'bg-white text-[#111111]'
                            }`}
                          >
                            {sec}s
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Blood Effects Toggle */}
                    <div className="flex items-center justify-between gap-2 bg-white rounded-xl border border-[#111111]/25 p-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {settings.bloodEnabled ? (
                          <Droplets className="w-4 h-4 text-[#dc2626] shrink-0" />
                        ) : (
                          <ShieldCheck className="w-4 h-4 text-[#16a34a] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-[#111111]">Blood &amp; Dismemberment</div>
                          <div className="text-[10px] font-semibold text-[#475569]">
                            {settings.bloodEnabled
                              ? 'Gore, limb-loss & bleeding active'
                              : 'Family-friendly clean ragdolls'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateSettings({ bloodEnabled: !settings.bloodEnabled })}
                        className={`px-3 py-1 rounded-full border-2 border-[#111111] text-[11px] font-extrabold shrink-0 cursor-pointer disabled:opacity-75 disabled:cursor-default ${
                          settings.bloodEnabled
                            ? 'bg-[#fee2e2] text-[#b91c1c]'
                            : 'bg-[#dcfce7] text-[#15803d]'
                        }`}
                      >
                        {settings.bloodEnabled ? 'ON' : 'OFF'}
                      </button>
                    </div>

                    {/* Fill with AI Bots */}
                    <div className="flex items-center justify-between gap-2 bg-white rounded-xl border border-[#111111]/25 p-2">
                      <div className="flex items-center gap-2">
                        <Bot className="w-4 h-4 text-[#0662d1] shrink-0" />
                        <div>
                          <div className="text-xs font-extrabold text-[#111111]">Fill with AI Bots</div>
                          <div className="text-[10px] font-semibold text-[#475569]">
                            Adds smart bots up to 4+ fighters
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateSettings({ fillBots: !settings.fillBots })}
                        className={`px-3 py-1 rounded-full border-2 border-[#111111] text-[11px] font-extrabold shrink-0 cursor-pointer disabled:opacity-75 disabled:cursor-default ${
                          settings.fillBots ? 'bg-[#ffd500] text-[#111111]' : 'bg-[#f1f5f9] text-[#475569]'
                        }`}
                      >
                        {settings.fillBots ? 'ON' : 'OFF'}
                      </button>
                    </div>

                    {/* Bot Difficulty (when bots ON) */}
                    {settings.fillBots && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-[#111111] inline-flex items-center gap-1">
                          <Flame className="w-3.5 h-3.5 text-[#ff6b1a]" />
                          Bot Skill
                        </span>
                        <div className="flex items-center gap-1">
                          {[
                            ['normal', 'Casual'],
                            ['hard', 'Veteran'],
                            ['nightmare', 'Apex'],
                          ].map(([val, lbl]) => (
                            <button
                              key={val}
                              type="button"
                              disabled={!isHost}
                              onClick={() => onUpdateSettings({ botDifficulty: val })}
                              className={`px-2.5 py-1 rounded-full border border-[#111111] text-[11px] font-extrabold cursor-pointer disabled:cursor-default ${
                                settings.botDifficulty === val
                                  ? 'bg-[#111111] text-white'
                                  : 'bg-white text-[#111111]'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Kill Limit */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-[#111111] inline-flex items-center gap-1">
                        <Trophy className="w-3.5 h-3.5 text-[#f59e0b]" />
                        Kill Limit
                      </span>
                      <div className="flex items-center gap-1">
                        {[15, 20, 30].map((lim) => (
                          <button
                            key={lim}
                            type="button"
                            disabled={!isHost}
                            onClick={() => onUpdateSettings({ scoreLimit: lim })}
                            className={`px-2.5 py-1 rounded-full border border-[#111111] text-[11px] font-extrabold cursor-pointer disabled:cursor-default ${
                              settings.scoreLimit === lim
                                ? 'bg-[#111111] text-white'
                                : 'bg-white text-[#111111]'
                            }`}
                          >
                            {lim}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="rounded-xl bg-[#eaf5ff] border border-[#111111]/25 px-3 py-1.5 text-[11px] font-bold text-[#334155] flex flex-wrap items-center justify-between gap-2">
              <span>
                {isObstacleRush
                  ? '5 Sections · 4 Checkpoints · Rotating Sweepers, Sliders, Pendulums & Shoving'
                  : 'Mode: Free-For-All · 3 Weapons (Knife, Rifle, Frag) · Health Pickups (No Armor)'}
              </span>
              <span>Voice auto-switches to Global</span>
            </div>
          </div>
        )}
        </div>

        {/* Sticky Lobby Footer outside scrollable area so primary Launch CTA stays visible on landscape */}
        {phase === 'lobby' && (
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 pt-2.5 pb-3.5 pr-5 border-t-2 border-[#111111]/12 bg-white/90">
            {isHost ? (
              <>
                <button
                  type="button"
                  onClick={onClosePortal}
                  className="pix-btn px-4 py-2 rounded-full bg-white text-xs font-extrabold text-[#111111] cursor-pointer"
                >
                  Return to Hangout
                </button>
                <button
                  type="button"
                  onClick={() => (isObstacleRush ? onLaunchObstacleRush?.() : onLaunchArena?.())}
                  className="pix-btn px-5 py-2 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-xs sm:text-sm font-extrabold text-[#111111] inline-flex items-center gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{isObstacleRush ? 'Launch Obstacle Rush' : 'Launch Arena Shooter'}</span>
                </button>
              </>
            ) : (
              <div className="w-full text-center text-xs font-extrabold text-[#0662d1] py-0.5">
                Waiting for host to launch {isObstacleRush ? 'Obstacle Rush' : 'Arena Shooter'}...
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
