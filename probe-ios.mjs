import { IosDriver } from './src/drivers/ios.js';
import { AxeServer } from './src/drivers/ios-outside.js';
import { runFlow } from './src/runner.js';
import { parseFlow } from './src/flow.js';
import { execFileSync } from 'node:child_process';
const d = new IosDriver({}); const t0 = Date.now(); const now = () => ((Date.now() - t0) / 1000).toFixed(1); const log = (...a) => console.log(now(), ...a);
const wrap = (o, n, show) => { const f = o[n]; o[n] = async function (...a) { const t = Date.now(); let e; try { return await f.apply(this, a); } catch (x) { e = x; throw x; } finally { const ms = Date.now() - t; if (ms > 150 || e) log('  ', n, ms, show(a), e ? 'ERR ' + e.message.slice(0, 160) : ''); } }; };
wrap(IosDriver.prototype, 'axe', (a) => a[0].join(' ').slice(0, 100)); wrap(IosDriver.prototype, 'simctl', (a) => a[0].filter((x) => x !== d.udid).join(' ').slice(0, 100));
for (const n of ['elements', 'approach', 'tap', 'takeCrash', 'screenshot', 'biometrics']) wrap(IosDriver.prototype, n, (a) => JSON.stringify(a).slice(0, 60));
wrap(AxeServer.prototype, 'tree', () => ''); wrap(AxeServer.prototype, 'at', (a) => JSON.stringify(a));
const flow = async (name, steps) => { log('FLOW', name); let last = Date.now(); const r = await runFlow(d, parseFlow(steps), { outDir: 'out-' + name, onStep: (e) => { log('STEP', e.action, e.ok, Date.now() - last, 'ms', (e.error ?? e.output ?? '').slice(0, 200)); last = Date.now(); } }); log('END', name, r.ok, Date.now() - last, 'ms after the last step', execFileSync('uptime').toString().trim()); };
const APP = 'com.example.demo';
try {
  await d.start(); await d.install('Demo.app', { grant: true });
  await flow('plain', [{ launch: APP }, { waitFor: 'Start' }, { tap: 'Crash' }]);
  await flow('again', [{ launch: APP }, { waitFor: 'Start' }, { tap: 'Crash' }]);
  const face = [{ launch: APP }, { biometrics: 'enrolled' }, { tap: 'Unlock' }, { biometrics: 'noMatch' }, { waitFor: 'Face Not Recognized' }, { tap: 'Cancel' }, { waitFor: 'Locked, reason -2' }, { tap: 'Locked, reason -2' }, { biometrics: 'match' }, { waitFor: 'Unlocked' }, { tap: 'Crash' }];
  await flow('face', face);
  await flow('greet', [{ launch: APP }, { tap: 'Greet' }, { waitFor: 'Hello' }]);
  await flow('face2', face);
} catch (e) { log('FAILED', e.stack); process.exitCode = 1; } finally { await d.stop(); }
