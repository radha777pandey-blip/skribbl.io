import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const requireClient = createRequire(path.join(root, 'client', 'package.json'));
const { io } = requireClient('socket.io-client');

const { Game, validateGameSettings } = await import(
  pathToFileURL(path.join(root, 'server', 'src', 'game', 'Game.js')).href
);
const { Room } = await import(
  pathToFileURL(path.join(root, 'server', 'src', 'game', 'Room.js')).href
);
const { Player } = await import(
  pathToFileURL(path.join(root, 'server', 'src', 'game', 'Player.js')).href
);
const { CanvasState } = await import(
  pathToFileURL(path.join(root, 'server', 'src', 'game', 'CanvasState.js')).href
);

const TEST_PORT = 3100;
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
    await wait(200);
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

const emitAck = (socket, event, payload = {}, timeoutMs = 5000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for ack on ${event}`)),
      timeoutMs
    );
    socket.emit(event, payload, (res) => {
      clearTimeout(timer);
      resolve(res);
    });
  });

const onceEvent = (socket, event, timeoutMs = 12000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for ${event}`)),
      timeoutMs
    );
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });

function runUnitChecks() {
  // validateGameSettings rejects malformed inputs
  for (const bad of [null, undefined, [], 'bad', 42, true]) {
    const res = validateGameSettings(bad);
    assert.equal(res.ok, false, `Expected validateGameSettings(${JSON.stringify(bad)}) to fail`);
    assert.equal(res.error.code, 'INVALID_SETTINGS');
  }

  // CanvasState rejects malformed payloads cleanly
  const canvas = new CanvasState();
  for (const bad of [null, undefined, [], 'bad', 42, true]) {
    assert.equal(canvas.startStroke('p1', bad).error.code, 'INVALID_PAYLOAD');
    assert.equal(canvas.appendPoints('p1', bad).error.code, 'INVALID_PAYLOAD');
    assert.equal(canvas.endStroke('p1', bad).error.code, 'INVALID_PAYLOAD');
    assert.equal(canvas.addCompleteStroke('p1', bad).error.code, 'INVALID_PAYLOAD');
  }

  // Tie for 1st place: Alice=400, Bob=400, Charlie=325 -> ranks 1, 1, 3
  const makeTieGame = (scores) => {
    const room = new Room({ code: 'TIE123', hostId: 'a', maxPlayers: 4 });
    const a = new Player({ id: 'a', username: 'Alice', isHost: true });
    const b = new Player({ id: 'b', username: 'Bob' });
    const c = new Player({ id: 'c', username: 'Charlie' });
    a.joinedAt = 1;
    b.joinedAt = 2;
    c.joinedAt = 3;
    a.addScore(scores[0]);
    b.addScore(scores[1]);
    c.addScore(scores[2]);
    room.addPlayer(a);
    room.addPlayer(b);
    room.addPlayer(c);
    let captured = null;
    const game = new Game(room, { rounds: 2, drawTime: 30, wordChoices: 3 }, {
      onGameOver: (payload) => {
        captured = payload;
      },
    });
    room.attachGame(game);
    game.endGame('completed');
    return captured;
  };

  const firstTie = makeTieGame([400, 400, 325]);
  assert.equal(firstTie.isTie, true);
  assert.equal(firstTie.winner, null);
  assert.deepEqual(firstTie.winners.map((w) => w.username), ['Alice', 'Bob']);
  assert.deepEqual(
    firstTie.leaderboard.map((p) => [p.username, p.score, p.rank]),
    [
      ['Alice', 400, 1],
      ['Bob', 400, 1],
      ['Charlie', 325, 3],
    ]
  );

  // Tie for 2nd place: Alice=425, Bob=350, Charlie=350 -> ranks 1, 2, 2
  const secondTie = makeTieGame([425, 350, 350]);
  assert.equal(secondTie.isTie, false);
  assert.equal(secondTie.winner.username, 'Alice');
  assert.deepEqual(secondTie.winners.map((w) => w.username), ['Alice']);
  assert.deepEqual(
    secondTie.leaderboard.map((p) => [p.username, p.score, p.rank]),
    [
      ['Alice', 425, 1],
      ['Bob', 350, 2],
      ['Charlie', 350, 2],
    ]
  );

  // Distinct scores: Alice=400, Bob=300, Charlie=200 -> ranks 1, 2, 3
  const noTie = makeTieGame([400, 300, 200]);
  assert.equal(noTie.isTie, false);
  assert.equal(noTie.winner.username, 'Alice');
  assert.deepEqual(
    noTie.leaderboard.map((p) => p.rank),
    [1, 2, 3]
  );

  console.log('✓ Unit checks passed: validateGameSettings, CanvasState, 1st/2nd tie ranking');
}

async function main() {
  runUnitChecks();

  const serverProc = spawn(process.execPath, ['server/src/index.js'], {
    cwd: root,
    env: { ...process.env, PORT: String(TEST_PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverStderr = '';
  serverProc.stderr.on('data', (d) => {
    serverStderr += d.toString();
    process.stderr.write(`[server:err] ${d}`);
  });

  const clients = [];

  try {
    await waitForHealth(`${BASE_URL}/api/health`);

    const alice = await connectClient();
    const bob = await connectClient();
    clients.push(alice, bob);

    // 1. Test null, array, and primitive payloads against all unauthenticated/lobby events
    const badPayloads = [null, [], 'str', 123, true];
    const outerEvents = [
      'system:ping',
      'create_room',
      'join_room',
      'update_settings',
      'player_ready',
      'start_game',
      'word_selected',
      'guess',
      'chat_message',
      'host_announcement',
      'draw_start',
      'draw_move',
      'draw_end',
      'draw_data',
    ];

    for (const evt of outerEvents) {
      for (const bad of badPayloads) {
        const res = await emitAck(alice, evt, bad);
        assert.equal(res.ok, false, `Expected ${evt}(${JSON.stringify(bad)}) to fail`);
        assert.equal(
          res.error.code,
          'INVALID_PAYLOAD',
          `Expected INVALID_PAYLOAD for ${evt}(${JSON.stringify(bad)}), got ${res.error.code}`
        );
      }
    }

    // Confirm server stayed alive after malformed unauthenticated requests
    const healthAfterOuter = await fetch(`${BASE_URL}/api/health`);
    assert.equal(healthAfterOuter.status, 200);
    console.log('✓ All 14 events rejected null/array/primitive payloads with INVALID_PAYLOAD (server survived)');

    // 2. Create room & test nested malformed settings + play_again in lobby
    const created = await emitAck(alice, 'create_room', { username: 'Alice', maxPlayers: 4 });
    assert.equal(created.ok, true);
    const code = created.room.code;

    const badSettingsNull = await emitAck(alice, 'update_settings', { settings: null });
    assert.equal(badSettingsNull.ok, false);
    assert.equal(badSettingsNull.error.code, 'INVALID_SETTINGS');

    const badSettingsArr = await emitAck(alice, 'update_settings', { settings: [] });
    assert.equal(badSettingsArr.ok, false);
    assert.equal(badSettingsArr.error.code, 'INVALID_SETTINGS');

    const lobbyPlayAgain = await emitAck(alice, 'play_again');
    assert.equal(lobbyPlayAgain.ok, false);
    assert.equal(lobbyPlayAgain.error.code, 'INVALID_PHASE');
    console.log('✓ Nested malformed settings rejected; play_again rejected in lobby (INVALID_PHASE)');

    // 3. Join Bob, start game, test null payloads AS room member / host / drawer
    await emitAck(bob, 'join_room', { roomCode: code, username: 'Bob' });
    await emitAck(alice, 'update_settings', { rounds: 2, drawTime: 15, wordChoices: 3 });
    await emitAck(alice, 'player_ready', { isReady: true });
    await emitAck(bob, 'player_ready', { isReady: true });

    const aliceOptsP = onceEvent(alice, 'word_options');
    await emitAck(alice, 'start_game');
    const aliceOpts = await aliceOptsP;

    // play_again rejected during word_selection
    const midSelPlayAgain = await emitAck(alice, 'play_again');
    assert.equal(midSelPlayAgain.ok, false);
    assert.equal(midSelPlayAgain.error.code, 'INVALID_PHASE');

    // Select word and verify play_again rejected during drawing
    await emitAck(alice, 'word_selected', { word: aliceOpts.options[0].word });
    const midDrawPlayAgain = await emitAck(alice, 'play_again');
    assert.equal(midDrawPlayAgain.ok, false);
    assert.equal(midDrawPlayAgain.error.code, 'INVALID_PHASE');
    console.log('✓ play_again rejected during word_selection and drawing (INVALID_PHASE)');

    // Drawer & host null payload checks inside active drawing phase
    for (const evt of [
      'word_selected',
      'guess',
      'chat_message',
      'host_announcement',
      'draw_start',
      'draw_move',
      'draw_end',
      'draw_data',
    ]) {
      const res = await emitAck(alice, evt, null);
      assert.equal(res.ok, false);
      assert.equal(res.error.code, 'INVALID_PAYLOAD');
    }

    // Confirm server is still healthy and responsive right after active-game null requests
    const healthAfterDraw = await fetch(`${BASE_URL}/api/health`);
    assert.equal(healthAfterDraw.status, 200);
    const validChat = await emitAck(bob, 'chat_message', { text: 'Still alive!' });
    assert.equal(validChat.ok, true);
    console.log('✓ Active-game null payloads rejected cleanly; server remained operational');

    // 4. End game naturally via player disconnect (<2 players -> game_over) and verify play_again accepted
    const gameOverP = onceEvent(alice, 'game_over', 8000);
    bob.disconnect();
    const go = await gameOverP;
    assert.equal(go.reason, 'not_enough_players');
    assert.equal(go.isTie, false);
    assert.equal(go.winner.username, 'Alice');
    assert.deepEqual(go.winners.map((w) => w.username), ['Alice']);

    const afterGameOver = await emitAck(alice, 'play_again');
    assert.equal(afterGameOver.ok, true);
    assert.equal(afterGameOver.room.status, 'lobby');
    console.log('✓ play_again accepted after game_over and returned room to lobby');

    assert.equal(serverStderr.length, 0, `Expected 0 stderr bytes, got: ${serverStderr}`);
    console.log('✓ Zero server stderr errors logged');

    console.log('\nALL SECURITY, PAYLOAD, PLAY_AGAIN & TIE-RANKING TESTS PASSED');
  } finally {
    for (const c of clients) {
      if (c.connected) c.disconnect();
    }
    if (!serverProc.killed) serverProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('SECURITY & FIXES TEST FAILED:', err);
  process.exit(1);
});
