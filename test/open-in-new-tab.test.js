import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let server, home, body;
const drivers = {};
before(async () => {
  server = createServer((req, res) => {
    if (req.url === '/gone') res.statusCode = 404;
    if (req.url === '/old') return res.writeHead(302, { location: '/new' }).end();
    res.setHeader('content-type', 'text/html; charset=utf-8').end(`<!doctype html><html lang="en"><title>Teas</title><meta name="viewport" content="width=device-width">${req.url === '/' ? body : '<h1>Green tea</h1>'}</html>`);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}/`;
  [drivers.desktop, drivers.phone] = await Promise.all(['Desktop Chrome', 'Pixel 9'].map((device) => createDriver('browser', { device })));
});
after(async () => {
  await Promise.all(Object.values(drivers).map((driver) => driver.stop()));
  server?.closeAllConnections();
  server?.close();
});
const check = async (html, { on = 'desktop', ...more } = {}) => {
  body = html;
  const driver = drivers[on];
  await driver.open(home);
  return runStep(driver, normalizeStep({ assertNewTab: { text: 'Green', ...more } })).then(({ text }) => text, (err) => err.message);
};
const WRONG = '"Green" does not open in a new tab as it should:\n';
/** A link that a script follows by itself. */
const routed = (when, href = '/green', to = href) => `<a href="${href}" id="a">Green</a><script>a.onclick = (event) => { if (${when}) return; event.preventDefault(); history.pushState({}, '', '${to}'); };</script>`;

test('links pass, also those that a script follows, and the flow goes on behind them', async () => {
  const FINE = 'a new tab leads to /green as well';
  for (const on of ['desktop', 'phone']) assert.equal(await check('<a href="/green"><b>Green</b></a>', { on }), FINE);
  assert.equal(new URL(drivers.phone.page.url()).pathname, '/green');
  assert.equal(await check(routed('event.ctrlKey || event.metaKey')), FINE);
  assert.equal(await check('<a href="/green" target="_blank">Green</a>'), FINE);
  assert.equal(await check('<a href="/old">Green</a>'), 'a new tab leads to /new as well');
});

test('what leads somewhere and is no link is found', async () => {
  assert.equal(await check('<ul><li class="card" onclick="location.href = \'/green\'">Green</li></ul>'), `${WRONG}a tap leads to /green, and it is no link but a <li.card>, so Ctrl and a long press offer no new tab. Make it a link, such as <a href="/green">`);
  assert.match(await check('<button onclick="location.href = \'/green\'">Green</button>', { on: 'phone' }), /it is no link but a <button>/);
  assert.equal(await check(routed('false', '#', '/green')), `${WRONG}a tap leads to /green, and its href is "#", so a new tab does not lead there. Make it a link, such as <a href="/green">`);
  assert.match(await check('<a onclick="location.href = \'/green\'">Green</a>'), /its href is missing/);
});

test('a script that takes the click with Ctrl is found', async () => {
  const ADVICE = 'Let the browser follow the link if (event.ctrlKey || event.metaKey || event.shiftKey || event.button)';
  assert.equal(await check(routed('false')), `${WRONG}with Ctrl it opens in this tab, and not in a new one. ${ADVICE}`);
  assert.equal(await check('<a href="/green" id="a">Green</a><script>a.onclick = (event) => { event.preventDefault(); if (!event.ctrlKey && !event.metaKey) location.href = "/green"; };</script>'), `${WRONG}with Ctrl no new tab opens. ${ADVICE}`);
});

test('a new tab that leads somewhere else is found', async () => {
  assert.equal(await check(routed('event.ctrlKey || event.metaKey', '/teas', '/green')), `${WRONG}the new tab shows /teas, and a tap leads to /green`);
  assert.equal(await check(routed('event.ctrlKey || event.metaKey', '/gone')), `${WRONG}the server answers 404 when /gone is opened by its address, as in a new tab`);
  assert.equal(await check(routed('event.ctrlKey || event.metaKey', '/gone'), { except: '404' }), 'a new tab leads to /gone as well');
  assert.equal(await check('<button>Green</button>'), 'a tap on "Green" leads to no other page, so there is nothing to open in a new tab');
  assert.equal(await check('<form action="/green"><button>Green</button></form>'), '"Green" sends a form, so people do not open it in a new tab');
});
