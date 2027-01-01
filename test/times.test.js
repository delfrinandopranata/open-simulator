import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { expected, fairShare, startOrder, writeTimes } from '../src/times.js';

test('machines share flows so that all need about the same time, and each flow runs once', () => {
  const names = [...'abcdefgh'];
  const { seconds, middle, missing } = expected(names, new Map(Object.entries({ a: 5, b: 90, c: 10, d: 40, e: 35, f: 5, g: 15 })));
  assert.deepEqual([middle, missing], [15, ['h']]);
  const parts = [1, 2, 3].map((part) => fairShare(names, seconds, part, 3));
  assert.equal(parts.flatMap(({ share }) => share).sort().join(''), 'abcdefgh');
  assert.deepEqual(parts.map(({ total }) => total), [90, 65, 60]);
  assert.deepEqual(parts[0].share, ['b']);
  assert.deepEqual(expected(['x', 'y'], new Map()).seconds, [1, 1]);
  assert.deepEqual([1, 2, 3].map((part) => fairShare(names, names.map(() => 0), part, 3).share.join('')), ['adg', 'beh', 'cf'], 'without times, as even as --shard alone');
  assert.deepEqual(fairShare(['a'], [3], 2, 2), { share: [], total: 0 });
});

test('the longest run starts first, but after those that sign in for it', () => {
  assert.deepEqual(startOrder([1, 5, 9, 5], [[], [], [], []]), [2, 1, 3, 0]);
  assert.deepEqual(startOrder([1, 5, 9, 5], [[], [], [0], []]), [0, 2, 1, 3]);
});

test('a flow that is over at once still counts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'times-'));
  await writeTimes(dir, [['a', 20], ['b', 1_240]].map(([name, ms]) => ({ name, report: { ok: true, ms } })), ['a', 'b']);
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'times.json'), 'utf8')), { a: 0.1, b: 1.2 });
});
