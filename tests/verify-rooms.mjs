import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const root = process.cwd();
const requireClient = createRequire(path.join(root, 'client', 'package.json'));
const { io } = requireClient('socket.io-client');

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

const TEST_PORT = 3099;
const BASE_URL = `http://localhost:${TEST_PORT}`;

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

const onceEvent = (socket, event, timeoutMs = 5000) =>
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
    const health = await waitForHealth(`${BASE_URL}/api/health`);
    assert.equal(health.status, 'ok');
    console.log('✓ GET /api/health OK');

    const host = await connectClient();
    const p2 = await connectClient();
    const p3 = await connectClient();
    clients.push(host, p2, p3);
    console.log('✓ 3 independent Socket.IO clients connected');

    // Validation errors on create_room
    const badUser = await emitAck(host, 'create_room', { username: 'A', maxPlayers: 4 });
    assert.equal(badUser.ok, false);
    assert.equal(badUser.error.code, 'INVALID_USERNAME');

    const badMaxLow = await emitAck(host, 'create_room', { username: 'Alice', maxPlayers: 1 });
    assert.equal(badMaxLow.ok, false);
    assert.equal(badMaxLow.error.code, 'INVALID_MAX_PLAYERS');

    const badMaxHigh = await emitAck(host, 'create_room', { username: 'Alice', maxPlayers: 21 });
    assert.equal(badMaxHigh.ok, false);
    assert.equal(badMaxHigh.error.code, 'INVALID_MAX_PLAYERS');
    console.log('✓ create_room validation checks passed');

    // Create room with maxPlayers = 2
    const hostJoinedEvt = onceEvent(host, 'player_joined');
    const created = await emitAck(host, 'create_room', { username: 'Alice', maxPlayers: 2 });
    assert.equal(created.ok, true);
    assert.match(created.room.code, /^[A-Z0-9]{6}$/);
    assert.equal(created.room.hostId, host.id);
    assert.equal(created.room.maxPlayers, 2);
    assert.equal(created.room.playerCount, 1);
    await hostJoinedEvt;
    const roomCode = created.room.code;
    console.log(`✓ Room created: ${roomCode} (host: Alice, max: 2)`);

    // Nonexistent room
    const errEventPromise = onceEvent(p2, 'room_error');
    const missing = await emitAck(p2, 'join_room', { roomCode: 'ZZZZZZ', username: 'Bob' });
    assert.equal(missing.ok, false);
    assert.equal(missing.error.code, 'ROOM_NOT_FOUND');
    const errPayload = await errEventPromise;
    assert.equal(errPayload.code, 'ROOM_NOT_FOUND');
    console.log('✓ Nonexistent room rejected & room_error emitted');

    // Duplicate username (case-insensitive)
    const dup = await emitAck(p2, 'join_room', { roomCode, username: 'alice' });
    assert.equal(dup.ok, false);
    assert.equal(dup.error.code, 'DUPLICATE_USERNAME');
    console.log('✓ Duplicate username rejected (case-insensitive)');

    // Second player joins
    const hostSeesP2 = onceEvent(host, 'player_joined');
    const joined = await emitAck(p2, 'join_room', { roomCode, username: 'Bob' });
    assert.equal(joined.ok, true);
    assert.equal(joined.room.playerCount, 2);
    const p2Notice = await hostSeesP2;
    assert.equal(p2Notice.player.username, 'Bob');
    console.log('✓ Second player joined & host notified via player_joined');

    // Third player blocked (room full)
    const full = await emitAck(p3, 'join_room', { roomCode, username: 'Charlie' });
    assert.equal(full.ok, false);
    assert.equal(full.error.code, 'ROOM_FULL');
    console.log('✓ Full room rejected third player');

    // Host cannot start with 0 ready players
    const start0 = await emitAck(host, 'start_game');
    assert.equal(start0.ok, false);
    assert.equal(start0.error.code, 'CANNOT_START');

    // Bob readies up -> both see update
    const hostSeesReady = onceEvent(host, 'player_ready');
    const p2Ready = await emitAck(p2, 'player_ready', { isReady: true });
    assert.equal(p2Ready.ok, true);
    assert.equal(p2Ready.room.readyCount, 1);
    const readyEvt = await hostSeesReady;
    assert.equal(readyEvt.isReady, true);
    assert.equal(readyEvt.playerId, p2.id);
    console.log('✓ Ready toggle broadcast verified');

    // Non-host cannot start
    const nonHostStart = await emitAck(p2, 'start_game');
    assert.equal(nonHostStart.ok, false);
    assert.equal(nonHostStart.error.code, 'NOT_HOST');
    console.log('✓ Non-host start_game rejected');

    // Host cannot start with only 1 ready
    const start1 = await emitAck(host, 'start_game');
    assert.equal(start1.ok, false);
    assert.equal(start1.error.code, 'CANNOT_START');
    console.log('✓ Host start_game rejected when <2 players ready');

    // Host readies up -> readyCount === 2, canStart === true
    const hostReady = await emitAck(host, 'player_ready', { isReady: true });
    assert.equal(hostReady.ok, true);
    assert.equal(hostReady.room.readyCount, 2);
    assert.equal(hostReady.room.canStart, true);

    // Host starts game -> both receive start_game
    const p2SeesStart = onceEvent(p2, 'start_game');
    const started = await emitAck(host, 'start_game');
    assert.equal(started.ok, true);
    assert.equal(started.room.status, 'started');
    const startEvt = await p2SeesStart;
    assert.equal(startEvt.room.status, 'started');
    console.log('✓ Game started & broadcast to all players');

    // Disconnect host -> Bob becomes new host via player_left
    const p2SeesLeave = onceEvent(p2, 'player_left');
    host.disconnect();
    const leaveEvt = await p2SeesLeave;
    assert.equal(leaveEvt.username, 'Alice');
    assert.equal(leaveEvt.newHostId, p2.id);
    console.log('✓ Host disconnect reassigned host to Bob via player_left');

    // Disconnect last player -> room cleaned up
    p2.disconnect();
    await wait(250);
    const rejoin = await emitAck(p3, 'join_room', { roomCode, username: 'Charlie' });
    assert.equal(rejoin.ok, false);
    assert.equal(rejoin.error.code, 'ROOM_NOT_FOUND');
    console.log('✓ Empty room cleaned up automatically');

    console.log('\nALL BACKEND ROOM & LOBBY TESTS PASSED');
  } finally {
    for (const c of clients) {
      if (c.connected) c.disconnect();
    }
    if (!serverProc.killed) serverProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
