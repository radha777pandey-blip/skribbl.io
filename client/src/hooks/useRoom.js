import { useCallback, useEffect, useState } from 'react';
import { socket } from '../services/socket.js';
import { SOCKET_EVENTS } from '../utils/constants.js';
import { clearRoomCodeFromUrl } from '../utils/validation.js';

export function useRoom() {
  const [room, setRoom] = useState(null);
  const [publicRooms, setPublicRooms] = useState([]);
  const [selfId, setSelfId] = useState(socket.id ?? null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => {
    const requestPublicRooms = () => {
      socket.emit(SOCKET_EVENTS.GET_PUBLIC_ROOMS, {}, (response) => {
        if (response?.ok && Array.isArray(response.rooms)) {
          setPublicRooms(response.rooms);
        }
      });
    };

    const syncId = () => {
      setSelfId(socket.id ?? null);
      requestPublicRooms();
    };

    const handlePublicRoomsUpdated = ({ rooms }) => {
      setPublicRooms(Array.isArray(rooms) ? rooms : []);
    };

    const handleDisconnect = () => {
      // Room state lives on the server per socket connection.
      setSelfId(null);
      setNotice('Disconnected from server. Reconnecting...');
    };

    const handlePlayerJoined = ({ room: nextRoom, player }) => {
      setRoom(nextRoom);
      setSelfId(socket.id ?? null);
      if (player) {
        setNotice(
          player.id === socket.id
            ? `Joined room ${nextRoom.code}!`
            : `${player.username} joined the room!`
        );
      }
    };

    const handlePlayerLeft = ({ room: nextRoom, username, newHostId }) => {
      setRoom(nextRoom);
      if (newHostId) {
        const nextHost = nextRoom.players.find((p) => p.id === newHostId);
        const hostLabel = nextHost ? nextHost.username : 'Another player';
        setNotice(`${username} left. ${hostLabel} is now the host.`);
      } else {
        setNotice(`${username} left the room.`);
      }
    };

    const handlePlayerReady = ({ room: nextRoom, playerId, isReady }) => {
      setRoom(nextRoom);
      const target = nextRoom.players.find((p) => p.id === playerId);
      if (target) {
        setNotice(
          `${target.username} is ${isReady ? 'ready!' : 'not ready.'}`
        );
      }
    };

    const handleStartGame = ({ room: nextRoom }) => {
      setRoom(nextRoom);
      setError(null);
      setNotice('The game is starting!');
    };

    const handleSettingsUpdated = ({ room: nextRoom }) => {
      setRoom(nextRoom);
    };

    const handlePlayAgain = ({ room: nextRoom }) => {
      setRoom(nextRoom);
      setError(null);
      setNotice('Returned to lobby! Ready up for a new game.');
    };

    const handleRoomError = (payload) => {
      setError(payload?.message || 'Something went wrong with the room.');
      setIsSubmitting(false);
    };

    socket.on('connect', syncId);
    socket.on('disconnect', handleDisconnect);
    socket.on(SOCKET_EVENTS.PUBLIC_ROOMS_UPDATED, handlePublicRoomsUpdated);
    socket.on(SOCKET_EVENTS.PLAYER_JOINED, handlePlayerJoined);
    socket.on(SOCKET_EVENTS.PLAYER_LEFT, handlePlayerLeft);
    socket.on(SOCKET_EVENTS.PLAYER_READY, handlePlayerReady);
    socket.on(SOCKET_EVENTS.UPDATE_SETTINGS, handleSettingsUpdated);
    socket.on(SOCKET_EVENTS.START_GAME, handleStartGame);
    socket.on(SOCKET_EVENTS.PLAY_AGAIN, handlePlayAgain);
    socket.on(SOCKET_EVENTS.ROOM_ERROR, handleRoomError);

    if (socket.connected) {
      requestPublicRooms();
    }

    return () => {
      socket.off('connect', syncId);
      socket.off('disconnect', handleDisconnect);
      socket.off(SOCKET_EVENTS.PUBLIC_ROOMS_UPDATED, handlePublicRoomsUpdated);
      socket.off(SOCKET_EVENTS.PLAYER_JOINED, handlePlayerJoined);
      socket.off(SOCKET_EVENTS.PLAYER_LEFT, handlePlayerLeft);
      socket.off(SOCKET_EVENTS.PLAYER_READY, handlePlayerReady);
      socket.off(SOCKET_EVENTS.UPDATE_SETTINGS, handleSettingsUpdated);
      socket.off(SOCKET_EVENTS.START_GAME, handleStartGame);
      socket.off(SOCKET_EVENTS.PLAY_AGAIN, handlePlayAgain);
      socket.off(SOCKET_EVENTS.ROOM_ERROR, handleRoomError);
    };
  }, []);

  const refreshPublicRooms = useCallback(() => {
    socket.emit(SOCKET_EVENTS.GET_PUBLIC_ROOMS, {}, (response) => {
      if (response?.ok && Array.isArray(response.rooms)) {
        setPublicRooms(response.rooms);
      }
    });
  }, []);

  const createRoom = useCallback(({ username, maxPlayers, visibility }) => {
    setError(null);
    setIsSubmitting(true);

    return new Promise((resolve) => {
      socket.emit(
        SOCKET_EVENTS.CREATE_ROOM,
        { username, maxPlayers, visibility },
        (response) => {
          setIsSubmitting(false);
          if (response?.ok) {
            setRoom(response.room);
            setSelfId(response.selfId ?? socket.id ?? null);
            clearRoomCodeFromUrl();
            resolve({ ok: true, room: response.room });
          } else {
            const msg = response?.error?.message || 'Unable to create room.';
            setError(msg);
            resolve({ ok: false, error: msg });
          }
        }
      );
    });
  }, []);

  const joinRoom = useCallback(({ roomCode, username, fromPublicList = false }) => {
    setError(null);
    setIsSubmitting(true);

    return new Promise((resolve) => {
      socket.emit(
        SOCKET_EVENTS.JOIN_ROOM,
        { roomCode, username, fromPublicList },
        (response) => {
          setIsSubmitting(false);
          if (response?.ok) {
            setRoom(response.room);
            setSelfId(response.selfId ?? socket.id ?? null);
            clearRoomCodeFromUrl();
            resolve({ ok: true, room: response.room });
          } else {
            const msg = response?.error?.message || 'Unable to join room.';
            setError(msg);
            resolve({ ok: false, error: msg });
          }
        }
      );
    });
  }, []);

  const toggleReady = useCallback((nextValue) => {
    setError(null);
    socket.emit(SOCKET_EVENTS.PLAYER_READY, { isReady: nextValue }, (response) => {
      if (response?.ok) {
        setRoom(response.room);
      } else if (response?.error?.message) {
        setError(response.error.message);
      }
    });
  }, []);

  const updateSettings = useCallback((settings) => {
    setError(null);
    socket.emit(SOCKET_EVENTS.UPDATE_SETTINGS, { settings }, (response) => {
      if (response?.ok) {
        setRoom(response.room);
      } else if (response?.error?.message) {
        setError(response.error.message);
      }
    });
  }, []);

  const startGame = useCallback((settings) => {
    setError(null);
    socket.emit(SOCKET_EVENTS.START_GAME, { settings }, (response) => {
      if (response?.ok) {
        setRoom(response.room);
      } else if (response?.error?.message) {
        setError(response.error.message);
      }
    });
  }, []);

  const playAgain = useCallback(() => {
    setError(null);
    socket.emit(SOCKET_EVENTS.PLAY_AGAIN, {}, (response) => {
      if (response?.ok) {
        setRoom(response.room);
      } else if (response?.error?.message) {
        setError(response.error.message);
      }
    });
  }, []);

  const leaveRoom = useCallback(() => {
    socket.emit(SOCKET_EVENTS.LEAVE_ROOM, {}, () => {
      setRoom(null);
      setError(null);
      setNotice(null);
      clearRoomCodeFromUrl();
    });
  }, []);

  const currentPlayer = room?.players?.find((p) => p.id === selfId) ?? null;
  const isHost = Boolean(room && selfId && room.hostId === selfId);

  return {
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
  };
}
