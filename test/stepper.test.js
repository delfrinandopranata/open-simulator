import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let server, base, driver, body, saved;
before(async () => {
  server = createServer((req, res) => {
    res.setHeader('content-type', req.url === '/' ? 'text/html' : 'application/json');
    if (req.url === '/') return res.end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Tea</title><style>button, input { min-width: 44px; height: 44px }</style><h1>Oolong</h1><p>24 reviews</p>${body}</html>`);
    let sent = '';
    req.on('data', (data) => { sent += data; }).on('end', () => {
      saved = Number(sent);
      res.end(String(saved));
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}/`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.close();
  server?.closeAllConnections();
});
const check = async (html, more = {}) => {
  body = html;
  saved = undefined;
  await driver.open(base);
  try {
    return (await runStep(driver, normalizeStep({ assertStepper: { text: '+', ...more } }))).text;
  } catch (err) {
    return err.message;
  }
};
const WRONG = 'the amount beside "+" does not do what people ask for:\n';
const GOOD = '4 quick taps all count';
/** An amount as a text. `up` and `down` are scripts for the buttons, and `draw` shows `n`. */
const text = ({ up = 'n += 1', down = 'n = Math.max(1, n - 1)', role = 'role="status"', start = 1 } = {}) => `<div id="all"><button id="less" aria-label="Less">−</button><span id="amount" ${role}>${start}</span><button id="more">+</button></div>
  <script>let n = ${start}; const draw = () => { amount.textContent = n; }; more.onclick = async () => { ${up}; draw(); }; less.onclick = async () => { ${down}; draw(); };</script>`;
/** An amount as a field. */
const field = ({ input = '', change = 'if (!(Number(amount.value) >= 1)) amount.value = 1', up = 'amount.value = Number(amount.value) + 1', kind = 'type="number" min="1"' } = {}) => `<div><button id="less">-</button><input id="amount" aria-label="Amount" ${kind} value="1"><button id="more">+</button></div>
  <script>amount.oninput = () => { ${input} }; amount.onchange = () => { ${change} }; more.onclick = () => { ${up} }; less.onclick = () => { amount.value = Math.max(1, amount.value - 1); };</script>`;
const amount = () => driver.page.evaluate(() => { const el = document.getElementById('amount'); return el?.value ?? el?.textContent; });

test('amounts that do what people ask for pass, and are left as they were', async () => {
  assert.equal(await check(text()), GOOD);
  assert.equal(await amount(), '1');
  assert.equal(await check(text({ start: 3, down: 'n -= 1; less.disabled = n < 2', up: 'n += 1; less.disabled = false' })), GOOD);
  assert.equal(await amount(), '3');
  assert.equal(await check(field()), GOOD);
  assert.equal(await amount(), '1');
  // Nothing more is left, or the page waits for its server.
  assert.equal(await check(text({ up: 'n = Math.min(3, n + 1)' })), GOOD);
  assert.equal(await check(text({ up: "more.disabled = true; n = Number(await (await fetch('/set', { method: 'POST', body: String(n + 1) })).text()); more.disabled = false" })), GOOD);
  assert.equal(await check(text({ up: "n += 1; draw(); await fetch('/set', { method: 'POST', body: String(n) })" })), GOOD);
});

test('quick taps that get lost are found', async () => {
  assert.equal(await check(text({ up: "n = Number(await (await fetch('/set', { method: 'POST', body: String(n + 1) })).text())" })), `${WRONG}4 quick taps lead from 2 to 3, and not to 6, while the server takes 0.4 s to answer. Count on from what was tapped last, and not from what shows or what the server said`);
});

test('an amount below zero is found, and one that is gone at zero is not', async () => {
  assert.equal(await check(text({ down: 'n -= 1' })), `${WRONG}the amount goes below zero. Switch the button off at the least amount`);
  assert.equal(await amount(), '1');
  assert.equal(await check(text({ down: 'n -= 1; if (!n) all.remove()' })), '4 quick taps all count, and less than 1 takes the entry out');
  assert.equal(await check(text({ down: 'n -= 1; if (!n) all.remove()' }), { least: 1 }), GOOD);
  assert.equal(await amount(), '1');
});

test('a field that changes what somebody types is found', async () => {
  assert.equal(await check(field({ input: 'if (amount.value === "") amount.value = 1' })), `${WRONG}somebody who empties the field and types 3 gets "13". Let the field be empty while somebody types, and set the least amount when it loses the focus`);
  assert.equal(await check(field({ change: 'amount.value = 1' })), `${WRONG}somebody types 3, and the field holds "1" once the focus is gone`);
  assert.equal(await check(field({ up: 'amount.value = window.typed ? typed + 1 : Number(amount.value) + 1; window.typed = undefined', input: 'window.typed = amount.value' })), `${WRONG}after somebody typed 3, a tap on "+" leads to 31, and not to 4. Turn what was typed into a number first`);
  assert.equal(await check(field({ change: '', kind: 'inputmode="numeric"' })), `${WRONG}the field takes -5 and does not call it wrong`);
});

test('an amount that screen readers and the keyboard do not reach is found', async () => {
  assert.equal(await check(text({ role: '' })), `${WRONG}screen readers do not say the new amount after a tap. Put it into an element with role="status"`);
  assert.match(await check(text().replaceAll('<button', '<button tabindex="-1"')), /the Tab key reaches neither the button nor the amount/);
  assert.equal(await check(text({ role: '' }), { except: 'screen readers' }), GOOD);
});

test('something else than a stepper is named', async () => {
  assert.match(await check('<button>+</button><p>3</p>'), /^no amount beside "\+" goes up after a tap/);
  assert.match(await check(text({ up: 'n -= 1', start: 5 })), /^the amount goes down after a tap on "\+"/);
  assert.throws(() => normalizeStep({ assertStepper: { text: '+', least: -1 } }), /least must be the amount/);
});
