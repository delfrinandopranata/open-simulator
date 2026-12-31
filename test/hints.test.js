import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { formatElements } from '../src/elements.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

test('a field is found by its hint also after somebody typed into it', async () => {
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  const values = () => driver.page.$$eval('input', (all) => all.map((el) => el.value));
  try {
    await driver.page.setContent('<!doctype html><title>Teas</title><input placeholder="Search teas"><input placeholder="City" value="Rome"><input aria-label="Name" placeholder="Ann" value="Ben"><p>End');
    await run({ type: { text: 'green', into: 'Search teas', reveal: true } });
    await run({ type: { text: 'black', into: 'Search teas', reveal: true } });
    await run({ type: { text: 'Oslo', into: 'City', reveal: true } });
    await run({ type: { text: 'Cleo', into: 'Name', reveal: true } });
    assert.deepEqual(await values(), ['black', 'Oslo', 'Cleo']);
    // Nobody sees the hint, so it counts for nothing else.
    await run({ assertNotVisible: 'Search teas' });
    assert.doesNotMatch(formatElements(await driver.elements()), /Search teas|City/);
  } finally {
    await driver.stop();
  }
});
