import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createDriver } from '../src/drivers/index.js';
import { sleep } from '../src/exec.js';
const [target, path, app] = process.argv.slice(2);
const say = (title, text) => { for (let i = 0, n = 0; i < Math.max(1, text.length) && n < 4; i += 30000, n++) console.log(`::notice title=${title} ${n}::${text.slice(i, i + 30000).replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A')}`); };
const cut = (text) => text.split('\n').map((l) => l.slice(0, 400)).join('\n');
const driver = await createDriver(target);
try {
  await driver.install(path);
  await driver.launch(app);
  await sleep(target === 'ios' ? 60_000 : 25_000);
  if (target === 'android') {
    const pid = (await driver.shell(`pidof ${app}`, { check: false })).stdout.trim();
    say('pid', pid);
    say('warn', cut((await driver.shell(`logcat -d -v tag --pid=${pid} '*:W'`)).stdout));
    say('marked', cut((await driver.shell(`logcat -d -v threadtime --pid=${pid}`)).stdout.split('\n').filter((l) => /P\d |flutter|ReactNative/i.test(l)).join('\n')));
    say('crash', (await driver.shell('logcat -b crash -d')).stdout.slice(0, 5000));
  } else {
    say('logs', cut(await driver.logs()));
    const show = async (predicate, ...more) => (await driver.simctl(['spawn', driver.udid, 'log', 'show', '--last', '4m', '--style', 'compact', ...more, '--predicate', predicate], { check: false })).stdout;
    const name = path.split('/').at(-1).replace('.app', '');
    say('errors', cut(await show(`process == "${name}" AND (messageType == error OR messageType == fault)`)).slice(0, 60000));
    say('marked', cut(await show(`process == "${name}" AND (eventMessage CONTAINS "P1 " OR eventMessage CONTAINS "P2 " OR eventMessage CONTAINS "P3 " OR eventMessage CONTAINS "P4 " OR eventMessage CONTAINS "P5 " OR eventMessage CONTAINS "P6 " OR eventMessage CONTAINS "P8 " OR eventMessage CONTAINS "xception" OR eventMessage CONTAINS "romise")`, '--info', '--debug')));
    const dir = join(homedir(), 'Library/Developer/CoreSimulator/Devices', driver.udid, 'data/tmp');
    for (const file of readdirSync(dir).filter((f) => f.startsWith('open-simulator-'))) say(`stderr`, cut(readFileSync(join(dir, file), 'utf8')).slice(0, 60000));
  }
  const elements = await driver.elements();
  say('screen', elements.map((e) => e.text).join(' | '));
} catch (err) { say('failed', String(err.stack)); process.exitCode = 1; } finally { await driver.stop(); }
