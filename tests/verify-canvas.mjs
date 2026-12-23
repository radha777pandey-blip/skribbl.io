import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const root = process.cwd();
const requireClient = createRequire(path.join(root, 'client', 'package.json'));
const { io } = requireClient('socket.io-client');

const TEST_PORT = 3097;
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

    // Room setup (3 players, 2 rounds, 30s draw time)
    const created = await emitAck(alice, 'create_room', { username: 'Alice', maxPlayers: 6 });
    const code = created.room.code;
    await emitAck(bob, 'join_room', { roomCode: code, username: 'Bob' });
    await emitAck(charlie, 'join_room', { roomCode: code, username: 'Charlie' });
    await emitAck(alice, 'update_settings', { rounds: 2, drawTime: 30, wordChoices: 3 });
    await emitAck(alice, 'player_ready', { isReady: true });
    await emitAck(bob, 'player_ready', { isReady: true });
    await emitAck(charlie, 'player_ready', { isReady: true });

    // Start game -> word_selection phase (drawing must be blocked!)
    const aliceOptsPromise = onceEvent(alice, 'word_options');
    await emitAck(alice, 'start_game');
    const aliceOpts = await aliceOptsPromise;
    const blockedBeforeWord = await emitAck(alice, 'draw_start', {
      id: 'early-1',
      tool: 'brush',
      color: '#ef4444',
      size: 6,
      point: { x: 0.2, y: 0.2 },
    });
    assert.equal(blockedBeforeWord.ok, false);
    assert.equal(blockedBeforeWord.error.code, 'NOT_DRAWER');
    console.log('✓ Drawing blocked during word_selection phase');

    // Outsider cannot read canvas history
    const outsiderHistory = await emitAck(outsider, 'canvas_history');
    assert.equal(outsiderHistory.ok, false);
    assert.equal(outsiderHistory.error.code, 'NOT_IN_ROOM');

    // Select word -> enter drawing phase
    const word1 = aliceOpts.options[0].word;
    await emitAck(alice, 'word_selected', { word: word1 });
    console.log(`✓ Round 1 drawing started (word: ${word1})`);

    // Track if drawer ever receives echoed stroke broadcasts
    let drawerEchoed = false;
    alice.on('draw_start', () => { drawerEchoed = true; });
    alice.on('draw_move', () => { drawerEchoed = true; });
    alice.on('draw_end', () => { drawerEchoed = true; });
    alice.on('draw_data', () => { drawerEchoed = true; });

    // Non-drawer permissions rejected on all canvas events
    for (const [label, evt, payload] of [
      ['draw_start', 'draw_start', { id: 'bad-1', tool: 'brush', color: '#0f172a', size: 6, point: { x: 0.5, y: 0.5 } }],
      ['draw_move', 'draw_move', { strokeId: 'bad-1', points: [{ x: 0.6, y: 0.6 }] }],
      ['draw_end', 'draw_end', { strokeId: 'bad-1' }],
      ['draw_data', 'draw_data', { id: 'bad-2', tool: 'brush', color: '#0f172a', size: 6, points: [{ x: 0.1, y: 0.1 }] }],
      ['draw_undo', 'draw_undo', {}],
      ['canvas_clear', 'canvas_clear', {}],
    ]) {
      const resBob = await emitAck(bob, evt, payload);
      assert.equal(resBob.ok, false, `Bob should be rejected for ${label}`);
      assert.equal(resBob.error.code, 'NOT_DRAWER');
    }
    console.log('✓ Non-drawer rejected on draw_start, draw_move, draw_end, draw_data, draw_undo, canvas_clear');

    // Malformed & oversized stroke validation
    assert.equal(
      (await emitAck(alice, 'draw_start', { id: 'x1', tool: 'spray', color: '#0f172a', size: 6, point: { x: 0.1, y: 0.1 } })).error.code,
      'INVALID_TOOL'
    );
    assert.equal(
      (await emitAck(alice, 'draw_start', { id: 'x2', tool: 'brush', color: 'red', size: 6, point: { x: 0.1, y: 0.1 } })).error.code,
      'INVALID_COLOR'
    );
    assert.equal(
      (await emitAck(alice, 'draw_start', { id: 'x3', tool: 'brush', color: '#ef4444', size: 99, point: { x: 0.1, y: 0.1 } })).error.code,
      'INVALID_SIZE'
    );
    assert.equal(
      (await emitAck(alice, 'draw_start', { id: 'x4', tool: 'brush', color: '#ef4444', size: 6, point: { x: 1.5, y: 0.1 } })).error.code,
      'INVALID_POINTS'
    );
    const hugeBatch = Array.from({ length: 81 }, (_, i) => ({ x: i / 100, y: 0.5 }));
    assert.equal(
      (await emitAck(alice, 'draw_start', { id: 'x5', tool: 'brush', color: '#ef4444', size: 6, points: hugeBatch })).error.code,
      'INVALID_POINTS'
    );
    console.log('✓ Malformed and oversized stroke payloads rejected');

    // Stroke 1 via draw_start -> draw_move -> draw_end
    const bobStart = onceEvent(bob, 'draw_start');
    const charlieStart = onceEvent(charlie, 'draw_start');
    const s1Start = await emitAck(alice, 'draw_start', {
      id: 'stroke-1',
      tool: 'brush',
      color: '#ef4444',
      size: 12,
      point: { x: 0.2, y: 0.3 },
    });
    assert.equal(s1Start.ok, true);
    const [bS, cS] = await Promise.all([bobStart, charlieStart]);
    assert.equal(bS.id, 'stroke-1');
    assert.equal(bS.color, '#ef4444');
    assert.equal(bS.size, 12);
    assert.equal(bS.playerId, alice.id);
    assert.deepEqual(bS.points, cS.points);

    const bobMove = onceEvent(bob, 'draw_move');
    const charlieMove = onceEvent(charlie, 'draw_move');
    await emitAck(alice, 'draw_move', {
      strokeId: 'stroke-1',
      points: [{ x: 0.3, y: 0.35 }, { x: 0.4, y: 0.4 }],
    });
    const [bM, cM] = await Promise.all([bobMove, charlieMove]);
    assert.equal(bM.strokeId, 'stroke-1');
    assert.deepEqual(bM.points, cM.points);

    // Check canvas_history includes mid-stroke active stroke!
    const midHistory = await emitAck(bob, 'canvas_history');
    assert.equal(midHistory.strokes.length, 1);
    assert.equal(midHistory.strokes[0].points.length, 3);

    const bobEnd = onceEvent(bob, 'draw_end');
    const charlieEnd = onceEvent(charlie, 'draw_end');
    await emitAck(alice, 'draw_end', {
      strokeId: 'stroke-1',
      points: [{ x: 0.5, y: 0.45 }],
    });
    const [bE, cE] = await Promise.all([bobEnd, charlieEnd]);
    assert.equal(bE.stroke.points.length, 4);
    assert.deepEqual(bE.stroke.points, cE.stroke.points);
    console.log('✓ draw_start / draw_move / draw_end synced identically to Player 2 & Player 3');

    // Stroke 2 via draw_data (eraser forces #ffffff)
    const bobData = onceEvent(bob, 'draw_data');
    const s2 = await emitAck(alice, 'draw_data', {
      id: 'stroke-2',
      tool: 'eraser',
      color: '#000000',
      size: 20,
      points: [{ x: 0.3, y: 0.35 }, { x: 0.35, y: 0.38 }],
    });
    assert.equal(s2.ok, true);
    assert.equal(s2.stroke.color, '#ffffff');
    const bD = await bobData;
    assert.equal(bD.color, '#ffffff');
    assert.equal(bD.tool, 'eraser');
    console.log('✓ Eraser stroke forced to #ffffff and synced via draw_data');

    // Undo removes last complete stroke (stroke-2) for all 3 players
    const uAlice = onceEvent(alice, 'draw_undo');
    const uBob = onceEvent(bob, 'draw_undo');
    const uCharlie = onceEvent(charlie, 'draw_undo');
    await emitAck(alice, 'draw_undo');
    const [uA, uB, uC] = await Promise.all([uAlice, uBob, uCharlie]);
    assert.equal(uA.removedStrokeId, 'stroke-2');
    assert.equal(uB.strokes.length, 1);
    assert.equal(uC.strokes[0].id, 'stroke-1');
    console.log('✓ draw_undo removed last stroke symmetrically across all 3 players');

    // canvas_history restores exact round drawing
    const histRes = await emitAck(charlie, 'canvas_history');
    assert.equal(histRes.ok, true);
    assert.equal(histRes.strokes.length, 1);
    assert.equal(histRes.strokes[0].id, 'stroke-1');
    console.log('✓ canvas_history restored exact ordered stroke history');

    // Clear canvas resets history across all 3 players
    const clrAlice = onceEvent(alice, 'canvas_clear');
    const clrBob = onceEvent(bob, 'canvas_clear');
    const clrCharlie = onceEvent(charlie, 'canvas_clear');
    await emitAck(alice, 'canvas_clear');
    await Promise.all([clrAlice, clrBob, clrCharlie]);
    assert.equal((await emitAck(bob, 'canvas_history')).strokes.length, 0);
    console.log('✓ canvas_clear cleared canvas across all 3 players');

    // Draw a stroke, end round via all_guessed, verify drawing blocked during round_end & history cleared on Turn 2
    await emitAck(alice, 'draw_data', {
      id: 'stroke-3',
      tool: 'brush',
      color: '#2563eb',
      size: 6,
      points: [{ x: 0.1, y: 0.1 }, { x: 0.8, y: 0.8 }],
    });

    const roundEndPromise = onceEvent(alice, 'round_ended');
    await emitAck(bob, 'guess', { text: word1 });
    await emitAck(charlie, 'guess', { text: word1 });
    await roundEndPromise;

    // Drawing blocked immediately on round_end, yet completed drawing still preserved in history during reveal!
    const blockedEnd = await emitAck(alice, 'draw_start', {
      id: 'after-end',
      tool: 'brush',
      color: '#0f172a',
      size: 6,
      point: { x: 0.5, y: 0.5 },
    });
    assert.equal(blockedEnd.ok, false);
    assert.equal(blockedEnd.error.code, 'NOT_DRAWER');
    assert.equal((await emitAck(bob, 'canvas_history')).strokes.length, 1);
    console.log('✓ Drawing disabled on round_end while completed drawing remains viewable');

    // Wait for Turn 2 to start -> canvas history resets cleanly
    await onceEvent(bob, 'round_started', 10000);
    const turn2Hist = await emitAck(bob, 'canvas_history');
    assert.equal(turn2Hist.strokes.length, 0);
    console.log('✓ Canvas history reset cleanly on Turn 2 start');

    // Verify drawer never received echoed broadcasts
    assert.equal(drawerEchoed, false, 'Drawer should never receive echoed draw broadcasts');
    console.log('✓ Zero duplicate stroke echoes sent back to drawer');

    console.log('\nALL CANVAS SYNCHRONIZATION & PERMISSION TESTS PASSED');
  } finally {
    for (const c of clients) {
      if (c.connected) c.disconnect();
    }
    if (!serverProc.killed) serverProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('CANVAS TEST FAILED:', err);
  process.exit(1);
});
