import { DrawingCanvas } from './DrawingCanvas.jsx';
import { DrawingToolbar } from './DrawingToolbar.jsx';

export function GameBoard({
  game,
  isDrawer,
  wordOptions,
  roundSummary,
  canvas,
  onSelectWord,
}) {
  const phase = game?.phase;

  if (!game || phase === 'idle') {
    return (
      <section className="game-card game-board" data-testid="game-loading-panel">
        <div className="board-center">
          <div className="board-icon" aria-hidden="true">🎨</div>
          <h2 className="board-title">Starting the game...</h2>
          <p className="board-subtitle">
            Setting up the round and picking the first drawer.
          </p>
        </div>
      </section>
    );
  }

  if (phase === 'word_selection') {
    if (isDrawer) {
      return (
        <section className="game-card game-board" data-testid="word-selection-panel">
          <div className="board-center">
            <span className="board-eyebrow">Your Turn to Draw!</span>
            <h2 className="board-title">Choose a word</h2>
            <p className="board-subtitle">
              Only you can see these choices. Once you pick one, the drawing timer starts.
            </p>
            <div className="word-options-grid">
              {wordOptions.map((option) => (
                <button
                  key={option.word}
                  type="button"
                  className="word-option-btn"
                  onClick={() => onSelectWord(option.word)}
                  data-testid={`word-option-${option.word}`}
                >
                  <span className="word-option-text">{option.word}</span>
                  <span className="word-option-category">{option.category}</span>
                </button>
              ))}
            </div>
          </div>
        </section>
      );
    }

    return (
      <section className="game-card game-board" data-testid="waiting-for-word">
        <div className="board-center">
          <div className="board-icon" aria-hidden="true">🤔</div>
          <h2 className="board-title">
            {game.currentDrawerUsername} is choosing a word...
          </h2>
          <p className="board-subtitle">
            Get ready to type your guess as soon as the timer starts!
          </p>
        </div>
      </section>
    );
  }

  const canDraw = phase === 'drawing' && isDrawer;
  const isRoundEnd = phase === 'round_end' && Boolean(roundSummary);

  const reasonText = isRoundEnd
    ? {
        time_up: "Time's up!",
        all_guessed: 'Everyone guessed it!',
        drawer_left: 'Drawer disconnected.',
      }[roundSummary.reason] ?? 'Round ended'
    : null;

  return (
    <section
      className="game-card game-board game-board--canvas"
      data-testid={isRoundEnd ? 'round-ended-panel' : 'drawing-stage'}
    >
      <div className="canvas-wrapper">
        <DrawingCanvas
          canDraw={canDraw}
          subscribe={canvas.subscribe}
          onStrokeStart={canvas.startLocalStroke}
          onStrokeMove={canvas.moveLocalStroke}
          onStrokeEnd={canvas.endLocalStroke}
        />

        {isRoundEnd && (
          <div className="canvas-round-overlay" role="status">
            <span className="board-eyebrow">{reasonText}</span>
            <h2 className="overlay-title">
              {roundSummary.word ? (
                <>
                  The word was:{' '}
                  <span className="revealed-word">{roundSummary.word}</span>
                </>
              ) : (
                'Moving to the next turn...'
              )}
            </h2>
            {roundSummary.category && (
              <p className="overlay-subtitle">Category: {roundSummary.category}</p>
            )}
            <div className="round-points-list">
              {roundSummary.leaderboard?.map((p) => {
                const delta = roundSummary.roundPoints?.[p.id] ?? 0;
                return (
                  <div key={p.id} className="round-point-chip">
                    <span className="round-point-name">{p.username}</span>
                    <span className={`round-point-delta ${delta > 0 ? 'delta--pos' : ''}`}>
                      {delta > 0 ? `+${delta}` : '+0'}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="overlay-note">Next turn begins in a moment...</p>
          </div>
        )}
      </div>

      {canDraw ? (
        <DrawingToolbar
          tool={canvas.tool}
          color={canvas.color}
          brushSize={canvas.brushSize}
          strokeCount={canvas.strokeCount}
          onToolChange={canvas.setTool}
          onColorChange={canvas.setColor}
          onBrushSizeChange={canvas.setBrushSize}
          onUndo={canvas.undo}
          onClear={canvas.clearCanvas}
        />
      ) : (
        !isRoundEnd && (
          <div className="canvas-readonly-bar" data-testid="canvas-readonly-bar">
            <span>
              👀 Watching <strong>{game.currentDrawerUsername}</strong> draw (read-only)
            </span>
          </div>
        )
      )}
    </section>
  );
}
