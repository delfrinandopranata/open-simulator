import { execFileSync as run } from 'node:child_process';
import { writeFileSync, readFileSync } from 'node:fs';
import { IosDriver } from './src/drivers/ios.js';
const d = new IosDriver({});
const t0 = Date.now(); const log = (...a) => console.log(Math.round((Date.now() - t0) / 1000), ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const see = async (l) => { const e = await d.elements(); log(l, JSON.stringify(e[0]), JSON.stringify(e.map((x) => x.text).filter(Boolean).slice(-9))); return e; };
const tap = async (re) => { const e = (await d.elements()).find((x) => re.test(x.text ?? '')); if (!e) return log('no', re); await d.tap(Math.round(e.x + e.width / 2), Math.round(e.y + e.height / 2)); log('tapped', e.text); };
const thumb = async (name) => {
  writeFileSync('s.png', await d.screenshot());
  run('sips', ['-Z', '437', '-s', 'format', 'jpeg', '-s', 'formatOptions', '40', 's.png', '--out', 's.jpg']);
  readFileSync('s.jpg').toString('base64').match(/.{1,900}/g).forEach((l) => console.log(`IMG ${name} ${l}`));
};
const b = async (s) => { const t = Date.now(); try { await d.biometrics(s); log(s, 'took', Date.now() - t); } catch (e) { log(s, 'FAILED', e.message); } };
const root = async (l) => log(l, JSON.stringify(JSON.parse((await d.axe(['describe-ui'])).stdout)[0], (k, v) => (k === 'children' ? undefined : v)));
try {
  await d.start(); await root('home'); await d.install('Demo.app'); await d.launch('com.example.demo'); await wait(4000);
  await b('match'); await b('enrolled');
  await tap(/^(Unlock|Locked)/); await b('match'); await wait(4000); await see('matched');
  await root('app');
  await tap(/^(Unlock|Locked)/); await wait(3000); await root('asking'); await thumb('1asking'); await b('noMatch'); await wait(3000); await thumb('2nomatch'); await see('nomatch');
  await d.tap(201, 510); await wait(3000); await thumb('3tapped'); await see('tapped');
  await b('noMatch'); await wait(4000); await thumb('4again'); await see('again');
} catch (e) { log('FAILED', e.stack); process.exitCode = 1; } finally { await d.stop(); }
