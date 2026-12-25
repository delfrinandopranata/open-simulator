import { resolve } from 'node:path';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
const all = [
  { open: resolve('examples/demo.html') }, { tap: { id: 'name' } }, { type: 'Ada' }, { tap: 'Greet' }, { assertVisible: 'Hello Ada' },
  'screenshot', { location: { latitude: -6.2, longitude: 106.8 } }, { tap: 'Find me' },
];
const variants = {
  all, 'no screenshot': all.filter((s) => s !== 'screenshot'), 'no typing': [all[0], all[6], all[7]], 'location first': [all[6], all[0], all[7]],
  'dom click': [all[0], all[6], 'click'], 'plain context': ['plain', all[0], all[6], all[7]], 'no iframe': [all[0], 'noframe', all[6], all[7]], 'tap twice': [all[0], all[6], all[7], { wait: 2000 }, all[7]],
};
for (const [name, steps] of Object.entries(variants)) {
  const driver = await createDriver('browser', { engine: 'firefox' });
  try {
    for (const s of steps) {
      if (s === 'plain') { const c = await driver.browser.newContext(); driver.context = c; const p = await c.newPage(); Object.defineProperty(driver, 'page', { get: () => p }); continue; }
      if (s === 'noframe') { await driver.page.evaluate(() => document.querySelector('iframe').remove()); continue; }
      if (s === 'click') { await driver.page.click('#find'); continue; }
      if (s.tap === 'Find me') await driver.page.evaluate(() => { document.querySelector('#find').addEventListener('click', () => (window.clicks = (window.clicks ?? 0) + 1)); });
      const r = await runStep(driver, normalizeStep(s)).catch((e) => ({ error: e.message }));
      if (r.error) console.log('error', r.error.slice(0, 200));
    }
    await new Promise((r) => setTimeout(r, 3000));
    console.log('VARIANT', name, '|', await driver.page.evaluate(async () => [window.clicks, document.querySelector('#place').textContent, (await navigator.permissions.query({ name: 'geolocation' })).state, document.hasFocus(), document.visibilityState]));
  } catch (e) { console.log('VARIANT', name, 'threw', e.message.slice(0, 200)); }
  await driver.stop();
}
