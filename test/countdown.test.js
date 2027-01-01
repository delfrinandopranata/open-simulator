import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let server, base;
const bodies = [];
before(async () => {
  server = createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Tea</title><h1>Oolong</h1><p>24 reviews, 3 left</p>${bodies[Number(req.url.slice(1))] ?? ''}</html>`);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}/`;
});
after(() => {
  server?.close();
  server?.closeAllConnections();
});
const check = async (html, more) => {
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  try {
    await runStep(driver, normalizeStep({ open: `${base}${bodies.push(html) - 1}` }));
    return await runStep(driver, normalizeStep(more ? { assertCountdown: more } : 'assertCountdown')).then((result) => result.text, (err) => err.message);
  } finally {
    await driver.stop();
  }
};
const WRONG = 'the countdown is not right:\n';
/** One that works out what is left from its end. `show` turns the seconds into what the page says. */
const clock = (seconds, { show = '`0:${String(left).padStart(2, "0")}`', least = 0, role = 'timer', end = '', start = `Date.now() + ${seconds} * 1000`, every = 200 } = {}) => `<p>Offer ends in <b id="t" role="${role}"></b></p><button id="again" disabled>Send again</button><script>
  const until = ${start}; const draw = () => { const left = Math.max(${least}, Math.ceil((until - Date.now()) / 1000)); t.textContent = ${show}; if (left <= 0) { ${end} } }; draw(); setInterval(draw, ${every});</script>`;
/** One that counts its ticks. */
const ticks = (seconds, { by = 1, last = 0, every = 1000 } = {}) => `<p>Wait <b id="t">${seconds}</b> seconds</p><script>let left = ${seconds}; const timer = setInterval(() => { if (left <= ${last}) return clearInterval(timer); left -= ${by}; t.textContent = left; }, ${every});</script>`;

// Each waits for most of its time, so some of them run side by side.
describe('assertCountdown', { concurrency: 4 }, () => {
  test('a countdown that goes by the clock passes, over its end as well', async () => {
    assert.equal(await check(clock(20, { end: 'again.disabled = false' }), { then: 'Send again' }), 'counts right while the phone is locked and over its end');
    assert.equal(await check(clock(5, { end: 'again.disabled = false' }), { text: 'offer ends', then: 'Send again' }), 'counts right, and over its end');
    assert.equal(await check(clock(300, { show: '`${Math.floor(left / 60)} min ${left % 60} s`' })), 'counts right while the phone is locked, its end is further away than this step waits');
  });

  test('boxes for days, hours, minutes and seconds are one countdown', async () => {
    const boxes = '[86400, 3600, 60, 1].map((size, i) => `<span><b>${String(Math.floor(left / size) % [99, 24, 60, 60][i]).padStart(2, "0")}</b><i>${["Days", "Hours", "Minutes", "Seconds"][i]}</i></span>`).join("")';
    assert.equal(await check(clock(93_605, { show: boxes }).replace('t.textContent', 't.innerHTML')), 'counts right while the phone is locked, its end is further away than this step waits');
    assert.match(await check(clock(93_605, { show: boxes }).replace('t.textContent', 't.innerHTML'), { keeps: true }), /it starts over when the page is opened anew: 25:59:\d\d before, and 2[56]:\d\d:\d\d after/);
  });

  test('one that counts ticks falls behind while the phone is locked', async () => {
    assert.match(await check(ticks(40), { timeout: 0 }), /^the countdown is not right:\nafter the phone was locked for 4 seconds it shows 3\d s, and [23]\d s is right\. Work out what is left from the time at which it ends, and do not count ticks$/);
  });

  test('one that puts itself right when the page is in sight again passes', async () => {
    const html = `<p>Wait <b id="t">40</b> seconds</p><script>const until = Date.now() + 40000; let left = 40; setInterval(() => { left -= 1; t.textContent = left; }, 1000); document.addEventListener('visibilitychange', () => { if (!document.hidden) { left = Math.ceil((until - Date.now()) / 1000); t.textContent = left; } });</script>`;
    assert.equal(await check(html, { timeout: 0 }), 'counts right while the phone is locked, its end is further away than this step waits');
  });

  test('a wrong pace and a wrong end are found', async () => {
    assert.match(await check(ticks(60, { by: 2 }), { timeout: 0 }), /^the countdown is not right:\nit loses \d s in \d seconds\. Two timers may run at once/);
    assert.match(await check(clock(5, { least: -99, show: 'left + " s"' })), /^the countdown is not right:\nit goes on after its end and shows "-\d s"\. Stop it at 0$/);
    assert.equal(await check(ticks(7, { last: 2 })), `${WRONG}it stops at 2 s and does not end`);
  });

  test('what comes after the end has to come then, and not before', async () => {
    assert.equal(await check(clock(5), { then: 'Send again' }), `${WRONG}"Send again" is still off after the end`);
    assert.equal(await check(clock(5), { then: 'New offer' }), `${WRONG}"New offer" does not come after the end`);
    assert.equal(await check(clock(5).replace(' disabled', ''), { then: 'Send again' }), `${WRONG}"Send again" can be tapped while it still counts`);
    assert.match(await check(clock(200), { then: 'Send again' }), /^3:\d\d are left, so this step cannot see whether "Send again" comes at the end/);
    // The button itself counts.
    const inside = clock(5, { show: 'left ? `Resend in ${left}s` : "Resend"', end: 'again.disabled = false' }).replace(/t\.textContent/, 'again.textContent');
    assert.equal(await check(inside, { then: 'Resend' }), 'counts right, and over its end');
  });

  test('a countdown that starts over or is gone in a page opened anew is found with keeps', async () => {
    assert.match(await check(clock(50), { keeps: true, timeout: 0 }), /^the countdown is not right:\nit starts over when the page is opened anew: [34]\d s before, and 4\d s after$/);
    const kept = clock(50, { start: '(sessionStorage.until ??= Date.now() + 50000)' });
    assert.equal(await check(kept, { keeps: true, timeout: 0 }), 'counts right while the phone is locked, its end is further away than this step waits');
  });

  test('one that is read out each second is found, and other pages are named', async () => {
    assert.match(await check(clock(50, { role: 'status' }), { timeout: 0 }), /^the countdown is not right:\nscreen readers read it out each second/);
    assert.equal(await check(clock(50, { role: 'status' }), { timeout: 0, except: 'screen readers' }), 'counts right while the phone is locked, its end is further away than this step waits');
    assert.match(await check('<p>Tea</p>'), /^no countdown on the page goes down within 2\.3 s\. Put this step after what starts it$/);
    assert.match(await check('<p id="t">0</p><script>let n = 0; setInterval(() => { t.textContent = ++n; }, 1000)</script>'), /^a number goes up, and none counts down$/);
    assert.match(await check(clock(50), { text: 'Sale' }), /^no countdown beside "Sale" goes down/);
    assert.throws(() => normalizeStep({ assertCountdown: { keeps: 'yes' } }), /keeps must be true/);
  });
});
