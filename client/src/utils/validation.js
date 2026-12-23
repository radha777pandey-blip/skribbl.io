import { ROOM_CONFIG } from './constants.js';

const USERNAME_ALLOWED_REGEX = /^[A-Za-z0-9_]+$/;
const USERNAME_HAS_LETTER_REGEX = /[A-Za-z]/;

export function validateUsername(raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';

  if (
    value.length < ROOM_CONFIG.MIN_USERNAME_LENGTH ||
    value.length > ROOM_CONFIG.MAX_USERNAME_LENGTH
  ) {
    return {
      ok: false,
      value,
      error: 'Username must be 3–16 characters.',
    };
  }

  if (!USERNAME_ALLOWED_REGEX.test(value)) {
    return {
      ok: false,
      value,
      error: 'Only letters, numbers and underscores are allowed.',
    };
  }

  if (!USERNAME_HAS_LETTER_REGEX.test(value)) {
    return {
      ok: false,
      value,
      error: 'Username must contain at least one letter.',
    };
  }

  return { ok: true, value, error: null };
}

export function normalizeRoomCodeInput(raw) {
  return typeof raw === 'string'
    ? raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CONFIG.ROOM_CODE_LENGTH)
    : '';
}

export function validateRoomCode(raw) {
  const value = normalizeRoomCodeInput(raw);
  if (value.length !== ROOM_CONFIG.ROOM_CODE_LENGTH) {
    return {
      ok: false,
      value,
      error: `Enter a valid ${ROOM_CONFIG.ROOM_CODE_LENGTH}-character room code.`,
    };
  }
  return { ok: true, value, error: null };
}

export function validateMaxPlayers(raw) {
  const value = Number(raw);
  if (
    !Number.isInteger(value) ||
    value < ROOM_CONFIG.MIN_PLAYERS ||
    value > ROOM_CONFIG.MAX_PLAYERS
  ) {
    return {
      ok: false,
      value,
      error: `Max players must be between ${ROOM_CONFIG.MIN_PLAYERS} and ${ROOM_CONFIG.MAX_PLAYERS}.`,
    };
  }
  return { ok: true, value, error: null };
}

export function buildInviteLink(roomCode) {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('room', roomCode);
  return url.toString();
}

export function getRoomCodeFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('room');
  return code ? normalizeRoomCodeInput(code) : '';
}

export function clearRoomCodeFromUrl() {
  const url = new URL(window.location.href);
  if (url.searchParams.has('room')) {
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  }
}

export function getInitials(username = '') {
  const parts = username.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}
