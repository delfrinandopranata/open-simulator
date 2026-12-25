import { IosDriver } from './src/drivers/ios.js';
import { runStep } from './src/runner.js';
import { normalizeStep } from './src/flow.js';
const d = new IosDriver({}); const t0 = Date.now(); const log = (...a) => console.log(Math.round((Date.now() - t0) / 1000), ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shown = async () => (await d.elements()).map((e) => e.text).filter((t) => /Zoomed|Nothing yet|Tapped|Swipe/.test(t)).join(' | ');
try {
  await d.start(); await d.install('Demo.app', { grant: true }); await d.launch('com.example.demo'); await wait(8000); log(await shown());
  for (const s of [{ zoom: 'in' }, { zoom: 'out' }, { zoom: { direction: 'in', text: 'Swipe me' } }, { zoom: { direction: 'out', text: 'Swipe me' } }, { zoom: 'in' }, { zoom: 'out' }]) {
    const t = Date.now(); await runStep(d, normalizeStep(s)).catch((e) => log('ERR', e.message)); const ms = Date.now() - t; await wait(3000); log(JSON.stringify(s), ms, await shown());
  }
} catch (e) { log('FAILED', e.stack); process.exitCode = 1; } finally { await d.stop(); }
