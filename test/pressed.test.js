import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

test('a screenshot right after a tap does not show the button as pressed', async (t) => {
  const driver = await createDriver('browser', { device: 'Pixel 7' });
  t.after(() => driver.stop());
  const run = (step) => runStep(driver, normalizeStep(step));
  await run({ open: 'data:text/html,<meta name="viewport" content="width=device-width"><style>button { font-size: 40px; background: white } button:active { background: black }</style><button>Greet</button>' });
  for (let i = 0; i < 5; i++) {
    await run({ tap: 'Greet' });
    const soon = await driver.screenshot();
    await driver.page.waitForTimeout(600);
    assert.ok(soon.equals(await driver.screenshot()), `after tap ${i + 1}`);
  }
});
