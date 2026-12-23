import { useEffect, useMemo, useState } from 'react';
import { BrandLogo } from '../components/BrandLogo.jsx';
import { PlayerCard } from '../components/PlayerCard.jsx';
import { GAME_SETTINGS_LIMITS } from '../utils/constants.js';
import { buildInviteLink } from '../utils/validation.js';

export function LobbyPage({
  room,
  selfId,
  currentPlayer,
  isHost,
  connected,
  error,
  notice,
  onUpdateSettings,
  onToggleReady,
  onStartGame,
  onLeaveRoom,
}) {
  const [copiedState, setCopiedState] = useState('idle');

  const inviteLink = useMemo(() => buildInviteLink(room.code), [room.code]);

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopiedState('copied');
    } catch {
      // Fallback for non-HTTPS or restricted clipboard environments.
      const input = document.createElement('input');
      input.value = inviteLink;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopiedState('copied');
    }

    setTimeout(() => setCopiedState('idle'), 2000);
  };

  const hostPlayer = room.players.find((p) => p.id === room.hostId);
  const readyNeeded = Math.max(0, room.minReadyToStart - room.readyCount);
  const isStarted = room.status === 'started';
  const settings = room.settings ?? {
    rounds: GAME_SETTINGS_LIMITS.ROUNDS_DEFAULT,
    drawTime: GAME_SETTINGS_LIMITS.DRAW_TIME_DEFAULT,
    wordChoices: GAME_SETTINGS_LIMITS.WORD_CHOICES_DEFAULT,
  };

  const [draftSettings, setDraftSettings] = useState(settings);

  useEffect(() => {
    setDraftSettings(settings);
  }, [settings.rounds, settings.drawTime, settings.wordChoices]);

  const handleSettingChange = (key, rawValue, min, max) => {
    setDraftSettings((prev) => ({ ...prev, [key]: rawValue }));
    const value = Number(rawValue);
    if (Number.isInteger(value) && value >= min && value <= max) {
      onUpdateSettings?.({ [key]: value });
    }
  };

  const handleSettingBlur = (key, min, max) => {
    const value = Number(draftSettings[key]);
    if (!Number.isInteger(value) || value < min || value > max) {
      setDraftSettings((prev) => ({ ...prev, [key]: settings[key] }));
    }
  };

  return (
    <main className="lobby-layout">
      <header className="lobby-topbar">
        <BrandLogo compact />

        <div className="lobby-topbar-right">
          <span
            className={`conn-pill ${connected ? 'conn-pill--online' : 'conn-pill--offline'}`}
          >
            <span className="conn-dot" aria-hidden="true" />
            {connected ? 'Live' : 'Reconnecting...'}
          </span>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={onLeaveRoom}
          >
            Leave Room
          </button>
        </div>
      </header>

      <section className="game-card lobby-card">
        <div className="lobby-header">
          <div className="room-code-box">
            <span className="room-code-label">Room Code</span>
            <div className="room-code-value" data-testid="room-code-value">
              {room.code}
            </div>
          </div>

          <div className="invite-box">
            <label htmlFor="invite-link-input" className="room-code-label">
              Shareable Invite Link
            </label>
            <div className="invite-row">
              <input
                id="invite-link-input"
                type="text"
                className="text-input invite-input"
                value={inviteLink}
                readOnly
                onFocus={(e) => e.target.select()}
              />
              <button
                type="button"
                className="btn btn--amber"
                onClick={handleCopyInvite}
              >
                {copiedState === 'copied' ? 'Copied!' : 'Copy Link'}
              </button>
            </div>
          </div>
        </div>

        <div className="lobby-stats">
          <span
            className={`stat-chip ${
              room.visibility === 'private' ? 'stat-chip--purple' : 'stat-chip--blue'
            }`}
            data-testid="room-visibility-badge"
          >
            {room.visibility === 'private' ? '🔒 Private Room' : '🌐 Public Room'}
          </span>
          <span className="stat-chip stat-chip--blue" data-testid="player-count">
            👥 {room.playerCount} / {room.maxPlayers} Players
          </span>
          <span className="stat-chip stat-chip--green" data-testid="ready-count">
            ✓ {room.readyCount} Ready
          </span>
          <span
            className={`stat-chip ${isStarted ? 'stat-chip--purple' : 'stat-chip--neutral'}`}
          >
            {isStarted ? '🚀 Game Started' : '⏳ Waiting in Lobby'}
          </span>
        </div>

        {notice && (
          <div className="alert alert--info" role="status">
            {notice}
          </div>
        )}

        {error && (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        )}

        {isStarted ? (
          <div className="started-banner" data-testid="game-started-banner">
            <h1 className="started-title">🎨 Game Starting Soon!</h1>
            <p className="started-subtitle">
              Room <strong>{room.code}</strong> is locked with{' '}
              <strong>{room.playerCount} players</strong>. Preparing the game
              board...
            </p>
          </div>
        ) : null}

        <section aria-label="Game settings" className="settings-section">
          <div className="players-section-header">
            <h2 className="section-title">Game Settings</h2>
            {!isHost && (
              <span className="waiting-hint">Only the host can change settings.</span>
            )}
          </div>
          <div className="settings-grid">
            <label className="setting-field" htmlFor="setting-rounds">
              <span>Rounds ({GAME_SETTINGS_LIMITS.ROUNDS_MIN}–{GAME_SETTINGS_LIMITS.ROUNDS_MAX})</span>
              <input
                id="setting-rounds"
                type="number"
                className="text-input setting-input"
                min={GAME_SETTINGS_LIMITS.ROUNDS_MIN}
                max={GAME_SETTINGS_LIMITS.ROUNDS_MAX}
                value={draftSettings.rounds}
                disabled={!isHost || isStarted}
                onChange={(e) =>
                  handleSettingChange(
                    'rounds',
                    e.target.value,
                    GAME_SETTINGS_LIMITS.ROUNDS_MIN,
                    GAME_SETTINGS_LIMITS.ROUNDS_MAX
                  )
                }
                onBlur={() =>
                  handleSettingBlur(
                    'rounds',
                    GAME_SETTINGS_LIMITS.ROUNDS_MIN,
                    GAME_SETTINGS_LIMITS.ROUNDS_MAX
                  )
                }
                data-testid="setting-rounds"
              />
            </label>

            <label className="setting-field" htmlFor="setting-draw-time">
              <span>Draw Time ({GAME_SETTINGS_LIMITS.DRAW_TIME_MIN}–{GAME_SETTINGS_LIMITS.DRAW_TIME_MAX}s)</span>
              <input
                id="setting-draw-time"
                type="number"
                className="text-input setting-input"
                min={GAME_SETTINGS_LIMITS.DRAW_TIME_MIN}
                max={GAME_SETTINGS_LIMITS.DRAW_TIME_MAX}
                value={draftSettings.drawTime}
                disabled={!isHost || isStarted}
                onChange={(e) =>
                  handleSettingChange(
                    'drawTime',
                    e.target.value,
                    GAME_SETTINGS_LIMITS.DRAW_TIME_MIN,
                    GAME_SETTINGS_LIMITS.DRAW_TIME_MAX
                  )
                }
                onBlur={() =>
                  handleSettingBlur(
                    'drawTime',
                    GAME_SETTINGS_LIMITS.DRAW_TIME_MIN,
                    GAME_SETTINGS_LIMITS.DRAW_TIME_MAX
                  )
                }
                data-testid="setting-draw-time"
              />
            </label>

            <label className="setting-field" htmlFor="setting-word-choices">
              <span>Word Choices ({GAME_SETTINGS_LIMITS.WORD_CHOICES_MIN}–{GAME_SETTINGS_LIMITS.WORD_CHOICES_MAX})</span>
              <input
                id="setting-word-choices"
                type="number"
                className="text-input setting-input"
                min={GAME_SETTINGS_LIMITS.WORD_CHOICES_MIN}
                max={GAME_SETTINGS_LIMITS.WORD_CHOICES_MAX}
                value={draftSettings.wordChoices}
                disabled={!isHost || isStarted}
                onChange={(e) =>
                  handleSettingChange(
                    'wordChoices',
                    e.target.value,
                    GAME_SETTINGS_LIMITS.WORD_CHOICES_MIN,
                    GAME_SETTINGS_LIMITS.WORD_CHOICES_MAX
                  )
                }
                onBlur={() =>
                  handleSettingBlur(
                    'wordChoices',
                    GAME_SETTINGS_LIMITS.WORD_CHOICES_MIN,
                    GAME_SETTINGS_LIMITS.WORD_CHOICES_MAX
                  )
                }
                data-testid="setting-word-choices"
              />
            </label>
          </div>
        </section>

        <section aria-label="Connected players" className="players-section">
          <div className="players-section-header">
            <h2 className="section-title">Players in Lobby</h2>
            {!isStarted && room.playerCount < 2 && (
              <span className="waiting-hint">
                Share the code or invite link so friends can join!
              </span>
            )}
          </div>

          <div className="players-grid">
            {room.players.map((player) => (
              <PlayerCard
                key={player.id}
                player={player}
                isSelf={player.id === selfId}
              />
            ))}
          </div>
        </section>

        {!isStarted ? (
          <footer className="lobby-actions">
            <div className="lobby-action-left">
              <button
                type="button"
                className={`btn btn--lg ${
                  currentPlayer?.isReady ? 'btn--slate' : 'btn--green'
                }`}
                onClick={() => onToggleReady(!currentPlayer?.isReady)}
                disabled={!connected}
                data-testid="toggle-ready-btn"
              >
                {currentPlayer?.isReady ? 'Unready' : 'Ready Up!'}
              </button>
            </div>

            <div className="lobby-action-right">
              {isHost ? (
                <div className="host-start-group">
                  <button
                    type="button"
                    className="btn btn--lg btn--orange"
                    onClick={() => onStartGame(settings)}
                    disabled={!connected || !room.canStart}
                    data-testid="start-game-btn"
                  >
                    Start Game
                  </button>
                  <span className="start-helper">
                    {room.canStart
                      ? 'Everyone is set — ready to start!'
                      : `Need ${readyNeeded} more ready player${readyNeeded === 1 ? '' : 's'} to start.`}
                  </span>
                </div>
              ) : (
                <div className="non-host-waiting" data-testid="waiting-for-host">
                  Waiting for <strong>{hostPlayer?.username ?? 'the host'}</strong>{' '}
                  to start the game...
                </div>
              )}
            </div>
          </footer>
        ) : (
          <footer className="lobby-actions lobby-actions--centered">
            <button
              type="button"
              className="btn btn--blue btn--lg"
              onClick={onLeaveRoom}
            >
              Back to Home
            </button>
          </footer>
        )}
      </section>
    </main>
  );
}
