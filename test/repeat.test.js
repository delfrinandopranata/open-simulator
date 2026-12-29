import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reasonOf, repeated, shareOf, steadiness, together, verdict } from '../src/repeat.js';

const passed = { ok: true, steps: [] };
const failed = (step, error, action = 'tap') => ({ ok: false, failedStep: step, steps: [{ ok: false, retried: true, action, error: 'an earlier try' }, { ok: false, action, error }] });

test('runs that fail alike count together, the most frequent first', () => {
  const names = repeated([{ name: 'cart' }], 10).map((run) => run.name);
  assert.deepEqual([names[0], names[9]], ['cart-run-01', 'cart-run-10'], 'by name, they stand in order');
  const reports = [passed, failed(5, 'late', 'waitFor'), failed(4, '"Pay" is covered at 10,20\nmore'), passed, failed(4, '"Pay" is covered at 11,24'), { ok: false, startError: 'no emulator' }, { ok: false, error: { message: 'lost' } }, passed, passed, { ok: false, state: 'cancelled', steps: [] }];
  const [all, ...others] = steadiness(reports.map((report, i) => ({ name: names[i], of: 'cart', report })));
  assert.equal(others.length, 0);
  assert.equal(verdict(all), 'cart is not reliable: it passed 4 of 9 runs');
  assert.deepEqual(all.failures.map(reasonOf), [
    '2 times, step 4, tap: "Pay" is covered at 10,20 (cart-run-03, cart-run-05)',
    '1 time, step 5, waitFor: late (cart-run-02)',
    '1 time: no emulator (cart-run-06)',
    '1 time: lost (cart-run-07)',
  ]);
  assert.equal(reasonOf({ times: 5, error: 'x', runs: names.slice(0, 5) }), '5 times: x (cart-run-01, cart-run-02, cart-run-03 and 2 more)');
  assert.equal(verdict(steadiness([{ name: 'a', of: 'a', report: { ok: false, state: 'cancelled' } }])[0]), 'a did not finish a single run');
});

test('the parts of a list are even, and hold each item once', () => {
  const items = [...'abcdefgh'];
  const parts = [1, 2, 3].map((part) => shareOf(items, `${part}/3`));
  assert.deepEqual(parts.map((part) => part.join('')), ['adg', 'beh', 'cf']);
  assert.deepEqual(shareOf(items), items);
  assert.deepEqual(shareOf(['a'], '2/3'), []);
  for (const wrong of ['0/3', '4/3', '1/0', '3', '1/3/5', '-1/3', 'a/b']) assert.throws(() => shareOf(items, wrong), /such as --shard 1\/3/, wrong);
});

test('no more than the wanted number is worked on at once, and nothing starts after a stop', async () => {
  const stop = new AbortController();
  const started = [];
  let now = 0;
  let most = 0;
  await together([...'abcdefgh'], 3, stop.signal, async (item, i) => {
    started.push(item + i);
    most = Math.max(most, ++now);
    await new Promise((resolve) => setTimeout(resolve, 20));
    now--;
    if (item === 'd') stop.abort();
  });
  assert.equal(most, 3);
  assert.deepEqual(started.slice(0, 4), ['a0', 'b1', 'c2', 'd3']);
  assert.ok(started.length < 8);
});
