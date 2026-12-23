export class Player {
  constructor({ id, username, isHost = false, avatarColor = '#3b82f6' }) {
    this.id = id;
    this.username = username;
    this.isHost = isHost;
    this.isReady = false;
    this.score = 0;
    this.avatarColor = avatarColor;
    this.joinedAt = Date.now();
  }

  setReady(isReady) {
    this.isReady = Boolean(isReady);
  }

  setHost(isHost) {
    this.isHost = Boolean(isHost);
  }

  addScore(points) {
    const amount = Number(points);
    if (Number.isFinite(amount) && amount > 0) {
      this.score += amount;
    }
    return this.score;
  }

  resetScore() {
    this.score = 0;
  }

  toJSON() {
    return {
      id: this.id,
      username: this.username,
      isHost: this.isHost,
      isReady: this.isReady,
      score: this.score,
      avatarColor: this.avatarColor,
      joinedAt: this.joinedAt,
    };
  }
}
