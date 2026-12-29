import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { leaksIn } from '../src/drivers/memory.js';
import { runStep } from '../src/runner.js';
const say = (title, text) => console.log(`::notice title=${title}::${String(text).slice(0, 25000).replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A')}`);
const driver = await createDriver('android');
const run = (step) => runStep(driver, normalizeStep(step));
try {
  await driver.install(process.argv[2]);
  for (const [title, open, steps] of [
    ['help', { open: 'sample-shop://now' }, [{ tap: 'Open help' }, { waitFor: 'How to use it' }, 'back', { waitFor: 'Open cart' }]],
    ['cart', { open: 'sample-shop://now' }, [{ tap: 'Read news' }, { tap: 'Take picture' }, { tap: 'Open cart' }, { waitFor: 'The cart is empty' }, 'back', { waitFor: 'Open cart' }]],
    ['settings', { launch: { app: 'com.android.settings', restart: true } }, [{ tap: 'Network & internet' }, { waitFor: 'Airplane mode' }, 'back', { waitFor: 'Network & internet' }]],
  ]) {
    try {
      await run(open);
      const samples = [];
      const times = [];
      for (let i = 0; i < 7; i++) {
        for (const step of steps) await run(step);
        const from = Date.now();
        samples.push(await driver.memory());
        times.push(Date.now() - from);
      }
      const { objects, parts, ...rest } = leaksIn(samples.slice(1));
      say(title, JSON.stringify({ times, bytes: samples.map((s) => s.bytes), onPage: samples.map((s) => s.onPage), offPage: samples.map((s) => s.offPage), screens: samples.map((s) => s.screens), pictures: samples.map((s) => s.pictures.all), rest, holders: samples.at(-1).holders, parts: parts.slice(0, 5), objects: objects.slice(0, 5) }));
    } catch (err) { say(`${title} failed`, err.stack); }
  }
} finally { await driver.stop(); }
