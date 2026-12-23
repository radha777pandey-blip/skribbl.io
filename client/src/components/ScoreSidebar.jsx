import { getInitials } from '../utils/validation.js';

export function ScoreSidebar({ players = [], selfId, currentDrawerId }) {
  const topScore = players.reduce(
    (max, player) => (player.score > max ? player.score : max),
    0
  );

  return (
    <aside className="game-card score-sidebar" aria-label="Leaderboard">
      <h2 className="panel-heading">Leaderboard</h2>
      <ul className="score-list" data-testid="score-sidebar">
        {players.map((player) => {
          const isDrawer = player.id === currentDrawerId;
          const isSelf = player.id === selfId;
          const isLeader = topScore > 0 && player.score === topScore;
          const classes = [
            'score-item',
            isDrawer ? 'score-item--drawer' : '',
            isLeader ? 'score-item--leader' : '',
            player.hasGuessed ? 'score-item--guessed' : '',
            isSelf ? 'score-item--self' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <li
              key={player.id}
              className={classes}
              data-testid={`score-row-${player.username}`}
              data-leader={isLeader ? 'true' : 'false'}
            >
              <span className="score-rank">
                {isLeader ? '🥇' : `#${player.rank}`}
              </span>
              <span
                className="score-avatar"
                style={{ backgroundColor: player.avatarColor || '#3b82f6' }}
                aria-hidden="true"
              >
                {getInitials(player.username)}
              </span>
              <div className="score-meta">
                <div className="score-name-row">
                  <span className="score-name">{player.username}</span>
                  {isSelf && <span className="mini-tag">You</span>}
                </div>
                <div className="score-sub">
                  <span
                    className="score-points"
                    data-testid={`score-${player.username}`}
                  >
                    {player.score} pts
                  </span>
                  {isLeader && (
                    <span className="mini-pill mini-pill--leader">Leading</span>
                  )}
                  {isDrawer && (
                    <span className="mini-pill mini-pill--drawer">✏️ Drawing</span>
                  )}
                  {!isDrawer && player.hasGuessed && (
                    <span className="mini-pill mini-pill--guessed">✓ Guessed</span>
                  )}
                  {player.isHost && (
                    <span className="mini-pill mini-pill--host" title="Room Host">
                      👑
                    </span>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
