import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let server, home, body;
const drivers = {};
before(async () => {
  server = createServer((req, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(`<!doctype html><html lang="en"><title>Order</title><meta name="viewport" content="width=device-width">${body}</html>`));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}`;
  for (const device of ['Pixel 9', 'Desktop Chrome']) drivers[device] = await createDriver('browser', { device });
});
after(async () => {
  for (const driver of Object.values(drivers)) await driver.stop();
  server?.closeAllConnections();
  server?.close();
});
const check = async (html, steps = [], { step = 'assertKeeps', device = 'Pixel 9' } = {}) => {
  body = html;
  const driver = drivers[device];
  await driver.open(home);
  for (const one of steps) await runStep(driver, normalizeStep(one));
  return runStep(driver, normalizeStep(step)).then(({ text }) => text, (err) => err.message);
};
const FORM = '<label>Name <input name="who"></label><label><input type="checkbox" name="news"> Newsletter</label>';
const FILL = [{ type: { into: 'Name', text: 'Ada' } }, { tap: 'Newsletter' }];
/** Draws the form for a wide page and for a narrow one, as a component does that asks for the width. */
const drawn = `<template id="form">${FORM}</template><div id="app"></div><script>const wide = matchMedia('(min-width: 600px)'); const draw = () => { app.innerHTML = (wide.matches ? '<h1>Order</h1>' : '<h2>Order</h2>') + form.innerHTML; }; wide.onchange = draw; draw();</script>`;

test('a form that CSS lays out keeps what was filled in', async () => {
  assert.equal(await check(FORM, FILL), '2 filled-in fields and the place on the page are still there');
  assert.equal(await check(FORM, FILL, { device: 'Desktop Chrome', step: { assertKeeps: 'turned' } }), '2 filled-in fields and the place on the page are still there');
  const sizes = await Promise.all(Object.values(drivers).map(({ page }) => page.evaluate(() => innerWidth > innerHeight)));
  assert.deepEqual(sizes, [false, true], 'the screens are as before');
});

test('a form that is drawn anew for another width is found, on a phone and on a desktop', async () => {
  const end = '\nKeep one form for all widths and change its looks with CSS. A component that is drawn for one width only loses its state';
  assert.equal(await check(drawn, FILL), `the page loses what the person did once the phone was turned and turned back:\n"Name" has lost its text\n"Newsletter" is not ticked any more${end}`);
  assert.equal(await check(drawn, FILL, { device: 'Desktop Chrome' }), `the page loses what the person did once the window was made narrow and wide again:\n"Name" has lost its text\n"Newsletter" is not ticked any more${end}`);
  assert.equal(await check(drawn, FILL, { step: { assertKeeps: { except: ['Name', 'Newsletter'] } } }), '2 filled-in fields and the place on the page are still there');
});

test('two forms for two widths are found while the phone is turned', async () => {
  const two = '<style>@media (min-width: 600px) { .low { display: none } } @media (max-width: 599px) { .wide { display: none } }</style><div class="low"><label>Name <input></label></div><div class="wide"><label>Name <input></label></div>';
  assert.match(await check(two, FILL.slice(0, 1)), /^the page loses what the person did while the phone is turned:\n"Name" has lost its text/);
  // A field that waits out of sight is no loss.
  assert.equal(await check('<style>@media (min-width: 600px) { label { display: none } }</style><label>Name <input></label>', FILL.slice(0, 1)), '1 filled-in field and the place on the page are still there');
});

test('a dialog that closes and a page that starts again are found', async () => {
  const dialog = (script) => `<button onclick="d.showModal()">Open</button><dialog id="d"><h2>Size</h2></dialog><script>${script}</script>`;
  assert.match(await check(dialog('onresize = () => d.close();'), [{ tap: 'Open' }]), /the dialog that was open is closed/);
  assert.match(await check(dialog(''), [{ tap: 'Open' }]), /the open dialog and the place/);
  const long = (script) => `<div id="all">${Array.from({ length: 200 }, (_, i) => `<p>Tea ${i}</p>`).join('')}</div><script>addEventListener('resize', () => { ${script} });</script>`;
  assert.match(await check(long('scrollTo(0, 0);'), [{ scrollTo: 'Tea 150' }]), /the page is at its start again/);
  assert.equal(await check(long(''), [{ scrollTo: 'Tea 150' }]), '0 filled-in fields and the place on the page are still there');
});

test('nothing to lose and a step for Android are said', async () => {
  assert.match(await check(FORM), /^nothing is filled in, ticked or open here that could be lost/);
  assert.match(await check(FORM, FILL, { step: { assertKeeps: 'ended' } }), /is for Android only\. In a browser, use assertKeeps, or assertUnsaved/);
});
