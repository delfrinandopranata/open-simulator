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

const strip = (n) => JSON.stringify(n, (k, v) => (k === 'children' ? undefined : v)).slice(0, 1500);
const look = async (name, points) => {
  await wait(7000);
  let [s, ms] = await axe('describe-ui');
  try { JSON.parse(s).forEach((n, i) => i && log(name, 'ROOT', i, strip(n))); } catch (e) { log('?', e.message); }
  for (const p of points) { [s, ms] = await axe('describe-ui', '--point', p); let f = ''; try { const n = JSON.parse(s); f = strip(Array.isArray(n) ? n[0] : n); } catch {} log(name, 'POINT', p, ms, f, names(s).slice(0, 900)); }
  [s, ms] = await axe('describe-ui', '--agent'); log(name, 'AGENT', ms, s.slice(0, 2800));
  [s, ms] = await axe('describe-ui', '--agent', '--web', '--view', 'full'); log(name, 'WEB', ms, s.slice(0, 2800));
};
const { spawn } = await import('node:child_process');
const serve = async (lines) => { const p = spawn('axe', ['serve', '--udid', d.udid]); let out = ''; p.stdout.on('data', (c) => { out += c; log('serve <', c.length, String(c).slice(0, 160).replace(/\s+/g, ' ')); }); p.stderr.on('data', (c) => log('serve err', String(c).slice(0, 500))); for (const l of lines) { p.stdin.write(l + '\n'); log('serve >', l); await wait(1500); } for (const l of lines.concat(lines, lines)) p.stdin.write(l + '\n'); await wait(6000); p.stdin.end(); await wait(1000); p.kill(); };
try {
  for (const a of [['serve', '--help'], ['rotate', '--help'], ['batch', '--help']]) console.log('HELP', a.join(' '), run('axe', a).toString());
  await d.start(); await d.install('Demo.app', { grant: true }); await d.addMedia('test/fixtures/photo.png');
  const fresh = async () => { await d.launch('com.example.demo'); await wait(4000); };
  await fresh(); await tap(/^Web$/); await look('1web', ['200,110', '200,500', '200,700', '60,200']); await serve(['describe-ui --point 200,500', 'describe-ui --point 60,110', 'describe-ui']);
  await fresh(); await tap(/^Safari$/); await look('2safari', ['200,600', '200,80', '360,820', '200,820']);
  await fresh(); await tap(/^Share/); await look('3share', ['200,480', '390,600', '200,300', '200,860']);
  await fresh(); await tap(/^Choose photo/); await look('4photos', ['70,330', '200,330', '360,80', '40,80', '200,150']);
  await fresh(); await d.biometrics('enrolled'); await tap(/^Unlock/); await wait(3000); await d.biometrics('noMatch'); await look('5face', ['100,300', '100,440']);
} catch (e) { log('FAILED', e.stack); process.exitCode = 1; } finally { await d.stop(); }
