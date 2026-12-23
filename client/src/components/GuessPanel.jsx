import { useEffect, useRef, useState } from 'react';

export function GuessPanel({
  messages,
  phase,
  turnKey,
  isDrawer,
  isHost = false,
  hasGuessed,
  chatError,
  onClearChatError,
  onSubmitGuess,
  onSendChat,
  onSendAnnouncement,
}) {
  const [mode, setMode] = useState('guess');
  const [guessText, setGuessText] = useState('');
  const [chatText, setChatText] = useState('');
  const [announcementText, setAnnouncementText] = useState('');
  const feedEndRef = useRef(null);

  useEffect(() => {
    if (!isHost && mode === 'announce') {
      setMode('guess');
    }
  }, [isHost, mode]);

  useEffect(() => {
    setGuessText('');
  }, [phase, isDrawer, turnKey]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const canGuess = phase === 'drawing' && !isDrawer && !hasGuessed;

  const guessPlaceholder = (() => {
    if (isDrawer) return 'You are drawing!';
    if (hasGuessed) return 'You already guessed it!';
    if (phase === 'drawing') return 'Type your guess...';
    return 'Waiting for drawing phase...';
  })();

  const handleGuessSubmit = async (e) => {
    e.preventDefault();
    if (!canGuess || !guessText.trim()) return;
    const text = guessText;
    setGuessText('');
    await onSubmitGuess(text);
  };

  const handleChatSubmit = async (e) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    const text = chatText;
    const result = await onSendChat?.(text);
    if (result?.ok) {
      setChatText('');
    }
  };

  const handleAnnouncementSubmit = async (e) => {
    e.preventDefault();
    if (!isHost || !announcementText.trim()) return;
    const text = announcementText;
    const result = await onSendAnnouncement?.(text);
    if (result?.ok) {
      setAnnouncementText('');
    }
  };

  const switchMode = (nextMode) => {
    setMode(nextMode);
    if (chatError) onClearChatError?.();
  };

  return (
    <aside className="game-card guess-panel" aria-label="Guesses and chat">
      <div className="panel-tabs-header">
        <h2 className="panel-heading panel-heading--tight">Chat &amp; Guesses</h2>
        <div className="mode-tabs" role="tablist" aria-label="Input mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'guess'}
            className={`mode-tab ${mode === 'guess' ? 'mode-tab--active' : ''}`}
            onClick={() => switchMode('guess')}
            data-testid="tab-guess"
          >
            Guess
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'chat'}
            className={`mode-tab ${mode === 'chat' ? 'mode-tab--active' : ''}`}
            onClick={() => switchMode('chat')}
            data-testid="tab-chat"
          >
            Chat
          </button>
          {isHost && (
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'announce'}
              className={`mode-tab mode-tab--announce ${
                mode === 'announce' ? 'mode-tab--active' : ''
              }`}
              onClick={() => switchMode('announce')}
              data-testid="tab-announce"
              title="Send host announcement"
            >
              📢
            </button>
          )}
        </div>
      </div>

      <div
        className="guess-feed"
        data-testid="guess-feed"
        role="log"
        aria-live="polite"
      >
        {messages.map((msg) => (
          <div key={msg.id} className={`feed-msg feed-msg--${msg.type}`}>
            {msg.type === 'announcement' ? (
              <div className="announcement-content">
                <span className="announcement-badge">📢 Announcement</span>
                <span className="announcement-body">
                  <strong className="announcement-author">{msg.username}:</strong>{' '}
                  {msg.text}
                </span>
              </div>
            ) : msg.type === 'guess' || msg.type === 'chat' ? (
              <>
                <strong className="feed-author">
                  {msg.username}
                  {msg.type === 'chat' ? ' (chat)' : ''}:
                </strong>{' '}
                <span>{msg.text}</span>
              </>
            ) : (
              <span>{msg.text}</span>
            )}
          </div>
        ))}
        <div ref={feedEndRef} />
      </div>

      {chatError && (
        <div className="chat-error" role="alert" data-testid="chat-error">
          {chatError}
        </div>
      )}

      {mode === 'guess' ? (
        <form className="guess-form" onSubmit={handleGuessSubmit}>
          <input
            type="text"
            className="text-input guess-input"
            placeholder={guessPlaceholder}
            value={guessText}
            onChange={(e) => {
              setGuessText(e.target.value);
              if (chatError) onClearChatError?.();
            }}
            maxLength={60}
            disabled={!canGuess}
            data-testid="guess-input"
            autoComplete="off"
          />
          <button
            type="submit"
            className="btn btn--blue btn--sm"
            disabled={!canGuess || !guessText.trim()}
            data-testid="guess-submit-btn"
          >
            Guess
          </button>
        </form>
      ) : mode === 'announce' && isHost ? (
        <form className="guess-form" onSubmit={handleAnnouncementSubmit}>
          <input
            type="text"
            className="text-input guess-input"
            placeholder="Host announcement (max 150)..."
            value={announcementText}
            onChange={(e) => {
              setAnnouncementText(e.target.value);
              if (chatError) onClearChatError?.();
            }}
            maxLength={150}
            data-testid="announcement-input"
            autoComplete="off"
          />
          <button
            type="submit"
            className="btn btn--amber btn--sm"
            disabled={!announcementText.trim()}
            data-testid="announcement-submit-btn"
          >
            Send
          </button>
        </form>
      ) : (
        <form className="guess-form" onSubmit={handleChatSubmit}>
          <input
            type="text"
            className="text-input guess-input"
            placeholder="Say something to the room..."
            value={chatText}
            onChange={(e) => {
              setChatText(e.target.value);
              if (chatError) onClearChatError?.();
            }}
            maxLength={120}
            data-testid="chat-input"
            autoComplete="off"
          />
          <button
            type="submit"
            className="btn btn--green btn--sm"
            disabled={!chatText.trim()}
            data-testid="chat-submit-btn"
          >
            Send
          </button>
        </form>
      )}
    </aside>
  );
}
