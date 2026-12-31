import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** Chooses its theme once, in its first script, as many pages do. */
const PAGE = `<!doctype html><title>Shop</title><script>
  const wants = (what) => matchMedia('(' + what + ')').matches;
  document.documentElement.dataset.saw = (wants('prefers-color-scheme: dark') ? 'dark' : 'light') + (wants('prefers-reduced-motion: reduce') ? ' calm' : '');
</script><a href="/tab" target="_blank">New tab</a>`;

test('the first script of a new tab already sees dark mode and what the person prefers', async () => {
  const server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE));
  await new Promise((resolve) => server.listen(0, resolve));
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  const inNewTabs = async (times) => {
    const saw = [];
    for (let i = 0; i < times; i++) {
      await run({ open: `http://localhost:${server.address().port}/` });
      await run({ tap: 'New tab' });
      await run({ assertAddress: '/tab' });
      saw.push(await driver.page.evaluate(() => document.documentElement.dataset.saw));
    }
    return [...new Set(saw)];
  };
  try {
    await run({ appearance: 'dark' });
    await run({ prefers: 'reduced motion' });
    await run({ language: 'id-ID' }); // starts the browser window over
    assert.deepEqual(await inNewTabs(8), ['dark calm']); // without the fix, about three in four saw a light page
    await run({ appearance: 'light' });
    await run({ prefers: 'nothing' });
    assert.deepEqual(await inNewTabs(3), ['light']);
  } finally {
    await driver.stop();
    await new Promise((resolve) => server.close(resolve));
  }
});
