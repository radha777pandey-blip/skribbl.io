/**
 * Centralized Socket.IO event names shared as a single source of truth
 * on the server.
 */
export const SOCKET_EVENTS = {
  CONNECTION: 'connection',
  DISCONNECT: 'disconnect',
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
