import { CanvasState } from './CanvasState.js';
import { GAME_SETTINGS_LIMITS, validateGameSettings } from './Game.js';

export const ROOM_STATUS = {
  LOBBY: 'lobby',
  STARTED: 'started',
};

export const ROOM_VISIBILITY = {
  PUBLIC: 'public',
  PRIVATE: 'private',
};

export const MIN_READY_PLAYERS_TO_START = 2;

export class Room {
  constructor({
    code,
    hostId,
    maxPlayers = 8,
    visibility = ROOM_VISIBILITY.PUBLIC,
  }) {
    this.code = code;
    this.hostId = hostId;
    this.maxPlayers = maxPlayers;
    this.visibility =
      visibility === ROOM_VISIBILITY.PRIVATE
        ? ROOM_VISIBILITY.PRIVATE
        : ROOM_VISIBILITY.PUBLIC;
    this.status = ROOM_STATUS.LOBBY;
    this.players = new Map();
    this.settings = {
      rounds: GAME_SETTINGS_LIMITS.ROUNDS_DEFAULT,
      drawTime: GAME_SETTINGS_LIMITS.DRAW_TIME_DEFAULT,
      wordChoices: GAME_SETTINGS_LIMITS.WORD_CHOICES_DEFAULT,
    };
    this.game = null;
    this.canvas = new CanvasState();
    this.createdAt = new Date().toISOString();
    this.startedAt = null;
  }

  get playerCount() {
    return this.players.size;
  }

  get readyCount() {
    let count = 0;
    for (const player of this.players.values()) {
      if (player.isReady) count += 1;
    }
    return count;
  }

  get isFull() {
    return this.players.size >= this.maxPlayers;
  }

  get isEmpty() {
    return this.players.size === 0;
  }

  get isPublic() {
    return this.visibility === ROOM_VISIBILITY.PUBLIC;
  }

  get isJoinable() {
    return this.status === ROOM_STATUS.LOBBY && !this.isFull;
  }

  toPublicSummary() {
    const host = this.hostId ? this.players.get(this.hostId) : null;
    return {
      code: this.code,
      hostUsername: host?.username ?? null,
      playerCount: this.playerCount,
      maxPlayers: this.maxPlayers,
      status: this.status,
      isFull: this.isFull,
      isJoinable: this.isJoinable,
      visibility: ROOM_VISIBILITY.PUBLIC,
      createdAt: this.createdAt,
    };
  }

  hasPlayer(playerId) {
    return this.players.has(playerId);
  }

  getPlayer(playerId) {
    return this.players.get(playerId) ?? null;
  }

  hasUsername(username) {
    const normalized = username.toLowerCase();
    for (const player of this.players.values()) {
      if (player.username.toLowerCase() === normalized) {
        return true;
      }
    }
    return false;
  }

  addPlayer(player) {
    if (this.players.size === 0) {
      this.hostId = player.id;
      player.setHost(true);
    }
    this.players.set(player.id, player);
    return player;
  }

  removePlayer(playerId) {
    const removedPlayer = this.players.get(playerId) ?? null;
    if (!removedPlayer) {
      return { removedPlayer: null, newHost: null };
    }

    this.players.delete(playerId);

    let newHost = null;
    if (this.hostId === playerId && this.players.size > 0) {
      // Promote the earliest connected remaining player to host.
      const nextHost = [...this.players.values()].sort(
        (a, b) => a.joinedAt - b.joinedAt
      )[0];
      if (nextHost) {
        nextHost.setHost(true);
        this.hostId = nextHost.id;
        newHost = nextHost;
      }
    }

    return { removedPlayer, newHost };
  }

  setPlayerReady(playerId, isReady) {
    const player = this.players.get(playerId);
    if (!player) return null;

    const nextValue = typeof isReady === 'boolean' ? isReady : !player.isReady;
    player.setReady(nextValue);
    return player;
  }

  canStart() {
    if (this.status !== ROOM_STATUS.LOBBY) {
      return { ok: false, reason: 'The game has already started.' };
    }
    if (this.readyCount < MIN_READY_PLAYERS_TO_START) {
      return {
        ok: false,
        reason: `At least ${MIN_READY_PLAYERS_TO_START} players must be ready to start.`,
      };
    }
    return { ok: true };
  }

  updateSettings(partialSettings = {}) {
    const result = validateGameSettings(partialSettings, this.settings);
    if (!result.ok) {
      return result;
    }
    this.settings = result.settings;
    return { ok: true, settings: { ...this.settings } };
  }

  attachGame(game) {
    if (this.game) {
      this.game.destroy();
    }
    this.game = game;
  }

  start() {
    this.status = ROOM_STATUS.STARTED;
    this.startedAt = new Date().toISOString();
  }

  resetToLobby() {
    if (this.game) {
      this.game.destroy();
      this.game = null;
    }
    this.canvas.clear();
    this.status = ROOM_STATUS.LOBBY;
    this.startedAt = null;
    for (const player of this.players.values()) {
      player.setReady(false);
      player.resetScore();
    }
  }

  toJSON() {
    const players = [...this.players.values()]
      .sort((a, b) => {
        if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
        return a.joinedAt - b.joinedAt;
      })
      .map((player) => player.toJSON());

    return {
      code: this.code,
      hostId: this.hostId,
      maxPlayers: this.maxPlayers,
      visibility: this.visibility,
      status: this.status,
      settings: { ...this.settings },
      playerCount: this.playerCount,
      readyCount: this.readyCount,
      canStart: this.canStart().ok,
      minReadyToStart: MIN_READY_PLAYERS_TO_START,
      createdAt: this.createdAt,
      startedAt: this.startedAt,
      players,
      game: this.game ? this.game.toPublicJSON() : null,
    };
  }
}
