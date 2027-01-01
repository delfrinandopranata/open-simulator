import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { changesOf, unnoticed } from '../src/other-tab.js';
import { runStep } from '../src/runner.js';

/** A shop that keeps its cart in the browser. `hears` is what makes it draw again. */
const shop = (hears = '') => `<!doctype html><html lang="en"><title>Teas</title><meta name="viewport" content="width=device-width"><h1>Teas</h1><p id="cart"></p><p id="clock"></p><p>${'Offer '}<span id="offer"></span></p>
<button id="add">Add Sencha</button><button id="menu">Menu</button><p id="open" hidden>Delivery</p><script>
const draw = () => { const n = Number(localStorage.getItem('cart') ?? 0); cart.textContent = n ? n + ' in the cart' : 'The cart is empty'; };
add.onclick = () => { localStorage.setItem('cart', Number(localStorage.getItem('cart') ?? 0) + 1); draw(); };
menu.onclick = () => { open.hidden = false; document.querySelector('#open').hidden = false; };
offer.textContent = Math.random().toString(36).slice(2).replace(/\\d/g, 'x');
if (location.pathname === '/hears') setInterval(() => { clock.textContent = 'It is ' + Math.round(performance.now() / 100); }, 100);
${hears}; draw();</script></html>`;
/** A page that the server fills for somebody who is signed in. */
const account = (isIn, hears) => `<!doctype html><html lang="en"><title>Account</title><meta name="viewport" content="width=device-width"><h1>${isIn ? 'Hello Ann' : 'Sign in'}</h1>${isIn ? '<p>Order 17: Sencha</p><button>Sign out</button>' : ''}<script>
document.querySelector('button')?.addEventListener('click', async () => { await fetch('/out', { method: 'POST' }); location.reload(); });${hears}</script></html>`;
const AGAIN = "document.addEventListener('visibilitychange', () => location.reload());";

let server, home, driver, isIn;
before(async () => {
  server = createServer((req, res) => {
    if (req.url === '/out') isIn = false;
    res.setHeader('content-type', 'text/html; charset=utf-8').end({ '/cart': shop(), '/hears': shop("addEventListener('storage', draw)"), '/account': account(isIn, ''), '/asks': account(isIn, AGAIN) }[req.url] ?? '');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.closeAllConnections();
  server?.close();
});
const run = async (path, steps, more = {}) => {
  isIn = true;
  await driver.open(`${home}${path}`);
  await driver.page.evaluate(() => localStorage.clear());
  await driver.reload();
  return runStep(driver, normalizeStep({ assertOtherTab: { steps, timeout: 2_000, ...more } }));
};
const ADVICE = '\nListen for the event "storage" or a BroadcastChannel, or ask the server again on "visibilitychange"';
const WRONG = 'another tab with this page does not notice these steps when somebody comes back to it:\n';

test('a second tab that keeps up passes', async () => {
  assert.equal((await run('/hears', [{ tap: 'Add Sencha' }])).text, 'another tab shows it too');
  assert.match(await driver.page.evaluate(() => document.body.innerText), /1 in the cart/, 'the first tab stays open');
  assert.equal(driver.context.pages().length, 1);
  assert.equal((await run('/asks', [{ tap: 'Sign out' }])).text, 'another tab shows it too');
});

test('a second tab that still shows the old state is found', async () => {
  await assert.rejects(run('/cart', [{ tap: 'Add Sencha' }]), { message: `${WRONG}it still shows "The cart is empty"\nit does not show "1 in the cart"${ADVICE}` });
  await assert.rejects(run('/account', [{ tap: 'Sign out' }], { except: ['Sign'] }), { message: `${WRONG}it still shows "Hello Ann"\nit still shows "Order 17: Sencha"${ADVICE}` });
});

test('steps that no other tab could notice say so', async () => {
  await assert.rejects(run('/cart', [{ tap: 'Menu' }]), /shows the same as before, so there is nothing that another tab could miss/);
  assert.throws(() => normalizeStep({ assertOtherTab: [] }), /needs the steps that change something/);
  assert.throws(() => normalizeStep({ assertOtherTab: [{ open: 'https://example.com' }] }), /cannot take open/);
});

test('a line that changes by itself is none that a tab misses', () => {
  const before = ['It is 12:01', '1 tea', 'Ann'];
  const changes = changesOf(before, ['It is 12:02', '2 teas', 'Loading...']);
  assert.deepEqual(changes, { came: ['It is 12:02', '2 teas'], went: before });
  assert.deepEqual(unnoticed(changes, before, ['It is 12:03', '1 tea', 'Ann']), { lacks: ['2 teas'], still: ['1 tea', 'Ann'] });
});
