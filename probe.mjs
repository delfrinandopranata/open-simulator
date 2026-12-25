import { execFileSync as run } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { IosDriver as IosDriver } from './src/drivers/ios.js';
const d = new IosDriver({});
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const show = async (name) => {
  const all = await d.elements();
  log(name, all.slice(0, 1).map((e) => JSON.stringify(e)), all.filter((e) => /Screen|Greet|Hello|Nothing|Swip/.test(e.text ?? '')).map((e) => `${e.text} ${e.x},${e.y} ${e.width}x${e.height}`));
  writeFileSync('s.png', await d.screenshot());
  log(run('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', '-g', 'orientation', 's.png']).toString().replace(/\s+/g, ' '));
  return all;
};
const turn = async (n) => { run('./turn', [d.udid, String(n)], { stdio: 'inherit' }); await wait(8000); };
try {
  log(run('axe', ['--version']).toString(), run('axe', ['--help']).toString());
  try { log(run('axe', ['tap', '--help']).toString()); } catch {}
  let t = Date.now(); run('xcrun', ['clang', '-fobjc-arc', '-framework', 'Foundation', 'src/drivers/ios-rotate.m', '-o', 'turn'], { stdio: 'inherit' }); log('compiled', Date.now() - t);
  await d.start(); await d.install('Demo.app'); await d.launch('com.example.demo'); await wait(8000);
  await show('upright');
  for (const n of [3, 4]) {
    await turn(n);
    const all = await show(`turned ${n}`);
    const [W, H] = [all[0].width, all[0].height];
    const g = all.find((e) => e.text === 'Greet');
    if (!g) continue;
    const [x, y] = [Math.round(g.x + g.width / 2), Math.round(g.y + g.height / 2)];
    for (const [name, px, py] of [['as is', x, y], ['ccw', H - y, x], ['cw', y, W - x]]) {
      await d.launch('com.example.demo'); await wait(6000);
      try { await d.tap(px, py); } catch (e) { log(name, e.message); }
      await wait(5000);
      log('tap', name, px, py, (await d.elements()).some((e) => e.text === 'Hello') ? 'HIT' : 'miss', (await d.elements())[0].width);
    }
  }
  await turn(1); await show('upright again');
} catch (e) { log('FAILED', e.stack); process.exitCode = 1; } finally { await d.stop(); }
