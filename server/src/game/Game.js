import { isPlainObject } from '../utils/validation.js';
import {
  buildHintSchedule,
  getDistinctLetters,
  getRandomWordOptions,
  maskWord,
  pickRandomHintLetter,
  pickRandomUnrevealedLetter,
} from './words.js';

export const GAME_PHASE = {
  IDLE: 'idle',
  WORD_SELECTION: 'word_selection',
  DRAWING: 'drawing',
  ROUND_END: 'round_end',
  GAME_OVER: 'game_over',
};

export const GAME_SETTINGS_LIMITS = {
  ROUNDS_MIN: 2,
  ROUNDS_MAX: 10,
  ROUNDS_DEFAULT: 3,
  DRAW_TIME_MIN: 15,
  DRAW_TIME_MAX: 240,
  DRAW_TIME_DEFAULT: 60,
  WORD_CHOICES_MIN: 1,
  WORD_CHOICES_MAX: 5,
  WORD_CHOICES_DEFAULT: 3,
};

export const WORD_SELECTION_SECONDS = 20;
export const ROUND_END_DELAY_SECONDS = 4;

export const SCORING = {
  FIRST_GUESS: 100,
  SUBSEQUENT_GUESS: 75,
  DRAWER_BONUS: 50,
};

export function validateGameSettings(input, current = null) {
  if (!isPlainObject(input)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_SETTINGS',
        message: 'Game settings must be a valid object.',
      },
    };
  }

  const base = current ?? {
    rounds: GAME_SETTINGS_LIMITS.ROUNDS_DEFAULT,
    drawTime: GAME_SETTINGS_LIMITS.DRAW_TIME_DEFAULT,
    wordChoices: GAME_SETTINGS_LIMITS.WORD_CHOICES_DEFAULT,
  };

  const next = { ...base };

  if (input.rounds !== undefined) {
    const rounds = Number(input.rounds);
    if (
      !Number.isInteger(rounds) ||
      rounds < GAME_SETTINGS_LIMITS.ROUNDS_MIN ||
      rounds > GAME_SETTINGS_LIMITS.ROUNDS_MAX
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_SETTINGS',
          message: `Rounds must be a whole number between ${GAME_SETTINGS_LIMITS.ROUNDS_MIN} and ${GAME_SETTINGS_LIMITS.ROUNDS_MAX}.`,
        },
      };
    }
    next.rounds = rounds;
  }

  if (input.drawTime !== undefined) {
    const drawTime = Number(input.drawTime);
    if (
      !Number.isInteger(drawTime) ||
      drawTime < GAME_SETTINGS_LIMITS.DRAW_TIME_MIN ||
      drawTime > GAME_SETTINGS_LIMITS.DRAW_TIME_MAX
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_SETTINGS',
          message: `Drawing time must be a whole number between ${GAME_SETTINGS_LIMITS.DRAW_TIME_MIN} and ${GAME_SETTINGS_LIMITS.DRAW_TIME_MAX} seconds.`,
        },
      };
    }
    next.drawTime = drawTime;
  }

  if (input.wordChoices !== undefined) {
    const wordChoices = Number(input.wordChoices);
    if (
      !Number.isInteger(wordChoices) ||
      wordChoices < GAME_SETTINGS_LIMITS.WORD_CHOICES_MIN ||
      wordChoices > GAME_SETTINGS_LIMITS.WORD_CHOICES_MAX
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_SETTINGS',
          message: `Word choices must be a whole number between ${GAME_SETTINGS_LIMITS.WORD_CHOICES_MIN} and ${GAME_SETTINGS_LIMITS.WORD_CHOICES_MAX}.`,
        },
      };
    }
    next.wordChoices = wordChoices;
  }

  return { ok: true, settings: next };
}

const normalizeGuess = (text) =>
  typeof text === 'string' ? text.trim().toLowerCase() : '';

export class Game {
  constructor(room, settings = {}, callbacks = {}) {
    this.room = room;
    this.settings = {
      rounds: settings.rounds ?? GAME_SETTINGS_LIMITS.ROUNDS_DEFAULT,
      drawTime: settings.drawTime ?? GAME_SETTINGS_LIMITS.DRAW_TIME_DEFAULT,
      wordChoices: settings.wordChoices ?? GAME_SETTINGS_LIMITS.WORD_CHOICES_DEFAULT,
    };
    this.callbacks = callbacks;

    this.phase = GAME_PHASE.IDLE;
    this.currentRound = 0;
    this.turnOrder = [];
    this.currentTurnIndex = -1;
    this.currentDrawerId = null;

    // Private server-side state — NEVER serialized into public payloads.
    this.#currentWord = null;
    this.#currentWordHint = null;
    this.#revealedLetters = new Set();
    this.#hintSchedule = [];
    this.#triggeredHintThresholds = new Set();
    this.#turnToken = 0;
    this.#wordOptions = [];
    this.#usedWords = new Set();

    this.currentCategory = null;
    this.timeRemaining = 0;
    this.totalTime = 0;

    this.guessedPlayerIds = new Set();
    this.roundPoints = new Map();
    this.drawerBonusAwarded = false;

    this.tickInterval = null;
    this.transitionTimeout = null;
    this.destroyed = false;
  }

  // Private fields guarantee secret words cannot be accidentally read/spread into JSON.
  #currentWord;
  #currentWordHint;
  #revealedLetters;
  #hintSchedule;
  #triggeredHintThresholds;
  #turnToken;
  #wordOptions;
  #usedWords;

  resetHintState() {
    this.#currentWordHint = null;
    this.#revealedLetters = new Set();
    this.#hintSchedule = [];
    this.#triggeredHintThresholds = new Set();
  }

  start() {
    this.clearTimers();

    for (const player of this.room.players.values()) {
      player.resetScore();
    }

    this.currentRound = 0;
    this.#usedWords.clear();
    this.startNextRound();
  }

  clearTimers() {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
    if (this.transitionTimeout) {
      clearTimeout(this.transitionTimeout);
      this.transitionTimeout = null;
    }
  }

  destroy() {
    this.#turnToken += 1;
    this.destroyed = true;
    this.clearTimers();
    this.#currentWord = null;
    this.resetHintState();
  }

  canDraw(playerId) {
    return (
      this.phase === GAME_PHASE.DRAWING &&
      Boolean(this.currentDrawerId) &&
      this.currentDrawerId === playerId
    );
  }

  containsSecretWord(text) {
    if (this.phase !== GAME_PHASE.DRAWING || !this.#currentWord) {
      return false;
    }
    const normalizedText = normalizeGuess(text);
    const normalizedWord = normalizeGuess(this.#currentWord);
    if (!normalizedText || !normalizedWord) return false;
    return normalizedText.includes(normalizedWord);
  }

  buildTurnOrder() {
    return [...this.room.players.values()]
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((player) => player.id);
  }

  startNextRound() {
    if (this.destroyed) return;

    if (this.room.playerCount < 2) {
      this.endGame('not_enough_players');
      return;
    }

    this.currentRound += 1;
    if (this.currentRound > this.settings.rounds) {
      this.endGame('completed');
      return;
    }

    this.turnOrder = this.buildTurnOrder();
    this.currentTurnIndex = -1;
    this.startNextTurn();
  }

  startNextTurn() {
    if (this.destroyed) return;
    this.clearTimers();

    if (this.room.playerCount < 2) {
      this.endGame('not_enough_players');
      return;
    }

    // Advance past any disconnected players.
    let nextDrawer = null;
    while (this.currentTurnIndex + 1 < this.turnOrder.length) {
      this.currentTurnIndex += 1;
      const candidateId = this.turnOrder[this.currentTurnIndex];
      const candidate = this.room.getPlayer(candidateId);
      if (candidate) {
        nextDrawer = candidate;
        break;
      }
    }

    if (!nextDrawer) {
      this.startNextRound();
      return;
    }

    this.#turnToken += 1;
    this.currentDrawerId = nextDrawer.id;
    this.phase = GAME_PHASE.WORD_SELECTION;
    this.#currentWord = null;
    this.resetHintState();
    this.currentCategory = null;
    this.guessedPlayerIds.clear();
    this.roundPoints.clear();
    this.drawerBonusAwarded = false;

    const options = getRandomWordOptions(
      this.settings.wordChoices,
      this.#usedWords
    );
    this.#wordOptions = options;

    this.totalTime = WORD_SELECTION_SECONDS;
    this.timeRemaining = WORD_SELECTION_SECONDS;

    this.callbacks.onRoundStart?.({
      game: this.toPublicJSON(),
      drawerId: nextDrawer.id,
      drawerUsername: nextDrawer.username,
      round: this.currentRound,
      totalRounds: this.settings.rounds,
      selectionTime: WORD_SELECTION_SECONDS,
      wordOptions: options,
    });

    this.startCountdownTimer(() => {
      // Auto-pick a random word if the drawer does not choose in time.
      if (this.phase === GAME_PHASE.WORD_SELECTION && this.#wordOptions.length > 0) {
        const autoChoice =
          this.#wordOptions[Math.floor(Math.random() * this.#wordOptions.length)];
        this.selectWord(this.currentDrawerId, autoChoice.word);
      }
    });
  }

  selectWord(playerId, chosenWord) {
    if (this.phase !== GAME_PHASE.WORD_SELECTION) {
      return {
        ok: false,
        error: { code: 'INVALID_PHASE', message: 'Word selection is not active.' },
      };
    }

    if (playerId !== this.currentDrawerId) {
      return {
        ok: false,
        error: {
          code: 'NOT_DRAWER',
          message: 'Only the current drawer can select a word.',
        },
      };
    }

    const normalized = normalizeGuess(chosenWord);
    const match = this.#wordOptions.find(
      (option) => normalizeGuess(option.word) === normalized
    );
    if (!match) {
      return {
        ok: false,
        error: {
          code: 'INVALID_WORD',
          message: 'Please select one of the provided word options.',
        },
      };
    }

    this.clearTimers();

    this.#currentWord = match.word;
    this.currentCategory = match.category;
    this.#usedWords.add(match.word);
    this.#wordOptions = [];

    this.phase = GAME_PHASE.DRAWING;
    this.totalTime = this.settings.drawTime;
    this.timeRemaining = this.settings.drawTime;

    const firstHintLetter = pickRandomHintLetter(match.word);
    this.#revealedLetters = new Set(firstHintLetter ? [firstHintLetter] : []);
    this.#hintSchedule = buildHintSchedule(
      this.settings.drawTime,
      getDistinctLetters(match.word).length
    );
    this.#triggeredHintThresholds = new Set();

    const wordHint = maskWord(match.word, this.#revealedLetters);
    this.#currentWordHint = wordHint;

    this.callbacks.onWordSelected?.({
      game: this.toPublicJSON(),
      drawerId: this.currentDrawerId,
      secretWord: match.word,
      category: match.category,
      wordHint,
      wordLength: match.word.length,
      drawTime: this.settings.drawTime,
      timeRemaining: this.timeRemaining,
    });

    this.startCountdownTimer(() => {
      this.endRound('time_up');
    });

    return { ok: true, word: match.word, category: match.category };
  }

  maybeRevealProgressiveHint() {
    if (
      this.destroyed ||
      this.phase !== GAME_PHASE.DRAWING ||
      !this.#currentWord ||
      this.timeRemaining <= 0
    ) {
      return false;
    }

    const nextThreshold = this.#hintSchedule.find(
      (threshold) =>
        this.timeRemaining <= threshold &&
        !this.#triggeredHintThresholds.has(threshold)
    );
    if (nextThreshold === undefined) {
      return false;
    }

    // Mark threshold before revealing so repeated ticks can never duplicate a reveal.
    this.#triggeredHintThresholds.add(nextThreshold);

    const nextLetter = pickRandomUnrevealedLetter(
      this.#currentWord,
      this.#revealedLetters
    );
    if (!nextLetter) {
      return false;
    }

    this.#revealedLetters.add(nextLetter);
    this.#currentWordHint = maskWord(this.#currentWord, this.#revealedLetters);
    return true;
  }

  startCountdownTimer(onExpire) {
    this.clearTimers();
    const activeToken = this.#turnToken;

    this.tickInterval = setInterval(() => {
      if (this.destroyed || activeToken !== this.#turnToken) {
        this.clearTimers();
        return;
      }

      this.timeRemaining = Math.max(0, this.timeRemaining - 1);

      if (this.timeRemaining > 0 && this.phase === GAME_PHASE.DRAWING) {
        this.maybeRevealProgressiveHint();
      }

      const tickPayload = {
        phase: this.phase,
        timeRemaining: this.timeRemaining,
        totalTime: this.totalTime,
      };
      if (this.phase === GAME_PHASE.DRAWING && this.#currentWordHint) {
        tickPayload.wordHint = this.#currentWordHint;
      }

      this.callbacks.onTimerTick?.(tickPayload);

      if (this.timeRemaining <= 0) {
        this.clearTimers();
        onExpire?.();
      }
    }, 1000);
  }

  submitGuess(playerId, rawText) {
    if (this.phase !== GAME_PHASE.DRAWING) {
      return {
        ok: false,
        error: { code: 'INVALID_PHASE', message: 'You can only guess while someone is drawing.' },
      };
    }

    const player = this.room.getPlayer(playerId);
    if (!player) {
      return {
        ok: false,
        error: { code: 'NOT_IN_ROOM', message: 'Player is not in this room.' },
      };
    }

    if (playerId === this.currentDrawerId) {
      return {
        ok: false,
        error: {
          code: 'DRAWER_CANNOT_GUESS',
          message: 'The drawer cannot submit guesses.',
        },
      };
    }

    const trimmed = typeof rawText === 'string' ? rawText.trim() : '';
    if (!trimmed) {
      return {
        ok: false,
        error: { code: 'EMPTY_GUESS', message: 'Enter a guess before submitting.' },
      };
    }

    const safeText = trimmed.slice(0, 60);

    if (this.guessedPlayerIds.has(playerId)) {
      return {
        ok: true,
        alreadyGuessed: true,
        correct: false,
        pointsAwarded: 0,
        player,
        text: safeText,
      };
    }

    const normalizedGuess = normalizeGuess(safeText);
    const normalizedAnswer = normalizeGuess(this.#currentWord);

    if (normalizedGuess !== normalizedAnswer) {
      return {
        ok: true,
        alreadyGuessed: false,
        correct: false,
        pointsAwarded: 0,
        player,
        text: safeText,
      };
    }

    // Correct guess — calculate points on the server only.
    const guessOrder = this.guessedPlayerIds.size + 1;
    const pointsAwarded =
      guessOrder === 1 ? SCORING.FIRST_GUESS : SCORING.SUBSEQUENT_GUESS;

    this.guessedPlayerIds.add(playerId);
    player.addScore(pointsAwarded);
    this.roundPoints.set(
      playerId,
      (this.roundPoints.get(playerId) ?? 0) + pointsAwarded
    );

    let drawerBonus = 0;
    if (!this.drawerBonusAwarded) {
      const drawer = this.room.getPlayer(this.currentDrawerId);
      if (drawer) {
        drawer.addScore(SCORING.DRAWER_BONUS);
        this.roundPoints.set(
          drawer.id,
          (this.roundPoints.get(drawer.id) ?? 0) + SCORING.DRAWER_BONUS
        );
        drawerBonus = SCORING.DRAWER_BONUS;
      }
      this.drawerBonusAwarded = true;
    }

    const scores = this.getLeaderboard();
    this.callbacks.onScoreUpdated?.({
      players: scores,
      roundPoints: Object.fromEntries(this.roundPoints),
      drawerBonus,
      game: this.toPublicJSON(),
    });

    const eligibleGuessers = Math.max(0, this.room.playerCount - 1);
    const allGuessed =
      eligibleGuessers > 0 && this.guessedPlayerIds.size >= eligibleGuessers;

    return {
      ok: true,
      alreadyGuessed: false,
      correct: true,
      pointsAwarded,
      drawerBonus,
      guessOrder,
      player,
      allGuessed,
    };
  }

  finishIfAllGuessed() {
    if (this.phase !== GAME_PHASE.DRAWING) return;
    const eligibleGuessers = Math.max(0, this.room.playerCount - 1);
    if (eligibleGuessers > 0 && this.guessedPlayerIds.size >= eligibleGuessers) {
      this.endRound('all_guessed');
    }
  }

  endRound(reason = 'time_up') {
    if (
      this.destroyed ||
      this.phase === GAME_PHASE.ROUND_END ||
      this.phase === GAME_PHASE.GAME_OVER
    ) {
      return;
    }

    this.clearTimers();
    this.#turnToken += 1;
    const activeToken = this.#turnToken;

    const revealedWord = this.#currentWord;
    const revealedCategory = this.currentCategory;
    const roundPointsObj = Object.fromEntries(this.roundPoints);
    const drawerBonus = this.drawerBonusAwarded ? SCORING.DRAWER_BONUS : 0;

    this.phase = GAME_PHASE.ROUND_END;
    this.resetHintState();
    this.totalTime = ROUND_END_DELAY_SECONDS;
    this.timeRemaining = ROUND_END_DELAY_SECONDS;

    this.callbacks.onRoundEnd?.({
      reason,
      word: revealedWord,
      category: revealedCategory,
      roundPoints: roundPointsObj,
      drawerBonus,
      leaderboard: this.getLeaderboard(),
      nextRoundDelay: ROUND_END_DELAY_SECONDS,
      game: this.toPublicJSON(),
    });

    this.transitionTimeout = setTimeout(() => {
      this.transitionTimeout = null;
      if (this.destroyed || activeToken !== this.#turnToken) return;
      this.startNextTurn();
    }, ROUND_END_DELAY_SECONDS * 1000);
  }

  handlePlayerDisconnect(playerId) {
    if (this.destroyed || this.phase === GAME_PHASE.GAME_OVER) return;

    this.guessedPlayerIds.delete(playerId);

    if (this.room.playerCount < 2) {
      this.endGame('not_enough_players');
      return;
    }

    if (playerId === this.currentDrawerId) {
      if (this.phase === GAME_PHASE.WORD_SELECTION || this.phase === GAME_PHASE.DRAWING) {
        this.endRound('drawer_left');
      }
      return;
    }

    if (this.phase === GAME_PHASE.DRAWING) {
      this.finishIfAllGuessed();
    }
  }

  endGame(reason = 'completed') {
    if (this.destroyed || this.phase === GAME_PHASE.GAME_OVER) return;

    this.clearTimers();
    this.#turnToken += 1;
    this.phase = GAME_PHASE.GAME_OVER;
    this.timeRemaining = 0;
    this.totalTime = 0;
    this.#currentWord = null;
    this.resetHintState();
    this.#wordOptions = [];

    const leaderboard = this.getLeaderboard();
    const topScore = leaderboard[0]?.score ?? 0;
    const winners =
      leaderboard.length > 0
        ? leaderboard.filter((player) => player.score === topScore)
        : [];
    const isTie = winners.length > 1;
    const winner = isTie ? null : (winners[0] ?? null);

    this.callbacks.onGameOver?.({
      reason,
      leaderboard,
      winner,
      winners,
      isTie,
      game: this.toPublicJSON(),
    });
  }

  getLeaderboard() {
    const sorted = [...this.room.players.values()].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.joinedAt - b.joinedAt;
    });

    let currentRank = 0;
    let prevScore = null;

    return sorted.map((player, index) => {
      if (prevScore === null || player.score !== prevScore) {
        currentRank = index + 1;
        prevScore = player.score;
      }
      return {
        ...player.toJSON(),
        rank: currentRank,
        hasGuessed: this.guessedPlayerIds.has(player.id),
      };
    });
  }

  toPublicJSON() {
    const drawer = this.currentDrawerId
      ? this.room.getPlayer(this.currentDrawerId)
      : null;

    return {
      phase: this.phase,
      settings: { ...this.settings },
      currentRound: this.currentRound,
      totalRounds: this.settings.rounds,
      currentDrawerId: this.currentDrawerId,
      currentDrawerUsername: drawer?.username ?? null,
      wordHint:
        this.phase === GAME_PHASE.DRAWING && this.#currentWord
          ? this.#currentWordHint
          : null,
      wordLength:
        this.phase === GAME_PHASE.DRAWING && this.#currentWord
          ? this.#currentWord.length
          : 0,
      category:
        this.phase === GAME_PHASE.DRAWING || this.phase === GAME_PHASE.ROUND_END
          ? this.currentCategory
          : null,
      timeRemaining: this.timeRemaining,
      totalTime: this.totalTime,
      guessedPlayerIds: [...this.guessedPlayerIds],
      players: this.getLeaderboard(),
    };
  }
}
