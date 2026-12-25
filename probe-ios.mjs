import { IosDriver } from './src/drivers/ios.js';
import { AxeServer } from './src/drivers/ios-outside.js';
const d = new IosDriver({});
const t0 = Date.now(); const log = (...a) => console.log('PROBE', ((Date.now() - t0) / 1000).toFixed(1), ...a);
const timed = (o, name, label) => { const f = o[name]; o[name] = async function (...a) { const t = Date.now(); try { return await f.apply(this, a); } catch (e) { log(label, 'ERR', e.message.slice(0, 300)); throw e; } finally { log(label, JSON.stringify(a[0] ?? '').slice(0, 120), Date.now() - t, 'ms'); } }; };
timed(d, 'axe', 'axe'); timed(AxeServer.prototype, 'tree', 'tree'); timed(d, 'elements', 'elements');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  await d.start(); await d.install('Demo.app');
  for (let i = 1; i <= 4; i++) {
    await d.launch('com.example.demo'); await wait(4000);
    if (i % 2 === 0) { await d.biometrics('enrolled'); const u = (await d.elements()).find((e) => e.text === 'Unlock'); await d.tap(Math.round(u.x + u.width / 2), Math.round(u.y + u.height / 2)); await d.biometrics('match'); await wait(8000); }
    const place = async () => { const e = (await d.elements()).find((x) => x.text === 'Crash'); return [Math.round(e.x + e.width / 2), Math.round(e.y + e.height / 2)]; };
    const at = await place(); log('ROUND', i, 'crash at', at.join()); const t = Date.now();
    log('moved', await d.approach(...at), Date.now() - t, 'ms, now at', (await place()).join());
  }
} catch (e) { log('FAILED', e.stack); process.exitCode = 1; } finally { await d.stop(); }
