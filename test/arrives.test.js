import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** An app with a bar that stays, and what it does when somebody goes to another page. */
const app = (go, bar = 'position: sticky; top: 0; background: #fff') => `<!doctype html><html lang="en"><title>Teas</title><nav style="${bar}"><a href="/orders" id="link">Orders</a> <button id="open">Filter</button></nav><p role="status" id="says"></p><main id="main"><h1 tabindex="-1">Teas</h1><p style="height: 3000px">Oolong</p></main>
<script>const show = () => { main.innerHTML = '<h1 tabindex="-1">Orders</h1><p style="height: 3000px">None yet</p>'; }; link.onclick = (e) => { ${go} }; open.onclick = () => { says.textContent = "Filter is open"; };</script></html>`;
const PAGES = new Map([
  ['/good', app('e.preventDefault(); show(); history.pushState({}, "", "/orders"); document.title = "Orders"; scrollTo(0, 0); says.textContent = "Orders";')],
  ['/focus', app('e.preventDefault(); show(); history.pushState({}, "", "/orders"); document.title = "Orders"; main.querySelector("h1").focus();')],
  ['/bare', app('e.preventDefault(); setTimeout(() => { show(); history.pushState({}, "", "/orders"); }, 300);')],
  ['/still', app('e.preventDefault(); show(); document.title = "Orders"; scrollTo(0, 0); link.remove();')],
  ['/plain', app('', '')],
  ['/orders', '<!doctype html><html lang="en"><title>Orders</title><h1>Orders</h1></html>'],
]);
let server, home, driver;
before(async () => {
  server = createServer((req, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(PAGES.get(req.url) ?? ''));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(async () => {
  await driver.stop();
  server.close();
});
const check = async (path, step = { assertArrives: 'Orders' }) => {
  await driver.open(home + path);
  return runStep(driver, normalizeStep(step), {});
};

test('a page that says what it is and starts at its top passes', async () => {
  for (const path of ['/good', '/focus']) assert.equal((await check(path)).text, 'people arrive at the top of "Orders" and hear of it', path);
  assert.equal((await check('/plain')).text, '"Orders" is a page of its own, which browsers read from its start');
});

test('a page that only swaps its content is found', async () => {
  await assert.rejects(check('/bare'), /do not arrive well at "Orders":\nthe title stays "Teas", .*\nit starts \d{4} px further down, .*\nscreen readers do not say that the page changed, and the focus stays on the link\. /);
  await check('/bare', { assertArrives: { text: 'Orders', except: ['title', 'further down', 'screen readers'] } });
});

test('a page without an address of its own, and a lost focus, are found', async () => {
  await assert.rejects(check('/still'), /"Orders":\nthe address stays the same, .*\nscreen readers .* the focus is lost\. [^\n]*$/);
});

test('a button that leads nowhere is no link to a page', async () => {
  await assert.rejects(check('/good', { assertArrives: 'Filter' }), /leads to no other page/);
});
