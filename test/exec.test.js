import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exec } from '../src/exec.js';

test('a program that takes too long fails in time and with its last words, also while something it started goes on', async () => {
  const code = `console.log('Reading package lists');
    console.log('0% [Connecting to archive.ubuntu.com]');
    require('child_process').spawn('sleep', ['8'], { stdio: 'inherit' });
    setTimeout(() => {}, 8000);`;
  const started = Date.now();
  await assert.rejects(exec(process.execPath, ['-e', code], { timeout: 1_000 }), /timed out after 1s\. The last it said: 0% \[Connecting to archive\.ubuntu\.com\]$/);
  assert.ok(Date.now() - started < 5_000, 'nothing waits for what it started');
  await assert.rejects(exec(process.execPath, ['-e', code], { timeout: 1_000, sensitive: true }), (err) => /timed out after 1s$/.test(err.message));
});
