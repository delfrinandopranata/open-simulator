import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { isRefusal, judgeTwice } from '../src/retries.js';
import { runStep } from '../src/runner.js';

/** A shop. `after` is what its script does when the answer is lost, `right` when it came, and `headers` what it sends along. */
const shop = ({ after: lost = "say('That did not work. Try again')", right = "say('Thank you')", headers = '{}', to = '/orders', more = '' } = {}) => `<!doctype html><html lang="en"><title>Shop</title><meta name="viewport" content="width=device-width"><h1>Shop</h1>
<label>Tea <input></label><button id="send">Order</button><p role="status"></p>${more}<script>
const button = document.querySelector('#send'), status = document.querySelector('p'), key = crypto.randomUUID?.() ?? String(Math.random());
const say = (text) => { status.textContent = text; };
const send = async () => {
  button.disabled = true;
  try {
    const answer = await fetch('${to}', { method: 'POST', headers: ${headers}, body: JSON.stringify({ tea: document.querySelector('input').value }) });
    if (!answer.ok) throw new Error('no');
    button.disabled = false;
    ${right};
  } catch {
    button.disabled = false;
    ${lost};
  }
};
button.onclick = send;</script></html>`;
const KEY = "{ 'Idempotency-Key': key }";
const PAGES = new Map([
  ['/twice', shop()],
  ['/once', shop({ headers: KEY })],
  ['/quiet', shop({ to: '/quiet-orders' })],
  ['/silent', shop({ headers: KEY, after: '' })],
  ['/off', shop({ headers: KEY, after: "say('That did not work'); button.disabled = true" })],
  ['/stale', shop({ headers: KEY, right: "document.querySelector('h1').textContent = 'Thank you'" })],
  ['/dead', shop({ headers: KEY, after: "say('That did not work'); button.onclick = null" })],
  ['/other', shop({ headers: KEY, more: '<button id="retry" hidden>Try again</button>', after: "say('That did not work'); button.remove(); retry.hidden = false; retry.onclick = send" })],
  ['/itself', shop({ headers: KEY, after: "say('One moment'); if (!window.tried) { window.tried = true; setTimeout(send, 300); }" })],
  ['/dialog', shop({ headers: KEY, more: '<dialog aria-label="Error">No connection <button>OK</button></dialog>', after: "const box = document.querySelector('dialog'); box.showModal(); box.querySelector('button').onclick = () => box.close()" })],
  ['/stubborn', shop({ headers: KEY, more: '<dialog aria-label="Error">No connection <button>OK</button></dialog>', after: "const box = document.querySelector('dialog'); box.oncancel = (e) => e.preventDefault(); box.onkeydown = (e) => e.preventDefault(); box.showModal(); box.querySelector('button').onclick = () => box.close()" })],
  ['/refused', shop({ to: '/no' })],
  ['/form', '<!doctype html><title>Shop</title><form action="/orders" method="post"><button>Order</button></form>'],
]);

let server;
let base;
let driver;
const orders = [];
before(async () => {
  server = createServer(async (req, res) => {
    if (req.method === 'GET') {
      res.setHeader('content-type', 'text/html');
      if (req.url === '/list') return res.end(`<!doctype html><title>Orders</title><h1>Orders</h1>${orders.map(({ tea }) => `<p>${tea.replace(/[^\w ]/g, '')}</p>`).join('')}`);
      return res.end(PAGES.get(req.url) ?? '');
    }
    const parts = [];
    for await (const part of req) parts.push(part);
    res.setHeader('content-type', 'application/json');
    if (req.url === '/no') return (res.statusCode = 422), res.end('{}');
    const key = req.headers['idempotency-key'];
    let order = key && orders.find((one) => one.key === key);
    if (!order) orders.push((order = { id: 1000 + orders.length, key, ...JSON.parse(Buffer.concat(parts).toString()) }));
    return res.end(JSON.stringify(req.url === '/quiet-orders' ? { ok: true } : { order: { id: order.id } }));
  }).listen(0);
  await new Promise((done) => server.once('listening', done));
  base = `http://localhost:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server.closeAllConnections();
  server.close();
});
const run = async (path, more = {}, tea = 'Sencha') => {
  await runStep(driver, normalizeStep({ open: base + path }));
  if (path !== '/form') await runStep(driver, normalizeStep({ type: { into: 'Tea', text: tea } }));
  return runStep(driver, normalizeStep({ assertRetries: { text: 'Order', exact: true, ...more } }));
};

test('assertRetries passes a shop that knows the second order as the first', async () => {
  const count = orders.length;
  assert.match((await run('/once')).text, /POST .*\/orders could be sent again after its answer got lost\. The server did it once/);
  assert.equal(orders.length, count + 1);
});

test('assertRetries finds a shop that orders twice', async () => {
  await assert.rejects(run('/twice'), /the server did it twice: order\.id is \d+ in its first answer and \d+ in the second\nSend an Idempotency-Key/);
});

test('assertRetries counts a text where the answers say nothing', async () => {
  assert.match((await run('/quiet')).text, /The answers do not tell whether the server did it twice/);
  await assert.rejects(run('/quiet', { once: 'Gyokuro', steps: [{ open: `${base}/list` }] }, 'Gyokuro'), /is there 2 times more than before, and not once/);
  assert.match((await run('/once', { once: 'Matcha', steps: [{ open: `${base}/list` }] }, 'Matcha')).text, /is there once/);
});

test('assertRetries finds pages where nobody can try again', async () => {
  await assert.rejects(run('/silent'), /after the answer got lost, the page does not say that it did not work/);
  await assert.rejects(run('/off'), /the button stays switched off/);
  await assert.rejects(run('/dead'), /a second try sends nothing/);
  await assert.rejects(run('/other', { timeout: 3_000 }), /"Order" cannot be tapped again: .*such as again: Try again/);
  assert.match((await run('/other', { again: 'Try again' })).text, /The server did it once/);
});

test('assertRetries closes a dialog first, or does the steps in again', async () => {
  assert.match((await run('/dialog')).text, /The server did it once/);
  await assert.rejects(run('/stubborn'), /"Order" cannot be tapped again: .*again: \[\{ tap: OK \}, \{ tap: Order \}\]/);
  assert.match((await run('/stubborn', { again: [{ tap: 'OK' }, { tap: { text: 'Order', exact: true } }] })).text, /The server did it once/);
});

test('assertRetries finds an error that stays although the second try worked', async () => {
  await assert.rejects(run('/stale'), /the page still says "That did not work\. Try again" although the second try worked/);
});

test('assertRetries takes a page that tries again by itself', async () => {
  assert.match((await run('/itself')).text, /went out again by itself after its answer got lost\. The server did it once/);
});

test('assertRetries says when it has nothing to check', async () => {
  await assert.rejects(run('/refused'), /refused POST .*\/no at the first try already, with 422/);
  await assert.rejects(run('/form'), /sends a form without a script/);
});

test('two answers are compared by their numbers', () => {
  const answer = (body, location) => ({ status: 200, body: JSON.stringify(body), location });
  assert.match(judgeTwice(answer({ orderNumber: 'A1' }), answer({ orderNumber: 'A2' })).twice, /orderNumber is A1/);
  assert.match(judgeTwice(answer({ items: [{ id: 1 }] }), answer({ items: [{ id: 1 }, { id: 2 }] })).twice, /holds one more, with items\.1\.id 2/);
  assert.match(judgeTwice(answer({}, '/orders/1'), answer({}, '/orders/2')).twice, /the address of the new one/);
  assert.deepEqual(judgeTwice(answer({ id: 1, requestId: 'a' }), answer({ id: 1, requestId: 'b' })), { once: true });
  assert.deepEqual(judgeTwice(answer({ ok: true }), answer({ ok: true })), { once: false });
  assert.equal(isRefusal(answer({ errors: [{ message: 'no' }], data: null })), true);
  assert.equal(isRefusal(answer({ data: { order: { id: 1 } } })), false);
});

test('assertRetries takes steps only with a text to count', () => {
  assert.throws(() => normalizeStep({ assertRetries: { text: 'Order', steps: [{ tap: 'Orders' }] } }), /so name that too/);
  assert.deepEqual(normalizeStep({ assertRetries: { text: 'Order', again: 'Try again' } }).again, [{ action: 'tap', text: 'Try again' }]);
});
