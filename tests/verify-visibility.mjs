import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const root = process.cwd();
const requireClient = createRequire(path.join(root, 'client', 'package.json'));
const { io } = requireClient('socket.io-client');

const TEST_PORT = 3094;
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

    const hostPub = await connectClient();
    const hostPriv = await connectClient();
    const p2 = await connectClient();
    const p3 = await connectClient();
    const browser = await connectClient();
    clients.push(hostPub, hostPriv, p2, p3, browser);

    // Track every public_rooms_updated broadcast received by browser
    const broadcasts = [];
    browser.on('public_rooms_updated', ({ rooms }) => {
      broadcasts.push(rooms);
    });

    // Initially empty
    const initial = await emitAck(browser, 'get_public_rooms');
    assert.equal(initial.ok, true);
    assert.deepEqual(initial.rooms, []);
    console.log('✓ Initial public rooms list is empty');

    // Invalid visibility rejected
    const badVis = await emitAck(hostPub, 'create_room', {
      username: 'Alice',
      maxPlayers: 4,
      visibility: 'secret',
    });
    assert.equal(badVis.ok, false);
    assert.equal(badVis.error.code, 'INVALID_VISIBILITY');
    console.log('✓ Invalid visibility rejected');

    // Create PUBLIC room (maxPlayers = 2) -> broadcast includes it
    const pubCreatedEvt = onceEvent(browser, 'public_rooms_updated');
    const pubRes = await emitAck(hostPub, 'create_room', {
      username: 'Alice',
      maxPlayers: 2,
      visibility: 'public',
    });
    assert.equal(pubRes.ok, true);
    assert.equal(pubRes.room.visibility, 'public');
    const pubCode = pubRes.room.code;

    const pubList1 = await pubCreatedEvt;
    assert.equal(pubList1.rooms.length, 1);
    assert.equal(pubList1.rooms[0].code, pubCode);
    assert.equal(pubList1.rooms[0].playerCount, 1);
    assert.equal(pubList1.rooms[0].maxPlayers, 2);
    assert.equal(pubList1.rooms[0].status, 'lobby');
    console.log(`✓ Public room created (${pubCode}) and broadcast in public list`);

    // Create PRIVATE room -> NEVER appears in public listing
    const privRes = await emitAck(hostPriv, 'create_room', {
      username: 'Priya',
      maxPlayers: 4,
      visibility: 'private',
    });
    assert.equal(privRes.ok, true);
    assert.equal(privRes.room.visibility, 'private');
    const privCode = privRes.room.code;

    await wait(150);
    const listAfterPriv = await emitAck(browser, 'get_public_rooms');
    assert.equal(listAfterPriv.rooms.length, 1);
    assert.equal(listAfterPriv.rooms[0].code, pubCode);
    assert.ok(
      broadcasts.every((rooms) => rooms.every((r) => r.code !== privCode)),
      'Private room leaked into public_rooms_updated broadcast!'
    );
    console.log(`✓ Private room created (${privCode}) and never exposed in public listing`);

    // Private room rejected if joining via public list action
    const privViaPublic = await emitAck(p2, 'join_room', {
      roomCode: privCode,
      username: 'Bob',
      fromPublicList: true,
    });
    assert.equal(privViaPublic.ok, false);
    assert.equal(privViaPublic.error.code, 'ROOM_PRIVATE');
    console.log('✓ Joining private room via public list flag rejected (ROOM_PRIVATE)');

    // Invalid private room code rejected
    const invalidCode = await emitAck(p2, 'join_room', {
      roomCode: 'ZZZZZZ',
      username: 'Bob',
    });
    assert.equal(invalidCode.ok, false);
    assert.equal(invalidCode.error.code, 'ROOM_NOT_FOUND');
    console.log('✓ Invalid private room code rejected (ROOM_NOT_FOUND)');

    // Join private room with valid code / invite link flow
    const privJoin = await emitAck(p2, 'join_room', {
      roomCode: privCode,
      username: 'Bob',
    });
    assert.equal(privJoin.ok, true);
    assert.equal(privJoin.room.visibility, 'private');
    assert.equal(privJoin.room.playerCount, 2);
    console.log('✓ Player joined private room using valid code');

    // Join public room from public listing -> fills room (2/2), so it is removed from public listing!
    const pubFullEvt = onceEvent(browser, 'public_rooms_updated');
    const pubJoin = await emitAck(p3, 'join_room', {
      roomCode: pubCode,
      username: 'Charlie',
      fromPublicList: true,
    });
    assert.equal(pubJoin.ok, true);
    assert.equal(pubJoin.room.playerCount, 2);
    const pubListAfterFull = await pubFullEvt;
    assert.equal(pubListAfterFull.rooms.length, 0);
    console.log('✓ Public room filled (2/2) and automatically removed from public listing');

    // Full room rejects additional player
    const fullReject = await emitAck(browser, 'join_room', {
      roomCode: pubCode,
      username: 'David',
    });
    assert.equal(fullReject.ok, false);
    assert.equal(fullReject.error.code, 'ROOM_FULL');
    console.log('✓ Full room rejected additional player (ROOM_FULL)');

    // Start game in public room -> remains hidden and rejects joins (GAME_ALREADY_STARTED)
    await emitAck(hostPub, 'player_ready', { isReady: true });
    await emitAck(p3, 'player_ready', { isReady: true });
    const startRes = await emitAck(hostPub, 'start_game');
    assert.equal(startRes.ok, true);
    assert.equal((await emitAck(browser, 'get_public_rooms')).rooms.length, 0);
    const startedReject = await emitAck(browser, 'join_room', {
      roomCode: pubCode,
      username: 'David',
    });
    assert.equal(startedReject.ok, false);
    assert.equal(startedReject.error.code, 'GAME_ALREADY_STARTED');
    console.log('✓ Started public room hidden and rejects new joins (GAME_ALREADY_STARTED)');

    // Disconnect p3 from public room -> hostPub left alone -> game_over; play_again returns to lobby & re-lists!
    await emitAck(p3, 'leave_room');
    await wait(100);
    const reListEvt = onceEvent(browser, 'public_rooms_updated');
    const backToLobby = await emitAck(hostPub, 'play_again');
    assert.equal(backToLobby.ok, true);
    const reListed = await reListEvt;
    assert.equal(reListed.rooms.length, 1);
    assert.equal(reListed.rooms[0].code, pubCode);
    console.log('✓ Public room re-appeared in public list after returning to lobby');

    // Delete empty public room -> removed from public list in real time
    const deletedEvt = onceEvent(browser, 'public_rooms_updated');
    hostPub.disconnect();
    const afterDelete = await deletedEvt;
    assert.equal(afterDelete.rooms.length, 0);
    console.log('✓ Deleted empty public room removed from public listing');

    console.log('\nALL PUBLIC & PRIVATE ROOM TESTS PASSED');
  } finally {
    for (const c of clients) {
      if (c.connected) c.disconnect();
    }
    if (!serverProc.killed) serverProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('VISIBILITY TEST FAILED:', err);
  process.exit(1);
});
