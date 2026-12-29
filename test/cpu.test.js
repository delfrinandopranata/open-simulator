import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** The same work each time. The quickest of a few tries counts, because the machine can be busy with something else. */
const work = () => {
  const once = () => {
    const from = performance.now();
    let sum = 0;
    for (let i = 0; i < 20_000_000; i++) sum = (sum + i * 7) % 1_000_003;
    return performance.now() - from + (sum < 0 ? 1 : 0);
  };
  return Math.min(once(), once(), once());
};

test('cpu runs pages more slowly, also other sites, new tabs and after a new start', async () => {
  const server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Shop</title><a href="/tab" target="_blank">New tab</a>'));
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  const takes = () => driver.page.evaluate(work);
  try {
    await run({ open: `http://localhost:${port}/` });
    const usual = await takes();
    const isSlow = async (where) => {
      const time = await takes();
      assert.ok(time > usual * 2, `${where}: ${Math.round(time)}ms, and ${Math.round(usual)}ms before`);
    };
    await run({ cpu: 'slow' });
    await isSlow('the open page');
    await run({ open: `http://127.0.0.1:${port}/` });
    await isSlow('another site');
    await run({ tap: 'New tab' });
    await run({ assertAddress: '/tab' });
    await isSlow('a new tab');
    await run({ cpu: 'normal' });
    const after = await takes();
    assert.ok(after < usual * 2, `normal again: ${Math.round(after)}ms, and ${Math.round(usual)}ms before`);
  } finally {
    await driver.stop();
    await new Promise((resolve) => server.close(resolve));
  }

  const early = await createDriver('browser', { device: 'Pixel 9' });
  try {
    const usual = await early.page.evaluate(work);
    await runStep(early, normalizeStep({ cpu: 'slowest' }));
    await runStep(early, normalizeStep({ language: 'id-ID' })); // starts the browser window over
    assert.ok((await early.page.evaluate(work)) > usual * 3);
  } finally {
    await early.stop();
  }
});

test('cpu says which browser can do it', async () => {
  const { BrowserDriver } = await import('../src/drivers/browser.js');
  await assert.rejects(new BrowserDriver({ device: 'iPhone 17' }).cpu('slow'), /webkit cannot run pages more slowly\. Use Chromium for cpu/);
});
