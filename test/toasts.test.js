import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readToasts } from '../src/drivers/toasts.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const record = (text) => `    TextToastRecord{1a2b3c 4120:com.example/u0a123 isSystemToast=false token=android.os.BinderProxy@77 text=${text} duration=1}`;

test('the message that shows is read from the queue of Android', () => {
  assert.deepEqual(readToasts('').map((e) => e.text), []);
  assert.deepEqual(readToasts(`${record('Tea is in your cart')}\r\n${record('The next one')}\r\n`).map((e) => e.text), ['Tea is in your cart']);
  assert.deepEqual(readToasts('    TextToastRecord{1 2:com.example/u0a1 isSystemToast=false token=x text=First line').map((e) => e.text), ['First line']);
  assert.deepEqual(readToasts('    CustomToastRecord{1 2:com.example/u0a1 isSystemToast=false token=x callback=y duration=0}'), []);
});

/** An Android phone whose message is gone after so many looks. */
const phone = (text, looks = Infinity) => {
  let asked = 0;
  return { target: 'android', elements: async () => [{ text: 'Shop', id: '', role: 'TextView', x: 0, y: 0, width: 100, height: 40 }], toasts: async () => (asked++ < looks ? readToasts(record(text)) : []) };
};
const run = (driver, step) => runStep(driver, normalizeStep(step));

test('steps that read find a message, and those that tap do not', async () => {
  await run(phone('Tea is in your cart'), { assertVisible: { text: 'Tea is in your cart', timeout: 0 } });
  await run(phone('Tea is in your cart'), { waitFor: { matches: 'Tea .* cart', timeout: 0 } });
  await assert.rejects(run(phone('Tea is in your cart'), { tap: { text: 'Tea is in your cart', timeout: 0 } }), /not on screen/);
  await assert.rejects(run(phone('Tea is in your cart'), { assertVisible: { text: 'Tea', inside: 'Shop', timeout: 0 } }), /not on screen/);
});

test('assertNotVisible waits for the message with this text, and not for one that only names it', async () => {
  await run(phone('Milk deleted', 1), { assertNotVisible: { text: 'Milk deleted', timeout: 2000 } });
  await assert.rejects(run(phone('Milk deleted'), { assertNotVisible: { text: 'Milk deleted', timeout: 0 } }), /is still on screen/);
  await run(phone('Milk deleted'), { assertNotVisible: { text: 'Milk', timeout: 0 } });
});
