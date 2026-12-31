import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { endOf, privateFacts, privateLines, stillTells } from '../src/signs-out.js';

const tokenFor = (seconds) => ['{"alg":"none"}', JSON.stringify({ sub: 'ann', exp: Math.round(Date.now() / 1000) + seconds })].map((part) => Buffer.from(part).toString('base64url')).join('.') + '.c2lnbmVk';

test('private is what comes each time with the key, and never without it', () => {
  const answer = (id, more) => JSON.stringify({ request: id, shop: 'Tea shop', ...more });
  const facts = privateFacts(answer('a1', { name: 'Ann Lee', orders: [{ tea: 'Assam' }] }), answer('b2', { name: 'Ann Lee', orders: [{ tea: 'Assam' }] }), answer('c3'), []);
  assert.deepEqual([...facts.keys()], ['.name=Ann Lee', '.orders.0.tea=Assam']);
  assert.deepEqual(privateLines(['Tea shop', 'Hello Ann Lee', 'Assam', 'Hello Ann Lee'], [facts]), ['Hello Ann Lee', 'Assam']);
  assert.equal(stillTells(facts, answer('d4', { name: 'Ann Lee', orders: [] }), []), true);
  assert.equal(stillTells(facts, '{"error":"Sign in first"}', []), false);
  const page = privateFacts('<h1>Tea shop</h1><p>Ann Lee', '<h1>Tea shop</h1><p>Ann Lee', '<h1>Tea shop</h1>', ['Tea shop', 'Ann Lee']);
  assert.deepEqual([...page.keys()], ['Ann Lee']);
});

test('a key says itself when it ends', () => {
  const minutes = (headers) => Math.round((endOf(headers) - Date.now()) / 60_000);
  assert.equal(minutes({ authorization: `Bearer ${tokenFor(600)}` }), 10);
  assert.equal(minutes({ cookie: `a=1; session=${tokenFor(3600)}` }), 60);
  assert.equal(endOf({ cookie: 'session=eyJub3Q' }), undefined);
});

const html = (body) => `<!doctype html><html lang="en"><title>Tea shop</title><meta name="viewport" content="width=device-width"><h1>Tea shop</h1>${body}`;
const PRIVATE = html('<p>Orders of Ann Lee</p><p>Assam, 3 bags</p><form method="post" action="/leave"><button>Sign out</button></form>');
/** An app in one page: `leave` is what its button does. */
const app = (leave) => html(`<div id="app"></div><script>
  const draw = async () => {
    const token = localStorage.getItem('shop-token');
    const answer = token && location.pathname !== '/' && (await fetch('/api/orders', { headers: { authorization: 'Bearer ' + token } }));
    if (!answer?.ok) return void (app.innerHTML = '<p>Please sign in</p>');
    const { name, orders } = await answer.json();
    app.innerHTML = '<p>Hello ' + name + '</p>' + orders.map((order) => '<p>' + order + '</p>').join('') + '<button>Sign out</button>';
    app.querySelector('button').onclick = async () => { ${leave} };
  };
  addEventListener('popstate', draw);
  draw();
</script>`);
const APPS = {
  '/app': app("await fetch('/api/leave', { method: 'POST' }); localStorage.clear(); location.href = '/';"),
  '/lazy': app("history.pushState(null, '', '/'); draw();"),
  '/saves': app("await (await caches.open('answers')).add(new Request('/api/orders', { headers: { authorization: 'Bearer ' + localStorage.getItem('shop-token') } })); await fetch('/api/leave', { method: 'POST' }); localStorage.clear(); location.href = '/';"),
  '/stays': app("await fetch('/api/leave', { method: 'POST' }); localStorage.clear();"),
};
let server;
let base;
let driver;
let isOpen;
/** Whether the server ends sessions, and what it says about keeping its pages. */
let ends = true;
let keeping = 'no-store';
before(async () => {
  server = createServer((req, res) => {
    const say = (status, body, headers) => res.writeHead(status, { 'content-type': 'text/html', ...headers }).end(body);
    const isIn = (isOpen || !ends) && /shop-session=s3cret|^Bearer /.test(`${req.headers.authorization ?? ''}${req.headers.cookie ?? ''}`);
    if (req.url === '/leave' || req.url === '/api/leave') {
      isOpen = false;
      return req.url === '/leave' ? say(303, '', { location: '/', 'set-cookie': 'shop-session=; Max-Age=0' }) : say(204);
    }
    if (req.url === '/api/orders') return isIn ? say(200, JSON.stringify({ name: 'Ann Lee', orders: ['Assam', 'Sencha'] }), { 'content-type': 'application/json' }) : say(401, '{}');
    if (req.url === '/orders') return isIn ? say(200, PRIVATE, { 'cache-control': keeping }) : say(302, '', { location: '/' });
    return say(200, APPS[req.url] ?? html('<p>Please sign in</p>'));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.close();
});
const check = async (path, { token = tokenFor(86_400), ...how } = {}, step = { assertSignsOut: [{ tap: 'Sign out' }] }) => {
  ({ ends, keeping } = { ends: true, keeping: 'no-store', ...how });
  isOpen = true;
  await driver.open(base);
  await driver.page.evaluate(async (key) => {
    await caches.delete('answers');
    document.cookie = 'shop-session=s3cret; path=/';
    localStorage.setItem('shop-token', key);
  }, token);
  await driver.open(base + path);
  try {
    return (await runStep(driver, normalizeStep(step), {})).text;
  } catch (err) {
    return err.message.replaceAll(base, '');
  }
};

test('a site and an app that end the session pass, and what a stranger sees there is open afterwards', async () => {
  assert.equal(await check('/orders'), '1 private answer is closed after signing out');
  assert.equal(new URL(driver.page.url()).pathname, '/');
  assert.equal(await check('/app'), '1 private answer is closed after signing out');
});

test('a server that forgets nothing is told, unless the key soon ends by itself', async () => {
  assert.equal(await check('/orders', { ends: false }), 'signing out leaves the door open:\nthe server still answers GET /orders with the old session. End the session on the server too');
  assert.match(await check('/app', { ends: false }), /:\nthe server still answers GET \/api\/orders with the old session/);
  assert.equal(await check('/app', { ends: false, token: tokenFor(300) }), '1 private answer is closed after signing out. The old key works for some minutes more, until it ends by itself');
  assert.equal(await check('/orders', { ends: false }, { assertSignsOut: { steps: [{ tap: 'Sign out' }], except: 'old session' } }), '1 private answer is closed after signing out');
});

test('what Back, the address and the browser still give is told', async () => {
  assert.equal(await check('/orders', { keeping: 'max-age=600' }), 'signing out leaves the door open:\nBack still shows "Orders of Ann Lee". Send the page with "Cache-Control: no-store", or ask again who is there when it opens\n/orders still opens and shows "Orders of Ann Lee"');
  const lazy = await check('/lazy', { ends: false });
  assert.match(lazy, /Back still shows "Hello Ann Lee"/);
  assert.match(lazy, /\/lazy still opens and shows "Hello Ann Lee"/);
  assert.match(lazy, /the key of the session stays in localStorage as "shop-token", and still works/);
  assert.match(await check('/saves'), /:\nthe browser keeps the answer of \/api\/orders in the cache "answers"$/);
  assert.match(await check('/stays'), /:\nthe page still shows "Hello Ann Lee" after signing out$/);
});

test('a page that everybody sees is no place for this step', async () => {
  assert.match(await check('/'), /people who are not signed in get the same from your server/);
  assert.throws(() => normalizeStep({ assertSignsOut: [] }), /needs the steps that sign out/);
  assert.throws(() => normalizeStep({ assertSignsOut: [{ request: '/x' }] }), /assertSignsOut cannot take request/);
});
