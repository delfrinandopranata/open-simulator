import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { parseFlow } from '../src/flow.js';
import { isRenewal } from '../src/renews.js';
import { runFlow } from '../src/runner.js';

test('what asks for a new session', () => {
  const is = (path, method = 'POST', body) => isRenewal({ url: `https://a.example${path}`, method, body });
  for (const path of ['/auth/refresh', '/api/refresh-token', '/token/refresh/', '/session/renew', '/refreshToken', '/auth/refresh_session', '/auth/v1/token?grant_type=refresh_token', '/api/tokenRefresh']) assert.ok(is(path), path);
  assert.ok(is('/oauth/token', 'POST', 'grant_type=refresh_token&refresh_token=x'));
  assert.ok(is('/oauth/token', 'POST', '{"grant_type":"refresh_token"}'));
  for (const path of ['/api/orders', '/oauth/token', '/api/refreshments', '/news?refresh=1']) assert.ok(!is(path), path);
});

const page = (script) => `<!doctype html><title>Shop</title><h1>Shop</h1><p id="name"></p><p id="orders"></p><script>
const key = () => ({ headers: { authorization: 'Bearer ' + localStorage.token } });
const renew = async () => { const answer = await fetch('/auth/refresh', { method: 'POST' }); if (!answer.ok) throw new Error(); localStorage.token = await answer.text(); };
const show = (id, text) => { document.getElementById(id).textContent = text; };
const both = (get) => Promise.all([get('/api/name').then((text) => show('name', text)), get('/api/orders').then((text) => show('orders', text))]);
${script}</script>`;
const RETRY = (wait) => `const get = async (path) => { let answer = await fetch(path, key()); if (answer.status === 401) { await ${wait}; answer = await fetch(path, key()); } return answer.text(); };`;
const PAGES = {
  '/good': page(`let going; ${RETRY('(going ??= renew())')} both(get);`),
  '/each': page(`${RETRY('renew()')} both(get);`),
  '/forgets': page("let going; const get = async (path) => { const answer = await fetch(path, key()); if (answer.status === 401) { await (going ??= renew()); return 'Try again'; } return answer.text(); }; both(get);"),
  '/never': page("const get = async (path) => { const answer = await fetch(path, key()); return answer.ok ? answer.text() : 'Error'; }; both(get);"),
  '/leaves': page("const get = async (path) => { const answer = await fetch(path, key()); if (answer.status === 401) location.href = '/sign-in'; return answer.text(); }; both(get);"),
  '/endless': page("const get = async (path) => { for (let i = 0; i < 20; i++) { const answer = await fetch(path, key()); if (answer.ok) return answer.text(); } return 'Error'; }; both(get);"),
  '/refused': page(`let going; ${RETRY("(going ??= fetch('/auth/refresh?no', { method: 'POST' }))")} both(get);`),
  '/public': page("fetch('/api/news').then((answer) => answer.text()).then((text) => show('name', text));"),
};

test('a page gets a new session by itself and goes on', async (t) => {
  let renewed = 0;
  const server = createServer((req, res) => {
    if (req.url === '/auth/refresh') return void res.end(`key-${++renewed}`);
    if (req.url === '/auth/refresh?no') return void res.writeHead(403).end();
    if (req.url.startsWith('/api/')) return void res.end({ '/api/name': 'Ada', '/api/orders': '3 orders', '/api/news': 'News' }[req.url]);
    res.setHeader('content-type', 'text/html').end(PAGES[req.url] ?? '<!doctype html><title>Sign in</title><h1>Sign in</h1>');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const outDir = await mkdtemp(join(tmpdir(), 'renews-'));
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  t.after(async () => {
    await driver.stop();
    await rm(outDir, { recursive: true });
    server.close();
    server.closeAllConnections();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const check = async (path, more) => {
    const { steps } = await runFlow(driver, parseFlow({ steps: [{ open: base + path }, { assertRenews: { timeout: 5000, ...more } }] }), { outDir });
    return steps.at(-1);
  };
  const fails = async (wanted, ...args) => assert.match((await check(...args)).error ?? 'passed', wanted, args[0]);

  assert.match((await check('/good')).output, /^the page got a new session with POST \S+\/auth\/refresh and shows the same$/);
  assert.equal(renewed, 1);
  await fails(/^when the key of the session is over, people notice it:\nthe page asks 2 times for a new session with POST \S+\/auth\/refresh, where once is enough[^\n]*$/, '/each');
  await fails(/"Ada", "3 orders" are missing afterwards\. Ask again for what was refused/, '/forgets');
  await fails(/the page does not ask for a new session after the server answered GET \S+\/api\/name with 401.*\n"Ada", "3 orders" are missing/, '/never');
  await fails(/people land on \S+\/sign-in/, '/leaves');
  await fails(/the page asks for GET \S+\/api\/name 20 times without a pause/, '/endless');
  await fails(/the server answers 403 to POST \S+\/auth\/refresh/, '/refused');
  await fails(/^the page asks its server for nothing with a session/, '/public');
  assert.equal((await check('/each', { except: 'asks 2 times' })).error, undefined);
});
