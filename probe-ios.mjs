import { execFileSync as run } from 'node:child_process';
import { writeFileSync, readFileSync } from 'node:fs';
import { IosDriver } from './src/drivers/ios.js';
const d = new IosDriver({});
const t0 = Date.now(); const log = (...a) => console.log(Math.round((Date.now() - t0) / 1000), ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const axe = async (...a) => { const t = Date.now(); try { const { stdout } = await d.axe(a, { timeout: 60000 }); return [stdout, Date.now() - t]; } catch (e) { return ['ERR ' + e.message.slice(0, 600), Date.now() - t]; } };
const names = (s) => { try { const out = []; const walk = (n, l) => { out.push(`${'>'.repeat(l)}${n.type}:${n.AXLabel ?? ''}${n.AXValue ? '=' + n.AXValue : ''}@${n.pid}`); (n.children ?? []).forEach((c) => walk(c, l + 1)); }; JSON.parse(s).forEach?.((n) => walk(n, 0)) ?? walk(JSON.parse(s), 0); return out.join(' ; ').slice(0, 2500); } catch { return s.slice(0, 1500); } };
const tap = async (re) => { const e = (await d.elements()).find((x) => re.test(x.text ?? '')); if (!e) return log('no', re); await d.tap(Math.round(e.x + e.width / 2), Math.round(e.y + e.height / 2)); log('tapped', e.text); };
const thumb = async (name) => {
  writeFileSync('s.png', await d.screenshot());
  run('sips', ['-Z', '437', '-s', 'format', 'jpeg', '-s', 'formatOptions', '40', 's.png', '--out', 's.jpg']);
  readFileSync('s.jpg').toString('base64').match(/.{1,900}/g).forEach((l) => console.log(`IMG ${name} ${l}`));
};
const look = async (name, points) => {
  await wait(8000); await thumb(name);
  let [s, ms] = await axe('describe-ui'); log(name, 'TREE', ms, names(s));
  for (const p of points) { [s, ms] = await axe('describe-ui', '--point', p); log(name, 'POINT', p, ms, names(s)); }
  [s, ms] = await axe('snapshot-ui'); log(name, 'SNAP', ms, s.slice(0, 1500));
};
try {
  for (const a of [['--help'], ['describe-ui', '--help'], ['snapshot', '--help'], ['snapshot-ui', '--help'], ['web', '--help'], ['displays', '--help']]) { try { console.log('HELP', a.join(' '), run('axe', a).toString()); } catch (e) { console.log('HELP none', a.join(' ')); } }
  await d.start(); await d.install('Demo.app', { grant: true }); await d.addMedia('test/fixtures/photo.png');
  const fresh = async () => { await d.launch('com.example.demo'); await wait(4000); };
  await fresh(); await tap(/^Web$/); await look('1web', ['60,110', '60,160', '200,200']);
  await fresh(); await tap(/^Safari$/); await look('2safari', ['100,150', '200,250', '40,80']);
  await fresh(); await tap(/^Share/); await look('3share', ['200,600', '100,700']);
  await fresh(); await tap(/^Choose photo/); await look('4photos', ['70,330', '200,330', '360,80', '40,80', '200,150']);
  await fresh(); await d.biometrics('enrolled'); await tap(/^Unlock/); await wait(3000); await d.biometrics('noMatch'); await look('5face', ['201,458', '201,515', '150,380']);
} catch (e) { log('FAILED', e.stack); process.exitCode = 1; } finally { await d.stop(); }
