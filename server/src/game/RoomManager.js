import crypto from 'node:crypto';
import { GAME_PHASE, Game } from './Game.js';
import { Player } from './Player.js';
import { ROOM_STATUS, ROOM_VISIBILITY, Room } from './Room.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 20;
export const DEFAULT_MAX_PLAYERS = 8;
export const ROOM_CODE_LENGTH = 6;
export const MIN_USERNAME_LENGTH = 3;
export const MAX_USERNAME_LENGTH = 16;
const USERNAME_ALLOWED_REGEX = /^[A-Za-z0-9_]+$/;
const USERNAME_HAS_LETTER_REGEX = /[A-Za-z]/;

// Excludes visually ambiguous characters (0, O, 1, I) for easier sharing.
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const AVATAR_COLORS = [
  '#3b82f6',
  '#ef4444',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#f97316',
  '#14b8a6',
  '#6366f1',
];

const fail = (code, message) => ({
  ok: false,
  error: { code, message },
});

export class RoomManager {
  constructor() {
    this.rooms = new Map();
    this.socketRoomMap = new Map();
  }

  get roomCount() {
    return this.rooms.size;
  }

  getRoom(roomCode) {
    if (typeof roomCode !== 'string') return null;
    return this.rooms.get(roomCode.trim().toUpperCase()) ?? null;
  }

  getRoomBySocket(socketId) {
    const code = this.socketRoomMap.get(socketId);
    if (!code) return null;
    return this.rooms.get(code) ?? null;
  }

  validateUsername(raw) {
    const cleaned = typeof raw === 'string' ? raw.trim() : '';

    if (
      cleaned.length < MIN_USERNAME_LENGTH ||
      cleaned.length > MAX_USERNAME_LENGTH
    ) {
      return fail(
        'INVALID_USERNAME',
        'Username must be 3–16 characters.'
      );
    }

    if (!USERNAME_ALLOWED_REGEX.test(cleaned)) {
      return fail(
        'INVALID_USERNAME',
        'Only letters, numbers and underscores are allowed.'
      );
    }

    if (!USERNAME_HAS_LETTER_REGEX.test(cleaned)) {
      return fail(
        'INVALID_USERNAME',
        'Username must contain at least one letter.'
      );
    }

    return { ok: true, value: cleaned };
  }

  normalizeUsername(raw) {
    const result = this.validateUsername(raw);
    return result.ok ? result.value : null;
  }

  normalizeRoomCode(raw) {
    if (typeof raw !== 'string') return null;
    const cleaned = raw.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(cleaned)) {
      return null;
    }
    return cleaned;
  }

  normalizeMaxPlayers(raw) {
    if (raw === undefined || raw === null || raw === '') {
      return DEFAULT_MAX_PLAYERS;
    }
    const num = Number(raw);
    if (!Number.isInteger(num) || num < MIN_PLAYERS || num > MAX_PLAYERS) {
      return null;
    }
    return num;
  }

  pickAvatarColor(room) {
    const usedColors = new Set(
      [...room.players.values()].map((p) => p.avatarColor)
    );
    const available = AVATAR_COLORS.find((color) => !usedColors.has(color));
    if (available) return available;
    return AVATAR_COLORS[room.playerCount % AVATAR_COLORS.length];
  }

  generateRoomCode() {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
        const index = crypto.randomInt(0, ROOM_CODE_ALPHABET.length);
        code += ROOM_CODE_ALPHABET[index];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error('Unable to generate a unique room code.');
  }

  validateVisibility(raw) {
    if (raw === undefined || raw === null || raw === '') {
      return { ok: true, value: ROOM_VISIBILITY.PUBLIC };
    }
    if (raw !== ROOM_VISIBILITY.PUBLIC && raw !== ROOM_VISIBILITY.PRIVATE) {
      return fail(
        'INVALID_VISIBILITY',
        'Room visibility must be either public or private.'
      );
    }
    return { ok: true, value: raw };
  }

  getPublicRooms() {
    const list = [];
    for (const room of this.rooms.values()) {
      if (room.isPublic && room.isJoinable) {
        list.push(room.toPublicSummary());
      }
    }
    return list.sort((a, b) => {
      if (b.playerCount !== a.playerCount) return b.playerCount - a.playerCount;
      return a.createdAt.localeCompare(b.createdAt);
    });
  }

  createRoom({ socketId, username, maxPlayers, visibility }) {
    const usernameCheck = this.validateUsername(username);
    if (!usernameCheck.ok) {
      return usernameCheck;
    }
    const validUsername = usernameCheck.value;

    const validMaxPlayers = this.normalizeMaxPlayers(maxPlayers);
    if (validMaxPlayers === null) {
      return fail(
        'INVALID_MAX_PLAYERS',
        `Max players must be a whole number between ${MIN_PLAYERS} and ${MAX_PLAYERS}.`
      );
    }

    const visibilityCheck = this.validateVisibility(visibility);
    if (!visibilityCheck.ok) {
      return visibilityCheck;
    }

    const code = this.generateRoomCode();
    const room = new Room({
      code,
      hostId: socketId,
      maxPlayers: validMaxPlayers,
      visibility: visibilityCheck.value,
    });
    const player = new Player({
      id: socketId,
      username: validUsername,
      isHost: true,
      avatarColor: this.pickAvatarColor(room),
    });

    room.addPlayer(player);
    this.rooms.set(code, room);
    this.socketRoomMap.set(socketId, code);

    return { ok: true, room, player };
  }

  joinRoom({ socketId, roomCode, username, fromPublicList = false }) {
    const validCode = this.normalizeRoomCode(roomCode);
    if (!validCode) {
      return fail(
        'INVALID_ROOM_CODE',
        `Room code must be ${ROOM_CODE_LENGTH} letters or numbers.`
      );
    }

    const usernameCheck = this.validateUsername(username);
    if (!usernameCheck.ok) {
      return usernameCheck;
    }
    const validUsername = usernameCheck.value;

    const room = this.rooms.get(validCode);
    if (!room) {
      return fail(
        'ROOM_NOT_FOUND',
        `Room "${validCode}" does not exist. Check the code and try again.`
      );
    }

    if (fromPublicList && !room.isPublic) {
      return fail(
        'ROOM_PRIVATE',
        'This room is private. Join using its room code or invite link.'
      );
    }

    if (room.status !== ROOM_STATUS.LOBBY) {
      return fail(
        'GAME_ALREADY_STARTED',
        'This room has already started playing.'
      );
    }

    if (room.isFull) {
      return fail(
        'ROOM_FULL',
        `Room "${validCode}" is full (${room.playerCount}/${room.maxPlayers} players).`
      );
    }

    if (room.hasUsername(validUsername)) {
      return fail(
        'DUPLICATE_USERNAME',
        `The username "${validUsername}" is already taken in room "${validCode}".`
      );
    }

    const player = new Player({
      id: socketId,
      username: validUsername,
      isHost: false,
      avatarColor: this.pickAvatarColor(room),
    });

    room.addPlayer(player);
    this.socketRoomMap.set(socketId, validCode);

    return { ok: true, room, player };
  }

  setPlayerReady({ socketId, isReady }) {
    const room = this.getRoomBySocket(socketId);
    if (!room) {
      return fail('NOT_IN_ROOM', 'You are not currently in a room.');
    }

    if (room.status !== ROOM_STATUS.LOBBY) {
      return fail(
        'GAME_ALREADY_STARTED',
        'Ready status cannot be changed after the game starts.'
      );
    }

    const player = room.setPlayerReady(socketId, isReady);
    if (!player) {
      return fail('PLAYER_NOT_FOUND', 'Player not found in this room.');
    }

    return { ok: true, room, player };
  }

  updateSettings({ socketId, settings }) {
    const room = this.getRoomBySocket(socketId);
    if (!room) {
      return fail('NOT_IN_ROOM', 'You are not currently in a room.');
    }

    if (room.hostId !== socketId) {
      return fail('NOT_HOST', 'Only the room host can update game settings.');
    }

    if (room.status !== ROOM_STATUS.LOBBY) {
      return fail(
        'GAME_ALREADY_STARTED',
        'Game settings cannot be changed after the game starts.'
      );
    }

    const updated = room.updateSettings(settings);
    if (!updated.ok) {
      return updated;
    }

    return { ok: true, room, settings: updated.settings };
  }

  startGame({ socketId, settings, gameCallbacks }) {
    const room = this.getRoomBySocket(socketId);
    if (!room) {
      return fail('NOT_IN_ROOM', 'You are not currently in a room.');
    }

    if (room.hostId !== socketId) {
      return fail('NOT_HOST', 'Only the room host can start the game.');
    }

    const startCheck = room.canStart();
    if (!startCheck.ok) {
      return fail('CANNOT_START', startCheck.reason);
    }

    if (settings && typeof settings === 'object') {
      const updated = room.updateSettings(settings);
      if (!updated.ok) {
        return updated;
      }
    }

    const game = new Game(room, room.settings, gameCallbacks);
    room.attachGame(game);
    room.start();
    return { ok: true, room, game };
  }

  playAgain({ socketId }) {
    const room = this.getRoomBySocket(socketId);
    if (!room) {
      return fail('NOT_IN_ROOM', 'You are not currently in a room.');
    }

    if (room.hostId !== socketId) {
      return fail('NOT_HOST', 'Only the room host can return the room to lobby.');
    }

    if (!room.game || room.game.phase !== GAME_PHASE.GAME_OVER) {
      return fail(
        'INVALID_PHASE',
        'You can only return to the lobby after the game is over.'
      );
    }

    room.resetToLobby();
    return { ok: true, room };
  }

  leaveRoom(socketId) {
    const code = this.socketRoomMap.get(socketId);
    if (!code) {
      return null;
    }

    this.socketRoomMap.delete(socketId);

    const room = this.rooms.get(code);
    if (!room) {
      return null;
    }

    const { removedPlayer, newHost } = room.removePlayer(socketId);
    if (!removedPlayer) {
      return null;
    }

    let roomDeleted = false;
    if (room.isEmpty) {
      room.game?.destroy();
      this.rooms.delete(code);
      roomDeleted = true;
    }

    return {
      roomCode: code,
      room,
      removedPlayer,
      newHost,
      roomDeleted,
    };
  }

  removePlayerFromRoom(roomCode, socketId) {
    const room = this.rooms.get(roomCode);
    if (!room) return null;

    const { removedPlayer, newHost } = room.removePlayer(socketId);
    if (!removedPlayer) return null;

    if (this.socketRoomMap.get(socketId) === roomCode) {
      this.socketRoomMap.delete(socketId);
    }

    let roomDeleted = false;
    if (room.isEmpty) {
      room.game?.destroy();
      this.rooms.delete(roomCode);
      roomDeleted = true;
    }

    return {
      roomCode,
      room,
      removedPlayer,
      newHost,
      roomDeleted,
    };
  }
}
