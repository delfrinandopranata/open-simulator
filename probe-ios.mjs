import { IosDriver } from './src/drivers/ios.js';
import { AxeServer } from './src/drivers/ios-outside.js';
const d = new IosDriver({}); const t0 = Date.now(); const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const mid = (e) => [Math.round(e.x + e.width / 2), Math.round(e.y + e.height / 2)];
const find = async (re) => (await d.elements()).find((e) => re.test(e.text ?? ''));
try {
  await d.start(); await d.install('Demo.app', { grant: true }); await d.launch('com.example.demo');
  let web; while (!(web = await find(/^Web$/))) await wait(1000);
  await d.tap(...mid(web)); let button; while (!(button = await find(/^Count/))) await wait(1000);
  const field = await find(/Web field/); log('button', JSON.stringify(button), 'field', JSON.stringify(field));
  const [x, y] = mid(button), [fx, fy] = mid(field); const server = new AxeServer(d.udid);
  const count = async () => { const a = await server.at({ x, y }).catch((e) => ({ AXLabel: 'ERR ' + e.message })); return a?.AXLabel ?? ''; };
  const variants = { plain: ['tap', '-x', x, '-y', y], hold: ['tap', '-x', x, '-y', y, '--hold', '0.1'], touch: ['touch', '-x', x, '-y', y, '--down', '--up', '--delay', '0.1'] };
  const score = {};
  for (const typing of [true, false]) for (let i = 0; i < 24; i++) for (const [name, args] of Object.entries(variants)) {
    if (Date.now() - t0 > 30 * 60000) break;
    if (typing) { await d.axe(['tap', '-x', String(fx), '-y', String(fy)]).catch((e) => log('field', e.message.slice(0, 100))); await d.axe(['type', 'a']).catch((e) => log('type', e.message.slice(0, 100))); }
    const before = await count(); const t = Date.now(); let err = '';
    await d.axe(args.map(String)).catch((e) => (err = e.message.slice(0, 120)));
    let after; const until = Date.now() + 12000; do { await wait(300); after = await count(); } while (after === before && Date.now() < until);
    const key = `${name}${typing ? '+typing' : ''}`; const s = (score[key] ??= { ok: 0, lost: 0, twice: 0 });
    const n = Number(after.match(/\d+/)) - Number(before.match(/\d+/)); s[n === 0 ? 'lost' : n === 1 ? 'ok' : 'twice']++;
    log(key, before, '->', after, Date.now() - t, err);
  }
  log('SCORE', JSON.stringify(score)); server.close();
} catch (e) { log('FAILED', e.stack); process.exitCode = 1; } finally { await d.stop(); }
