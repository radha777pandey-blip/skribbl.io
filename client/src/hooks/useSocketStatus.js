import { useEffect, useState } from 'react';
import { socket } from '../services/socket.js';
import { SOCKET_EVENTS } from '../utils/constants.js';

export function useSocketStatus() {
  const [connected, setConnected] = useState(socket.connected);
  const [socketId, setSocketId] = useState(socket.id ?? null);
  const [lastPong, setLastPong] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const handleConnect = () => {
      setConnected(true);
      setSocketId(socket.id ?? null);
      setError(null);
    };

    const handleDisconnect = () => {
      setConnected(false);
      setSocketId(null);
    };

    const handleConnectError = (err) => {
      setConnected(false);
      setError(err.message);
    };

    const handlePong = (payload) => {
      setLastPong(payload);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    socket.on(SOCKET_EVENTS.PONG, handlePong);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      socket.off(SOCKET_EVENTS.PONG, handlePong);
    };
  }, []);

  const sendPing = () => {
    socket.emit(SOCKET_EVENTS.PING, { sentAt: new Date().toISOString() });
  };

  return { connected, socketId, lastPong, error, sendPing };
}
