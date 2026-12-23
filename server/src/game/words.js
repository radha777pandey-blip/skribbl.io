export const WORD_CATEGORIES = {
  Animals: [
    'elephant',
    'penguin',
    'giraffe',
    'dolphin',
    'kangaroo',
    'octopus',
    'butterfly',
    'flamingo',
    'turtle',
    'squirrel',
    'panda',
    'parrot',
  ],
  Food: [
    'pizza',
    'pancake',
    'hamburger',
    'cupcake',
    'pineapple',
    'spaghetti',
    'avocado',
    'popcorn',
    'donut',
    'watermelon',
    'sushi',
    'sandwich',
  ],
  Objects: [
    'umbrella',
    'backpack',
    'telescope',
    'bicycle',
    'compass',
    'lantern',
    'guitar',
    'camera',
    'scissors',
    'balloon',
    'rocket',
    'lighthouse',
  ],
  Nature: [
    'volcano',
    'rainbow',
    'waterfall',
    'cactus',
    'mountain',
    'tornado',
    'island',
    'snowflake',
    'sunrise',
    'mushroom',
    'lightning',
    'forest',
  ],
  Places: [
    'castle',
    'pyramid',
    'hospital',
    'library',
    'airport',
    'stadium',
    'museum',
    'bakery',
    'beach',
    'bridge',
    'carnival',
    'igloo',
  ],
  Sports: [
    'basketball',
    'skateboard',
    'archery',
    'bowling',
    'swimming',
    'surfing',
    'tennis',
    'soccer',
    'baseball',
    'boxing',
    'cycling',
    'golf',
  ],
};

const ALL_WORDS = Object.entries(WORD_CATEGORIES).flatMap(([category, words]) =>
  words.map((word) => ({ word, category }))
);

export function getRandomWordOptions(count = 3, usedWords = new Set()) {
  const safeCount = Math.max(1, Math.min(count, ALL_WORDS.length));
  let pool = ALL_WORDS.filter((entry) => !usedWords.has(entry.word));

  if (pool.length < safeCount) {
    pool = [...ALL_WORDS];
  }

  // Fisher-Yates shuffle on a copy for unbiased random selection.
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  return shuffled.slice(0, safeCount);
}

export function getDistinctLetters(word) {
  if (typeof word !== 'string') return [];
  const seen = new Set();
  for (let i = 0; i < word.length; i += 1) {
    const ch = word[i];
    if (/[a-z]/i.test(ch)) {
      seen.add(ch.toUpperCase());
    }
  }
  return [...seen];
}

export function pickRandomHintLetter(word) {
  if (typeof word !== 'string') return null;
  const letterPositions = [];
  for (let i = 0; i < word.length; i += 1) {
    if (/[a-z]/i.test(word[i])) {
      letterPositions.push(word[i].toUpperCase());
    }
  }
  if (letterPositions.length === 0) return null;
  return letterPositions[Math.floor(Math.random() * letterPositions.length)];
}

export function pickRandomUnrevealedLetter(word, revealedLetters = new Set()) {
  const revealed =
    revealedLetters instanceof Set
      ? new Set([...revealedLetters].map((ch) => String(ch).toUpperCase()))
      : new Set(
          Array.isArray(revealedLetters)
            ? revealedLetters.map((ch) => String(ch).toUpperCase())
            : []
        );

  const candidates = getDistinctLetters(word).filter(
    (letter) => !revealed.has(letter)
  );
  if (candidates.length === 0) return null;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

/**
 * Builds a deterministic, strictly decreasing list of remaining-second
 * thresholds at which one additional distinct letter will be revealed.
 * Never reveals the entire word before the round ends.
 */
export function buildHintSchedule(drawTime, totalDistinctLetters) {
  const duration = Number(drawTime);
  const distinctCount = Number(totalDistinctLetters);

  if (!Number.isFinite(duration) || duration <= 2 || !Number.isFinite(distinctCount)) {
    return [];
  }

  // Always keep at least one distinct letter hidden until the round ends.
  const maxAdditionalReveals = Math.max(0, distinctCount - 2);
  if (maxAdditionalReveals === 0) {
    return [];
  }

  // Scale reveal count with drawing duration (supports 15–240s).
  const durationCap = Math.max(1, Math.min(4, Math.floor((duration - 4) / 10)));
  const revealCount = Math.min(maxAdditionalReveals, durationCap);

  const schedule = [];
  for (let step = 1; step <= revealCount; step += 1) {
    const triggerAt = Math.floor(
      (duration * (revealCount + 1 - step)) / (revealCount + 1)
    );
    if (triggerAt >= 2 && triggerAt < duration && !schedule.includes(triggerAt)) {
      schedule.push(triggerAt);
    }
  }

  return schedule;
}

export function maskWord(word, revealed = null) {
  if (typeof word !== 'string') return '';

  const revealedSet = new Set();
  if (typeof revealed === 'string' && revealed.length === 1) {
    revealedSet.add(revealed.toUpperCase());
  } else if (revealed instanceof Set || Array.isArray(revealed)) {
    for (const ch of revealed) {
      if (typeof ch === 'string' && ch.length === 1) {
        revealedSet.add(ch.toUpperCase());
      }
    }
  }

  return word
    .split('')
    .map((char) => {
      if (char === ' ') return '  ';
      if (/[a-z]/i.test(char)) {
        const upper = char.toUpperCase();
        return revealedSet.has(upper) ? upper : '_';
      }
      // Preserve hyphens and other punctuation in their exact positions.
      return char;
    })
    .join(' ');
}
