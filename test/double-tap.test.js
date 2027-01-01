import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';

const PAGE = `<!doctype html><meta name="viewport" content="width=device-width"><title>Tea</title><button style="width: 300px; height: 200px">Hold</button><script>
const clicks = [];
document.querySelector('button').ontouchstart = () => {};
document.querySelector('button').onclick = () => clicks.push(performance.now());
</script>`;

// On a busy machine both taps arrived in the same millisecond, and apps such as those made with Flutter take that for one.
test('a double tap stays two taps when the browser stands still for a moment', { skip: process.platform === 'win32' }, async () => {
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const session = await driver.browser.newBrowserCDPSession();
  const { processInfo } = await session.send('SystemInfo.getProcessInfo');
  const { id } = processInfo.find(({ type }) => type === 'browser');
  try {
    await driver.open(`data:text/html,${encodeURIComponent(PAGE)}`);
    for (let i = 0; i < 5; i++) {
      await driver.page.evaluate(() => (clicks.length = 0));
      const tapped = driver.doubleTap(150, 100);
      process.kill(id, 'SIGSTOP');
      setTimeout(() => process.kill(id, 'SIGCONT'), 300);
      await tapped;
      await driver.page.waitForFunction(() => clicks.length === 2, undefined, { timeout: 5_000 });
      const [first, second] = await driver.page.evaluate(() => clicks);
      assert.ok(second - first > 40, `${second - first} ms apart`);
    }
  } finally {
    await driver.stop();
  }
});
