import { getInitials } from '../utils/validation.js';

export function PlayerCard({ player, isSelf }) {
  const classes = [
    'player-card',
    player.isReady ? 'player-card--ready' : '',
    isSelf ? 'player-card--self' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <article className={classes} data-testid={`player-card-${player.username}`}>
      <div
        className="player-avatar"
        style={{ backgroundColor: player.avatarColor || '#3b82f6' }}
        aria-hidden="true"
      >
        {getInitials(player.username)}
      </div>

      <div className="player-info">
        <div className="player-name-row">
          <span className="player-name">{player.username}</span>
          {isSelf && <span className="player-self-tag">You</span>}
        </div>

        <div className="player-badges">
          {player.isHost && (
            <span className="pill pill--host" title="Room host">
              <span aria-hidden="true">👑</span> Host
            </span>
          )}
          <span
            className={`pill ${
              player.isReady ? 'pill--ready' : 'pill--waiting'
            }`}
          >
            {player.isReady ? '✓ Ready' : 'Not Ready'}
          </span>
        </div>
      </div>
    </article>
  );
}
