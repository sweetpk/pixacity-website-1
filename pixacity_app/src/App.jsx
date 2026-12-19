import React, { useCallback } from 'react';
import { useDeviceProfile } from './hooks/useDeviceProfile.js';
import { useRoomSession } from './hooks/useRoomSession.js';
import { LandingView } from './components/lobby/LandingView.jsx';
import { PreJoinLobby } from './components/lobby/PreJoinLobby.jsx';
import { TopBar } from './components/hud/TopBar.jsx';
import { FpsCounter } from './components/hud/FpsCounter.jsx';
import { MobileControls } from './components/hud/MobileControls.jsx';
import { InteractionPrompt } from './components/hud/InteractionPrompt.jsx';
import { PresentationBanner } from './components/hud/PresentationBanner.jsx';
import { GameMenuModal } from './components/hud/GameMenuModal.jsx';
import { GameOverlayModal } from './components/games/GameOverlayModal.jsx';
import { GamePortalModal } from './components/arena/GamePortalModal.jsx';
import { ArenaShooterOverlay } from './components/arena/ArenaShooterOverlay.jsx';
import { ObstacleRushOverlay } from './components/obstacle/ObstacleRushOverlay.jsx';
import { ToastStack } from './components/hud/ToastStack.jsx';
import { LoadingScreen } from './components/common/LoadingScreen.jsx';
import { ErrorState } from './components/common/ErrorState.jsx';
import { MobileOrientationGate } from './components/common/MobileOrientationGate.jsx';
import { trackEvent } from './utils/analytics.js';

export default function App() {
  const device = useDeviceProfile();
  const session = useRoomSession(device);

  const handleJoystickChange = useCallback(
    (x, y, sprint) => session.engineRef.current?.setJoystick(x, y, sprint),
    [session.engineRef]
  );
  const handleCameraDrag = useCallback(
    (dx, dy) => session.engineRef.current?.rotateCamera(dx, dy),
    [session.engineRef]
  );
  const handleJump = useCallback(
    () => session.engineRef.current?.triggerJump(),
    [session.engineRef]
  );
  const handleShareAtPodium = useCallback(
    () => session.toggleScreenShare(true),
    [session.toggleScreenShare]
  );
  const handleHostMutePeer = useCallback(
    (pid, muted) => session.controllerRef.current?.mutePeerAsHost(pid, muted),
    [session.controllerRef]
  );
  const handleStopPresenter = useCallback(() => {
    if (session.roomState.presenterId === session.roomState.localPeerId) {
      session.toggleScreenShare(false);
    } else {
      session.controllerRef.current?.stopPresenterAsHost();
    }
  }, [session.roomState.presenterId, session.roomState.localPeerId, session.toggleScreenShare, session.controllerRef]);
  const handleToggleLock = useCallback(
    (locked) => session.controllerRef.current?.setRoomSettings({ locked }),
    [session.controllerRef]
  );
  const handleToggleAllowScreenShare = useCallback(
    (allowScreenShare) => session.controllerRef.current?.setRoomSettings({ allowScreenShare }),
    [session.controllerRef]
  );

  const renderMainContent = () => {
    if (session.errorState) {
      return (
        <ErrorState
          title={session.errorState.title}
          message={session.errorState.message}
          onBack={() => {
            session.setErrorState(null);
            const url = new URL(window.location.href);
            url.searchParams.delete('room');
            window.history.replaceState({}, '', url.toString());
            session.setPhase('landing');
          }}
        />
      );
    }

    if (session.phase === 'landing') {
      return (
        <LandingView
          device={device}
          onStartCreate={() => {
            trackEvent('room_lobby_opened', { mode: 'create' });
            session.setLobbyError('');
            session.setPhase('lobby_create');
          }}
          onStartJoin={(code) => {
            trackEvent('room_lobby_opened', { mode: 'join' });
            session.setLobbyError('');
            session.setTargetRoomId(code);
            session.setPhase('lobby_join');
          }}
        />
      );
    }

    if (session.phase === 'lobby_create' || session.phase === 'lobby_join') {
      const isCreate = session.phase === 'lobby_create';
      return (
        <PreJoinLobby
          mode={isCreate ? 'create' : 'join'}
          roomId={session.targetRoomId}
          device={device}
          voiceEngine={session.voiceEngine}
          initialError={session.lobbyError}
          onBack={() => {
            const url = new URL(window.location.href);
            url.searchParams.delete('room');
            window.history.replaceState({}, '', url.toString());
            session.setPhase('landing');
          }}
          onEnterRoom={(profile) =>
            session.enterSession(isCreate ? 'create' : 'join', session.targetRoomId, profile)
          }
        />
      );
    }

    const { roomState } = session;
    const partySession = roomState.partySession || { phase: 'idle' };
    const isPortalModalOpen = ['choosing', 'voting', 'lobby'].includes(partySession.phase);
    const isPartyGameActive = ['playing', 'post_match'].includes(partySession.phase);
    const activePartyGame =
      partySession.matchPayload?.gameId || partySession.selectedGame || 'arena_shooter';
    const isLocalPresenter =
      Boolean(roomState.presenterId) && roomState.presenterId === roomState.localPeerId;
    const canShareScreen =
      !device.isMobileDevice &&
      !device.isTouchDevice &&
      (roomState.roomSettings.allowScreenShare || roomState.isHost);

    return (
      <div className="relative w-full h-full overflow-hidden bg-[#0d7ef0]">
        {/* 3D WebGL Canvas Mount */}
        <div ref={session.canvasContainerRef} className="absolute inset-0 w-full h-full" />

        {session.loading && (
          <LoadingScreen
            progress={session.loadingState.pct}
            status={session.loadingState.text}
          />
        )}

        {!session.loading && (
          <>
            {!isPartyGameActive && (
              <TopBar
                roomId={roomState.roomId}
                participantCount={roomState.participants.length}
                isLocked={roomState.roomSettings.locked}
                micEnabled={session.micEnabled}
                mutedByHost={roomState.localMutedByHost}
                isSpeaking={session.isSpeaking}
                voiceMode={roomState.roomSettings.voiceMode || 'proximity'}
                isHost={roomState.isHost}
                isMobile={device.isMobileLayout}
                onToggleMic={session.toggleMic}
                onToggleVoiceMode={session.toggleVoiceMode}
                onOpenMenu={session.openMenu}
              />
            )}

            <FpsCounter />

            {!isPartyGameActive && !session.activeGame && !session.menuOpen && (
              <PresentationBanner
                presenterName={roomState.presenterName}
                isLocalPresenter={isLocalPresenter}
                isHost={roomState.isHost}
                onStopSharing={() => {
                  if (isLocalPresenter) {
                    session.toggleScreenShare(false);
                  } else {
                    session.controllerRef.current?.stopPresenterAsHost();
                  }
                }}
              />
            )}

            <ToastStack toasts={session.toasts} isArenaActive={isPartyGameActive} />

            {/* Desktop subtle unlocked cursor prompt */}
            {!isPartyGameActive &&
              !isPortalModalOpen &&
              !device.isMobileLayout &&
              !session.isPointerLocked &&
              !session.menuOpen &&
              !session.activeGame && (
                <div
                  className={`pointer-events-none fixed left-1/2 -translate-x-1/2 z-20 ${
                    roomState.presenterName ? 'top-28' : 'top-16'
                  }`}
                >
                  <div className="pix-hud-pill rounded-full px-3.5 py-1 text-[11px] font-extrabold text-[#111111]">
                    Click anywhere to lock cursor &amp; look · <strong>ESC</strong> Menu ·{' '}
                    <strong>M</strong> Mic
                  </div>
                </div>
              )}

            {!isPartyGameActive &&
              !isPortalModalOpen &&
              !device.isMobileLayout &&
              !session.menuOpen &&
              !session.activeGame && (
                <InteractionPrompt
                  nearestSeat={session.nearestSeat}
                  nearestGame={session.nearestGame}
                  gameTables={roomState.gameTables}
                  participants={roomState.participants}
                  nearPodium={session.nearPodium}
                  nearPortal={session.nearPortal}
                  isHost={roomState.isHost}
                  isLocalPresenter={isLocalPresenter}
                  canShareScreen={canShareScreen}
                  seatedSeat={session.seatedSeat}
                  presentationFreeLook={session.presentationFreeLook}
                  isMobile={false}
                  onSit={session.sitNearest}
                  onStand={session.standUp}
                  onOpenGame={session.openGameStation}
                  onOpenPortal={session.openPartyPortal}
                  onShareAtPodium={handleShareAtPodium}
                  onToggleFreeLook={session.togglePresentationFreeLook}
                />
              )}

            {!isPartyGameActive &&
              !isPortalModalOpen &&
              device.isMobileLayout &&
              !session.menuOpen &&
              !session.activeGame && (
                <MobileControls
                  isLandscape={device.isLandscape}
                  nearestSeat={session.nearestSeat}
                  nearestGame={session.nearestGame}
                  gameTables={roomState.gameTables}
                  participants={roomState.participants}
                  nearPortal={session.nearPortal}
                  isHost={roomState.isHost}
                  seatedSeat={session.seatedSeat}
                  presentationFreeLook={session.presentationFreeLook}
                  onJoystickChange={handleJoystickChange}
                  onCameraDrag={handleCameraDrag}
                  onJump={handleJump}
                  onSit={session.sitNearest}
                  onStand={session.standUp}
                  onOpenGame={session.openGameStation}
                  onOpenPortal={session.openPartyPortal}
                  onToggleFreeLook={session.togglePresentationFreeLook}
                />
              )}

            {!isPartyGameActive && !isPortalModalOpen && (
              <GameOverlayModal
                activeGame={session.activeGame}
                roomState={roomState}
                micEnabled={session.micEnabled}
                isMobile={device.isMobileLayout}
                subscribeGamePackets={session.subscribeGamePackets}
                onSendGamePacket={session.sendGamePacket}
                onStartMatch={session.startGameMatch}
                onResetTable={session.resetGameTable}
                onSubmitArcadeScore={session.submitArcadeScore}
                onToggleMic={session.toggleMic}
                onClose={session.closeActiveGame}
              />
            )}

            {isPortalModalOpen && (
              <GamePortalModal
                partySession={partySession}
                roomState={roomState}
                micEnabled={session.micEnabled}
                mutedByHost={roomState.localMutedByHost}
                onToggleMic={session.toggleMic}
                onOpenMenu={session.openMenu}
                onSelectGame={session.selectPartyGame}
                onStartVote={session.startPartyVote}
                onCastVote={session.castPartyVote}
                onUpdateSettings={session.updatePartySettings}
                onLaunchArena={session.launchPartyArenaMatch}
                onLaunchObstacleRush={session.launchPartyObstacleRushMatch}
                onClosePortal={session.closePartySession}
              />
            )}

            {isPartyGameActive && activePartyGame === 'arena_shooter' && (
              <ArenaShooterOverlay
                key={partySession.matchPayload?.matchId || 'arena'}
                partySession={partySession}
                roomState={roomState}
                device={device}
                micEnabled={session.micEnabled}
                speakerMuted={session.speakerMuted}
                masterVolume={session.masterVolume}
                arenaGameVolume={session.arenaGameVolume}
                quality={session.quality}
                sensitivity={session.sensitivity}
                localMutedPeers={session.localMutedPeers}
                subscribePartyGamePackets={session.subscribePartyGamePackets}
                sendPartyGamePacket={session.sendPartyGamePacket}
                onRegisterPeerLeftHandler={session.registerPartyPeerLeftHandler}
                onToggleMic={session.toggleMic}
                onToggleSpeaker={session.toggleSpeaker}
                onMasterVolumeChange={session.changeMasterVolume}
                onArenaGameVolumeChange={session.setArenaGameVolume}
                onQualityChange={session.setQuality}
                onSensitivityChange={session.setSensitivity}
                onToggleLocalMutePeer={session.toggleLocalMutePeer}
                onHostMutePeer={handleHostMutePeer}
                onFinishMatchAsHost={session.finishPartyMatch}
                onReturnToLobbyAsHost={session.returnPartyToLobby}
                onReturnToHangoutAsHost={session.closePartySession}
                onLaunchAnotherMatchAsHost={session.launchPartyArenaMatch}
              />
            )}

            {isPartyGameActive && activePartyGame === 'obstacle_rush' && (
              <ObstacleRushOverlay
                key={partySession.matchPayload?.matchId || 'obstacle'}
                partySession={partySession}
                roomState={roomState}
                device={device}
                micEnabled={session.micEnabled}
                speakerMuted={session.speakerMuted}
                masterVolume={session.masterVolume}
                arenaGameVolume={session.arenaGameVolume}
                quality={session.quality}
                sensitivity={session.sensitivity}
                localMutedPeers={session.localMutedPeers}
                subscribePartyGamePackets={session.subscribePartyGamePackets}
                sendPartyGamePacket={session.sendPartyGamePacket}
                onRegisterPeerLeftHandler={session.registerPartyPeerLeftHandler}
                onToggleMic={session.toggleMic}
                onToggleSpeaker={session.toggleSpeaker}
                onMasterVolumeChange={session.changeMasterVolume}
                onArenaGameVolumeChange={session.setArenaGameVolume}
                onQualityChange={session.setQuality}
                onSensitivityChange={session.setSensitivity}
                onToggleLocalMutePeer={session.toggleLocalMutePeer}
                onHostMutePeer={handleHostMutePeer}
                onFinishMatchAsHost={session.finishPartyMatch}
                onReturnToLobbyAsHost={session.returnPartyToLobby}
                onReturnToHangoutAsHost={session.closePartySession}
                onLaunchAnotherMatchAsHost={session.launchPartyObstacleRushMatch}
              />
            )}

            {!isPartyGameActive && (
              <GameMenuModal
                isOpen={session.menuOpen}
                device={device}
                roomState={roomState}
                micEnabled={session.micEnabled}
                speakerMuted={session.speakerMuted}
                masterVolume={session.masterVolume}
                selectedMicId={session.selectedMicId}
                selectedSpeakerId={session.selectedSpeakerId}
                voiceEngine={session.voiceEngine}
                quality={session.quality}
                sensitivity={session.sensitivity}
                localMutedPeers={session.localMutedPeers}
                onResume={session.resumeGameplay}
                onToggleMic={session.toggleMic}
                onToggleSpeaker={session.toggleSpeaker}
                onToggleVoiceMode={session.toggleVoiceMode}
                onStopPresenter={handleStopPresenter}
                onMasterVolumeChange={session.changeMasterVolume}
                onMicDeviceChange={session.switchMicDevice}
                onSpeakerDeviceChange={session.switchSpeakerDevice}
                onRefreshAudio={session.refreshAudio}
                onQualityChange={session.setQuality}
                onSensitivityChange={session.setSensitivity}
                onToggleLock={handleToggleLock}
                onToggleAllowScreenShare={handleToggleAllowScreenShare}
                onMutePeer={handleHostMutePeer}
                onToggleLocalMutePeer={session.toggleLocalMutePeer}
                onKickPeer={(pid) => session.controllerRef.current?.kickPeerAsHost(pid)}
                onLeaveRoom={session.leaveRoom}
                onCloseRoom={session.closeRoom}
              />
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <>
      {renderMainContent()}
      <MobileOrientationGate device={device} />
    </>
  );
}
