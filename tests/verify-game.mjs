import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const { maskWord, pickRandomHintLetter } = await import(
  pathToFileURL(path.join(root, 'server', 'src', 'game', 'words.js')).href
);

function assertValidSingleLetterHint(hint, actualWord) {
  assert.equal(typeof hint, 'string', 'wordHint must be a string');
  const tokens = hint.split(' ');
  assert.equal(
    tokens.length,
    actualWord.length,
    `Hint token count (${tokens.length}) must match word length (${actualWord.length}) for "${actualWord}" -> "${hint}"`
  );

  const revealedLetters = tokens.filter((ch) => ch !== '_');
  assert.ok(revealedLetters.length >= 1, `Expected at least 1 revealed letter in "${hint}"`);

  const distinct = new Set(revealedLetters);
  assert.equal(
    distinct.size,
    1,
    `Expected exactly 1 distinct letter revealed in "${hint}", got ${[...distinct].join(',')}`
  );

  const targetLetter = revealedLetters[0];
  for (let i = 0; i < actualWord.length; i += 1) {
    if (actualWord[i].toUpperCase() === targetLetter) {
      assert.equal(
        tokens[i],
        targetLetter,
        `Repeated occurrence of "${targetLetter}" at index ${i} was not revealed in "${hint}"`
      );
    } else {
      assert.equal(
        tokens[i],
        '_',
        `Unexpected revealed character "${tokens[i]}" at index ${i} in "${hint}"`
      );
    }
  }

  assert.notEqual(
    hint.replace(/\s+/g, '').toLowerCase(),
    actualWord.toLowerCase(),
    'Hint must not reveal the entire actual word'
  );
  return targetLetter;
}
const requireClient = createRequire(path.join(root, 'client', 'package.json'));
const { io } = requireClient('socket.io-client');

const TEST_PORT = 3098;
const BASE_URL = `http://localhost:${TEST_PORT}`;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForHealth(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return res.json();
    } catch {
      // retry
    }
    await wait(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const connectClient = () =>
  new Promise((resolve, reject) => {
    const s = io(BASE_URL, {
      extraHeaders: { Origin: 'http://localhost:5173' },
      transports: ['websocket'],
      forceNew: true,
    });
    const timer = setTimeout(() => reject(new Error('connect timeout')), 8000);
    s.once('connect', () => {
      clearTimeout(timer);
      resolve(s);
    });
    s.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

const emitAck = (socket, event, payload = {}) =>
  new Promise((resolve) => {
    socket.emit(event, payload, (res) => resolve(res));
  });

const onceEvent = (socket, event, timeoutMs = 25000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });

async function main() {
  const serverProc = spawn(process.execPath, ['server/src/index.js'], {
    cwd: root,
    env: { ...process.env, PORT: String(TEST_PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProc.stdout.on('data', (d) => process.stdout.write(`[server] ${d}`));
  serverProc.stderr.on('data', (d) => process.stderr.write(`[server:err] ${d}`));

  const clients = [];

  try {
    // Unit-level hint helper checks (including repeated letters)
    assert.equal(maskWord('cupcake', 'P'), '_ _ P _ _ _ _');
    assert.equal(maskWord('cupcake', 'C'), 'C _ _ C _ _ _');
    assert.equal(maskWord('balloon', 'L'), '_ _ L L _ _ _');
    const sampledLetter = pickRandomHintLetter('cupcake');
    assert.match(sampledLetter, /^[A-Z]$/);
    assert.ok('CUPCAKE'.includes(sampledLetter));
    console.log('✓ Word hint helper verified (single letter + repeated occurrences)');

    await waitForHealth(`${BASE_URL}/api/health`);
    console.log('✓ Health OK');

    const alice = await connectClient();
    const bob = await connectClient();
    const charlie = await connectClient();
    clients.push(alice, bob, charlie);
    const byId = new Map([
      [alice.id, { name: 'Alice', socket: alice }],
      [bob.id, { name: 'Bob', socket: bob }],
      [charlie.id, { name: 'Charlie', socket: charlie }],
    ]);

    // Create room and join 3 players
    const created = await emitAck(alice, 'create_room', { username: 'Alice', maxPlayers: 6 });
    assert.equal(created.ok, true);
    const code = created.room.code;

    assert.equal((await emitAck(bob, 'join_room', { roomCode: code, username: 'Bob' })).ok, true);
    assert.equal((await emitAck(charlie, 'join_room', { roomCode: code, username: 'Charlie' })).ok, true);

    // Settings validation
    assert.equal((await emitAck(bob, 'update_settings', { rounds: 2 })).ok, false);
    assert.equal((await emitAck(alice, 'update_settings', { rounds: 1 })).ok, false);
    assert.equal((await emitAck(alice, 'update_settings', { drawTime: 10 })).ok, false);
    assert.equal((await emitAck(alice, 'update_settings', { wordChoices: 6 })).ok, false);

    // Valid fast settings: 2 rounds, 15s draw time, 3 word choices
    const settingsRes = await emitAck(alice, 'update_settings', {
      rounds: 2,
      drawTime: 15,
      wordChoices: 3,
    });
    assert.equal(settingsRes.ok, true);
    console.log('✓ Game settings validated (host-only + range limits)');

    // Ready all 3 players
    await emitAck(alice, 'player_ready', { isReady: true });
    await emitAck(bob, 'player_ready', { isReady: true });
    await emitAck(charlie, 'player_ready', { isReady: true });

    // Non-host cannot start
    assert.equal((await emitAck(bob, 'start_game')).error.code, 'NOT_HOST');

    // Track if any non-drawer ever receives word_options or secret word in public payloads
    let privacyLeaked = false;
    let currentRoundState = null;

    const recordPrivacy = (clientName, evtName, data) => {
      if (evtName === 'word_options' && currentRoundState && byId.get(currentRoundState.drawerId)?.name !== clientName) {
        privacyLeaked = true;
      }
      if (evtName === 'word_selected' && data && ('word' in data || 'secretWord' in data)) {
        privacyLeaked = true;
      }
      if (data?.game && ('currentWord' in data.game || 'wordOptions' in data.game || 'word' in data.game)) {
        privacyLeaked = true;
      }
    };

    for (const [id, entry] of byId.entries()) {
      entry.socket.on('word_options', (d) => recordPrivacy(entry.name, 'word_options', d));
      entry.socket.on('word_selected', (d) => recordPrivacy(entry.name, 'word_selected', d));
      entry.socket.on('round_started', (d) => recordPrivacy(entry.name, 'round_started', d));
      entry.socket.on('score_updated', (d) => recordPrivacy(entry.name, 'score_updated', d));
    }

    // Start game — listen for round 1 start and drawer word_options
    const r1Alice = onceEvent(alice, 'round_started');
    const r1Bob = onceEvent(bob, 'round_started');
    const r1Charlie = onceEvent(charlie, 'round_started');
    const aliceOpts = onceEvent(alice, 'word_options');

    const started = await emitAck(alice, 'start_game');
    assert.equal(started.ok, true);

    const [r1A, r1B, r1C, opts1] = await Promise.all([r1Alice, r1Bob, r1Charlie, aliceOpts]);
    currentRoundState = r1A;
    assert.equal(r1A.drawerId, alice.id);
    assert.equal(r1B.drawerId, alice.id);
    assert.equal(r1C.drawerId, alice.id);
    assert.equal(opts1.options.length, 3);
    console.log('✓ Round 1 started; drawer (Alice) received 3 word options privately');

    // Non-drawer cannot select word
    const badSelect = await emitAck(bob, 'word_selected', { word: opts1.options[0].word });
    assert.equal(badSelect.ok, false);
    assert.equal(badSelect.error.code, 'NOT_DRAWER');

    // Non-drawer cannot draw
    const badDraw = await emitAck(bob, 'draw_stroke', { x: 1, y: 1 });
    assert.equal(badDraw.ok, false);
    assert.equal(badDraw.error.code, 'NOT_DRAWER');

    // Drawer selects word
    const word1 = opts1.options[0].word;
    const wsBob = onceEvent(bob, 'word_selected');
    const wsCharlie = onceEvent(charlie, 'word_selected');
    const waAlice = onceEvent(alice, 'word_assigned');
    const selRes = await emitAck(alice, 'word_selected', { word: word1 });
    assert.equal(selRes.ok, true);
    const [bobSelected, charlieSelected, aliceAssigned] = await Promise.all([
      wsBob,
      wsCharlie,
      waAlice,
    ]);
    assert.equal(aliceAssigned.word, word1);
    assert.equal('word' in bobSelected, false);
    assert.equal('word' in charlieSelected, false);
    assert.equal(
      bobSelected.wordHint,
      charlieSelected.wordHint,
      'All guessers must receive the identical wordHint'
    );
    assert.equal(bobSelected.game.wordHint, bobSelected.wordHint);
    assert.equal(charlieSelected.game.wordHint, charlieSelected.wordHint);
    const revealedLetter1 = assertValidSingleLetterHint(bobSelected.wordHint, word1);
    console.log(
      `✓ Word selected (${word1}); both guessers saw identical 1-letter hint "${bobSelected.wordHint}" (letter: ${revealedLetter1})`
    );

    // Drawer CAN draw
    assert.equal((await emitAck(alice, 'draw_stroke', { x: 1, y: 1 })).ok, true);

    // Drawer CANNOT guess
    const drawerGuess = await emitAck(alice, 'guess', { text: word1 });
    assert.equal(drawerGuess.ok, false);
    assert.equal(drawerGuess.error.code, 'DRAWER_CANNOT_GUESS');

    // Wrong guess
    const wrong = await emitAck(bob, 'guess', { text: 'definitelywrongword' });
    assert.equal(wrong.correct, false);
    assert.equal(wrong.pointsAwarded, 0);

    // First correct guess (case + whitespace normalized) -> Bob +100, Alice +50
    const scoreUpdatePromise = onceEvent(charlie, 'score_updated');
    const bobCorrect = await emitAck(bob, 'guess', { text: `  ${word1.toUpperCase()}  ` });
    assert.equal(bobCorrect.correct, true);
    assert.equal(bobCorrect.pointsAwarded, 100);
    assert.equal(bobCorrect.drawerBonus, 50);
    const scoreUpdate = await scoreUpdatePromise;
    assert.equal(
      scoreUpdate.game.wordHint,
      bobSelected.wordHint,
      'wordHint must remain unchanged throughout the round'
    );
    console.log('✓ Hint stayed identical on score_updated for remaining guessers');

    // Duplicate correct guess -> Bob +0
    const bobDup = await emitAck(bob, 'guess', { text: word1 });
    assert.equal(bobDup.alreadyGuessed, true);
    assert.equal(bobDup.pointsAwarded, 0);

    // Second correct guess -> Charlie +75, Alice bonus NOT doubled (0), triggers round_ended
    const roundEndPromise = onceEvent(alice, 'round_ended');
    const charlieCorrect = await emitAck(charlie, 'guess', { text: word1 });
    assert.equal(charlieCorrect.correct, true);
    assert.equal(charlieCorrect.pointsAwarded, 75);
    assert.equal(charlieCorrect.drawerBonus, 0);

    const r1End = await roundEndPromise;
    assert.equal(r1End.reason, 'all_guessed');
    assert.equal(r1End.word, word1);
    const lb1 = Object.fromEntries(r1End.leaderboard.map((p) => [p.username, p.score]));
    assert.deepEqual(lb1, { Bob: 100, Charlie: 75, Alice: 50 });
    console.log('✓ Scoring verified (Bob: 100, Charlie: 75, Alice: 50), no duplicate scoring');

    // Round 1 Turn 2: Bob is drawer — verify timer expires if nobody guesses!
    const r2BobOptsPromise = onceEvent(bob, 'word_options');
    const r2Start = await onceEvent(alice, 'round_started', 10000);
    assert.equal(r2Start.drawerId, bob.id);
    currentRoundState = r2Start;
    const bobOpts = await r2BobOptsPromise;
    console.log('✓ Drawer rotated automatically to Bob');

    // Bob picks a word, nobody guesses, timer expires after 15s
    const tickPromise = onceEvent(alice, 'timer_tick', 5000);
    const wsAliceTurn2 = onceEvent(alice, 'word_selected');
    const wsCharlieTurn2 = onceEvent(charlie, 'word_selected');
    const bobWord = bobOpts.options[0].word;
    await emitAck(bob, 'word_selected', { word: bobWord });
    const [aliceT2, charlieT2, firstTick] = await Promise.all([
      wsAliceTurn2,
      wsCharlieTurn2,
      tickPromise,
    ]);
    assert.equal(aliceT2.wordHint, charlieT2.wordHint);
    const revealedLetter2 = assertValidSingleLetterHint(aliceT2.wordHint, bobWord);
    assert.equal(firstTick.timeRemaining < 15, true);
    console.log(
      `✓ Turn 2 (${bobWord}) fresh 1-letter hint "${aliceT2.wordHint}" (${revealedLetter2}); timer ticking (${firstTick.timeRemaining}s remaining)`
    );

    const r2End = await onceEvent(alice, 'round_ended', 20000);
    assert.equal(r2End.reason, 'time_up');
    assert.equal(r2End.word, bobOpts.options[0].word);
    console.log('✓ Timer expired cleanly and ended round with reason=time_up');

    // Pre-subscribe to latest word_options on every client so fast localhost emits never race
    const latestOpts = new Map();
    for (const [id, entry] of byId.entries()) {
      entry.socket.on('word_options', (d) => latestOpts.set(id, d));
    }

    // Play through remaining 4 turns quickly using all_guessed to verify round 2 & game_over
    for (let turn = 3; turn <= 6; turn += 1) {
      const nextTurn = await onceEvent(alice, 'round_started', 10000);
      currentRoundState = nextTurn;
      const drawerEntry = byId.get(nextTurn.drawerId);
      const startWait = Date.now();
      while (!latestOpts.has(nextTurn.drawerId)) {
        if (Date.now() - startWait > 5000) throw new Error('opts timeout');
        await wait(25);
      }
      const opts = latestOpts.get(nextTurn.drawerId);
      latestOpts.delete(nextTurn.drawerId);

      const chosen = opts.options[0].word;
      const expectedRound = turn <= 3 ? 1 : 2;
      assert.equal(nextTurn.round, expectedRound);
      const guessers = [...byId.values()].filter((e) => e.socket.id !== nextTurn.drawerId);
      const wsG0 = onceEvent(guessers[0].socket, 'word_selected');
      const wsG1 = onceEvent(guessers[1].socket, 'word_selected');
      await emitAck(drawerEntry.socket, 'word_selected', { word: chosen });
      const [g0Sel, g1Sel] = await Promise.all([wsG0, wsG1]);
      assert.equal(g0Sel.wordHint, g1Sel.wordHint);
      assertValidSingleLetterHint(g0Sel.wordHint, chosen);

      const endEvt = turn === 6 ? onceEvent(alice, 'game_over', 12000) : onceEvent(alice, 'round_ended', 10000);
      await emitAck(guessers[0].socket, 'guess', { text: chosen });
      await emitAck(guessers[1].socket, 'guess', { text: chosen });
      const res = await endEvt;

      if (turn === 6) {
        assert.equal(res.reason, 'completed');
        assert.equal(res.leaderboard.length, 3);
        console.log('✓ Game ended after 2 full rounds! Final leaderboard:', res.leaderboard.map((p) => `${p.username}:${p.score}`).join(', '));
      }
    }

    assert.equal(privacyLeaked, false, 'Secret word leaked to a non-drawer or public payload!');
    console.log('✓ Word privacy strictly preserved (zero leaks across all rounds)');

    // Host can return room to lobby via play_again
    const replay = await emitAck(alice, 'play_again');
    assert.equal(replay.ok, true);
    assert.equal(replay.room.status, 'lobby');
    console.log('✓ play_again returned room cleanly to lobby');

    console.log('\nALL BACKEND GAME ENGINE TESTS PASSED');
  } finally {
    for (const c of clients) {
      if (c.connected) c.disconnect();
    }
    if (!serverProc.killed) serverProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('GAME TEST FAILED:', err);
  process.exit(1);
});
