export function PublicRoomsList({
  rooms = [],
  disabled = false,
  onJoin,
  onRefresh,
}) {
  return (
    <section
      className="game-card public-rooms-card"
      aria-label="Browse public rooms"
      data-testid="public-rooms-section"
    >
      <div className="public-rooms-header">
        <div className="public-rooms-title-row">
          <h2 className="panel-title">Browse Public Rooms</h2>
          <span className="public-count-badge" data-testid="public-rooms-count">
            {rooms.length}
          </span>
        </div>
        <button
          type="button"
          className="btn btn--slate btn--sm"
          onClick={onRefresh}
          disabled={disabled}
          data-testid="refresh-public-rooms-btn"
        >
          Refresh
        </button>
      </div>

      {rooms.length === 0 ? (
        <div className="public-rooms-empty" data-testid="public-rooms-empty">
          No public rooms available right now. Create a Public Room to start playing!
        </div>
      ) : (
        <ul className="public-rooms-list" data-testid="public-rooms-list">
          {rooms.map((room) => {
            const canJoin = Boolean(room.isJoinable && !room.isFull);
            const statusLabel = room.status === 'started' ? 'In Game' : 'Waiting';
            return (
              <li
                key={room.code}
                className="public-room-row"
                data-testid={`public-room-${room.code}`}
              >
                <div className="public-room-info">
                  <div className="public-room-top">
                    <span className="public-room-code">{room.code}</span>
                    <span
                      className={`pill ${
                        room.status === 'started' ? 'pill--waiting' : 'pill--ready'
                      }`}
                    >
                      {statusLabel}
                    </span>
                  </div>
                  <div className="public-room-meta">
                    <span>
                      {room.hostUsername ? `Host: ${room.hostUsername}` : 'Public Lobby'}
                    </span>
                    <span className="public-room-players">
                      👥 {room.playerCount}/{room.maxPlayers}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn--blue btn--sm"
                  disabled={disabled || !canJoin}
                  onClick={() => onJoin(room.code)}
                  data-testid={`join-public-${room.code}`}
                >
                  {room.isFull ? 'Full' : 'Join'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
