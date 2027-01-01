import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** A page whose script draws it, with a button that puts tea into a cart. */
const page = ({ start = '', keep = '' }) => `<!doctype html><html lang="en"><title>Tea</title><meta name="viewport" content="width=device-width"><div id="app"></div><script>
const draw = () => { app.innerHTML = '<h1>Teas</h1><p id="out">Nothing yet</p><button id="go">Add to cart</button>'; go.onclick = () => { ${keep} out.textContent = 'In the cart'; }; }; ${start} draw();</script></html>`;
const PAGES = {
  '/careful': page({ start: "let theme; try { theme = localStorage.getItem('theme'); } catch {}", keep: "try { localStorage.setItem('cart', 'tea'); } catch {}" }),
  '/reads': page({ start: "const theme = localStorage.getItem('theme');" }),
  '/writes': page({ keep: "sessionStorage.setItem('cart', 'tea');" }),
  '/data': page({ start: "const db = indexedDB.open('teas', 1); db.onupgradeneeded = () => db.result.createObjectStore('teas'); db.onsuccess = () => document.body.append('Ready to drink'); db.onerror = () => document.body.append('Not kept');" }),
  '/none': page({}),
};
let server, home, driver;
before(async () => {
  server = createServer((req, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(PAGES[req.url] ?? ''));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.closeAllConnections();
  server?.close();
});
const check = async (path, step = { steps: [{ tap: 'Add to cart' }] }) => {
  await driver.open(`${home}${path}`);
  return runStep(driver, normalizeStep({ assertWorksWithoutStorage: step })).then(({ text }) => text, (err) => err.message);
};
const ADVICE = '\nPut try { ... } catch around each use of localStorage, sessionStorage and indexedDB, and go on without what they keep';
const REFUSED = 'where the browser refuses to keep anything for the page, as with all cookies blocked:\n';
const FULL = 'where there is no space left to keep anything for the page:\n';

test('a page that is careful with what it keeps passes, and keeps it again afterwards', async () => {
  assert.equal(await check('/careful'), 'all comes too where the browser keeps nothing for the page');
  assert.deepEqual(await driver.page.evaluate(() => [localStorage.getItem('cart'), document.querySelector('#out').textContent]), ['tea', 'In the cart']);
  assert.equal(await check('/none'), 'the page asks for nothing that the browser keeps for it');
});

test('a page that stays empty where storage is refused is found, with the reason', async () => {
  const text = await check('/reads');
  assert.match(text, new RegExp(`^the page does not work ${REFUSED}.*not on screen after .*\nthe page is empty\nerror in the page: .*localStorage`));
  assert.ok(!text.includes(FULL) && text.endsWith(ADVICE), text);
});

test('a button that stops where there is no space is found', async () => {
  const text = await check('/writes');
  assert.ok(text.startsWith(`the page does not work ${REFUSED}"In the cart" does not come\nerror in the page: `), text);
  assert.ok(text.includes(`\nand ${FULL}"In the cart" does not come\nerror in the page: `), text);
  assert.match(text, /exceeded the quota/);
  assert.equal(await check('/writes', { steps: [{ tap: 'Add to cart' }], except: 'In the cart' }), 'all comes too where the browser keeps nothing for the page');
});

test('a database that does not open is told from one that does', async () => {
  const text = await check('/data', {});
  assert.ok(text.startsWith(`the page does not work ${REFUSED}"Ready to drink" does not come`), text);
  assert.ok(!text.includes(FULL), text);
});

test('what the step cannot take is refused', () => {
  assert.throws(() => normalizeStep({ assertWorksWithoutStorage: [] }), /takes steps to do without storage/);
  assert.throws(() => normalizeStep({ assertWorksWithoutStorage: ['assertFast'] }), /cannot take assertFast/);
});
