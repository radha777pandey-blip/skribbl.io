import { useEffect, useState } from 'react';
import { useCanvas } from './hooks/useCanvas.js';
import { useGame } from './hooks/useGame.js';
import { useRoom } from './hooks/useRoom.js';
import { useSocketStatus } from './hooks/useSocketStatus.js';
import { GamePage } from './pages/GamePage.jsx';
import { LandingPage } from './pages/LandingPage.jsx';
import { LobbyPage } from './pages/LobbyPage.jsx';
import { SERVER_URL } from './utils/constants.js';
import { getRoomCodeFromUrl } from './utils/validation.js';
import './styles/app.css';
import './styles/lobby.css';
import './styles/game.css';

export default function App() {
  const { connected } = useSocketStatus();
  const {
    room,
    publicRooms,
    selfId,
    currentPlayer,
    isHost,
    error,
    notice,
    isSubmitting,
    clearError,
    setError,
    refreshPublicRooms,
    createRoom,
    joinRoom,
    updateSettings,
    toggleReady,
    startGame,
    playAgain,
    leaveRoom,
  } = useRoom();

  const {
    game,
    wordOptions,
    secretWord,
    timeRemaining,
    messages,
    roundSummary,
    gameOverData,
    statusMessage,
    chatError,
    clearChatError,
    selectWord,
    submitGuess,
    sendChatMessage,
    sendAnnouncement,
    resetGameState,
  } = useGame();

  const [apiHealth, setApiHealth] = useState('Checking...');
  const [initialRoomCode] = useState(() => getRoomCodeFromUrl());

  const activeGame = game ?? room?.game ?? null;
  const isInGame = Boolean(room && (room.status === 'started' || activeGame));

  const canvas = useCanvas({ active: isInGame });

  useEffect(() => {
    let active = true;

    fetch(`${SERVER_URL}/api/health`)
      .then((res) =>
        res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))
      )
      .then((data) => {
        if (active) setApiHealth(data.status === 'ok' ? 'ok' : 'Unexpected');
      })
      .catch(() => {
        if (active) setApiHealth('Unreachable');
      });

    return () => {
      active = false;
    };
  }, []);

  const handleLeaveRoom = () => {
    canvas.resetLocalCanvas();
    resetGameState();
    leaveRoom();
  };

  if (isInGame) {
    return (
      <GamePage
        room={room}
        game={activeGame}
        selfId={selfId}
        isHost={isHost}
        connected={connected}
        wordOptions={wordOptions}
        secretWord={secretWord}
        timeRemaining={timeRemaining}
        messages={messages}
        roundSummary={roundSummary}
        gameOverData={gameOverData}
        statusMessage={statusMessage}
        chatError={chatError}
        onClearChatError={clearChatError}
        canvas={canvas}
        onSelectWord={selectWord}
        onSubmitGuess={submitGuess}
        onSendChat={sendChatMessage}
        onSendAnnouncement={sendAnnouncement}
        onPlayAgain={playAgain}
        onLeaveRoom={handleLeaveRoom}
      />
    );
  }

  if (room) {
    return (
      <LobbyPage
        room={room}
        selfId={selfId}
        currentPlayer={currentPlayer}
        isHost={isHost}
        connected={connected}
        error={error}
        notice={notice}
        onUpdateSettings={updateSettings}
        onToggleReady={toggleReady}
        onStartGame={startGame}
        onLeaveRoom={handleLeaveRoom}
      />
    );
  }

  return (
    <LandingPage
      initialRoomCode={initialRoomCode}
      publicRooms={publicRooms}
      connected={connected}
      apiHealth={apiHealth}
      error={error}
      isSubmitting={isSubmitting}
      onClearError={clearError}
      onSetError={setError}
      onRefreshPublicRooms={refreshPublicRooms}
      onCreateRoom={createRoom}
      onJoinRoom={joinRoom}
    />
  );
}
