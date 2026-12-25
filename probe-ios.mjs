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


const { AxeServer, withOutside } = await import('./src/drivers/ios-outside.js');
const leaves = (n, out = []) => { if (n.children?.length) n.children.forEach((c) => leaves(c, out)); else if (n.type === 'Group') out.push([n.AXLabel, n.frame?.x, n.frame?.y, n.frame?.width, n.frame?.height].map((v) => typeof v === 'number' ? Math.round(v) : v ?? '').join()); return out; };
let server;
const look = async (name) => {
  await wait(6000);
  const [s, ms] = await axe('describe-ui');
  const tree = JSON.parse(s);
  log(name, 'TREE', ms, 'LEAVES', leaves(tree[0]).join(' | ').slice(0, 2500));
  let n = 0; const asked = [];
  let t = Date.now(); server ??= new AxeServer(d.udid);
  try { const r = await withOutside(tree, async (p) => { n++; const u = Date.now(); const a = await server.at(p); asked.push(`${p.x},${p.y}:${a ? a.pid === tree[0].pid ? 'own' : `${a.type}` : '-'}:${Date.now() - u}`); return a; }); log(name, 'OUTSIDE', n, 'points', Date.now() - t, 'ms', 'extra roots', r.length - tree.length); } catch (e) { log(name, 'FAILED', e.stack); }
  log(name, 'ASKED', asked.join(' ').slice(0, 6000));
  t = Date.now(); const all = await d.elements(); log(name, 'ELEMENTS', Date.now() - t, 'ms', all.filter((e) => e.text).map((e) => `${e.role}:${e.text.slice(0, 50)}@${Math.round(e.x)},${Math.round(e.y)},${Math.round(e.width)},${Math.round(e.height)}${e.coveredBy ? '(covered)' : ''}`).join(' ; ').slice(0, 5000));
  await thumb(name).catch(() => {});
};
try {
  await d.start(); await look('0home'); await d.install('Demo.app', { grant: true }); await d.addMedia('test/fixtures/photo.png');
  const fresh = async () => { await d.launch('com.example.demo'); await wait(4000); };
  await fresh(); await look('1demo');
  await d.launch('com.apple.Preferences'); await look('2settings');
  await fresh(); await tap(/^Web$/); await look('3web'); await tap(/^Web button/); await look('3tapped');
  await fresh(); await tap(/^Safari$/); await look('4safari');
  await fresh(); await tap(/^Share/); await look('5share');
  await fresh(); await tap(/^Choose photo/); await look('6photos');
  await fresh(); await d.biometrics('enrolled'); await tap(/^Unlock/); await wait(3000); await d.biometrics('noMatch'); await look('7face');
  await d.open('https://example.com'); await wait(15000); await look('8mobilesafari');
} catch (e) { log('FAILED', e.stack); process.exitCode = 1; } finally { server?.close(); await d.stop(); }
