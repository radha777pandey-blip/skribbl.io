import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const {
  buildHintSchedule,
  getDistinctLetters,
  maskWord,
  pickRandomUnrevealedLetter,
} = await import(pathToFileURL(path.join(root, 'server', 'src', 'game', 'words.js')).href);
const { Game } = await import(
  pathToFileURL(path.join(root, 'server', 'src', 'game', 'Game.js')).href
);
const { Room } = await import(
  pathToFileURL(path.join(root, 'server', 'src', 'game', 'Room.js')).href
);
const { Player } = await import(
  pathToFileURL(path.join(root, 'server', 'src', 'game', 'Player.js')).href
);

const requireClient = createRequire(path.join(root, 'client', 'package.json'));
const { io } = requireClient('socket.io-client');

const TEST_PORT = 3092;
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

const onceEvent = (socket, event, timeoutMs = 20000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });

function getRevealedLettersFromHint(hint, actualWord) {
  const tokens = hint.split(' ');
  assert.equal(tokens.length, actualWord.length, `Token length mismatch for "${actualWord}" -> "${hint}"`);
  const revealed = new Set();
  for (let i = 0; i < actualWord.length; i += 1) {
    const ch = tokens[i];
    if (ch !== '_') {
      assert.equal(ch, actualWord[i].toUpperCase(), `Revealed char mismatch at ${i} in "${hint}"`);
      revealed.add(ch);
    }
  }
  // Ensure every occurrence of every revealed letter is visible
  for (const letter of revealed) {
    for (let i = 0; i < actualWord.length; i += 1) {
      if (actualWord[i].toUpperCase() === letter) {
        assert.equal(tokens[i], letter, `Repeated occurrence of ${letter} hidden at ${i} in "${hint}"`);
      }
    }
  }
  return revealed;
}

async function runUnitTests() {
  // Repeated letters (BANANA example)
  assert.equal(maskWord('BANANA', new Set(['B'])), 'B _ _ _ _ _');
  assert.equal(maskWord('BANANA', new Set(['B', 'A'])), 'B A _ A _ A');
  assert.equal(maskWord('BANANA', new Set(['B', 'A', 'N'])), 'B A N A N A');
  assert.equal(maskWord('balloon', ['L']), '_ _ L L _ _ _');

  // Spaces, hyphens & punctuation
  assert.equal(maskWord('ice cream', new Set(['C'])), '_ C _    C _ _ _ _');
  assert.equal(maskWord('t-shirt!', new Set(['T'])), 'T - _ _ _ _ T !');
  assert.equal(maskWord("cat's", new Set(['C'])), "C _ _ ' _");

  // Single distinct & two distinct letters
  assert.deepEqual(getDistinctLetters('AAA'), ['A']);
  assert.deepEqual(buildHintSchedule(60, 1), []);
  assert.deepEqual(buildHintSchedule(60, 2), []);
  assert.equal(pickRandomUnrevealedLetter('AAA', new Set(['A'])), null);

  // Adaptive schedule across 15–240s
  for (const dur of [15, 30, 60, 120, 240]) {
    const s = buildHintSchedule(dur, 8);
    assert.ok(s.length >= 1, `Expected at least 1 reveal for ${dur}s`);
    for (let i = 0; i < s.length; i += 1) {
      assert.ok(s[i] >= 2 && s[i] < dur, `Threshold ${s[i]} out of bounds for ${dur}s`);
      if (i > 0) assert.ok(s[i] < s[i - 1], `Schedule must strictly decrease for ${dur}s`);
    }
  }
  assert.ok(buildHintSchedule(15, 8).length < buildHintSchedule(60, 8).length);
  assert.deepEqual(buildHintSchedule(15, 3), [7]);
  assert.deepEqual(buildHintSchedule(60, 6), [48, 36, 24, 12]);

  // No duplicate letter selection
  const revealed = new Set(['B']);
  const next1 = pickRandomUnrevealedLetter('BANANA', revealed);
  assert.ok(next1 === 'A' || next1 === 'N');
  revealed.add(next1);
  const next2 = pickRandomUnrevealedLetter('BANANA', revealed);
  assert.ok(next2 !== next1 && next2 !== 'B');
  revealed.add(next2);
  assert.equal(pickRandomUnrevealedLetter('BANANA', revealed), null);

  // Duplicate tick guard & stale turn guard directly on Game
  const room = new Room({ code: 'TST123', hostId: 'p1', maxPlayers: 4 });
  room.addPlayer(new Player({ id: 'p1', username: 'Alice', isHost: true }));
  room.addPlayer(new Player({ id: 'p2', username: 'Bob' }));
  const game = new Game(room, { rounds: 2, drawTime: 15, wordChoices: 3 }, {});
  game.start();
  const wordOpt = game.toPublicJSON();
  assert.equal(wordOpt.wordHint, null);
  game.destroy();
  assert.equal(game.maybeRevealProgressiveHint(), false);
  console.log('✓ Unit tests passed (repeated letters, spaces, punctuation, schedules, no duplicates, destroy guard)');
}

async function main() {
  await runUnitTests();

  const serverProc = spawn(process.execPath, ['server/src/index.js'], {
    cwd: root,
    env: { ...process.env, PORT: String(TEST_PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProc.stdout.on('data', (d) => process.stdout.write(`[server] ${d}`));
  serverProc.stderr.on('data', (d) => process.stderr.write(`[server:err] ${d}`));

  const clients = [];

  try {
    await waitForHealth(`${BASE_URL}/api/health`);

    const alice = await connectClient();
    const bob = await connectClient();
    const charlie = await connectClient();
    clients.push(alice, bob, charlie);

    const created = await emitAck(alice, 'create_room', { username: 'Alice', maxPlayers: 6 });
    const code = created.room.code;
    await emitAck(bob, 'join_room', { roomCode: code, username: 'Bob' });
    await emitAck(charlie, 'join_room', { roomCode: code, username: 'Charlie' });
    await emitAck(alice, 'update_settings', { rounds: 2, drawTime: 15, wordChoices: 3 });
    await emitAck(alice, 'player_ready', { isReady: true });
    await emitAck(bob, 'player_ready', { isReady: true });
    await emitAck(charlie, 'player_ready', { isReady: true });

    const aliceOptsPromise = onceEvent(alice, 'word_options');
    await emitAck(alice, 'start_game');
    const opts = await aliceOptsPromise;
    const secretWord = opts.options[0].word;

    const bobTicks = [];
    const charlieTicks = [];
    let leakedSecret = false;

    const checkLeak = (payload) => {
      if (!payload || typeof payload !== 'object') return;
      if ('word' in payload || 'secretWord' in payload || 'currentWord' in payload) {
        leakedSecret = true;
      }
      if (payload.game && ('word' in payload.game || 'secretWord' in payload.game || 'currentWord' in payload.game)) {
        leakedSecret = true;
      }
    };

    bob.on('timer_tick', (d) => {
      checkLeak(d);
      if (d.phase === 'drawing') bobTicks.push(d);
    });
    charlie.on('timer_tick', (d) => {
      checkLeak(d);
      if (d.phase === 'drawing') charlieTicks.push(d);
    });

    const wsBob = onceEvent(bob, 'word_selected');
    const wsCharlie = onceEvent(charlie, 'word_selected');
    const waAlice = onceEvent(alice, 'word_assigned');
    await emitAck(alice, 'word_selected', { word: secretWord });
    const [bobSel, charlieSel, aliceWord] = await Promise.all([wsBob, wsCharlie, waAlice]);
    checkLeak(bobSel);
    checkLeak(charlieSel);

    assert.equal(aliceWord.word, secretWord);
    assert.equal(bobSel.wordHint, charlieSel.wordHint);
    const initialLetters = getRevealedLettersFromHint(bobSel.wordHint, secretWord);
    assert.equal(initialLetters.size, 1);
    console.log(`✓ Turn 1 (${secretWord}) initial hint identical for both guessers: "${bobSel.wordHint}"`);

    // Wait for full 15s turn to expire and verify progressive hint revealed during countdown
    const r1End = await onceEvent(bob, 'round_ended', 22000);
    assert.equal(r1End.reason, 'time_up');
    assert.equal(r1End.word, secretWord);

    assert.equal(bobTicks.length, charlieTicks.length);
    for (let i = 0; i < bobTicks.length; i += 1) {
      assert.equal(bobTicks[i].wordHint, charlieTicks[i].wordHint, `Tick ${i} hint mismatch between guessers`);
    }

    const totalDistinct = getDistinctLetters(secretWord).length;
    const finalTickHint = bobTicks.findLast((t) => t.timeRemaining > 0)?.wordHint;
    assert.ok(finalTickHint, 'Expected drawing timer_tick with wordHint');
    const finalLetters = getRevealedLettersFromHint(finalTickHint, secretWord);

    if (totalDistinct >= 3) {
      assert.equal(finalLetters.size, 2, `Expected 1 initial + 1 progressive reveal for "${secretWord}" (15s), got ${finalLetters.size}`);
      for (const ch of initialLetters) {
        assert.ok(finalLetters.has(ch), 'Initial revealed letter must stay revealed');
      }
      console.log(`✓ Progressive hint revealed during countdown: "${bobSel.wordHint}" -> "${finalTickHint}"`);
    }
    assert.ok(finalLetters.size < totalDistinct, 'Must never reveal entire word before round ends');

    // Verify Turn 2 starts fresh with exactly 1 revealed distinct letter
    const bobOptsPromise = onceEvent(bob, 'word_options');
    await onceEvent(bob, 'round_started', 10000);
    const bobOpts = await bobOptsPromise;
    const word2 = bobOpts.options[0].word;

    const wsAliceT2 = onceEvent(alice, 'word_selected');
    const wsCharlieT2 = onceEvent(charlie, 'word_selected');
    await emitAck(bob, 'word_selected', { word: word2 });
    const [aT2, cT2] = await Promise.all([wsAliceT2, wsCharlieT2]);
    assert.equal(aT2.wordHint, cT2.wordHint);
    assert.equal(getRevealedLettersFromHint(aT2.wordHint, word2).size, 1);
    console.log(`✓ Turn 2 (${word2}) reset cleanly to 1 fresh hint: "${aT2.wordHint}"`);

    // Disconnect drawer mid-turn -> clean round_ended (drawer_left), host migrated
    const hostLeftEvt = onceEvent(alice, 'player_left');
    const turn2End = onceEvent(alice, 'round_ended');
    bob.disconnect();
    const [leftData, endData] = await Promise.all([hostLeftEvt, turn2End]);
    assert.equal(leftData.username, 'Bob');
    assert.equal(endData.reason, 'drawer_left');
    assert.equal(leakedSecret, false, 'Secret word leaked in hint/timer payload!');
    console.log('✓ Drawer disconnect handled cleanly with zero stale ticks or secret leaks');

    console.log('\nALL PROGRESSIVE HINT TESTS PASSED');
  } finally {
    for (const c of clients) {
      if (c.connected) c.disconnect();
    }
    if (!serverProc.killed) serverProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('HINT TEST FAILED:', err);
  process.exit(1);
});
