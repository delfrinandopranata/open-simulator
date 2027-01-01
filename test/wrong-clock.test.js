import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { timeInWords, lostTexts, wrongTimes } from '../src/wrong-clock.js';

/** Writes how long ago something was, as `say` does for the minutes. The server sent it 5 minutes ago by its own clock. */
const ago = (say, language = 'en') => () => `<html lang="${language}"><title>Mail</title><h1>Mail</h1><p>Ann: Hello</p><p id="t"></p><script>const sent = ${Date.now() - 300_000}, now = ${Date.now()}; const words = new Intl.RelativeTimeFormat('${language}'); const write = (m) => words.format(-Math.round(Math.abs(m) < 60 ? m : m / 60), Math.abs(m) < 60 ? 'minute' : 'hour'); const m = (Date.now() - sent) / 60000; t.textContent = ${say};</script></html>`;
const PAGES = new Map(Object.entries({
  '/ago': ago('write(m)'),
  '/german': ago('write(m)', 'de'),
  '/short': ago("Math.round(m) + 'm ago'"),
  '/kind': ago("m < 1 ? 'just now' : write(m)"),
  '/server': ago('write((now - sent) / 60000)'),
  '/sale': () => `<html lang="en"><title>Sale</title><h1>Sale</h1><p id="t"></p><script>const ends = ${Date.now() + 7_200_000}; const s = Math.round((ends - Date.now()) / 1000); t.textContent = 'Ends in ' + Math.trunc(s / 3600) + ':' + String(Math.abs(Math.trunc(s / 60) % 60)).padStart(2, '0');</script></html>`,
  '/due': () => `<html lang="en"><title>Parcel</title><h1>Parcel</h1><p id="t"></p><script>t.textContent = 'It comes ' + new Intl.RelativeTimeFormat('en').format(Math.round((${Date.now() + 172_800_000} - Date.now()) / 3600000), 'hour');</script></html>`,
  // The time at which the session ends stands in the browser, and the page alone judges it.
  '/account': () => `<html lang="en"><title>Account</title><h1 id="h">Your orders</h1><p class="in">Two pots of tea</p><p class="in">Sent to your home</p><button class="in">Order again</button><script>localStorage.ends ??= ${Date.now() + 3_600_000}; if (Date.now() > localStorage.ends) { delete localStorage.ends; localStorage.out = 'yes'; } if (localStorage.out) { h.textContent = 'Sign in'; for (const el of document.querySelectorAll('.in')) el.hidden = true; }</script></html>`,
  '/gate': () => `<html lang="en"><title>Gate</title><h1>Gate</h1><script>if (Date.now() > ${Date.now() + 3_600_000}) location.href = '/out';</script></html>`,
  '/save': () => `<html lang="en"><title>Note</title><h1>Note</h1><button onclick="if (Math.abs(Date.now() - ${Date.now()}) < 600000) t.textContent = 'Saved'; else throw new Error('token used too early')">Save</button><p id="t"></p></html>`,
  '/morning': () => `<html lang="en"><title>Home</title><h1 id="h"></h1><p>Your tea</p><p>Your pots</p><p id="t"></p><script>h.textContent = ['Good night', 'Good morning', 'Good day', 'Good evening'][Math.floor(new Date().getHours() / 6)]; t.textContent = 'It is ' + new Date().toLocaleTimeString('en');</script></html>`,
}));
let server, home, driver;
before(async () => {
  server = createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    const write = PAGES.get(req.url);
    res.end(`<!doctype html><meta charset="utf-8">${typeof write === 'function' ? write() : '<title>Out</title><h1>Signed out</h1>'}`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(async () => {
  await driver.stop();
  server.close();
});
const check = async (path, step = 'assertWrongClock') => {
  await driver.open(home + path);
  return runStep(driver, normalizeStep(step), {});
};

test('times that cannot be are found, in the language of the page', async () => {
  await assert.rejects(check('/ago'), /^Error: the page trusts the clock of the device, which can be wrong:\nwith a clock that is 3 hours behind:\n"in 3 hours" shows\nCount from/);
  await assert.rejects(check('/german'), /"in 3 Stunden" shows/);
  await assert.rejects(check('/short'), /3 hours behind:\n"-175m ago" shows/);
  await assert.rejects(check('/sale'), /^.*\nwith a clock that is 3 hours ahead:\n"Ends in -1:00" shows\n/);
});

test('a page that goes by the server, or says "just now", passes', async () => {
  assert.match((await check('/server')).text, /nothing breaks with a clock that is 3 hours behind or ahead/);
  await check('/kind');
  await check('/due');
  await check('/morning');
  await check('/ago', { assertWrongClock: { except: ['in 3'] } });
});

test('a page that signs people out is found, and the sign-in is still there afterwards', async () => {
  await assert.rejects(check('/account'), /^.*\nwith a clock that is 3 hours ahead:\n"Your orders" does not show\n/);
  assert.match(await driver.page.innerText('body'), /Two pots of tea/);
  await assert.rejects(check('/gate'), /3 hours ahead:\nthe page leads to \/out/);
  await check('/account', { assertWrongClock: '10m' });
});

test('steps that no longer work are found', async () => {
  await assert.rejects(check('/save', { assertWrongClock: { by: '1d', steps: [{ tap: 'Save' }, { assertVisible: 'Saved' }], timeout: 2000 } }), (err) => {
    assert.match(err.message, /with a clock that is 1 day behind:/);
    assert.match(err.message, /assertVisible/);
    assert.match(err.message, /token used too early/);
    return true;
  });
});

test('only times that do not stand there anyway count', () => {
  assert.deepEqual(wrongTimes(['Tea, in 2 hours', 'in 3 hours', 'in 3 hours'], [['Tea, in 5 hours', 'in 1 hour']], 'en'), ['in 3 hours']);
  assert.deepEqual(wrongTimes(['-3 °C', '10:00 -12:00', 'A-3b', 'in 3 houses'], [['-5 °C', '11:00 -13:00']], 'en'), []);
  assert.deepEqual(wrongTimes(['dalam 3 jam', '3 時間後'], [[]], 'nonsense-language'), []);
  assert.deepEqual(wrongTimes(['dalam 3 jam'], [[]], 'id'), ['dalam 3 jam']);
  assert.deepEqual(lostTexts(['Hi'], [['Hi', 'Good morning', 'Tea', 'Pots'], ['Hi', 'Good morning', 'Tea', 'Pots']]), ['Good morning', 'Tea', 'Pots']);
  assert.deepEqual(lostTexts(['Good day', 'Tea', 'Pots'], [['Good morning', 'Tea', 'Pots']]), []);
  assert.deepEqual([10_800_000, 86_400_000, 60_000].map(timeInWords), ['3 hours', '1 day', '1 minute']);
});

test('what the step cannot take is refused', () => {
  for (const by of ['5s', 'soon', 3]) assert.throws(() => normalizeStep({ assertWrongClock: by }), /takes how far the clock is off/);
  assert.throws(() => normalizeStep({ assertWrongClock: { steps: ['assertFast'] } }), /cannot take assertFast/);
});
