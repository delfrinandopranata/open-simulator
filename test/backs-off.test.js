import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { impatient } from '../src/backs-off.js';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const page = (script) => `<!doctype html><html lang="en"><title>News</title><h1>News</h1><p id="t"></p><script>const ask = async (path = '/api/news') => { const answer = await fetch(path); if (!answer.ok) throw new Error(answer.status); t.textContent = (await answer.json()).n + ' new'; }; ${script}</script></html>`;
const PAGES = new Map([
  ['/poll', page('ask(); setInterval(() => ask().catch(() => {}), 5000);')],
  ['/retry', page('const again = () => ask().catch(() => setTimeout(again, 1000)); again();')],
  ['/loop', page('const again = () => ask().catch(again); again();')],
  ['/reload', page('ask().catch(() => setTimeout(() => location.reload(), 2000));')],
  ['/patient', page('let wait = 1000; const again = () => ask().then(() => { wait = 1000; setTimeout(again, 30000); }, () => { setTimeout(again, wait); wait = Math.min(wait * 2, 30000); }); again();')],
  ['/once', page("ask().catch(() => { t.textContent = 'No news now'; });")],
  ['/list', page("for (let i = 0; i < 50; i++) ask('/api/news/' + i).catch(() => {});")],
]);
let server, home, driver;
before(async () => {
  server = createServer((req, res) => {
    const html = PAGES.get(req.url);
    res.setHeader('content-type', html ? 'text/html; charset=utf-8' : 'application/json');
    res.end(html ?? '{"n":3}');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(async () => {
  await driver.stop();
  server.closeAllConnections();
  server.close();
});
const check = async (path, step = 'assertBacksOff') => {
  await driver.open(home + path);
  return runStep(driver, normalizeStep(step), {});
};

test('a page that goes on asking as if nothing had happened is found', async () => {
  await assert.rejects(check('/poll'), /the page asked again and again.*:\nGET http:\S+\/api\/news: (59|6[01]) times\nWait twice as long/);
  await check('/poll', { assertBacksOff: { except: ['/api/news'] } });
});

test('a page that tries again each second, at once, or by loading itself again is found', async () => {
  await assert.rejects(check('/retry'), /\/api\/news: [23]\d\d times/);
  await assert.rejects(check('/loop'), /\/api\/news: [34]\d\d times/);
  await assert.rejects(check('/reload'), /\/api\/news: \d+ times/);
});

test('a page that waits longer each time, tells it once, or asks for many things once passes', async () => {
  assert.match((await check('/patient')).text, /for nothing too often: 1\d requests in 5 minutes/);
  assert.match((await check('/once')).text, /: one request in 5 minutes/);
  await check('/list');
});

test('requests are the same if only a time in them differs, and the worst run counts', () => {
  const asked = (n, url = (i) => `http://a.b/c?t=${1700000000000 + i}`) => Array.from({ length: n }, (_, i) => ({ method: 'GET', url: url(i) }));
  assert.deepEqual(impatient([asked(41), asked(50)]), [{ name: 'GET http://a.b/c', count: 50 }]);
  assert.deepEqual(impatient([asked(40), asked(50, (i) => `http://a.b/c?page=${i}`)]), []);
  const queries = Array.from({ length: 60 }, (_, i) => ({ method: 'POST', url: 'http://a.b/graphql', body: `{"query":"q${i}"}` }));
  assert.deepEqual(impatient([queries]), []);
});
