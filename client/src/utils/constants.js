export const SERVER_URL =
  import.meta.env.VITE_SERVER_URL ||
  (import.meta.env.DEV ? 'http://localhost:3001' : window.location.origin);

export const ROOM_VISIBILITY = {
  PUBLIC: 'public',
  PRIVATE: 'private',
};

export const ROOM_CONFIG = {
  MIN_PLAYERS: 2,
  MAX_PLAYERS: 20,
  DEFAULT_MAX_PLAYERS: 8,
  MIN_READY_TO_START: 2,
  ROOM_CODE_LENGTH: 6,
  MIN_USERNAME_LENGTH: 3,
  MAX_USERNAME_LENGTH: 16,
};

export const GAME_SETTINGS_LIMITS = {
  ROUNDS_MIN: 2,
  ROUNDS_MAX: 10,
  ROUNDS_DEFAULT: 3,
  DRAW_TIME_MIN: 15,
  DRAW_TIME_MAX: 240,
  DRAW_TIME_DEFAULT: 60,
  WORD_CHOICES_MIN: 1,
  WORD_CHOICES_MAX: 5,
  WORD_CHOICES_DEFAULT: 3,
};

/**
 * Centralized Socket.IO event names matching server/src/utils/events.js.
 */
export const SOCKET_EVENTS = {
  PING: 'system:ping',
  PONG: 'system:pong',

  // Room & lobby events
  CREATE_ROOM: 'create_room',
  JOIN_ROOM: 'join_room',
  LEAVE_ROOM: 'leave_room',
  GET_PUBLIC_ROOMS: 'get_public_rooms',
  PUBLIC_ROOMS_UPDATED: 'public_rooms_updated',
  UPDATE_SETTINGS: 'update_settings',
  PLAYER_JOINED: 'player_joined',
  PLAYER_LEFT: 'player_left',
  PLAYER_READY: 'player_ready',
  START_GAME: 'start_game',
  PLAY_AGAIN: 'play_again',
  ROOM_ERROR: 'room_error',

  // Game engine events
  GAME_STARTED: 'game_started',
  ROUND_STARTED: 'round_started',
  WORD_OPTIONS: 'word_options',
  WORD_SELECTED: 'word_selected',
  WORD_ASSIGNED: 'word_assigned',
  TIMER_TICK: 'timer_tick',
  GUESS: 'guess',
  GUESS_RESULT: 'guess_result',
  CHAT_MESSAGE: 'chat_message',
  HOST_ANNOUNCEMENT: 'host_announcement',
  SCORE_UPDATED: 'score_updated',
  ROUND_ENDED: 'round_ended',
  GAME_OVER: 'game_over',
  // Real-time canvas drawing events
  DRAW_STROKE: 'draw_stroke',
  DRAW_START: 'draw_start',
  DRAW_MOVE: 'draw_move',
  DRAW_END: 'draw_end',
  DRAW_DATA: 'draw_data',
  DRAW_UNDO: 'draw_undo',
  CANVAS_CLEAR: 'canvas_clear',
  CANVAS_HISTORY: 'canvas_history',
};
