import { SOCKET_EVENTS } from '../../utils/events.js';
import { logger } from '../../utils/logger.js';
import { validateObjectPayload } from '../../utils/validation.js';
import { createGameCallbacks } from './game.handler.js';

const emitRoomError = (socket, action, error, ack) => {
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

export const broadcastPublicRooms = (io, roomManager) => {
  io.emit(SOCKET_EVENTS.PUBLIC_ROOMS_UPDATED, {
    rooms: roomManager.getPublicRooms(),
  });
};

const handleLeaveCurrentRoom = (io, socket, roomManager, reason = 'left') => {
  const result = roomManager.leaveRoom(socket.id);
  if (!result) return null;

  const { roomCode, room, removedPlayer, newHost, roomDeleted } = result;
  socket.leave(roomCode);

  if (roomDeleted) {
    logger.info('Empty room removed', { roomCode });
  } else {
    io.to(roomCode).emit(SOCKET_EVENTS.PLAYER_LEFT, {
      room: room.toJSON(),
      playerId: removedPlayer.id,
      username: removedPlayer.username,
      newHostId: newHost?.id ?? null,
      reason,
    });
    if (room.game) {
      room.game.handlePlayerDisconnect(removedPlayer.id);
    }
    logger.info('Player left room', {
      roomCode,
      username: removedPlayer.username,
      reason,
      newHostId: newHost?.id ?? null,
      remaining: room.playerCount,
    });
  }

  if (room.isPublic) {
    broadcastPublicRooms(io, roomManager);
  }

  return result;
};

export const registerRoomHandlers = (io, socket, roomManager) => {
  socket.on(SOCKET_EVENTS.GET_PUBLIC_ROOMS, (_payload, ack) => {
    const rooms = roomManager.getPublicRooms();
    socket.emit(SOCKET_EVENTS.PUBLIC_ROOMS_UPDATED, { rooms });
    if (typeof ack === 'function') {
      ack({ ok: true, rooms });
    }
  });

  socket.on(SOCKET_EVENTS.CREATE_ROOM, (payload, ack) => {
    try {
      const check = validateObjectPayload(payload);
      if (!check.ok) {
        return emitRoomError(socket, SOCKET_EVENTS.CREATE_ROOM, check.error, ack);
      }
      const data = check.value;

      // Cleanly leave any previous room before creating a new one.
      handleLeaveCurrentRoom(io, socket, roomManager, 'switched_room');

      const result = roomManager.createRoom({
        socketId: socket.id,
        username: data.username,
        maxPlayers: data.maxPlayers,
        visibility: data.visibility,
      });

      if (!result.ok) {
        return emitRoomError(socket, SOCKET_EVENTS.CREATE_ROOM, result.error, ack);
      }

      const { room, player } = result;
      socket.join(room.code);

      const snapshot = room.toJSON();
      io.to(room.code).emit(SOCKET_EVENTS.PLAYER_JOINED, {
        room: snapshot,
        player: player.toJSON(),
      });

      if (room.isPublic) {
        broadcastPublicRooms(io, roomManager);
      }

      logger.info('Room created', {
        roomCode: room.code,
        host: player.username,
        maxPlayers: room.maxPlayers,
        visibility: room.visibility,
      });

      if (typeof ack === 'function') {
        ack({ ok: true, room: snapshot, selfId: socket.id });
      }
    } catch (err) {
      logger.error('Failed to create room', { error: err.message });
      emitRoomError(
        socket,
        SOCKET_EVENTS.CREATE_ROOM,
        { code: 'SERVER_ERROR', message: 'Unable to create room. Please try again.' },
        ack
      );
    }
  });

  socket.on(SOCKET_EVENTS.JOIN_ROOM, (payload, ack) => {
    try {
      const check = validateObjectPayload(payload);
      if (!check.ok) {
        return emitRoomError(socket, SOCKET_EVENTS.JOIN_ROOM, check.error, ack);
      }
      const data = check.value;

      const normalizedCode =
        typeof data.roomCode === 'string'
          ? data.roomCode.trim().toUpperCase()
          : '';

      // Avoid kicking the user out of their current room if validation fails on the target room.
      const existingRoom = roomManager.getRoomBySocket(socket.id);
      if (existingRoom && existingRoom.code === normalizedCode) {
        return emitRoomError(
          socket,
          SOCKET_EVENTS.JOIN_ROOM,
          { code: 'ALREADY_IN_ROOM', message: 'You are already in this room.' },
          ack
        );
      }

      const result = roomManager.joinRoom({
        socketId: socket.id,
        roomCode: normalizedCode,
        username: data.username,
        fromPublicList: Boolean(data.fromPublicList),
      });

      if (!result.ok) {
        return emitRoomError(socket, SOCKET_EVENTS.JOIN_ROOM, result.error, ack);
      }

      // Remove from previous room only after successfully validating/joining the new one.
      if (existingRoom) {
        const previousRemoval = roomManager.removePlayerFromRoom(
          existingRoom.code,
          socket.id
        );
        socket.leave(existingRoom.code);
        if (previousRemoval?.roomDeleted) {
          logger.info('Empty room removed', { roomCode: existingRoom.code });
        } else if (previousRemoval?.removedPlayer) {
          io.to(existingRoom.code).emit(SOCKET_EVENTS.PLAYER_LEFT, {
            room: previousRemoval.room.toJSON(),
            playerId: previousRemoval.removedPlayer.id,
            username: previousRemoval.removedPlayer.username,
            newHostId: previousRemoval.newHost?.id ?? null,
            reason: 'switched_room',
          });
          if (previousRemoval.room.game) {
            previousRemoval.room.game.handlePlayerDisconnect(
              previousRemoval.removedPlayer.id
            );
          }
        }
      }

      const { room, player } = result;
      socket.join(room.code);

      const snapshot = room.toJSON();
      io.to(room.code).emit(SOCKET_EVENTS.PLAYER_JOINED, {
        room: snapshot,
        player: player.toJSON(),
      });

      if (room.isPublic || existingRoom?.isPublic) {
        broadcastPublicRooms(io, roomManager);
      }

      logger.info('Player joined room', {
        roomCode: room.code,
        username: player.username,
        playerCount: room.playerCount,
        maxPlayers: room.maxPlayers,
      });

      if (typeof ack === 'function') {
        ack({ ok: true, room: snapshot, selfId: socket.id });
      }
    } catch (err) {
      logger.error('Failed to join room', { error: err.message });
      emitRoomError(
        socket,
        SOCKET_EVENTS.JOIN_ROOM,
        { code: 'SERVER_ERROR', message: 'Unable to join room. Please try again.' },
        ack
      );
    }
  });

  socket.on(SOCKET_EVENTS.PLAYER_READY, (payload, ack) => {
    const check = validateObjectPayload(payload);
    if (!check.ok) {
      return emitRoomError(socket, SOCKET_EVENTS.PLAYER_READY, check.error, ack);
    }

    const result = roomManager.setPlayerReady({
      socketId: socket.id,
      isReady: check.value.isReady,
    });

    if (!result.ok) {
      return emitRoomError(socket, SOCKET_EVENTS.PLAYER_READY, result.error, ack);
    }

    const { room, player } = result;
    const snapshot = room.toJSON();

    io.to(room.code).emit(SOCKET_EVENTS.PLAYER_READY, {
      room: snapshot,
      playerId: player.id,
      isReady: player.isReady,
    });

    logger.info('Player ready status updated', {
      roomCode: room.code,
      username: player.username,
      isReady: player.isReady,
    });

    if (typeof ack === 'function') {
      ack({ ok: true, room: snapshot });
    }
  });

  socket.on(SOCKET_EVENTS.START_GAME, (payload, ack) => {
    const check = validateObjectPayload(payload);
    if (!check.ok) {
      return emitRoomError(socket, SOCKET_EVENTS.START_GAME, check.error, ack);
    }

    const existingRoom = roomManager.getRoomBySocket(socket.id);
    const result = roomManager.startGame({
      socketId: socket.id,
      settings: check.value.settings,
      gameCallbacks: existingRoom ? createGameCallbacks(io, existingRoom) : {},
    });

    if (!result.ok) {
      return emitRoomError(socket, SOCKET_EVENTS.START_GAME, result.error, ack);
    }

    const { room, game } = result;
    const preStartSnapshot = room.toJSON();

    // Emit existing start_game event first for backward compatibility.
    io.to(room.code).emit(SOCKET_EVENTS.START_GAME, {
      room: preStartSnapshot,
      startedBy: socket.id,
    });

    io.to(room.code).emit(SOCKET_EVENTS.GAME_STARTED, {
      room: preStartSnapshot,
      game: game.toPublicJSON(),
    });

    if (room.isPublic) {
      broadcastPublicRooms(io, roomManager);
    }

    logger.info('Game started', {
      roomCode: room.code,
      hostId: socket.id,
      playerCount: room.playerCount,
      settings: room.settings,
    });

    // Launch round 1 and drawer word options right after notifying clients.
    game.start();

    if (typeof ack === 'function') {
      ack({ ok: true, room: room.toJSON(), game: game.toPublicJSON() });
    }
  });

  socket.on(SOCKET_EVENTS.LEAVE_ROOM, (_payload, ack) => {
    handleLeaveCurrentRoom(io, socket, roomManager, 'left');
    if (typeof ack === 'function') {
      ack({ ok: true });
    }
  });

  socket.on(SOCKET_EVENTS.DISCONNECT, () => {
    handleLeaveCurrentRoom(io, socket, roomManager, 'disconnect');
  });
};
