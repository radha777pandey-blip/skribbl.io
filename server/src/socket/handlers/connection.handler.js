import { SOCKET_EVENTS } from '../../utils/events.js';
import { logger } from '../../utils/logger.js';
import { validateObjectPayload } from '../../utils/validation.js';

export const registerConnectionHandlers = (_io, socket) => {
  logger.info('Client connected', { socketId: socket.id });

  socket.on(SOCKET_EVENTS.PING, (payload, ack) => {
    const check = validateObjectPayload(payload);
    if (!check.ok) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: check.error });
      }
      return;
    }

    const response = {
      message: 'pong',
      receivedAt: new Date().toISOString(),
      clientSentAt: check.value.sentAt ?? null,
    };
    socket.emit(SOCKET_EVENTS.PONG, response);
    if (typeof ack === 'function') {
      ack({ ok: true, ...response });
    }
  });

  socket.on(SOCKET_EVENTS.DISCONNECT, (reason) => {
    logger.info('Client disconnected', { socketId: socket.id, reason });
  });
};
