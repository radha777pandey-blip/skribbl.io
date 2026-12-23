import { SOCKET_EVENTS } from '../../utils/events.js';
import { logger } from '../../utils/logger.js';
import { isPlainObject, validateObjectPayload } from '../../utils/validation.js';

const MAX_ANNOUNCEMENT_LENGTH = 150;
const ANNOUNCEMENT_COOLDOWN_MS = 3000;
const lastAnnouncementAt = new Map();

const emitGameError = (socket, action, error, ack) => {
  const payload = {
    action,
    code: error.code,
    message: error.message,
  };
  socket.emit(SOCKET_EVENTS.ROOM_ERROR, payload);
  if (typeof ack === 'function') {
    ack({ ok: false, error: payload });
  }
};

/**
 * Builds Socket.IO emitter callbacks injected into a Game instance so that
 * Game remains completely decoupled from Socket.IO transport details.
 */
export const createGameCallbacks = (io, room) => ({
  onRoundStart: ({
    game,
    drawerId,
    drawerUsername,
    round,
    totalRounds,
    selectionTime,
    wordOptions,
  }) => {
    // Reset stroke history at the start of every new turn/round.
    room.canvas.clear();

    io.to(room.code).emit(SOCKET_EVENTS.ROUND_STARTED, {
      game,
      drawerId,
      drawerUsername,
      round,
      totalRounds,
      selectionTime,
    });

    // Send secret word options ONLY to the current drawer.
    io.to(drawerId).emit(SOCKET_EVENTS.WORD_OPTIONS, {
      options: wordOptions,
      timeRemaining: selectionTime,
    });

    logger.info('Round turn started', {
      roomCode: room.code,
      round,
      totalRounds,
      drawer: drawerUsername,
    });
  },

  onWordSelected: ({
    game,
    drawerId,
    secretWord,
    category,
    wordHint,
    wordLength,
    drawTime,
    timeRemaining,
  }) => {
    // Public event intentionally omits the secret word.
    io.to(room.code).emit(SOCKET_EVENTS.WORD_SELECTED, {
      game,
      drawerId,
      category,
      wordHint,
      wordLength,
      drawTime,
      timeRemaining,
    });

    // Deliver the actual word privately to the current drawer only.
    io.to(drawerId).emit(SOCKET_EVENTS.WORD_ASSIGNED, {
      word: secretWord,
      category,
    });

    logger.info('Word selected', {
      roomCode: room.code,
      drawerId,
      category,
      wordLength,
    });
  },

  onTimerTick: ({ phase, timeRemaining, totalTime, wordHint }) => {
    const payload = {
      phase,
      timeRemaining,
      totalTime,
    };
    if (typeof wordHint === 'string') {
      payload.wordHint = wordHint;
    }
    io.to(room.code).emit(SOCKET_EVENTS.TIMER_TICK, payload);
  },

  onScoreUpdated: ({ players, roundPoints, drawerBonus, game }) => {
    io.to(room.code).emit(SOCKET_EVENTS.SCORE_UPDATED, {
      players,
      roundPoints,
      drawerBonus,
      game,
    });
  },

  onRoundEnd: ({
    reason,
    word,
    category,
    roundPoints,
    drawerBonus,
    leaderboard,
    nextRoundDelay,
    game,
  }) => {
    io.to(room.code).emit(SOCKET_EVENTS.ROUND_ENDED, {
      reason,
      word,
      category,
      roundPoints,
      drawerBonus,
      leaderboard,
      nextRoundDelay,
      game,
    });

    logger.info('Round ended', {
      roomCode: room.code,
      reason,
    });
  },

  onGameOver: ({ reason, leaderboard, winner, winners, isTie, game }) => {
    io.to(room.code).emit(SOCKET_EVENTS.GAME_OVER, {
      reason,
      leaderboard,
      winner,
      winners,
      isTie,
      game,
    });

    logger.info('Game over', {
      roomCode: room.code,
      reason,
      isTie: Boolean(isTie),
      winner: isTie ? null : (winner?.username ?? null),
      winners: Array.isArray(winners) ? winners.map((w) => w.username) : [],
    });
  },
});

export const registerGameHandlers = (io, socket, roomManager) => {
  socket.on(SOCKET_EVENTS.UPDATE_SETTINGS, (payload, ack) => {
    const check = validateObjectPayload(payload);
    if (!check.ok) {
      return emitGameError(socket, SOCKET_EVENTS.UPDATE_SETTINGS, check.error, ack);
    }

    const rawSettings =
      'settings' in check.value ? check.value.settings : check.value;
    if (!isPlainObject(rawSettings)) {
      return emitGameError(
        socket,
        SOCKET_EVENTS.UPDATE_SETTINGS,
        { code: 'INVALID_SETTINGS', message: 'Settings must be a valid object.' },
        ack
      );
    }

    const result = roomManager.updateSettings({
      socketId: socket.id,
      settings: rawSettings,
    });

    if (!result.ok) {
      return emitGameError(socket, SOCKET_EVENTS.UPDATE_SETTINGS, result.error, ack);
    }

    const { room, settings } = result;
    const snapshot = room.toJSON();

    io.to(room.code).emit(SOCKET_EVENTS.UPDATE_SETTINGS, {
      room: snapshot,
      settings,
    });

    if (typeof ack === 'function') {
      ack({ ok: true, room: snapshot, settings });
    }
  });

  socket.on(SOCKET_EVENTS.WORD_SELECTED, (payload, ack) => {
    const check = validateObjectPayload(payload);
    if (!check.ok) {
      return emitGameError(socket, SOCKET_EVENTS.WORD_SELECTED, check.error, ack);
    }

    const room = roomManager.getRoomBySocket(socket.id);
    if (!room || !room.game) {
      return emitGameError(
        socket,
        SOCKET_EVENTS.WORD_SELECTED,
        { code: 'NO_ACTIVE_GAME', message: 'There is no active game in this room.' },
        ack
      );
    }

    const result = room.game.selectWord(socket.id, check.value.word);
    if (!result.ok) {
      return emitGameError(socket, SOCKET_EVENTS.WORD_SELECTED, result.error, ack);
    }

    if (typeof ack === 'function') {
      ack({ ok: true, word: result.word, category: result.category });
    }
  });

  socket.on(SOCKET_EVENTS.GUESS, (payload, ack) => {
    const check = validateObjectPayload(payload);
    if (!check.ok) {
      return emitGameError(socket, SOCKET_EVENTS.GUESS, check.error, ack);
    }

    const room = roomManager.getRoomBySocket(socket.id);
    if (!room || !room.game) {
      return emitGameError(
        socket,
        SOCKET_EVENTS.GUESS,
        { code: 'NO_ACTIVE_GAME', message: 'There is no active game in this room.' },
        ack
      );
    }

    const result = room.game.submitGuess(socket.id, check.value.text);
    if (!result.ok) {
      return emitGameError(socket, SOCKET_EVENTS.GUESS, result.error, ack);
    }

    if (result.alreadyGuessed) {
      // Do not award points or leak the answer to the room again.
      const selfPayload = {
        correct: false,
        alreadyGuessed: true,
        playerId: result.player.id,
        username: result.player.username,
        pointsAwarded: 0,
        message: 'You already guessed this word!',
      };
      socket.emit(SOCKET_EVENTS.GUESS_RESULT, selfPayload);
      if (typeof ack === 'function') {
        ack({ ok: true, ...selfPayload });
      }
      return;
    }

    if (result.correct) {
      // Broadcast celebration WITHOUT revealing the word text.
      const publicResult = {
        correct: true,
        alreadyGuessed: false,
        playerId: result.player.id,
        username: result.player.username,
        pointsAwarded: result.pointsAwarded,
        drawerBonus: result.drawerBonus,
        guessOrder: result.guessOrder,
        message:
          result.guessOrder === 1
            ? `${result.player.username} guessed the word first! (+${result.pointsAwarded} pts)`
            : `${result.player.username} guessed the word! (+${result.pointsAwarded} pts)`,
      };
      io.to(room.code).emit(SOCKET_EVENTS.GUESS_RESULT, publicResult);

      if (typeof ack === 'function') {
        ack({ ok: true, ...publicResult });
      }

      if (result.allGuessed) {
        room.game.finishIfAllGuessed();
      }
      return;
    }

    const wrongResult = {
      correct: false,
      alreadyGuessed: false,
      playerId: result.player.id,
      username: result.player.username,
      pointsAwarded: 0,
      text: result.text,
    };
    io.to(room.code).emit(SOCKET_EVENTS.GUESS_RESULT, wrongResult);

    if (typeof ack === 'function') {
      ack({ ok: true, ...wrongResult });
    }
  });

  socket.on(SOCKET_EVENTS.CHAT_MESSAGE, (payload, ack) => {
    const check = validateObjectPayload(payload);
    if (!check.ok) {
      return emitGameError(socket, SOCKET_EVENTS.CHAT_MESSAGE, check.error, ack);
    }

    const room = roomManager.getRoomBySocket(socket.id);
    if (!room) {
      return emitGameError(
        socket,
        SOCKET_EVENTS.CHAT_MESSAGE,
        { code: 'NOT_IN_ROOM', message: 'You must join a room to chat.' },
        ack
      );
    }

    const player = room.getPlayer(socket.id);
    if (!player) {
      return emitGameError(
        socket,
        SOCKET_EVENTS.CHAT_MESSAGE,
        { code: 'PLAYER_NOT_FOUND', message: 'Player not found in this room.' },
        ack
      );
    }

    const trimmed = typeof check.value.text === 'string' ? check.value.text.trim() : '';
    if (!trimmed) {
      return emitGameError(
        socket,
        SOCKET_EVENTS.CHAT_MESSAGE,
        { code: 'EMPTY_MESSAGE', message: 'Message cannot be empty.' },
        ack
      );
    }

    if (trimmed.length > 120) {
      return emitGameError(
        socket,
        SOCKET_EVENTS.CHAT_MESSAGE,
        { code: 'MESSAGE_TOO_LONG', message: 'Messages must be 120 characters or fewer.' },
        ack
      );
    }

    if (room.game?.containsSecretWord(trimmed)) {
      return emitGameError(
        socket,
        SOCKET_EVENTS.CHAT_MESSAGE,
        {
          code: 'SPOILER_BLOCKED',
          message: 'Message blocked — please do not reveal the secret word in chat!',
        },
        ack
      );
    }

    const chatPayload = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      playerId: player.id,
      username: player.username,
      text: trimmed,
      sentAt: new Date().toISOString(),
    };

    io.to(room.code).emit(SOCKET_EVENTS.CHAT_MESSAGE, chatPayload);

    if (typeof ack === 'function') {
      ack({ ok: true, message: chatPayload });
    }
  });

  socket.on(SOCKET_EVENTS.HOST_ANNOUNCEMENT, (payload, ack) => {
    const check = validateObjectPayload(payload);
    if (!check.ok) {
      return emitGameError(socket, SOCKET_EVENTS.HOST_ANNOUNCEMENT, check.error, ack);
    }

    const room = roomManager.getRoomBySocket(socket.id);
    if (!room) {
      return emitGameError(
        socket,
        SOCKET_EVENTS.HOST_ANNOUNCEMENT,
        { code: 'NOT_IN_ROOM', message: 'You must join a room to send announcements.' },
        ack
      );
    }

    if (room.hostId !== socket.id) {
      return emitGameError(
        socket,
        SOCKET_EVENTS.HOST_ANNOUNCEMENT,
        { code: 'NOT_HOST', message: 'Only the room host can send announcements.' },
        ack
      );
    }

    const player = room.getPlayer(socket.id);
    if (!player) {
      return emitGameError(
        socket,
        SOCKET_EVENTS.HOST_ANNOUNCEMENT,
        { code: 'PLAYER_NOT_FOUND', message: 'Player not found in this room.' },
        ack
      );
    }

    const trimmed = typeof check.value.text === 'string' ? check.value.text.trim() : '';
    if (!trimmed) {
      return emitGameError(
        socket,
        SOCKET_EVENTS.HOST_ANNOUNCEMENT,
        { code: 'EMPTY_ANNOUNCEMENT', message: 'Announcement cannot be empty.' },
        ack
      );
    }

    if (trimmed.length > MAX_ANNOUNCEMENT_LENGTH) {
      return emitGameError(
        socket,
        SOCKET_EVENTS.HOST_ANNOUNCEMENT,
        {
          code: 'ANNOUNCEMENT_TOO_LONG',
          message: `Announcements must be ${MAX_ANNOUNCEMENT_LENGTH} characters or fewer.`,
        },
        ack
      );
    }

    const now = Date.now();
    const prev = lastAnnouncementAt.get(socket.id) ?? 0;
    if (now - prev < ANNOUNCEMENT_COOLDOWN_MS) {
      const waitSeconds = Math.ceil((ANNOUNCEMENT_COOLDOWN_MS - (now - prev)) / 1000);
      return emitGameError(
        socket,
        SOCKET_EVENTS.HOST_ANNOUNCEMENT,
        {
          code: 'RATE_LIMITED',
          message: `Please wait ${waitSeconds}s before sending another announcement.`,
        },
        ack
      );
    }

    if (room.game?.containsSecretWord(trimmed)) {
      return emitGameError(
        socket,
        SOCKET_EVENTS.HOST_ANNOUNCEMENT,
        {
          code: 'SPOILER_BLOCKED',
          message: 'Announcement blocked — please do not reveal the secret word!',
        },
        ack
      );
    }

    lastAnnouncementAt.set(socket.id, now);

    const announcementPayload = {
      id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
      playerId: player.id,
      username: player.username,
      text: trimmed,
      sentAt: new Date(now).toISOString(),
    };

    io.to(room.code).emit(SOCKET_EVENTS.HOST_ANNOUNCEMENT, announcementPayload);

    logger.info('Host announcement sent', {
      roomCode: room.code,
      host: player.username,
    });

    if (typeof ack === 'function') {
      ack({ ok: true, announcement: announcementPayload });
    }
  });

  socket.on(SOCKET_EVENTS.DISCONNECT, () => {
    lastAnnouncementAt.delete(socket.id);
  });

  socket.on(SOCKET_EVENTS.DRAW_STROKE, (_payload, ack) => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room || !room.game || !room.game.canDraw(socket.id)) {
      return emitGameError(
        socket,
        SOCKET_EVENTS.DRAW_STROKE,
        { code: 'NOT_DRAWER', message: 'Only the current drawer can draw.' },
        ack
      );
    }

    if (typeof ack === 'function') {
      ack({ ok: true });
    }
  });

  const requireDrawerRoom = (action, ack) => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room || !room.game || !room.game.canDraw(socket.id)) {
      emitGameError(
        socket,
        action,
        { code: 'NOT_DRAWER', message: 'Only the current drawer can perform canvas actions.' },
        ack
      );
      return null;
    }
    return room;
  };

  socket.on(SOCKET_EVENTS.DRAW_START, (payload, ack) => {
    const check = validateObjectPayload(payload);
    if (!check.ok) {
      return emitGameError(socket, SOCKET_EVENTS.DRAW_START, check.error, ack);
    }

    const room = requireDrawerRoom(SOCKET_EVENTS.DRAW_START, ack);
    if (!room) return;

    const result = room.canvas.startStroke(socket.id, check.value);
    if (!result.ok) {
      return emitGameError(socket, SOCKET_EVENTS.DRAW_START, result.error, ack);
    }

    // Broadcast to other room members only so the drawer never renders duplicates.
    socket.to(room.code).emit(SOCKET_EVENTS.DRAW_START, result.stroke);

    if (typeof ack === 'function') {
      ack({ ok: true, stroke: result.stroke });
    }
  });

  socket.on(SOCKET_EVENTS.DRAW_MOVE, (payload, ack) => {
    const check = validateObjectPayload(payload);
    if (!check.ok) {
      return emitGameError(socket, SOCKET_EVENTS.DRAW_MOVE, check.error, ack);
    }

    const room = requireDrawerRoom(SOCKET_EVENTS.DRAW_MOVE, ack);
    if (!room) return;

    const result = room.canvas.appendPoints(socket.id, check.value);
    if (!result.ok) {
      return emitGameError(socket, SOCKET_EVENTS.DRAW_MOVE, result.error, ack);
    }

    socket.to(room.code).emit(SOCKET_EVENTS.DRAW_MOVE, {
      strokeId: result.strokeId,
      playerId: socket.id,
      points: result.points,
    });

    if (typeof ack === 'function') {
      ack({ ok: true, strokeId: result.strokeId, count: result.points.length });
    }
  });

  socket.on(SOCKET_EVENTS.DRAW_END, (payload, ack) => {
    const check = validateObjectPayload(payload);
    if (!check.ok) {
      return emitGameError(socket, SOCKET_EVENTS.DRAW_END, check.error, ack);
    }

    const room = requireDrawerRoom(SOCKET_EVENTS.DRAW_END, ack);
    if (!room) return;

    const result = room.canvas.endStroke(socket.id, check.value);
    if (!result.ok) {
      return emitGameError(socket, SOCKET_EVENTS.DRAW_END, result.error, ack);
    }

    socket.to(room.code).emit(SOCKET_EVENTS.DRAW_END, {
      strokeId: result.strokeId,
      playerId: socket.id,
      points: result.points,
      stroke: result.stroke,
    });

    if (typeof ack === 'function') {
      ack({ ok: true, stroke: result.stroke });
    }
  });

  socket.on(SOCKET_EVENTS.DRAW_DATA, (payload, ack) => {
    const check = validateObjectPayload(payload);
    if (!check.ok) {
      return emitGameError(socket, SOCKET_EVENTS.DRAW_DATA, check.error, ack);
    }

    const room = requireDrawerRoom(SOCKET_EVENTS.DRAW_DATA, ack);
    if (!room) return;

    const result = room.canvas.addCompleteStroke(socket.id, check.value);
    if (!result.ok) {
      return emitGameError(socket, SOCKET_EVENTS.DRAW_DATA, result.error, ack);
    }

    socket.to(room.code).emit(SOCKET_EVENTS.DRAW_DATA, result.stroke);

    if (typeof ack === 'function') {
      ack({ ok: true, stroke: result.stroke });
    }
  });

  socket.on(SOCKET_EVENTS.DRAW_UNDO, (_payload, ack) => {
    const room = requireDrawerRoom(SOCKET_EVENTS.DRAW_UNDO, ack);
    if (!room) return;

    const result = room.canvas.undoLastStroke();
    io.to(room.code).emit(SOCKET_EVENTS.DRAW_UNDO, {
      removedStrokeId: result.removedStrokeId,
      strokes: result.strokes,
    });

    if (typeof ack === 'function') {
      ack({ ok: true, removedStrokeId: result.removedStrokeId, strokes: result.strokes });
    }
  });

  socket.on(SOCKET_EVENTS.CANVAS_CLEAR, (_payload, ack) => {
    const room = requireDrawerRoom(SOCKET_EVENTS.CANVAS_CLEAR, ack);
    if (!room) return;

    room.canvas.clear();
    io.to(room.code).emit(SOCKET_EVENTS.CANVAS_CLEAR, {
      clearedBy: socket.id,
    });

    if (typeof ack === 'function') {
      ack({ ok: true });
    }
  });

  socket.on(SOCKET_EVENTS.CANVAS_HISTORY, (_payload, ack) => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room) {
      return emitGameError(
        socket,
        SOCKET_EVENTS.CANVAS_HISTORY,
        { code: 'NOT_IN_ROOM', message: 'You are not in a room.' },
        ack
      );
    }

    const strokes = room.canvas.getHistory();
    socket.emit(SOCKET_EVENTS.CANVAS_HISTORY, { strokes });

    if (typeof ack === 'function') {
      ack({ ok: true, strokes });
    }
  });

  socket.on(SOCKET_EVENTS.PLAY_AGAIN, (_payload, ack) => {
    const result = roomManager.playAgain({ socketId: socket.id });
    if (!result.ok) {
      return emitGameError(socket, SOCKET_EVENTS.PLAY_AGAIN, result.error, ack);
    }

    const snapshot = result.room.toJSON();
    io.to(result.room.code).emit(SOCKET_EVENTS.PLAY_AGAIN, {
      room: snapshot,
    });

    if (result.room.isPublic) {
      io.emit(SOCKET_EVENTS.PUBLIC_ROOMS_UPDATED, {
        rooms: roomManager.getPublicRooms(),
      });
    }

    if (typeof ack === 'function') {
      ack({ ok: true, room: snapshot });
    }
  });
};
