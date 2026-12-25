import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { RoomManager } from '../game/RoomManager.js';
import { SOCKET_EVENTS } from '../utils/events.js';
import { logger } from '../utils/logger.js';
import { registerConnectionHandlers } from './handlers/connection.handler.js';
import { registerGameHandlers } from './handlers/game.handler.js';
import { registerRoomHandlers } from './handlers/room.handler.js';

export const createSocketServer = (httpServer) => {
  const io = new Server(httpServer, {
    cors: {
      origin: env.clientOrigins,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingInterval: 25000,
    pingTimeout: 20000,
  });

  io.engine.on('connection_error', (err) => {
    logger.warn('Socket.IO connection error', {
      code: err.code,
      message: err.message,
      origin: err.req?.headers?.origin ?? null,
    });
  });

  const roomManager = new RoomManager();

  io.on(SOCKET_EVENTS.CONNECTION, (socket) => {
    registerConnectionHandlers(io, socket);
    registerRoomHandlers(io, socket, roomManager);
    registerGameHandlers(io, socket, roomManager);
  });

  return io;
};
