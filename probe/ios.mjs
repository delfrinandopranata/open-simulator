import { exec } from '../src/exec.js';
import { createDriver } from '../src/drivers/index.js';
const t0 = Date.now();
const log = (...a) => console.log(`R ${((Date.now() - t0) / 1000).toFixed(0)}s`, ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const d = await createDriver('ios', {});
const texts = async () => (await d.elements()).map((e) => e.text).filter(Boolean).length;
try {
  log('ready', JSON.stringify(d.timings), (await exec('uptime', [])).stdout.trim());
  await d.install('Demo.app');
  for (let round = 1; round <= 3; round++) {
    await d.launch('com.example.demo'); await wait(3000);
    const f = (await d.elements()).find((e) => e.text === 'Your name');
    await d.tap(f.x + f.width / 2, f.y + f.height / 2); await wait(2000);
    await d.type(round === 2 ? 'Zoë' : 'Ada');
    log(round, 'typed', await texts());
    await d.key('enter');
    const seen = [];
    for (let i = 0; i < 4; i++) { await wait(2000); seen.push(await texts()); }
    log(round, 'after enter', seen.join(' '));
  }
} catch (e) { log(e.stack); } finally { await d.stop(); }
