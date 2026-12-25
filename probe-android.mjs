import { createDriver } from './src/drivers/index.js';
const d = await createDriver('android', {});
const t0 = Date.now(); const log = (...a) => console.log(Math.round((Date.now() - t0) / 1000), ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const APP = 'dev.opensimulator.sample';
const see = async (l) => { const e = await d.elements(); log(l, JSON.stringify(e.filter((x) => x.text).map((x) => x.text).slice(0, 30))); return e; };
const dump = async (l) => (await d.shell('dumpsys fingerprint')).stdout.split('\n').slice(0, 60).forEach((x) => log(l, '|', x.slice(0, 200)));
const tap = async (re) => { const e = (await d.elements()).find((x) => re.test(x.text ?? '')); await d.tap(Math.round(e.x + e.width / 2), Math.round(e.y + e.height / 2)); log('tapped', e.text); };
const b = async (s) => { const t = Date.now(); try { await d.biometrics(s); log(s, 'took', Date.now() - t); } catch (e) { log(s, 'FAILED', e.message); } };
try {
  await d.install(process.argv[2], { grant: true }); await d.launch(APP); await wait(3000);
  await b('match'); await dump('before'); await b('enrolled'); await wait(1000); await see('after enrolling');
  await d.launch(APP); await wait(2000); await tap(/^Unlock/); await wait(3000); await dump('asking');
  await b('noMatch'); await wait(1500); await see('no match'); await b('match'); await wait(2500); await see('match'); await dump('after');
} catch (e) { log('FAILED', e.stack); process.exitCode = 1; } finally { await d.stop(); }
