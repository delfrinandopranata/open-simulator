import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const ASK = "const { url } = await (await fetch('/api/link')).json();";
/** What a tap on the button does. */
const ACTS = {
  late: `${ASK} window.open(url);`,
  right: `const win = window.open('about:blank'); ${ASK} win.location = url;`,
  same: `${ASK} window.open(url, '_self');`,
  copies: `${ASK} await navigator.clipboard.writeText(url).catch(() => {});`,
  promise: `navigator.clipboard.write([new ClipboardItem({ 'text/plain': fetch('/api/link').then((answer) => answer.text()).then((text) => new Blob([text], { type: 'text/plain' })) })]).catch(() => {}); ${ASK} await navigator.clipboard.writeText(url).catch(() => {});`,
  link: `${ASK} Object.assign(document.createElement('a'), { href: url, target: '_blank' }).click();`,
  picks: `${ASK} Object.assign(document.createElement('input'), { type: 'file' }).click();`,
  two: `await fetch('/api/link'); ${ASK} await navigator.share({ url }).catch(() => {});`,
  timer: "setTimeout(() => window.open('/there'), 1500);",
  saves: `${ASK}`,
  nothing: '',
};
let server, home, driver;
before(async () => {
  server = createServer((req, res) => {
    if (req.url === '/api/link') return res.setHeader('content-type', 'application/json').end('{"url":"/there"}');
    const act = ACTS[req.url.slice(1)];
    const page = act === undefined ? '<h1>There</h1>' : `<h1>Shop</h1><button id="pay">Pay</button><script>pay.onclick = async () => { ${act} };</script>`;
    return res.setHeader('content-type', 'text/html; charset=utf-8').end(`<!doctype html><html lang="en"><title>Shop</title><meta name="viewport" content="width=device-width">${page}</html>`);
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
const run = async (path) => {
  await driver.open(`${home}/${path}`);
  return runStep(driver, normalizeStep({ assertNotBlocked: 'Pay' })).then(({ text }) => text.replaceAll(home, ''), (err) => err.message.replaceAll(home, ''));
};

test('what comes right in the tap passes', async () => {
  assert.equal(await run('right'), 'the page opens a new window right after the tap, and does not wait for GET /api/link');
  assert.match(driver.page.url(), /\/there$/, 'the flow goes on in the new window');
  assert.equal(await run('promise'), 'the page copies something right after the tap, and does not wait for GET /api/link', 'the second way is only for browsers without the first');
});

test('what waits for the server is found', async () => {
  const wrong = await run('late');
  assert.match(wrong, /^the page opens a new window only after the answer to GET \/api\/link, and browsers allow that only right after a tap\. /);
  assert.match(wrong, /\nOpen it right in the tap, as with const win/);
  assert.match(await run('copies'), /^the page copies something only after the answer to GET \/api\/link, .*\nCall navigator\.clipboard\.write right in the tap/s);
  assert.match(await run('link'), /^the page opens a new window only after/);
  assert.match(await run('picks'), /^the page opens a picker only after/);
  assert.match(await run('two'), /^the page opens the menu for sharing only after/, 'after two questions as well');
  assert.match(await run('timer'), /^the page opens a new window only 1\.\d seconds after the tap/);
});

test('a tap that no browser blocks says so', async () => {
  for (const path of ['same', 'saves', 'nothing']) assert.match(await run(path), /^after a tap on "Pay", the page opens no window or picker, copies nothing|loads a page, which no browser blocks/, path);
});
