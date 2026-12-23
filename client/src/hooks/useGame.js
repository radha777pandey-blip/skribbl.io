import { useCallback, useEffect, useState } from 'react';
import { socket } from '../services/socket.js';
import { SOCKET_EVENTS } from '../utils/constants.js';

let feedCounter = 0;
const makeFeedItem = (type, data) => {
  feedCounter += 1;
  return {
    id: `${Date.now()}-${feedCounter}`,
    type,
    ...data,
  };
};

export function useGame() {
  const [game, setGame] = useState(null);
  const [wordOptions, setWordOptions] = useState([]);
  const [secretWord, setSecretWord] = useState(null);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [totalTime, setTotalTime] = useState(0);
  const [messages, setMessages] = useState([]);
  const [roundSummary, setRoundSummary] = useState(null);
  const [gameOverData, setGameOverData] = useState(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [chatError, setChatError] = useState(null);

  const resetGameState = useCallback(() => {
    setGame(null);
    setWordOptions([]);
    setSecretWord(null);
    setTimeRemaining(0);
    setTotalTime(0);
    setMessages([]);
    setRoundSummary(null);
    setGameOverData(null);
    setStatusMessage('');
    setChatError(null);
  }, []);

  useEffect(() => {
    const handleGameStarted = ({ game: nextGame }) => {
      setGame(nextGame);
      setWordOptions([]);
      setSecretWord(null);
      setRoundSummary(null);
      setGameOverData(null);
      setMessages([makeFeedItem('system', { text: 'Game started! Get ready!' })]);
      setStatusMessage('Starting round 1...');
    };

    const handleRoundStarted = ({
      game: nextGame,
      drawerId,
      drawerUsername,
      round,
      totalRounds,
      selectionTime,
    }) => {
      setGame(nextGame);
      setWordOptions([]);
      setSecretWord(null);
      setRoundSummary(null);
      setTimeRemaining(selectionTime);
      setTotalTime(selectionTime);

      const isMeDrawer = drawerId === socket.id;
      const msg = isMeDrawer
        ? `Round ${round}/${totalRounds}: It's your turn to choose a word!`
        : `Round ${round}/${totalRounds}: ${drawerUsername} is choosing a word...`;

      setStatusMessage(msg);
      setMessages((prev) => [...prev, makeFeedItem('system', { text: msg })]);
    };

    const handleWordOptions = ({ options, timeRemaining: t }) => {
      setWordOptions(options ?? []);
      if (typeof t === 'number') setTimeRemaining(t);
    };

    const handleWordAssigned = ({ word }) => {
      setSecretWord(word);
      setWordOptions([]);
    };

    const handleWordSelected = ({
      game: nextGame,
      drawerId,
      category,
      drawTime,
      timeRemaining: t,
    }) => {
      setGame(nextGame);
      setWordOptions([]);
      setTotalTime(drawTime);
      setTimeRemaining(t);
      setRoundSummary(null);

      const isMeDrawer = drawerId === socket.id;
      const categoryLabel = category ? category.toLowerCase() : 'mystery';
      const drawerName = nextGame?.currentDrawerUsername ?? 'The drawer';
      setStatusMessage(
        isMeDrawer
          ? `Your turn to draw! (${category ?? 'Word'})`
          : `${drawerName} is drawing a ${categoryLabel} word!`
      );
      setMessages((prev) => [
        ...prev,
        makeFeedItem('system', {
          text: `${drawerName} picked a word${category ? ` (${category})` : ''}. Start guessing!`,
        }),
      ]);
    };

    const handleTimerTick = ({ timeRemaining: t, totalTime: total, wordHint }) => {
      setTimeRemaining(t);
      if (typeof total === 'number') setTotalTime(total);
      if (typeof wordHint === 'string') {
        setGame((prev) => (prev ? { ...prev, wordHint } : prev));
      }
    };

    const handleGuessResult = (payload) => {
      if (payload.alreadyGuessed) {
        setMessages((prev) => [
          ...prev,
          makeFeedItem('warning', { text: payload.message }),
        ]);
        return;
      }

      if (payload.correct) {
        setMessages((prev) => [
          ...prev,
          makeFeedItem('correct', {
            text: payload.message,
            playerId: payload.playerId,
            pointsAwarded: payload.pointsAwarded,
          }),
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        makeFeedItem('guess', {
          username: payload.username,
          text: payload.text,
        }),
      ]);
    };

    const handleScoreUpdated = ({ game: nextGame }) => {
      setGame(nextGame);
    };

    const handleRoundEnded = (payload) => {
      setGame(payload.game);
      setWordOptions([]);
      setRoundSummary(payload);
      setTimeRemaining(payload.nextRoundDelay ?? 0);
      setTotalTime(payload.nextRoundDelay ?? 0);

      const reasonLabels = {
        time_up: "Time's up!",
        all_guessed: 'Everyone guessed the word!',
        drawer_left: 'The drawer left the room.',
      };
      const reasonText = reasonLabels[payload.reason] ?? 'Round complete!';
      const revealText = payload.word
        ? `${reasonText} The word was "${payload.word}".`
        : reasonText;

      setStatusMessage(revealText);
      setMessages((prev) => [
        ...prev,
        makeFeedItem('round_end', { text: revealText }),
      ]);
    };

    const handleGameOver = (payload) => {
      setGame(payload.game);
      setGameOverData(payload);
      setWordOptions([]);
      setRoundSummary(null);
      setTimeRemaining(0);
      const leaderboard = payload.leaderboard ?? [];
      const topScore = leaderboard[0]?.score ?? 0;
      const winners = Array.isArray(payload.winners)
        ? payload.winners
        : leaderboard.filter((p) => p.score === topScore);
      const isTie = Boolean(payload.isTie ?? winners.length > 1);
      const endMsg =
        payload.reason === 'not_enough_players'
          ? 'Game ended — not enough players remaining.'
          : isTie && winners.length > 1
            ? `Game over! Tie between ${winners.map((w) => w.username).join(' & ')} (${topScore} pts)`
            : payload.winner
              ? `Game over! Winner: ${payload.winner.username} (${payload.winner.score} pts)`
              : winners[0]
                ? `Game over! Winner: ${winners[0].username} (${winners[0].score} pts)`
                : 'Game over! Final leaderboard ready.';
      setStatusMessage(endMsg);
      setMessages((prev) => [...prev, makeFeedItem('round_end', { text: endMsg })]);
    };

    const handleChatMessage = (payload) => {
      if (!payload?.text) return;
      setChatError(null);
      setMessages((prev) => [
        ...prev,
        makeFeedItem('chat', {
          username: payload.username,
          text: payload.text,
          playerId: payload.playerId,
        }),
      ]);
    };

    const handleHostAnnouncement = (payload) => {
      if (!payload?.text) return;
      setChatError(null);
      setMessages((prev) => [
        ...prev,
        makeFeedItem('announcement', {
          username: payload.username,
          text: payload.text,
          playerId: payload.playerId,
        }),
      ]);
    };

    const handlePlayerLeft = ({ room: nextRoom, username, newHostId }) => {
      if (nextRoom?.game) {
        setGame(nextRoom.game);
      }
      const nextHost = newHostId
        ? nextRoom?.players?.find((p) => p.id === newHostId)
        : null;
      const text = nextHost
        ? `${username} left. ${nextHost.username} is now the host.`
        : `${username} left the game.`;
      setMessages((prev) => [...prev, makeFeedItem('warning', { text })]);
    };

    const handleRoomError = (payload) => {
      if (
        payload?.action === SOCKET_EVENTS.CHAT_MESSAGE ||
        payload?.action === SOCKET_EVENTS.HOST_ANNOUNCEMENT ||
        payload?.action === SOCKET_EVENTS.GUESS
      ) {
        setChatError(payload.message || 'Unable to send message.');
        setMessages((prev) => [
          ...prev,
          makeFeedItem('warning', { text: payload.message || 'Message blocked.' }),
        ]);
      }
    };

    const handleDisconnect = () => {
      setMessages((prev) => [
        ...prev,
        makeFeedItem('warning', { text: 'Connection lost. Reconnecting...' }),
      ]);
    };

    const handleReconnect = () => {
      setChatError(null);
    };

    const handlePlayAgain = () => {
      resetGameState();
    };

    socket.on(SOCKET_EVENTS.GAME_STARTED, handleGameStarted);
    socket.on(SOCKET_EVENTS.ROUND_STARTED, handleRoundStarted);
    socket.on(SOCKET_EVENTS.WORD_OPTIONS, handleWordOptions);
    socket.on(SOCKET_EVENTS.WORD_ASSIGNED, handleWordAssigned);
    socket.on(SOCKET_EVENTS.WORD_SELECTED, handleWordSelected);
    socket.on(SOCKET_EVENTS.TIMER_TICK, handleTimerTick);
    socket.on(SOCKET_EVENTS.GUESS_RESULT, handleGuessResult);
    socket.on(SOCKET_EVENTS.CHAT_MESSAGE, handleChatMessage);
    socket.on(SOCKET_EVENTS.HOST_ANNOUNCEMENT, handleHostAnnouncement);
    socket.on(SOCKET_EVENTS.SCORE_UPDATED, handleScoreUpdated);
    socket.on(SOCKET_EVENTS.ROUND_ENDED, handleRoundEnded);
    socket.on(SOCKET_EVENTS.GAME_OVER, handleGameOver);
    socket.on(SOCKET_EVENTS.PLAYER_LEFT, handlePlayerLeft);
    socket.on(SOCKET_EVENTS.ROOM_ERROR, handleRoomError);
    socket.on(SOCKET_EVENTS.PLAY_AGAIN, handlePlayAgain);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect', handleReconnect);

    return () => {
      socket.off(SOCKET_EVENTS.GAME_STARTED, handleGameStarted);
      socket.off(SOCKET_EVENTS.ROUND_STARTED, handleRoundStarted);
      socket.off(SOCKET_EVENTS.WORD_OPTIONS, handleWordOptions);
      socket.off(SOCKET_EVENTS.WORD_ASSIGNED, handleWordAssigned);
      socket.off(SOCKET_EVENTS.WORD_SELECTED, handleWordSelected);
      socket.off(SOCKET_EVENTS.TIMER_TICK, handleTimerTick);
      socket.off(SOCKET_EVENTS.GUESS_RESULT, handleGuessResult);
      socket.off(SOCKET_EVENTS.CHAT_MESSAGE, handleChatMessage);
      socket.off(SOCKET_EVENTS.HOST_ANNOUNCEMENT, handleHostAnnouncement);
      socket.off(SOCKET_EVENTS.SCORE_UPDATED, handleScoreUpdated);
      socket.off(SOCKET_EVENTS.ROUND_ENDED, handleRoundEnded);
      socket.off(SOCKET_EVENTS.GAME_OVER, handleGameOver);
      socket.off(SOCKET_EVENTS.PLAYER_LEFT, handlePlayerLeft);
      socket.off(SOCKET_EVENTS.ROOM_ERROR, handleRoomError);
      socket.off(SOCKET_EVENTS.PLAY_AGAIN, handlePlayAgain);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect', handleReconnect);
    };
  }, [resetGameState]);

  const selectWord = useCallback((word) => {
    socket.emit(SOCKET_EVENTS.WORD_SELECTED, { word });
  }, []);

  const submitGuess = useCallback((text) => {
    const trimmed = typeof text === 'string' ? text.trim() : '';
    if (!trimmed) {
      setChatError('Please enter a guess before sending.');
      return Promise.resolve({ ok: false });
    }
    setChatError(null);

    return new Promise((resolve) => {
      socket.emit(SOCKET_EVENTS.GUESS, { text: trimmed }, (response) => {
        if (!response?.ok && response?.error?.message) {
          setChatError(response.error.message);
        }
        resolve(response ?? { ok: false });
      });
    });
  }, []);

  const sendChatMessage = useCallback((text) => {
    const trimmed = typeof text === 'string' ? text.trim() : '';
    if (!trimmed) {
      setChatError('Message cannot be empty.');
      return Promise.resolve({ ok: false });
    }
    if (trimmed.length > 120) {
      setChatError('Messages must be 120 characters or fewer.');
      return Promise.resolve({ ok: false });
    }
    setChatError(null);

    return new Promise((resolve) => {
      socket.emit(SOCKET_EVENTS.CHAT_MESSAGE, { text: trimmed }, (response) => {
        if (!response?.ok && response?.error?.message) {
          setChatError(response.error.message);
        }
        resolve(response ?? { ok: false });
      });
    });
  }, []);

  const sendAnnouncement = useCallback((text) => {
    const trimmed = typeof text === 'string' ? text.trim() : '';
    if (!trimmed) {
      setChatError('Announcement cannot be empty.');
      return Promise.resolve({ ok: false });
    }
    if (trimmed.length > 150) {
      setChatError('Announcements must be 150 characters or fewer.');
      return Promise.resolve({ ok: false });
    }
    setChatError(null);

    return new Promise((resolve) => {
      socket.emit(SOCKET_EVENTS.HOST_ANNOUNCEMENT, { text: trimmed }, (response) => {
        if (!response?.ok && response?.error?.message) {
          setChatError(response.error.message);
        }
        resolve(response ?? { ok: false });
      });
    });
  }, []);

  const clearChatError = useCallback(() => setChatError(null), []);

  return {
    game,
    wordOptions,
    secretWord,
    timeRemaining,
    totalTime,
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
  };
}
