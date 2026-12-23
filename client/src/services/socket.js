import { io } from 'socket.io-client';
import { SERVER_URL } from '../utils/constants.js';

/**
 * Shared Socket.IO client instance configured for the backend server.
 * autoConnect is enabled so the starter screen verifies connectivity immediately.
 */
export const socket = io(SERVER_URL, {
  autoConnect: true,
  withCredentials: true,
  transports: ['websocket', 'polling'],
});
