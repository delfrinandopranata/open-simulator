import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { fingerOn } from '../src/drivers/touches.js';

/** A page of Chromium that answers no touch while `isSilent`. */
function setup() {
  const page = Object.assign(new EventEmitter(), { mainFrame: () => 'main' });
  const sent = [];
  const state = { isSilent: false, detached: 0 };
  const session = {
    send: (name, { type }) => {
      sent.push(type);
      return state.isSilent ? new Promise(() => {}) : Promise.resolve({});
    },
    detach: async () => void state.detached++,
  };
  return { page, sent, state, finger: fingerOn(page, session) };
}

test('a touch that gets no answer because another page came is given up', { timeout: 10_000 }, async () => {
  const { page, sent, state, finger } = setup();
  await finger.send({ type: 'touchStart' });
  state.isSilent = true;
  const move = finger.send({ type: 'touchMove' });
  page.emit('framenavigated', 'main');
  await move;
  assert.equal(finger.isLost, true);
  await finger.send({ type: 'touchEnd' });
  assert.deepEqual(sent, ['touchStart', 'touchMove'], 'the finger has nothing left to do');
  await finger.leave();
  assert.equal(state.detached, 1);
  assert.equal(page.listenerCount('framenavigated'), 0);
});

test('a touch on a page that stays, or that answers after the change, is waited for', async () => {
  const { page, sent, state, finger } = setup();
  page.emit('framenavigated', 'a frame of the page');
  state.isSilent = true;
  const move = finger.send({ type: 'touchMove' });
  assert.equal(await Promise.race([move.then(() => 'given up'), new Promise((resolve) => setTimeout(resolve, 1_300, 'waits'))]), 'waits');
  state.isSilent = false;
  page.emit('framenavigated', 'main');
  await finger.send({ type: 'touchEnd' });
  assert.deepEqual(sent, ['touchMove', 'touchEnd']);
});
