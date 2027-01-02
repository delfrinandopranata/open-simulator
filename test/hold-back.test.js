import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { holdBack } from '../src/drivers/hold-back.js';

// In Chromium, 1 request in about 125 slipped past when a tap came right after `route`: too seldom for a test with a real page.
test('requests are held back only once the page knows it', async () => {
  const done = [];
  const late = (name) => () => new Promise((resolve) => setTimeout(() => resolve(done.push(name)), 10));
  await holdBack({ route: late('the browser says so'), evaluate: late('the page answers') }, () => {});
  assert.deepEqual(done, ['the browser says so', 'the page answers']);
  await holdBack({ route: async () => {}, evaluate: async () => assert.fail('another page is on its way') }, () => {});
});

test('no step begins to hold requests back without waiting for the page', async () => {
  for (const file of ['drivers/browser.js', 'latest.js']) assert.doesNotMatch(await readFile(new URL(`../src/${file}`, import.meta.url), 'utf8'), /\bpage\.route\('\*\*\/\*'/, file);
});
