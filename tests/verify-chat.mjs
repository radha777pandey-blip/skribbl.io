import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const root = process.cwd();
const requireClient = createRequire(path.join(root, 'client', 'package.json'));
const { io } = requireClient('socket.io-client');

const TEST_PORT = 3096;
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

const onceEvent = (socket, event, timeoutMs = 10000) =>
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
    await waitForHealth(`${BASE_URL}/api/health`);

    const alice = await connectClient();
    const bob = await connectClient();
    const charlie = await connectClient();
    const outsider = await connectClient();
    clients.push(alice, bob, charlie, outsider);

    // Outsider cannot broadcast chat_message
    const outsiderRes = await emitAck(outsider, 'chat_message', { text: 'hello' });
    assert.equal(outsiderRes.ok, false);
    assert.equal(outsiderRes.error.code, 'NOT_IN_ROOM');
    console.log('✓ Outsider blocked from sending chat_message');

    // Create room with 3 players
    const created = await emitAck(alice, 'create_room', { username: 'Alice', maxPlayers: 6 });
    const code = created.room.code;
    await emitAck(bob, 'join_room', { roomCode: code, username: 'Bob' });
    await emitAck(charlie, 'join_room', { roomCode: code, username: 'Charlie' });
    await emitAck(alice, 'update_settings', { rounds: 2, drawTime: 30, wordChoices: 3 });
    await emitAck(alice, 'player_ready', { isReady: true });
    await emitAck(bob, 'player_ready', { isReady: true });
    await emitAck(charlie, 'player_ready', { isReady: true });

    // Start game -> select word
    const optsPromise = onceEvent(alice, 'word_options');
    await emitAck(alice, 'start_game');
    const opts = await optsPromise;
    const secretWord = opts.options[0].word;
    await emitAck(alice, 'word_selected', { word: secretWord });

    // Empty / whitespace chat rejected
    const emptyChat = await emitAck(bob, 'chat_message', { text: '   ' });
    assert.equal(emptyChat.ok, false);
    assert.equal(emptyChat.error.code, 'EMPTY_MESSAGE');

    // Oversized chat (>120 chars) rejected
    const longChat = await emitAck(bob, 'chat_message', { text: 'a'.repeat(121) });
    assert.equal(longChat.ok, false);
    assert.equal(longChat.error.code, 'MESSAGE_TOO_LONG');
    console.log('✓ Empty and oversized chat messages rejected');

    // Normal chat message synced to all 3 players
    const cAlice = onceEvent(alice, 'chat_message');
    const cBob = onceEvent(bob, 'chat_message');
    const cCharlie = onceEvent(charlie, 'chat_message');
    const sent = await emitAck(bob, 'chat_message', { text: 'Nice drawing!' });
    assert.equal(sent.ok, true);
    const [mA, mB, mC] = await Promise.all([cAlice, cBob, cCharlie]);
    assert.equal(mA.username, 'Bob');
    assert.equal(mA.text, 'Nice drawing!');
    assert.equal(mB.text, 'Nice drawing!');
    assert.equal(mC.text, 'Nice drawing!');
    console.log('✓ Valid chat_message broadcast to all 3 players');

    // Spoiler blocking in chat_message (both drawer and guesser)
    let spoilerLeaked = false;
    charlie.on('chat_message', (msg) => {
      if (msg.text.toLowerCase().includes(secretWord.toLowerCase())) {
        spoilerLeaked = true;
      }
    });

    const drawerSpoiler = await emitAck(alice, 'chat_message', {
      text: `Hint: it is ${secretWord.toUpperCase()}`,
    });
    assert.equal(drawerSpoiler.ok, false);
    assert.equal(drawerSpoiler.error.code, 'SPOILER_BLOCKED');

    const guesserSpoiler = await emitAck(bob, 'chat_message', {
      text: secretWord,
    });
    assert.equal(guesserSpoiler.ok, false);
    assert.equal(guesserSpoiler.error.code, 'SPOILER_BLOCKED');
    await wait(150);
    assert.equal(spoilerLeaked, false);
    console.log('✓ Secret-word spoilers blocked from chat_message');

    // Drawer disconnect mid-game -> host reassigned & round ends with reason drawer_left
    const bobLeftEvt = onceEvent(bob, 'player_left');
    const bobRoundEnd = onceEvent(bob, 'round_ended');
    alice.disconnect();
    const [leftData, roundEndData] = await Promise.all([bobLeftEvt, bobRoundEnd]);
    assert.equal(leftData.username, 'Alice');
    assert.equal(leftData.newHostId, bob.id);
    assert.equal(roundEndData.reason, 'drawer_left');
    console.log('✓ Mid-game host/drawer disconnect reassigned host & ended turn cleanly');

    // Second disconnect leaves only 1 player -> game_over (not_enough_players)
    const charlieGameOver = onceEvent(charlie, 'game_over');
    bob.disconnect();
    const gameOverData = await charlieGameOver;
    assert.equal(gameOverData.reason, 'not_enough_players');
    console.log('✓ Fewer than 2 remaining players ended game cleanly (not_enough_players)');

    console.log('\nALL CHAT, SPOILER-GUARD & DISCONNECT TESTS PASSED');
  } finally {
    for (const c of clients) {
      if (c.connected) c.disconnect();
    }
    if (!serverProc.killed) serverProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('CHAT TEST FAILED:', err);
  process.exit(1);
});
