import { BrandLogo } from '../components/BrandLogo.jsx';
import { GameBoard } from '../components/GameBoard.jsx';
import { GuessPanel } from '../components/GuessPanel.jsx';
import { ScoreSidebar } from '../components/ScoreSidebar.jsx';
import { getInitials } from '../utils/validation.js';

export function GamePage({
  room,
  game,
  selfId,
  isHost,
  connected,
  wordOptions,
  secretWord,
  timeRemaining,
  messages,
  roundSummary,
  gameOverData,
  statusMessage,
  chatError,
  onClearChatError,
  canvas,
  onSelectWord,
  onSubmitGuess,
  onSendChat,
  onSendAnnouncement,
  onPlayAgain,
  onLeaveRoom,
}) {
  const isDrawer = Boolean(game?.currentDrawerId && game.currentDrawerId === selfId);
  const hasGuessed = Boolean(game?.guessedPlayerIds?.includes(selfId));
  const isUrgent = game?.phase === 'drawing' && timeRemaining <= 10;

  // Game Over / Final Leaderboard View
  if (gameOverData || game?.phase === 'game_over') {
    const leaderboard = gameOverData?.leaderboard ?? game?.players ?? [];
    const topScore = leaderboard[0]?.score ?? 0;
    const winners = Array.isArray(gameOverData?.winners)
      ? gameOverData.winners
      : leaderboard.filter((p) => p.score === topScore);
    const isTie = Boolean(gameOverData?.isTie ?? winners.length > 1);

    return (
      <main className="game-layout">
        <header className="lobby-topbar">
          <BrandLogo compact />
          <div className="lobby-topbar-right">
            <span className="stat-chip stat-chip--neutral">Room {room.code}</span>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={onLeaveRoom}
            >
              Leave Room
            </button>
          </div>
        </header>

        <section className="game-card gameover-card" data-testid="game-over-panel">
          <div className="gameover-header">
            <div className="trophy-icon" aria-hidden="true">🏆</div>
            <h1 className="gameover-title">Game Over!</h1>
            <p className="gameover-winner" data-testid="winner-banner">
              {winners.length === 0 ? (
                'No winner recorded.'
              ) : isTie ? (
                <>
                  It&apos;s a tie between{' '}
                  <strong>{winners.map((w) => w.username).join(' & ')}</strong> (
                  {topScore} pts)!
                </>
              ) : (
                <>
                  Winner: <strong>{winners[0].username}</strong> with{' '}
                  <strong>{winners[0].score} pts</strong>!
                </>
              )}
            </p>
            {gameOverData?.reason === 'not_enough_players' && (
              <p className="gameover-reason">
                Game ended early because fewer than 2 players remained.
              </p>
            )}
          </div>

          <ol className="leaderboard-list" data-testid="final-leaderboard">
            {leaderboard.map((player, idx) => {
              const rank = player.rank ?? idx + 1;
              return (
                <li
                  key={player.id}
                  className={`leaderboard-row ${rank === 1 ? 'leaderboard-row--first' : ''}`}
                  data-rank={rank}
                >
                  <span className="lb-rank">
                    {rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`}
                  </span>
                  <span
                    className="score-avatar"
                    style={{ backgroundColor: player.avatarColor || '#3b82f6' }}
                    aria-hidden="true"
                  >
                    {getInitials(player.username)}
                  </span>
                  <span className="lb-name">
                    {player.username}
                    {player.id === selfId && <span className="mini-tag">You</span>}
                  </span>
                  <span className="lb-score">{player.score} pts</span>
                </li>
              );
            })}
          </ol>

          <div className="gameover-actions">
            {isHost ? (
              <button
                type="button"
                className="btn btn--green btn--lg"
                onClick={onPlayAgain}
                data-testid="play-again-btn"
              >
                Back to Lobby
              </button>
            ) : (
              <span className="non-host-waiting">
                Waiting for the host to start another game...
              </span>
            )}
            <button
              type="button"
              className="btn btn--blue btn--lg"
              onClick={onLeaveRoom}
            >
              Back to Home
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="game-layout">
      <header className="game-card game-topbar">
        <div className="topbar-left">
          <div className={`timer-badge ${isUrgent ? 'timer-badge--urgent' : ''}`} data-testid="countdown-timer">
            <span aria-hidden="true">⏱</span> {timeRemaining}s
          </div>
          <div className="round-indicator" data-testid="round-indicator">
            Round <strong>{game?.currentRound ?? 1}</strong> of{' '}
            <strong>{game?.totalRounds ?? room.settings?.rounds ?? 3}</strong>
          </div>
        </div>

        <div className="topbar-word" data-testid="word-display">
          {game?.phase === 'drawing' ? (
            isDrawer ? (
              <>
                <span className="word-label">DRAW THIS</span>
                <span className="word-secret" data-testid="secret-word">
                  {secretWord || '...'}
                </span>
              </>
            ) : (
              <>
                <span className="word-label">
                  GUESS THE WORD {game.category ? `· ${game.category}` : ''}
                </span>
                <span className="word-blanks" data-testid="word-blanks">
                  {game.wordHint || '_ _ _'}
                </span>
                <span className="word-len">({game.wordLength} letters)</span>
              </>
            )
          ) : game?.phase === 'word_selection' ? (
            <span className="word-label">
              {isDrawer
                ? 'Choose a word to start drawing!'
                : `${game.currentDrawerUsername} is choosing a word...`}
            </span>
          ) : (
            <span className="word-label">
              {statusMessage || 'Get ready for the next turn!'}
            </span>
          )}
        </div>

        <div className="topbar-right">
          <span
            className={`conn-pill conn-pill--dark ${connected ? 'conn-pill--online' : 'conn-pill--offline'}`}
          >
            <span className="conn-dot" aria-hidden="true" />
            {room.code}
          </span>
          <button
            type="button"
            className="btn btn--slate btn--sm"
            onClick={onLeaveRoom}
          >
            Leave
          </button>
        </div>
      </header>

      {!connected && (
        <div className="alert alert--info" role="status" data-testid="reconnecting-banner">
          Connection lost — attempting to reconnect to the server...
        </div>
      )}

      <div className="game-grid">
        <ScoreSidebar
          players={game?.players ?? room.players}
          selfId={selfId}
          currentDrawerId={game?.currentDrawerId}
        />

        <GameBoard
          game={game}
          isDrawer={isDrawer}
          wordOptions={wordOptions}
          roundSummary={roundSummary}
          canvas={canvas}
          onSelectWord={onSelectWord}
        />

        <GuessPanel
          messages={messages}
          phase={game?.phase}
          turnKey={`${game?.currentRound ?? 0}-${game?.currentDrawerId ?? ''}`}
          isDrawer={isDrawer}
          isHost={isHost}
          hasGuessed={hasGuessed}
          chatError={chatError}
          onClearChatError={onClearChatError}
          onSubmitGuess={onSubmitGuess}
          onSendChat={onSendChat}
          onSendAnnouncement={onSendAnnouncement}
        />
      </div>
    </main>
  );
}
