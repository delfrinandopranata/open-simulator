import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeStep } from '../src/flow.js';
import { lost } from '../src/keeps.js';
import { runStep } from '../src/runner.js';

const at = { x: 0, y: 0, width: 100, height: 40 };
const text = (words, more) => ({ role: 'TextView', text: words, ...at, y: words.length * 50, ...more });
const field = (words) => ({ role: 'EditText', text: words, ...at });
const box = (words, ...states) => text(words, { role: 'CheckBox', states });
const form = (...parts) => [text('Your order'), text('Milk, 3 left'), text('Send it'), ...parts];

test('what somebody typed or ticked is lost if it is not there any more', () => {
  const before = form(field('Ada'), field('City'), box('Newsletter', 'checked'));
  assert.deepEqual(lost(before, before), []);
  assert.deepEqual(lost(before, form(field('Name'), field('City'), box('Newsletter', 'not checked'))), [
    { kind: 'typed', text: 'Ada', now: 'Name' },
    { kind: 'ticked', text: 'Newsletter', state: 'checked', now: 'not checked' },
  ]);
  assert.deepEqual(lost(form(field('••••')), form(field(''))), [{ kind: 'typed', text: undefined, now: '' }], 'a password is never shown');
  assert.deepEqual(lost(form(field('Ada'), field('Ada')), form(field('Ada'), field('Name'))), [{ kind: 'typed', text: 'Ada', now: 'Name' }]);
});

test('what only moved or counts by itself is not lost', () => {
  assert.deepEqual(lost(form(field('Ada'), field('Paris')), form(field('Paris'))), [], 'the other field can lie outside the part that shows');
  assert.deepEqual(lost([text('Milk, 3 left'), text('10:41')], [text('Milk, 2 left'), text('10:42')]), []);
  assert.deepEqual(lost(form(box('Yes', 'checked'), box('Yes', 'not checked')), form(box('Yes', 'not checked'), box('Yes', 'checked'))), []);
});

test('another screen is lost as a whole', () => {
  assert.deepEqual(lost(form(field('Ada')), [text('Welcome'), text('Sign in'), field('')]), [{ kind: 'screen' }]);
});

/** A phone whose app shows `views.turned` after a turn and `views.ended` after Android ended it. */
function phone(target, start, views = {}) {
  let shown = start;
  let wide = false;
  const calls = [];
  return {
    target,
    calls,
    elements: async () => shown,
    screenSize: async () => (wide ? { width: 800, height: 400 } : { width: 400, height: 800 }),
    rotate: async (way) => {
      calls.push(way);
      if (views.stays) return way === 'portrait';
      wide = way === 'landscape';
      if (!wide) shown = views.turned ?? shown;
      return true;
    },
    background: async (ms, { ended }) => {
      calls.push(ended ? 'ended' : 'left');
      shown = views.ended ?? shown;
    },
  };
}
const run = (driver, step = 'assertKeeps') => runStep(driver, normalizeStep(step));
const full = form(field('Ada'), box('Newsletter', 'checked'));

test('assertKeeps turns the phone, and lets Android end the app', async () => {
  const good = phone('android', full);
  assert.deepEqual(await run(good), {});
  assert.deepEqual(good.calls, ['landscape', 'portrait', 'ended']);
  const upright = phone('ios', full, { stays: true });
  assert.deepEqual(await run(upright), { text: 'this screen does not turn' });
  assert.deepEqual(upright.calls, ['landscape', 'portrait']);
  const one = phone('android', full);
  await run(one, { assertKeeps: 'ended' });
  assert.deepEqual(one.calls, ['ended']);
  await assert.rejects(run(phone('ios', full), { assertKeeps: 'ended' }), /is for Android only/);
  await assert.rejects(run(phone('ios', [])), /nothing on the screen that could be lost/);
  assert.throws(() => normalizeStep({ assertKeeps: 'folded' }), /takes turned or ended/);
});

test('assertKeeps says what is gone, after what, and each loss once', async () => {
  const turned = form(field('Ada'), box('Newsletter', 'not checked'));
  const home = [text('Welcome'), text('Sign in')];
  const [both, passed] = await Promise.allSettled([run(phone('android', full, { turned, ended: home })), run(phone('android', full, { turned }), { assertKeeps: { except: 'Newsletter' } })]);
  assert.equal(
    both.reason?.message,
    'the app loses what the person did once the phone was turned and turned back:\n"Newsletter" was checked and is not checked\nand once Android had ended the app in the background:\nanother screen shows: Welcome | Sign in',
  );
  assert.deepEqual(passed.value, {});
});

test('a text that is kept out of the report is not named', async () => {
  process.env.OPEN_SIMULATOR_SECRET_LOST_NAME = 'Ada-7431';
  const driver = Object.assign(phone('ios', form(field('Ada-7431')), { turned: form(field('Name')) }), { copy: async () => {} });
  await run(driver, { clipboard: { secret: 'lost_name', reveal: true } });
  await assert.rejects(run(driver), { message: 'the app loses what the person did once the phone was turned and turned back:\na text is gone from its field, which shows "Name"' });
});
