import { io } from 'socket.io-client';
import { SERVER_URL } from '../utils/constants.js';

/**
 * Shared Socket.IO client instance configured for the backend server.
 * Polling-first handshake upgrades to WebSocket cleanly across reverse proxies
 * and cold-starting hosts.
 */
export const socket = io(SERVER_URL, {
  autoConnect: true,
  withCredentials: true,
  transports: ['polling', 'websocket'],
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  timeout: 20000,
});
