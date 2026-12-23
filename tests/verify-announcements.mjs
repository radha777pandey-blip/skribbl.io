import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const root = process.cwd();
const requireClient = createRequire(path.join(root, 'client', 'package.json'));
const { io } = requireClient('socket.io-client');

const TEST_PORT = 3093;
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

const onceEvent = (socket, event, timeoutMs = 8000) =>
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
    const otherHost = await connectClient();
    const outsider = await connectClient();
    clients.push(alice, bob, charlie, otherHost, outsider);

    // Outsider cannot send announcement
    const outRes = await emitAck(outsider, 'host_announcement', { text: 'Hi' });
    assert.equal(outRes.ok, false);
    assert.equal(outRes.error.code, 'NOT_IN_ROOM');

    // Room A: Alice (host), Bob, Charlie
    const roomA = await emitAck(alice, 'create_room', { username: 'Alice', maxPlayers: 6 });
    const codeA = roomA.room.code;
    await emitAck(bob, 'join_room', { roomCode: codeA, username: 'Bob' });
    await emitAck(charlie, 'join_room', { roomCode: codeA, username: 'Charlie' });

    // Room B: separate room to verify cross-room isolation
    const roomB = await emitAck(otherHost, 'create_room', { username: 'OtherHost', maxPlayers: 4 });
    const codeB = roomB.room.code;
    let roomBReceived = false;
    otherHost.on('host_announcement', () => {
      roomBReceived = true;
    });

    // Empty & oversized validation
    const emptyRes = await emitAck(alice, 'host_announcement', { text: '   ' });
    assert.equal(emptyRes.ok, false);
    assert.equal(emptyRes.error.code, 'EMPTY_ANNOUNCEMENT');

    const longRes = await emitAck(alice, 'host_announcement', { text: 'x'.repeat(151) });
    assert.equal(longRes.ok, false);
    assert.equal(longRes.error.code, 'ANNOUNCEMENT_TOO_LONG');
    console.log('✓ Empty and oversized (>150 chars) announcements rejected');

    // Non-host cannot send announcements even by manual emit
    const bobAttempt = await emitAck(bob, 'host_announcement', { text: 'I am not host' });
    assert.equal(bobAttempt.ok, false);
    assert.equal(bobAttempt.error.code, 'NOT_HOST');
    console.log('✓ Non-host manual host_announcement rejected (NOT_HOST)');

    // Host sends valid announcement (even with spoofed roomCode pointing at Room B!)
    const aAlice = onceEvent(alice, 'host_announcement');
    const aBob = onceEvent(bob, 'host_announcement');
    const aCharlie = onceEvent(charlie, 'host_announcement');
    const sent = await emitAck(alice, 'host_announcement', {
      roomCode: codeB,
      text: 'Welcome everyone! Next round starts soon.',
    });
    assert.equal(sent.ok, true);
    const [mA, mB, mC] = await Promise.all([aAlice, aBob, aCharlie]);
    assert.equal(mA.username, 'Alice');
    assert.equal(mA.text, 'Welcome everyone! Next round starts soon.');
    assert.equal(mB.text, mA.text);
    assert.equal(mC.text, mA.text);
    await wait(150);
    assert.equal(roomBReceived, false, 'Announcement leaked across rooms!');
    console.log('✓ Host announcement delivered to all Room A members and isolated from Room B');

    // Rate limiting blocks immediate spam from the same host
    const spamRes = await emitAck(alice, 'host_announcement', { text: 'Spam message!' });
    assert.equal(spamRes.ok, false);
    assert.equal(spamRes.error.code, 'RATE_LIMITED');
    console.log('✓ Rate limiting blocked rapid duplicate announcements (RATE_LIMITED)');

    // Start game & test host spoiler guard
    await emitAck(alice, 'player_ready', { isReady: true });
    await emitAck(bob, 'player_ready', { isReady: true });
    const optsPromise = onceEvent(alice, 'word_options');
    await emitAck(alice, 'start_game');
    const opts = await optsPromise;
    const secretWord = opts.options[0].word;
    await emitAck(alice, 'word_selected', { word: secretWord });

    // Wait for cooldown to expire before testing spoiler guard
    await wait(3100);
    const spoilerRes = await emitAck(alice, 'host_announcement', {
      text: `Remember it is ${secretWord}`,
    });
    assert.equal(spoilerRes.ok, false);
    assert.equal(spoilerRes.error.code, 'SPOILER_BLOCKED');
    console.log('✓ Secret word spoiler blocked inside host_announcement');

    // Disconnect Alice -> Bob becomes new host and CAN announce; Charlie still cannot!
    const bobHostEvt = onceEvent(bob, 'player_left');
    alice.disconnect();
    const leftData = await bobHostEvt;
    assert.equal(leftData.newHostId, bob.id);

    const charlieAfter = await emitAck(charlie, 'host_announcement', { text: 'Still not host' });
    assert.equal(charlieAfter.ok, false);
    assert.equal(charlieAfter.error.code, 'NOT_HOST');

    const bobAnnounceEvt = onceEvent(charlie, 'host_announcement');
    const bobAnnounce = await emitAck(bob, 'host_announcement', { text: 'I am the new host!' });
    assert.equal(bobAnnounce.ok, true);
    const receivedByCharlie = await bobAnnounceEvt;
    assert.equal(receivedByCharlie.username, 'Bob');
    assert.equal(receivedByCharlie.text, 'I am the new host!');
    console.log('✓ Host migration passed: new host (Bob) can announce, non-host (Charlie) still blocked');

    console.log('\nALL HOST ANNOUNCEMENT TESTS PASSED');
  } finally {
    for (const c of clients) {
      if (c.connected) c.disconnect();
    }
    if (!serverProc.killed) serverProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('ANNOUNCEMENT TEST FAILED:', err);
  process.exit(1);
});
