import { exec } from '../src/exec.js';
import { createDriver } from '../src/drivers/index.js';
const d = await createDriver('ios', {});
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const run = async (cmd, args, n = 1500) => { try { const r = await exec(cmd, args, { timeout: 60_000, check: false }); return (r.stdout + r.stderr).slice(0, n); } catch (e) { return e.message; } };
const texts = async () => (await d.elements()).map((e) => e.text).filter(Boolean).slice(0, 22);
async function shot(name) {
  await run('xcrun', ['simctl', 'io', d.udid, 'screenshot', `${name}.png`]);
  await run('sips', ['-Z', '500', '-s', 'format', 'jpeg', '-s', 'formatOptions', '40', `${name}.png`, '--out', `${name}.jpg`]);
  console.log(`JPG ${name} ${(await run('base64', ['-i', `${name}.jpg`], 1e6)).replace(/\s/g, '')}`);
}
try {
  await d.install('Demo.app');
  for (const [name, text] of [['plain', 'Ada'], ['pasted', 'Zoë 中文 🎉'], ['accent', 'Zoë']]) {
    await d.launch('com.example.demo'); await wait(4000);
    const f = (await d.elements()).find((e) => e.text === 'Your name');
    await d.tap(f.x + f.width / 2, f.y + f.height / 2); await wait(3000);
    await d.type(text); if (name === 'pasted') await d.type(' ok');
    log(name, 'typed', JSON.stringify(await texts()));
    await d.key('enter');
    let seen = [];
    for (let i = 0; i < 6; i++) { await wait(3000); seen = await texts(); log(name, 'after enter', JSON.stringify(seen)); }
    await shot(name);
    if (seen.length < 5) {
      log(await run('axe', ['describe-ui', '--udid', d.udid], 3000));
      const pid = (await run('pgrep', ['-x', 'Demo'])).trim().split('\n')[0]; log('pid', pid);
      log(await run('sample', [pid, '2'], 6000));
      log(await run('xcrun', ['simctl', 'spawn', d.udid, 'log', 'show', '--last', '1m', '--style', 'compact', '--predicate', 'process == "Demo" and messageType >= 16'], 5000));
      await d.home().catch((e) => log(e.message)); await wait(5000); log('home', JSON.stringify(await texts()));
    }
  }
} catch (e) { log(e.stack); } finally { await d.stop(); }
