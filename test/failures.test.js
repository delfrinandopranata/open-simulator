import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const PAGE = `<!doctype html><title>Tea</title><div id="app"></div><p id="rate"></p><script>
  const load = (path) => fetch(path).then((answer) => { if (!answer.ok) throw new Error('no answer'); return answer.json(); });
  fetch('https://www.google-analytics.com/g/collect').catch(() => {});
  WHAT
</script>`;
const page = (what) => PAGE.replace('WHAT', () => what);
const FILES = {
  // Asks once more, and then says it.
  '/good': page(`const show = (left) => load('/api/teas?at=' + Date.now()).then((teas) => { app.textContent = teas.join(); }, () => left ? setTimeout(show, 400, left - 1) : (app.textContent = 'We could not load the teas. Try again'));
    app.textContent = 'Loading...'; show(1);`),
  '/empty': page(`fetch('/api/teas').then((answer) => answer.json()).then((teas) => { app.innerHTML = teas.map((tea) => '<p>' + tea + '</p>').join(''); });`),
  '/forever': page(`app.textContent = 'Loading teas'; load('/api/teas').then((teas) => { app.textContent = teas.join(); });`),
  '/silent': page(`app.textContent = 'Tea shop'; load('/api/rate').then(({ stars }) => { rate.textContent = 'Rated ' + stars + ' of 5'; }).catch(() => {});
    if (!sessionStorage.token) app.textContent = 'Sign in';`),
  '/plain': '<!doctype html><title>Tea</title><p>Tea',
  '/api/teas': '["Assam","Sencha"]',
  '/api/rate': '{"stars":4}',
};

test('each request for data fails once, in a tab that the flow does not see', async () => {
  const server = createServer((req, res) => {
    const file = FILES[req.url.split('?')[0]];
    res.writeHead(file ? 200 : 404, { 'content-type': req.url.startsWith('/api') ? 'application/json' : 'text/html' }).end(file);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  const fails = (line) => assert.rejects(run('assertHandlesErrors'), (err) => {
    assert.equal(err.message, `the page does not cope with a request that fails:\nwhen GET ${base}/api/${line}`);
    return true;
  });
  try {
    await run({ mock: { address: 'google-analytics', status: 204 } });
    await run({ open: `${base}/good` });
    await run({ assertVisible: 'Assam,Sencha' });
    const before = driver.sent().length;
    assert.deepEqual(await run('assertHandlesErrors'), { text: 'let 1 request fail' });
    await run('assertNoErrors');
    await run({ assertVisible: 'Assam,Sencha' });
    assert.equal(driver.sent().length, before);

    await run({ open: `${base}/empty` });
    await fails('teas fails, the page stays empty: teas.map is not a function');
    await run({ open: `${base}/forever` });
    await fails('teas fails, the page goes on loading for more than 15 seconds: no answer');
    // The tab of its own is signed in as the page is.
    await run({ open: `${base}/silent` });
    await driver.page.evaluate(() => { sessionStorage.token = 't0ken'; });
    await run('reload');
    await fails('rate fails, the page leaves out "Rated 4 of 5", and does not say why');
    assert.deepEqual(await run({ assertHandlesErrors: { except: '/api/rate' } }), { text: 'let 1 request fail' });
    await assert.rejects(run({ assertHandlesErrors: { answer: 'none' } }), /api\/rate fails without an answer, the page leaves out/);
    await run({ open: `${base}/plain` });
    assert.deepEqual(await run('assertHandlesErrors'), { text: 'the page asks for no data while it loads' });
  } finally {
    await driver.stop();
    server.closeAllConnections();
    server.close();
  }
});
