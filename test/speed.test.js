import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** A browser that hands over its measurement at this look, as Safari's engine did on a busy machine. */
const browser = (at) => {
  let looks = 0;
  return { speed: async () => ({ isAtRest: true, score: 0, jumps: [], ...(++looks >= at && { main: { tag: 'h1', text: 'Shop', after: 120 } }) }) };
};

test('assertFast waits for a measurement that comes late', async () => {
  await runStep(browser(4), normalizeStep('assertFast'), {});
});

test('assertFast says that nothing shows once no measurement came', async () => {
  await assert.rejects(runStep(browser(Infinity), normalizeStep('assertFast'), {}), /shows nothing whose time could be measured/);
});
