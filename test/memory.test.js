import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leaksIn } from '../src/drivers/memory.js';

const sample = (given) => ({ onPage: 100, offPage: 10, bytes: 2_000_000, listeners: {}, parts: {}, ...given });

/** What only a phone app has. */
const PAGE = { screens: [], pictures: 0, objects: [] };

test('only what grows every time counts as a leak', () => {
  const none = { ...PAGE, longer: 0, nodes: 0, parts: [], listeners: [], bytes: 0 };
  assert.deepEqual(leaksIn([sample(), sample({ offPage: 40, bytes: 9_000_000 }), sample({ offPage: 40, bytes: 9_010_000 })]), none);
  const grown = [0, 1, 2, 3].map((i) => sample({ offPage: 10 + 7 * i, bytes: 2_000_000 + 80_000 * i, listeners: { 'window resize': 1 + i, 'body click': 2 }, parts: { 'div.menu': 2 * i, p: i % 2 } }));
  assert.deepEqual(leaksIn(grown), { ...PAGE, longer: 0, nodes: 7, parts: [{ name: 'div.menu', more: 2 }], listeners: [{ name: 'window resize', more: 1 }], bytes: 80_000 });
});

test('a page that gets longer may need more memory for that', () => {
  const longer = [0, 1, 2].map((i) => sample({ onPage: 100 + 3 * i, bytes: 2_000_000 + 80_000 * i }));
  assert.deepEqual(leaksIn(longer), { ...PAGE, longer: 3, nodes: 0, parts: [], listeners: [], bytes: 0 });
});
