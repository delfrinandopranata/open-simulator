import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const PAGE = `<!doctype html><title>Shop</title><input placeholder="Note"><button onclick="save()">Save</button><p id="state"></p>
<script>
  const save = async () => { state.textContent = (await fetch('/save')).ok ? 'Saved' : 'Please sign in again' };
  const kept = () => new Promise((resolve) => {
    const open = indexedDB.open('shop', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('carts');
    open.onsuccess = () => { window.base = open.result; resolve(base) };
  });
</script>`;

test('forget ends a sign-in and empties what sites keep, while the page stays open', async () => {
  const server = createServer((req, res) => {
    if (req.url === '/save') return res.writeHead(/session=ada/.test(req.headers.cookie) ? 200 : 401).end();
    res.writeHead(200, { 'content-type': 'text/html', ...(req.url === '/in' && { 'set-cookie': 'session=ada; HttpOnly' }) }).end(PAGE);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  const fill = () => driver.page.evaluate(async () => {
    localStorage.theme = sessionStorage.step = 'x';
    await (await caches.open('shop')).put('/a', new Response('a'));
    const work = (await kept()).transaction('carts', 'readwrite');
    work.objectStore('carts').put('shoes', 'ada');
    await new Promise((resolve) => (work.oncomplete = resolve));
  });
  const left = () => driver.page.evaluate(async () => {
    const carts = window.base.transaction('carts').objectStore('carts').count();
    await new Promise((resolve) => (carts.onsuccess = resolve));
    return [localStorage.length, sessionStorage.length, (await caches.keys()).length, carts.result];
  });
  try {
    // Before the first page, it takes back what the flow left for a site.
    const address = `http://127.0.0.1:${server.address().port}`;
    await run({ cookie: { name: 'session', value: 'ada', address } });
    await run({ localStorage: { name: 'theme', value: 'dark', address } });
    await run({ forget: 'everything' });
    await run({ open: address });
    await run({ tap: 'Save' });
    await run({ assertVisible: 'Please sign in again' });
    assert.equal(await driver.page.evaluate(() => localStorage.length), 0);

    await run({ open: `${address}/in` });
    await fill();
    await run({ tap: 'Note' });
    await run({ type: 'Ring twice' });
    await run({ tap: 'Save' });
    await run({ assertVisible: 'Saved' });

    await run({ forget: 'cookies' });
    await run({ tap: 'Save' });
    await run({ assertVisible: 'Please sign in again' });
    await run({ assertVisible: 'Ring twice' });
    assert.deepEqual(await left(), [1, 1, 1, 1]);

    await run({ forget: 'everything' });
    assert.deepEqual(await left(), [0, 0, 0, 0]);
    await driver.page.evaluate(() => kept()); // the page can open its database again
  } finally {
    await driver.stop();
    await new Promise((resolve) => server.close(resolve));
  }
});
