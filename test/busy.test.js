import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const page = (script) => `<!doctype html><html lang="en"><title>Order</title><style>@keyframes turn { to { rotate: 360deg } } .spin { width: 20px; height: 20px; border: 2px solid; border-right-color: transparent; animation: turn 1s linear infinite } button:focus { outline: 3px solid blue } button:hover { background: #cde }</style><h1>Order</h1><form id="form" action="/done"><button id="save">Save</button></form><p id="says"></p><script>
const send = () => fetch('/api/order', { method: 'POST' }); const spin = document.createElement('div'); spin.className = 'spin'; spin.ariaLabel = 'Saving'; ${script}</script></html>`;
const on = (code) => page(`save.onclick = async (e) => { e.preventDefault(); ${code} };`);
const PAGES = new Map([
  ['/silent', on('await send(); says.textContent = "Saved";')],
  ['/spins', on('form.append(spin); await send(); spin.remove(); says.textContent = "Saved";')],
  ['/says', on('says.textContent = "Saving..."; await send(); says.textContent = "Saved";')],
  ['/off', on('save.disabled = true; await send(); save.disabled = false;')],
  ['/late', on('setTimeout(() => form.append(spin), 2000); await send(); spin.remove();')],
  ['/stuck', on('form.append(spin); await send(); says.textContent = "Saved";')],
  ['/works', on('await new Promise((done) => setTimeout(done, 200)); const until = Date.now() + 2500; while (Date.now() < until); await new Promise((done) => setTimeout(done, 100)); await send();')],
  ['/idle', on('')],
  ['/plain', page('')],
]);
let server, home, driver;
let orders = 0;
before(async () => {
  server = createServer((req, res) => {
    if (req.url === '/api/order') {
      orders++;
      return void res.end('{}');
    }
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(PAGES.get(req.url) ?? '<title>Done</title><p>Done');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(async () => {
  await driver.stop();
  server.close();
});
const check = async (path) => {
  await driver.open(home + path);
  return (await runStep(driver, normalizeStep({ assertBusy: 'Save' }), {})).text;
};

test('a page that shows that it is at work passes, and the server gets the order', async () => {
  orders = 0;
  assert.match(await check('/spins'), /while POST \S+\/api\/order is on its way, something turns/);
  assert.match(await check('/says'), /a text changes/);
  assert.match(await check('/off'), /the button is off/);
  assert.equal(orders, 3);
  assert.match(await check('/plain'), /loads a page, and the browser itself shows/);
});

test('a page that shows nothing, or too late, is found', async () => {
  await assert.rejects(check('/silent'), /after a tap on "Save", nothing shows that the page is at work while POST \S+\/api\/order takes 3 seconds/);
  await assert.rejects(check('/late'), /it takes \d\.\d seconds until something shows/);
  await assert.rejects(check('/works'), /nothing shows that the page is at work/, 'a page that stands still before it asks');
});

test('a spinner that never stops is found', async () => {
  await assert.rejects(check('/stuck'), /<div\.spin> goes on moving 4 seconds after the answer/);
});

test('a button that asks for nothing is told', async () => {
  await assert.rejects(check('/idle'), /asks the server for nothing/);
});
