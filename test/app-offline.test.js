import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judgeOffline, listen } from '../src/app-offline.js';
import { checkRequest, isFor, normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let y = 0;
const at = (role, text) => ({ text, id: '', role, x: 0, y: (y += 50), width: 100, height: 40 });
const quote = (text) => `"${text}"`;
const form = [at('TextView', 'Your order'), at('EditText', 'Ann'), at('Button', 'Send')];
const judge = (after, { toasts = [], isOff } = {}) => {
  const heard = listen(form);
  heard.look(after, toasts, 0);
  return judgeOffline({ before: form, after, said: heard.said, loads: heard.loads(), isOff }, quote);
};

test('an app that says what is wrong copes', () => {
  assert.deepEqual(judge([...form, at('TextView', 'No connection')]), []);
  assert.deepEqual(judge(form, { toasts: [at('Toast', 'Not sent')] }), []);
  assert.deepEqual(judge([at('TextView', 'You are offline'), at('Button', 'OK')]), []); // a dialog hides the form
});

test('silence, loading, raw errors, lost words and a dead button are named', () => {
  assert.deepEqual(judge(form), ['the app does not say that it did not work']);
  assert.deepEqual(judge([...form, at('ProgressBar', '')]), ['the app goes on loading for more than 15 seconds']);
  assert.deepEqual(judge([...form, at('TextView', 'Sending…')]), ['the app goes on loading for more than 15 seconds']);
  assert.deepEqual(judge([form[0], at('EditText', ''), form[2], at('TextView', 'Unable to resolve host "a.example"')]), ['people read "Unable to resolve host "a.example"", which only a programmer understands', 'people have to fill in "Ann" again']);
  assert.deepEqual(judge([...form, at('TextView', 'Try again')], { isOff: true }), ['the button stays switched off, so nobody can try again']);
  assert.deepEqual(judge([at('TextView', 'Thank you'), at('TextView', 'Order 12')]), ['the app goes on to another screen as if it had worked: "Thank you"']);
});

test('a look tells when the screen has come to rest, and old messages do not count', () => {
  const heard = listen(form, [at('Toast', 'Welcome back')]);
  assert.equal(heard.look(form, [at('Toast', 'Welcome back')], 0), false);
  assert.equal(heard.look(form, [], 1000), false); // the message went away
  assert.equal(heard.look(form, [], 2600), true);
  assert.deepEqual(heard.said, []);
});

test('Android apps have the step with a button only, and never a code', () => {
  const check = (target, step) => checkRequest({ target, steps: [normalizeStep(step)] });
  assert.equal(isFor('android', 'assertHandlesErrors'), false);
  assert.equal(isFor('browser', 'assertHandlesErrors'), true);
  check('android', { assertHandlesErrors: { tap: 'Send', answer: 'none' } });
  assert.throws(() => check('android', 'assertHandlesErrors'), /on android, assertHandlesErrors needs tap/);
  assert.throws(() => check('android', { assertHandlesErrors: { tap: 'Send', answer: 500 } }), /answer: 500 works in browsers only/);
  assert.throws(() => check('ios', { assertHandlesErrors: { tap: 'Send' } }), /works on browser and android only/);
});

/** A phone whose app shows `after` once its button is tapped without a connection. */
function phone(after) {
  const calls = [];
  let shown = form;
  let offline = false;
  return {
    target: 'android',
    calls,
    elements: async () => shown,
    screenSize: async () => ({ width: 400, height: 800 }),
    isOffline: async () => offline,
    network: async (state) => void (calls.push(state), (offline = state === 'offline')),
    tap: async () => {
      calls.push('tap');
      if (after instanceof Error) throw after;
      shown = after;
    },
  };
}

test('the connection is gone for the tap only, also when the tap fails', async () => {
  const step = normalizeStep({ assertHandlesErrors: { tap: 'Send' } });
  const good = phone([...form, at('TextView', 'You are offline')]);
  assert.deepEqual(await runStep(good, step), { text: 'without a connection, the app says "You are offline"' });
  assert.deepEqual(good.calls, ['offline', 'tap', 'online']);
  const broken = phone(new Error('no device'));
  await assert.rejects(runStep(broken, step), /no device/);
  assert.deepEqual(broken.calls, ['offline', 'tap', 'online']);
  const wrong = phone([at('TextView', 'Thank you'), at('TextView', 'Order 12'), at('TextView', 'Error 7')]);
  await runStep(wrong, step);
  await assert.rejects(runStep(phone([form[0], at('EditText', ''), form[2], at('TextView', 'Try again')]), step), /^Error: the app does not cope with a tap on "Send" while the connection is gone:\npeople have to fill in "Ann" again$/);
});
