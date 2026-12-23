import { spawnSync } from 'node:child_process';
import path from 'node:path';

const SUITES = [
  'tests/verify-rooms.mjs',
  'tests/verify-usernames.mjs',
  'tests/verify-visibility.mjs',
  'tests/verify-chat.mjs',
  'tests/verify-announcements.mjs',
  'tests/verify-canvas.mjs',
  'tests/verify-hints.mjs',
  'tests/verify-game.mjs',
  'tests/verify-security-and-fixes.mjs',
];

let failed = 0;

for (const suite of SUITES) {
  console.log(`\n========== Running ${suite} ==========`);
  const result = spawnSync(process.execPath, [path.resolve(process.cwd(), suite)], {
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    console.error(`FAILED: ${suite} (exit code ${result.status})`);
    failed += 1;
    break;
  }
}

if (failed > 0) {
  console.error(`\nTest run failed (${failed} suite(s) failed).`);
  process.exit(1);
}

console.log(`\nALL ${SUITES.length} TEST SUITES PASSED.`);
