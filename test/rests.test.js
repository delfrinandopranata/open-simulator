import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { restless } from '../src/rests.js';
import { runStep } from '../src/runner.js';

const page = (script) => `<!doctype html><html lang="en"><title>News</title><h1>News</h1><p id="t"></p><script>const ask = (path = '/api/news') => fetch(path).then((answer) => answer.json()).then(({ n }) => { t.textContent = n + ' new'; }); ${script}</script></html>`;
const PAGES = {
  '/naive': page('ask(); setInterval(ask, 5000);'),
  '/chain': page('const again = () => ask().then(() => setTimeout(again, 3000)); again();'),
  '/beat': page("setInterval(() => navigator.sendBeacon('/beat/' + 12345, '{}'), 10000); setInterval(() => fetch('/api/items/' + Date.now()), 15000)"),
  '/kind': page('ask(); let timer = setInterval(ask, 5000); document.addEventListener("visibilitychange", () => { clearInterval(timer); if (!document.hidden) timer = setInterval(ask, 5000); });'),
  '/asks': page('ask(); setInterval(() => { if (!document.hidden) ask(); }, 1000);'),
  '/rare': page('ask(); setInterval(ask, 60000);'),
  '/saves': page("document.addEventListener('visibilitychange', () => { for (let i = 0; i < 20; i++) fetch('/api/save'); });"),
  '/still': page("t.textContent = 'Nothing'; let n = 0; const draw = () => { n++; requestAnimationFrame(draw); }; draw(); setTimeout('t.textContent = 1', 50); clearTimeout(setTimeout(ask, 2000));"),
};
let server, home, driver;
before(async () => {
  server = createServer((req, res) => {
    res.setHeader('content-type', PAGES[req.url] ? 'text/html; charset=utf-8' : 'application/json');
    res.end(PAGES[req.url] ?? '{"n":3}');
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
const check = async (path, step = 'assertRests') => {
  await driver.open(home + path);
  return runStep(driver, normalizeStep(step), {});
};

test('a page that goes on asking in the background is found', async () => {
  await assert.rejects(check('/naive'), /does not rest in the background.*:\nGET http:\S+\/api\/news: 1[12]\d times in 10 minutes\nStop the timer/);
  await assert.rejects(check('/chain'), /\/api\/news: 1\d\d times/);
  await check('/naive', { assertRests: { except: ['/api/news'] } });
});

test('signs of life and addresses with an id are counted together', async () => {
  await assert.rejects(check('/beat'), /POST \S+\/beat\/…: \d+ times in 10 minutes\nGET \S+\/api\/items\/…: \d+ times/);
});

test('a page that stops, that looks whether it is seen, or that asks each minute passes', async () => {
  assert.equal((await check('/kind')).text, 'it asks for nothing in the background');
  assert.equal((await check('/asks')).text, 'it asks for nothing in the background');
  assert.match((await check('/rare')).text, /^it asks (9|10) times in 10 minutes/);
});

test('what a page saves as it goes to the background, and what it draws, is no finding', async () => {
  await check('/saves');
  assert.equal((await check('/still')).text, 'it asks for nothing in the background');
});

test('requests are counted by their name without what follows ?', () => {
  const asked = Array.from({ length: 5 }, (_, i) => ({ method: 'GET', url: `http://a.b/c?t=${i}` }));
  assert.deepEqual(restless([...asked, { method: 'GET', url: 'http://a.b/d' }], 2), [{ name: 'GET http://a.b/c', count: 5 }]);
  assert.deepEqual(restless(asked, 4), []);
});
