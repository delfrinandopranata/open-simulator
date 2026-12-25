import { test } from 'node:test';
import { createServer } from 'node:http';
import { createDriver } from '../src/drivers/index.js';

test('diagnose copying', async () => {
  const site = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end('<button onclick="navigator.clipboard.writeText(\'A\' + (window.n = (window.n || 0) + 1)).then(() => o.textContent = \'ok\', (e) => o.textContent = e.name + \' \' + e.message)">Copy</button><p id=o>-</p>'));
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  for (const device of ['Desktop Chrome', 'Pixel 9']) for (const variant of ['fresh', 'after', 'granted']) {
    const driver = await createDriver('browser', { device });
    if (variant === 'granted') await driver.context.grantPermissions(['clipboard-write']);
    await driver.open(`http://127.0.0.1:${site.address().port}`);
    if (variant !== 'fresh') await driver.copied();
    const state = () => driver.page.evaluate(async () => [document.hasFocus(), (await navigator.permissions.query({ name: 'clipboard-write' })).state, o.textContent]);
    const out = [driver.browser.version(), await state()];
    for (let i = 0; i < 2; i++) {
      await driver.page.click('button');
      await driver.page.waitForTimeout(500);
      out.push(await state(), await driver.copied());
    }
    console.log('DIAG', device, variant, JSON.stringify(out));
    await driver.stop();
  }
  site.close();
});
