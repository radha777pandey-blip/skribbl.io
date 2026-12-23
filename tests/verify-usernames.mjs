import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const { RoomManager } = await import(
  pathToFileURL(path.join(root, 'server', 'src', 'game', 'RoomManager.js')).href
);

// Stub ROOM_CONFIG import for direct frontend validation parity check
const requireClient = createRequire(path.join(root, 'client', 'package.json'));
const { io } = requireClient('socket.io-client');

const TEST_PORT = 3095;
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

const VALID_CASES = [
  { input: 'Radha123', expected: 'Radha123' },
  { input: 'Player_07', expected: 'Player_07' },
  { input: '  Alice  ', expected: 'Alice' },
  { input: 'A12', expected: 'A12' },
  { input: '_x_', expected: '_x_' },
  { input: 'abcdefghijklmnop', expected: 'abcdefghijklmnop' }, // 16 chars
  { input: '123456789a', expected: '123456789a' },
];

const INVALID_CASES = [
  { input: '', expectedError: 'Username must be 3–16 characters.' },
  { input: '   ', expectedError: 'Username must be 3–16 characters.' },
  { input: 'ab', expectedError: 'Username must be 3–16 characters.' },
  { input: '  ab  ', expectedError: 'Username must be 3–16 characters.' },
  { input: 'abcdefghijklmnopq', expectedError: 'Username must be 3–16 characters.' }, // 17 chars
  { input: '9876543210', expectedError: 'Username must contain at least one letter.' },
  { input: '12345', expectedError: 'Username must contain at least one letter.' },
  { input: '___', expectedError: 'Username must contain at least one letter.' },
  { input: '987_654', expectedError: 'Username must contain at least one letter.' },
  { input: '+919876543210', expectedError: 'Only letters, numbers and underscores are allowed.' },
  { input: '987-654-3210', expectedError: 'Only letters, numbers and underscores are allowed.' },
  { input: 'Alice!', expectedError: 'Only letters, numbers and underscores are allowed.' },
  { input: 'John Doe', expectedError: 'Only letters, numbers and underscores are allowed.' },
  { input: 'user@name', expectedError: 'Only letters, numbers and underscores are allowed.' },
];

async function main() {
  // 1. Unit checks on RoomManager.validateUsername
  const rm = new RoomManager();
  for (const tc of VALID_CASES) {
    const res = rm.validateUsername(tc.input);
    assert.equal(res.ok, true, `Expected "${tc.input}" to be valid`);
    assert.equal(res.value, tc.expected);
  }
  for (const tc of INVALID_CASES) {
    const res = rm.validateUsername(tc.input);
    assert.equal(res.ok, false, `Expected "${tc.input}" to be invalid`);
    assert.equal(res.error.code, 'INVALID_USERNAME');
    assert.equal(res.error.message, tc.expectedError);
  }
  console.log(`✓ Unit validation passed (${VALID_CASES.length} valid, ${INVALID_CASES.length} invalid cases)`);

  // 2. Socket.IO integration checks on create_room and join_room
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

    const host = await connectClient();
    const p2 = await connectClient();
    const p3 = await connectClient();
    clients.push(host, p2, p3);

    // Reject invalid usernames on create_room directly over Socket.IO
    for (const tc of INVALID_CASES) {
      const res = await emitAck(host, 'create_room', { username: tc.input, maxPlayers: 4 });
      assert.equal(res.ok, false, `create_room should reject "${tc.input}"`);
      assert.equal(res.error.code, 'INVALID_USERNAME');
      assert.equal(res.error.message, tc.expectedError);
    }
    console.log('✓ Socket.IO create_room rejected all invalid usernames');

    // Accept valid trimmed username Radha123
    const created = await emitAck(host, 'create_room', { username: '  Radha123  ', maxPlayers: 4 });
    assert.equal(created.ok, true);
    assert.equal(created.room.players[0].username, 'Radha123');
    const code = created.room.code;

    // Reject invalid usernames on join_room directly over Socket.IO
    for (const tc of INVALID_CASES) {
      const res = await emitAck(p2, 'join_room', { roomCode: code, username: tc.input });
      assert.equal(res.ok, false, `join_room should reject "${tc.input}"`);
      assert.equal(res.error.code, 'INVALID_USERNAME');
      assert.equal(res.error.message, tc.expectedError);
    }
    console.log('✓ Socket.IO join_room rejected all invalid usernames');

    // Accept valid Player_07 on join_room
    const joined = await emitAck(p2, 'join_room', { roomCode: code, username: 'Player_07' });
    assert.equal(joined.ok, true);
    assert.ok(joined.room.players.some((p) => p.username === 'Player_07'));
    console.log('✓ Legitimate usernames "Radha123" (trimmed) and "Player_07" accepted');

    // Verify case-insensitive duplicate still works
    const dup = await emitAck(p3, 'join_room', { roomCode: code, username: 'radha123' });
    assert.equal(dup.ok, false);
    assert.equal(dup.error.code, 'DUPLICATE_USERNAME');
    console.log('✓ Duplicate username check preserved');

    console.log('\nALL USERNAME VALIDATION TESTS PASSED');
  } finally {
    for (const c of clients) {
      if (c.connected) c.disconnect();
    }
    if (!serverProc.killed) serverProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('USERNAME TEST FAILED:', err);
  process.exit(1);
});
