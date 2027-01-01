import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { judgeWait } from '../src/loading.js';
import { runStep } from '../src/runner.js';

const TEAS = ['Green tea', 'Black tea', 'White tea'];
/** A list of orders. `first` stands there until the answer comes. */
const page = ({ first = '', css = '', more = '', start = '' } = {}) => `<!doctype html><html lang="en"><title>Orders</title><meta name="viewport" content="width=device-width"><style>${css}</style><h1>Orders</h1><main>${first}</main>${more}<script>
${start}
fetch('/orders').then((answer) => answer.json()).then((orders) => {
  document.querySelector('main').innerHTML = '<p>' + orders.length + ' orders</p>';
  for (const { name } of orders) { const line = document.createElement('p'); line.textContent = name; document.querySelector('main').append(line); }
});</script></html>`;
const TURN = '@keyframes turn { to { rotate: 360deg } } .round { width: 20px; height: 20px; border: 2px solid; animation: turn 1s linear infinite }';
const PAGES = new Map([
  ['/text', page({ first: '<p>Loading orders</p>' })],
  ['/busy', page({ first: '<div aria-busy="true" style="height:40px"></div>' })],
  ['/skeleton', page({ first: '<div class="MuiSkeleton-root" style="height:40px"></div>' })],
  ['/turns', page({ css: TURN, first: '<div class="round"></div>' })],
  ['/late', page({ start: "setTimeout(() => { const main = document.querySelector('main'); if (!main.textContent) main.textContent = 'Loading'; }, 600);" })],
  ['/untrue', page({ first: '<p>No orders yet</p>' })],
  ['/zero', page({ first: '<p>0 orders</p><p aria-busy="true">Loading</p>' })],
  ['/value', page({ first: '<p>Hello undefined</p>' })],
  ['/silent', page()],
  ['/always', page({ css: TURN, more: '<div class="round"></div>' })],
  ['/blank', page().replace('<h1>Orders</h1>', '')],
  ['/breaks', page({ first: 'Loading', start: 'setTimeout(() => document.querySelector("main").children[1].textContent.length, 300);' })],
  ['/small', page({ more: '<p>One</p><p>Two</p><p>Three</p><p>Four</p><p>Five</p><p>Six</p><p>Seven</p><p>Eight</p><p>Nine</p>' })],
  ['/still', '<!doctype html><html lang="en"><title>Still</title><h1>Still</h1><p>No orders yet</p></html>'],
]);

let server, home;
/** Each look takes some seconds, so three go on at the same time. */
let drivers = [];
before(async () => {
  server = createServer((req, res) => {
    if (req.url === '/orders') return res.setHeader('content-type', 'application/json').end(JSON.stringify(TEAS.map((name) => ({ name }))));
    return res.setHeader('content-type', 'text/html; charset=utf-8').end(PAGES.get(req.url) ?? '');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}`;
  drivers = await Promise.all([1, 2, 3].map(() => createDriver('browser', { device: 'Pixel 9' })));
});
after(async () => {
  await Promise.all(drivers.map((driver) => driver.stop()));
  server?.closeAllConnections();
  server?.close();
});
const run = async (driver, path, more = {}) => {
  await driver.open(`${home}${path}`);
  return runStep(driver, normalizeStep({ assertLoading: more }));
};
/** Does each of these, `[path, what to check, more]`, with the driver that is free. */
const each = async (all) => {
  const waiting = [...all];
  await Promise.all(drivers.map(async (driver) => {
    for (let next; (next = waiting.shift()); ) await next[1](run(driver, next[0], next[2]), next[0]);
  }));
};
const fails = (why) => (done, path) => assert.rejects(done, why, path);
const says = (text) => async (done, path) => assert.match((await done).text, text, path);

test('assertLoading passes where the page says that something is coming', async () => {
  await each(['/text', '/busy', '/skeleton', '/turns', '/late', '/small'].map((path) => [path, says(/^held GET http:.*\/orders back for 4 seconds$/)]));
});

test('assertLoading finds what the page says too early, and a page that says nothing', async () => {
  await each([
    ['/untrue', fails(/while GET http:.*\/orders is still on the way:\nthe page says "No orders yet", which is gone once the answer is there$/)],
    ['/zero', fails(/the page says "0 orders", which is gone/)],
    ['/value', fails(/the page shows "Hello undefined"/)],
    ['/breaks', fails(/a script of the page breaks: .*textContent/)],
    ['/untrue', says(/^held/), { except: 'No orders yet' }],
    ['/silent', fails(/nothing says that something is coming/)],
    ['/always', fails(/nothing says that something is coming/)], // what turns all the time is no sign
    ['/blank', fails(/the page is empty/)],
    ['/still', says(/^the page asks for no data while it loads$/)],
  ]);
});

test('what stays is true, and so is a zero that no number replaces', () => {
  const judge = (during, after, more = {}) => judgeWait({ during: { lines: during, signs: 1 }, after: { lines: after, signs: 0 }, ...more }).map(({ kind, text }) => `${kind} ${text ?? ''}`.trim());
  assert.deepEqual(judge(['No cookies here'], ['No cookies here', 'Tea']), []);
  assert.deepEqual(judge(['0%'], ['Tea', 'Milk']), []);
  assert.deepEqual(judge(['Total €0.00'], ['Total €12.50']), ['untrue Total €0.00']);
  assert.deepEqual(judge(['Keine Bestellungen', 'Your cart is empty', 'Belum ada pesanan', '暂无数据'], ['Tee']), ['untrue Keine Bestellungen', 'untrue Your cart is empty', 'untrue Belum ada pesanan', 'untrue 暂无数据']);
  assert.deepEqual(judge(['Nora', 'Notes', 'Single'], ['Tea']), [], 'words that only begin like one');
});
