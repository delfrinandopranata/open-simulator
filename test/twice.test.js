import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { isSending, sameness } from '../src/twice.js';

const page = (script, more = '') => `<!doctype html><title>Order</title><button id="b">Order</button>${more}<p id="p"></p><script>
  const send = (body = '{"tea":1}', headers = {}, address = '/order') => fetch(address, { method: 'POST', headers, body }).then(() => { p.textContent = 'Thank you'; });
  ${script}
</script>`;
const PAGES = {
  '/open': page('b.onclick = () => send();'),
  '/off': page('b.onclick = () => { b.disabled = true; send(); };'),
  '/gone': page("b.onclick = () => { b.remove(); send(); };"),
  '/asks': page("b.onclick = () => { send(); b.outerHTML = '<a href=\"#x\" onclick=\"send()\">Undo</a>'; };"),
  '/late': page('b.onclick = () => setTimeout(send, 400);'),
  '/last': page('let t; b.onclick = () => { clearTimeout(t); t = setTimeout(send, 400); };'),
  '/ids': page('b.onclick = () => send(JSON.stringify({ at: Date.now(), id: crypto.randomUUID() }));'),
  '/key': page("const key = '1'; b.onclick = () => send('{}', { 'Idempotency-Key': key });"),
  '/keys': page("b.onclick = () => send('{}', { 'Idempotency-Key': crypto.randomUUID() });"),
  '/queue': page('let last = Promise.resolve(); b.onclick = () => { last = last.then(() => send()); };'),
  '/reads': page("b.onclick = () => { send('{\"query\":\"query Teas { teas }\"}', {}, '/graphql'); b.disabled = true; send('{\"query\":\"mutation { order }\"}', {}, '/graphql'); };"),
  '/nothing': page("b.onclick = () => fetch('/teas');"),
  '/form': '<!doctype html><title>Order</title><form method="post" action="/order"><input name="tea" value="1"><button>Order</button></form>',
  '/formonce': '<!doctype html><title>Order</title><form method="post" action="/order" onsubmit="setTimeout(() => { b.disabled = true; })"><button id="b">Order</button></form>',
};

test('assertSendsOnce finds buttons that order twice, and the server gets one order', async () => {
  let orders = 0;
  const server = createServer((req, res) => {
    if (req.method === 'POST') orders++;
    res.writeHead(200, { 'content-type': 'text/html' }).end(PAGES[req.url] ?? '<!doctype html><title>Done</title>Thank you');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const drivers = await Promise.all(['Pixel 9', 'Desktop Chrome'].map((device) => createDriver('browser', { device })));
  try {
    for (const driver of drivers) {
      const run = (step) => runStep(driver, normalizeStep(step));
      const check = async (path) => {
        await run({ open: `http://127.0.0.1:${server.address().port}${path}` });
        orders = 0;
        return run({ assertSendsOnce: 'Order' });
      };
      for (const path of ['/open', '/late', '/ids', '/keys', '/queue', '/form']) {
        await assert.rejects(check(path), /who taps "Order" twice sends it twice: POST http:\/\/127\.0\.0\.1:\d+\/order\nSwitch the button off/, path);
        assert.ok(orders <= 1, `${path}: ${orders}`);
      }
      for (const path of ['/off', '/last', '/key', '/formonce']) assert.match((await check(path)).text, /^POST http:\S+\/order went out once$/, path);
      await run({ assertVisible: 'Thank you' }); // the flow goes on as after one tap
      for (const path of ['/gone', '/asks']) {
        assert.match((await check(path)).text, /went out once\. After the first tap something else was in the place of the button$/, path);
        assert.equal(orders, 1);
      }
      assert.match((await check('/reads')).text, /graphql went out once$/);
      await assert.rejects(check('/nothing'), /sent nothing with POST or PATCH/);
    }
  } finally {
    await Promise.all(drivers.map((driver) => driver.stop()));
    server.closeAllConnections();
    server.close();
  }
});

test('assertSendsOnce compares what is sent without what the page makes up', () => {
  const form = (boundary, name) => ({ method: 'POST', address: '/a', contentType: `multipart/form-data; boundary=${boundary}`, body: `--${boundary}\r\nname="tea"\r\n\r\n${name}\r\n--${boundary}--` });
  assert.equal(sameness(form('----WebKitAbC1', 'Assam')), sameness(form('----WebKitXyZ2', 'Assam')));
  assert.notEqual(sameness(form('----WebKitAbC1', 'Assam')), sameness(form('----WebKitXyZ2', 'Sencha')));
  const post = { method: 'POST', address: 'https://shop.example/order', type: 'fetch', body: '' };
  assert.ok(isSending(post));
  for (const other of [{ method: 'GET' }, { method: 'PUT' }, { type: 'ping' }, { address: 'https://www.google-analytics.com/g/collect' }, { body: '[{"query":"{ teas }"}]' }]) assert.ok(!isSending({ ...post, ...other }), JSON.stringify(other));
});
