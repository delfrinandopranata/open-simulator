import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const worker = (saved, otherwise = 'Response.error()') => `
  addEventListener('install', (event) => { skipWaiting(); event.waitUntil(caches.open(registration.scope).then((cache) => cache.addAll(${JSON.stringify(saved)}))); });
  addEventListener('activate', (event) => event.waitUntil(clients.claim()));
  addEventListener('fetch', (event) => event.respondWith(fetch(event.request).catch(() => caches.open(registration.scope).then((cache) => cache.match(event.request)).then((saved) => saved ?? ${otherwise}))));`;
const page = (dir, more = '') => `<!doctype html><title>Tea</title><link rel="stylesheet" href="/tea.css"><p>Tea from small farms</p><img src="/logo.svg" alt="Tea">${more}
  <script>addEventListener('load', () => navigator.serviceWorker.register('${dir}worker.js'))</script>`;
const FILES = {
  '/tea.css': 'p { color: green }',
  '/logo.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle r="9"/></svg>',
  '/plain': '<!doctype html><title>Tea</title><p>Tea',
  '/good/': page('/good/', `<script>fetch('/prices').catch(() => {}); fetch('https://www.google-analytics.com/g/collect').catch(() => {})</script>`),
  '/good/worker.js': worker(['/good/', '/tea.css', '/logo.svg']),
  '/prices': '{"tea":4}',
  '/part/': page('/part/', '<link rel="manifest" href="/part/app.webmanifest">'),
  '/part/app.webmanifest': '{"start_url":"/part/home"}',
  '/part/home': page('/part/'),
  '/part/worker.js': worker(['/part/', '/tea.css']),
  '/busy/': page('/busy/'),
  '/busy/worker.js': worker([], `new Response('Try later', { status: 503 })`),
  '/empty/': `<!doctype html><title>Tea</title><div id="app"></div><script>fetch('/prices').then(() => { app.textContent = 'Tea'; navigator.serviceWorker.register('/empty/worker.js'); })</script>`,
  '/empty/worker.js': worker(['/empty/']),
  // This worker leaves pictures and designs to the browser, which may remember them.
  '/pages/': page('/pages/'),
  '/pages/worker.js': worker(['/pages/']).replace("(event) => event.respondWith", "(event) => event.request.mode === 'navigate' && event.respondWith"),
  '/broken/': page('/broken/'),
  '/broken/worker.js': worker(['/gone']),
};
const typeOf = (path) => ({ js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' })[path.split('.')[1]] ?? 'text/html';

test('a web app is opened without a network, in a tab that the flow does not see', async () => {
  const asked = [];
  const server = createServer((req, res) => {
    asked.push(req.url);
    // A browser may keep these for a day. That is no reason to call them saved.
    res.writeHead(FILES[req.url] ? 200 : 404, { 'content-type': typeOf(req.url), 'cache-control': /css|svg/.test(req.url) ? 'max-age=86400' : 'no-cache' }).end(FILES[req.url]);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  const fails = async (path, lines) => {
    await run({ open: `${base}${path}` });
    await assert.rejects(run('assertWorksOffline'), (err) => {
      assert.equal(err.message, `the web app does not work without a network:\n${lines.join('\n')}`);
      return true;
    });
  };
  try {
    await run({ mock: { address: 'google-analytics', status: 204 } });
    await run({ open: `${base}/good/` });
    await run('assertNoErrors');
    const before = driver.sent().length;
    assert.deepEqual(await run('assertWorksOffline'), { text: `${base}/good/ opens as "Tea"; 1 request for data got no answer` });
    // The flow goes on as if nothing had happened.
    await run('assertNoErrors');
    assert.equal(driver.sent().length, before);
    await run({ assertAddress: '/good/' });
    asked.length = 0;
    await run('reload');
    assert.ok(asked.includes('/good/'), 'the network is back');

    await fails('/part/', [`the picture ${base}/logo.svg is not saved`, `${base}/part/home does not open: the service worker has no answer for it`]);
    assert.deepEqual(await run({ assertWorksOffline: { except: ['logo.svg', '/part/home'] } }), { text: `${base}/part/ opens as "Tea"` });
    await fails('/busy/', [`${base}/busy/ does not open: the service worker answers 503`]);
    await fails('/empty/', [`${base}/empty/ opens, but stays empty`]);
    await fails('/pages/', [`the design ${base}/tea.css is not saved`, `the picture ${base}/logo.svg is not saved`]);
    await fails('/broken/', ['the page has no service worker, so without a network the browser shows its own error page. Register one that saves the page. If it has one, that one could not install, as when a file that it wants to save is missing']);
    await run({ open: `${base}/plain` });
    await assert.rejects(run('assertWorksOffline'), /has no service worker/);
    // Somebody who took the network away before still has none afterwards.
    await run({ open: `${base}/good/` });
    await run({ network: 'offline' });
    await run('assertWorksOffline');
    asked.length = 0;
    await run('reload');
    assert.deepEqual(asked, []);
  } finally {
    await driver.stop();
    server.closeAllConnections();
    server.close();
  }
});
