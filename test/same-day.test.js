import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { shiftedDays } from '../src/same-day.js';

const zones = (texts, language = 'en') => texts.map((list) => ({ texts: list, language, today: Date.UTC(2026, 11, 30) }));

test('only dates that are a day earlier count', () => {
  const west = (there, here, language) => shiftedDays(zones([[there], [here], [here]], language)).length;
  assert.equal(west('Dec 31, 2026', 'Jan 1, 2027'), 1);
  assert.equal(west('Due Thu, Dec 24', 'Due Fri, Dec 25'), 1);
  assert.equal(west('Dec 31', 'Jan 1'), 1);
  assert.equal(west('24.12.2026', '25.12.2026', 'de'), 1);
  assert.equal(west('24. Dezember 2026', '25. Dezember 2026', 'de'), 1);
  assert.equal(west('2026年12月24日', '2026年12月25日', 'ja'), 1);
  assert.equal(west('2/28/2027', '3/1/2027'), 1);
  // A moment with its time, today, a number that counts something, and a day later are all right.
  assert.equal(west('Dec 24, 2026, 23:30', 'Dec 25, 2026, 00:30'), 0);
  assert.equal(west('Dec 29, 2026', 'Dec 30, 2026'), 0);
  assert.equal(west('24 visitors', '25 visitors'), 0);
  assert.equal(west('Dec 26, 2026', 'Dec 25, 2026'), 0);
  assert.equal(west('Dec 20, 2026', 'Dec 25, 2026'), 0);
});

let driver;
let server;
let base;
const day = "const day = new Date('2027-03-01'), show = (id, text) => document.getElementById(id).textContent = text;";
const pages = {
  '/west': `<p id="a"></p><p id="b"></p><script>${day} show('a', 'Born ' + day.toLocaleDateString('en-US')); show('b', day.toLocaleDateString('en-US', { timeZone: 'UTC', dateStyle: 'long' }));</script>`,
  '/east': `<input type="date"><script>document.querySelector('input').value = new Date(2027, 2, 1).toISOString().slice(0, 10);</script>`,
  '/slow': `<p>Tea 1</p><p id="a"></p><p id="b"></p><p id="c"></p><script>${day} setTimeout(() => { show('a', day.toLocaleDateString('en-US')); show('b', '2 cups'); show('c', '3 cups'); }, 1500);</script>`,
  '/steps': `<p id="a"></p><button onclick="a.textContent = '4 cups'">More</button>`,
  '/good': `<p id="a"></p><script>${day} fetch('/data').then(() => show('a', new Date(2027, 2, 1).toLocaleDateString('en-US')));</script>`,
};
before(async () => {
  server = createServer((req, res) => res.setHeader('content-type', 'text/html').end(`<!doctype html><html lang="en"><title>Tea</title><body>${pages[req.url] ?? ''}`));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server.close();
});
const run = (step) => runStep(driver, normalizeStep(step));

test('a page with such a date fails, and says where and why', async () => {
  await run({ open: `${base}/west` });
  await assert.rejects(run('assertSameDay'), ({ message }) => {
    assert.match(message, /^a date shows a day too early in some places:\n"Born 3\/1\/2027" shows as "Born 2\/28\/2027" west of Greenwich\nWest: .*timeZone: 'UTC'$/);
    return true;
  });
  await run({ assertSameDay: { except: ['Born'] } });
  await run({ open: `${base}/east` });
  await assert.rejects(run('assertSameDay'), /"2027-03-01" shows as "2027-02-28" east of Greenwich\nEast: toISOString/);
});

test('a page with the same date everywhere passes, and keeps its own time zone', async () => {
  await run({ open: `${base}/good` });
  const zone = () => driver.page.evaluate(() => new Date().getTimezoneOffset());
  const before = await zone();
  assert.equal((await run('assertSameDay')).text, 'compared 1 text with a number in three time zones');
  assert.equal(await zone(), before);
});

test('an app that takes long to start is waited for, and one that needs steps is named', async () => {
  await run({ open: `${base}/slow` });
  await run({ waitFor: '3 cups' });
  await assert.rejects(run('assertSameDay'), /"3\/1\/2027" shows as "2\/28\/2027" west/);
  await run({ open: `${base}/steps` });
  await run({ tap: 'More' });
  assert.match((await run('assertSameDay')).text, /^compared 0 texts .*\. This page shows 1, but not when it is opened anew$/);
});

test('after a timezone step, it says that it needs none', async () => {
  const other = await createDriver('browser', { device: 'Pixel 9' });
  try {
    await runStep(other, normalizeStep({ timezone: 'Asia/Jakarta' }));
    await runStep(other, normalizeStep({ open: `${base}/good` }));
    await assert.rejects(runStep(other, normalizeStep('assertSameDay')), /sets time zones itself/);
  } finally {
    await other.stop();
  }
});
