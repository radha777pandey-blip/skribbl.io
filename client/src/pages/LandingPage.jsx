import { useState } from 'react';
import { BrandLogo } from '../components/BrandLogo.jsx';
import { PublicRoomsList } from '../components/PublicRoomsList.jsx';
import { ROOM_CONFIG, ROOM_VISIBILITY } from '../utils/constants.js';
import {
  normalizeRoomCodeInput,
  validateMaxPlayers,
  validateRoomCode,
  validateUsername,
} from '../utils/validation.js';

export function LandingPage({
  initialRoomCode = '',
  publicRooms = [],
  connected,
  apiHealth,
  error,
  isSubmitting,
  onClearError,
  onSetError,
  onRefreshPublicRooms,
  onCreateRoom,
  onJoinRoom,
}) {
  const [username, setUsername] = useState('');
  const [maxPlayers, setMaxPlayers] = useState(ROOM_CONFIG.DEFAULT_MAX_PLAYERS);
  const [visibility, setVisibility] = useState(ROOM_VISIBILITY.PUBLIC);
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const isInvited = Boolean(initialRoomCode);

  const handleUsernameChange = (e) => {
    setUsername(e.target.value);
    if (error) onClearError();
  };

  const handleRoomCodeChange = (e) => {
    setRoomCode(normalizeRoomCodeInput(e.target.value));
    if (error) onClearError();
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    const userCheck = validateUsername(username);
    if (!userCheck.ok) {
      onSetError(userCheck.error);
      return;
    }

    const maxCheck = validateMaxPlayers(maxPlayers);
    if (!maxCheck.ok) {
      onSetError(maxCheck.error);
      return;
    }

    await onCreateRoom({
      username: userCheck.value,
      maxPlayers: maxCheck.value,
      visibility,
    });
  };

  const handleJoinPublicRoom = async (targetRoomCode) => {
    const userCheck = validateUsername(username);
    if (!userCheck.ok) {
      onSetError(userCheck.error);
      return;
    }

    await onJoinRoom({
      username: userCheck.value,
      roomCode: targetRoomCode,
      fromPublicList: true,
    });
  };

  const handleJoinSubmit = async (e) => {
    e.preventDefault();
    const userCheck = validateUsername(username);
    if (!userCheck.ok) {
      onSetError(userCheck.error);
      return;
    }

    const codeCheck = validateRoomCode(roomCode);
    if (!codeCheck.ok) {
      onSetError(codeCheck.error);
      return;
    }

    await onJoinRoom({
      username: userCheck.value,
      roomCode: codeCheck.value,
    });
  };

  const isDisabled = !connected || isSubmitting;

  return (
    <main className="landing-layout">
      <div className="top-status-bar">
        <span
          className={`conn-pill ${connected ? 'conn-pill--online' : 'conn-pill--offline'}`}
        >
          <span className="conn-dot" aria-hidden="true" />
          {connected ? 'Server Live' : 'Connecting...'}
        </span>
        {apiHealth === 'Unreachable' && (
          <span className="conn-pill conn-pill--offline">API Unreachable</span>
        )}
      </div>

      <BrandLogo />

      {isInvited && (
        <div className="invite-banner" role="status">
          <span aria-hidden="true">🎉</span> You were invited to room{' '}
          <strong className="invite-code">{initialRoomCode}</strong>! Enter a
          username below and click <strong>Join Room</strong>.
        </div>
      )}

      <section className="game-card landing-card" aria-label="Enter game">
        <div className="field-group">
          <label htmlFor="player-username" className="field-label">
            Choose your username
          </label>
          <input
            id="player-username"
            name="username"
            type="text"
            className="text-input text-input--lg"
            placeholder="e.g. DoodleKing"
            value={username}
            onChange={handleUsernameChange}
            maxLength={ROOM_CONFIG.MAX_USERNAME_LENGTH}
            autoComplete="nickname"
            autoFocus
            required
          />
          <span className="field-hint">
            3–16 characters. Letters, numbers and underscores only (at least one letter). Must be unique inside a room.
          </span>
        </div>

        {error && (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        )}

        <div className={`actions-grid ${isInvited ? 'actions-grid--invite' : ''}`}>
          <form
            className="action-panel action-panel--join"
            onSubmit={handleJoinSubmit}
            noValidate
          >
            <h2 className="panel-title">Join a Room</h2>
            <div className="field-group">
              <label htmlFor="room-code" className="field-label">
                Room Code
              </label>
              <input
                id="room-code"
                name="roomCode"
                type="text"
                className="text-input text-input--code"
                placeholder="ABC123"
                value={roomCode}
                onChange={handleRoomCodeChange}
                maxLength={ROOM_CONFIG.ROOM_CODE_LENGTH}
                autoComplete="off"
                spellCheck="false"
              />
            </div>
            <button
              type="submit"
              className="btn btn--blue btn--block"
              disabled={isDisabled}
            >
              {isSubmitting ? 'Joining...' : 'Join Room'}
            </button>
          </form>

          <form
            className="action-panel action-panel--create"
            onSubmit={handleCreateSubmit}
            noValidate
          >
            <h2 className="panel-title">Create a Room</h2>
            <div className="field-group">
              <label htmlFor="max-players" className="field-label">
                Max Players: <strong>{maxPlayers}</strong>
              </label>
              <div className="range-row">
                <input
                  id="max-players"
                  name="maxPlayers"
                  type="range"
                  className="range-input"
                  min={ROOM_CONFIG.MIN_PLAYERS}
                  max={ROOM_CONFIG.MAX_PLAYERS}
                  step="1"
                  value={maxPlayers}
                  onChange={(e) => {
                    setMaxPlayers(Number(e.target.value));
                    if (error) onClearError();
                  }}
                />
                <input
                  type="number"
                  aria-label="Max players value"
                  className="number-input"
                  min={ROOM_CONFIG.MIN_PLAYERS}
                  max={ROOM_CONFIG.MAX_PLAYERS}
                  value={maxPlayers}
                  onChange={(e) => {
                    setMaxPlayers(e.target.value);
                    if (error) onClearError();
                  }}
                />
              </div>
              <span className="field-hint">
                Between {ROOM_CONFIG.MIN_PLAYERS} and {ROOM_CONFIG.MAX_PLAYERS}{' '}
                players.
              </span>
            </div>
            <div className="field-group">
              <span className="field-label" id="room-visibility-label">
                Room Visibility
              </span>
              <div
                className="visibility-toggle"
                role="radiogroup"
                aria-labelledby="room-visibility-label"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={visibility === ROOM_VISIBILITY.PUBLIC}
                  className={`visibility-btn ${
                    visibility === ROOM_VISIBILITY.PUBLIC
                      ? 'visibility-btn--active'
                      : ''
                  }`}
                  onClick={() => setVisibility(ROOM_VISIBILITY.PUBLIC)}
                  data-testid="visibility-public"
                >
                  🌐 Public
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={visibility === ROOM_VISIBILITY.PRIVATE}
                  className={`visibility-btn ${
                    visibility === ROOM_VISIBILITY.PRIVATE
                      ? 'visibility-btn--active'
                      : ''
                  }`}
                  onClick={() => setVisibility(ROOM_VISIBILITY.PRIVATE)}
                  data-testid="visibility-private"
                >
                  🔒 Private
                </button>
              </div>
              <span className="field-hint">
                {visibility === ROOM_VISIBILITY.PUBLIC
                  ? 'Listed in Browse Public Rooms for anyone to join.'
                  : 'Hidden from public list — join via room code or invite link only.'}
              </span>
            </div>
            <button
              type="submit"
              className="btn btn--green btn--block"
              disabled={isDisabled}
            >
              {isSubmitting ? 'Creating...' : 'Create Room'}
            </button>
          </form>
        </div>
      </section>

      <PublicRoomsList
        rooms={publicRooms}
        disabled={isDisabled}
        onJoin={handleJoinPublicRoom}
        onRefresh={onRefreshPublicRooms}
      />
    </main>
  );
}
