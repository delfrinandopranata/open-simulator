import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const VIEW = '<!doctype html><meta charset="utf-8"><title>Shop</title><meta name="viewport" content="width=device-width';
const PAGES = {
  '/good': `${VIEW}"><style>input, select, textarea { font-size: 16px }</style>
    <form><label>E-mail address * <input type="email" name="mail" autocomplete="section-a username"></label><label>Password <input type="password" autocomplete="current-password"></label></form>
    <label>Phone <input type="tel"></label><label>Phone <input inputmode="tel"></label>
    <label>Verification code <input inputmode="numeric" autocomplete="one-time-code"></label>
    <label>Email template <input></label><label>Phone or email <input></label><label>Amount <input type="number"></label><label>Code <input></label>
    <label>Email of a friend <input type="email" onpaste="this.value = event.clipboardData.getData('text')"></label>
    <select><option>Tea</option></select><textarea></textarea>
    <input name="email" style="position:absolute;left:-9999px;font-size:9px"><input name="phone" style="display:none"><input name="phone" disabled><input type="checkbox" style="font-size:9px">`,
  '/still': `${VIEW}, maximum-scale=1"><input aria-label="Find" style="font-size:12px">`,
  '/bad': `${VIEW}"><style>input { font-size: 16px; display: block }</style>
    <form><label>E-mail address * <input name="mail" onpaste="return false"></label><label>Password <input type="password" id="secret" autocomplete="off"></label></form>
    <label>Nomor HP <input id="hp"></label><label>One-time code <input id="otp"></label><label>Card number <input id="card" type="number"></label>
    <select id="tea" style="font-size:13.33px"><option>Tea</option></select>
    <script>document.getElementById('secret').addEventListener('paste', (e) => e.preventDefault())</script>`,
};

let server;
let base;
before(async () => {
  server = createServer((req, res) => res.setHeader('content-type', 'text/html').end(PAGES[req.url] ?? ''));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  server.closeAllConnections();
});

const open = async (t, device) => {
  const driver = await createDriver('browser', { device });
  t.after(() => driver.stop());
  return (step) => runStep(driver, normalizeStep(step));
};

test('fields that are hard to fill in on a phone', async (t) => {
  const run = await open(t, 'Pixel 9');
  for (const page of ['/good', '/still']) {
    await run({ open: base + page });
    assert.deepEqual(await run('assertFields'), {}, page);
  }
  await run({ open: `${base}/bad` });
  await assert.rejects(run('assertFields'), (err) => {
    const lines = err.message.split('\n').map((line) => line.replace(/ at \d+,\d+/, ''));
    assert.deepEqual(lines, [
      '10 things make fields hard to fill in:',
      'field "E-mail address *" <input[name=mail]>: the keyboard of a phone has no @ on its first page. Use type="email"',
      'field "E-mail address *" <input[name=mail]>: password managers have to guess. Use autocomplete="username"',
      'field "E-mail address *" <input[name=mail]>: it refuses what somebody pastes, also from a password manager',
      'field "Password" <input#secret>: password managers have to guess. Use autocomplete="current-password" to sign in, or "new-password" to choose one',
      'field "Password" <input#secret>: it refuses what somebody pastes, also from a password manager',
      'field "Nomor HP" <input#hp>: the keyboard of a phone shows letters first. Use type="tel"',
      'field "One-time code" <input#otp>: the keyboard of a phone shows letters first. Use inputmode="numeric"',
      'field "One-time code" <input#otp>: a phone cannot offer the code from the message. Use autocomplete="one-time-code"',
      'field "Card number" <input#card>: type="number" drops zeros at the front, and is for amounts. Use inputmode="numeric"',
      'field <select#tea>: an iPhone zooms in when it is tapped, because its letters are 13.3 pixels large. Use 16 or more',
    ]);
    return true;
  });
  await assert.rejects(run({ assertFields: { except: ['password managers', 'keyboard', 'refuses', '#card', '#otp'] } }), /^Error: 1 thing makes fields hard to fill in:\nfield <select#tea>/);
});

test('on a desktop no keyboard covers the page and nothing zooms in', async (t) => {
  const run = await open(t, 'Desktop Chrome');
  await run({ open: `${base}/bad` });
  await assert.rejects(run('assertFields'), (err) => {
    assert.match(err.message, /^6 things make/);
    assert.doesNotMatch(err.message, /keyboard|zooms/);
    return true;
  });
});
