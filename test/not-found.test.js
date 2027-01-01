import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { judgeMissing, wrongAddresses } from '../src/not-found.js';
import { runStep } from '../src/runner.js';

const page = (body) => `<!doctype html><html lang="en"><title>Tea</title><meta name="viewport" content="width=device-width"><header><a href="/">Shop</a></header>${body}</html>`;
const MISSING = page('<h1>There is no such tea</h1>');
/** What each site does with the addresses of teas that it does not have, by the first part of the address. */
const SITES = {
  good: [404, MISSING],
  hides: [200, MISSING.replace('<title>', '<meta name="robots" content="noindex"><title>')],
  soft: [200, MISSING],
  stuck: [404, 'Cannot GET'],
  blank: [404, ''],
  empty: [200, '<!doctype html><title>Tea</title><div id="root"></div><script>null.name</script>'],
  frame: [404, page('<h1></h1>')],
  slips: [404, page('<h1>Tea undefined</h1>')],
  signs: [200, page('<label>Password <input type="password"></label>')],
};
let server, base, driver;
before(async () => {
  server = createServer((req, res) => {
    const [, site, , id] = req.url.split('/');
    res.setHeader('content-type', 'text/html');
    if (id === '17') return res.end(page('<h1>Sencha</h1>'));
    if (!site || req.url.endsWith('/teas/')) return res.end(page('<h1>All teas</h1>'));
    if (site === 'tells' && id) return res.writeHead(302, { location: '/tells', 'set-cookie': 'gone=1; path=/' }).end();
    if (site === 'tells') return res.setHeader('set-cookie', 'gone=; path=/; max-age=0').end(page(`${/gone=1/.test(req.headers.cookie) ? '<p>That tea is gone</p>' : ''}<h1>All teas</h1>`));
    if (site === 'home' && id) return res.writeHead(302, { location: '/' }).end();
    const [status, body] = SITES[site] ?? SITES.good;
    return res.writeHead(status).end(body);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.close();
  server?.closeAllConnections();
});
const run = async (site, more = {}) => {
  await driver.open(`${base}/${site}/teas/17`);
  return (await runStep(driver, normalizeStep({ assertNotFound: more }))).text;
};
const wrong = (site, line) => ({ message: `people are lost at an address that does not exist:\n${base}/${site}/teas/999999999 ${line}` });

test('a page that says what is missing and leads on passes', async () => {
  const tried = (site) => `tried ${base}/no-such-page-7f3a and ${base}/${site}/teas/999999999`;
  for (const site of ['good', 'hides', 'signs', 'tells']) assert.equal(await run(site), tried(site));
  assert.equal(await run('soft', { except: '200 OK' }), tried('soft'));
});

test('a page that leaves people lost is found', async () => {
  await assert.rejects(run('stuck'), wrong('stuck', 'has no link that leads on, so people are stuck there'));
  await assert.rejects(run('frame'), wrong('frame', 'says nothing about it: all that it shows stands on the right page as well'));
  await assert.rejects(run('slips'), wrong('slips', 'shows "Tea undefined": a value is missing'));
  await assert.rejects(run('home'), wrong('home', `leads to ${base}/ and does not say that the page is missing`));
  await assert.rejects(run('blank'), /teas\/999999999 (shows no page at all: the server answers 404 and sends nothing with it|stays empty)/);
});

test('a page that search engines keep is found', async () => {
  await assert.rejects(run('soft'), /teas\/999999999 is "200 OK" for the server, so search engines keep it/);
});

test('a page that stays empty is found with the error behind it', async () => {
  await assert.rejects(run('empty'), /teas\/999999999 stays empty: .*null/);
});

test('the addresses that are tried name nothing that there is', () => {
  const at = (path) => wrongAddresses(`https://shop.example${path}`).map((address) => address.replace('https://shop.example', ''));
  assert.deepEqual(at('/'), ['/no-such-page-7f3a']);
  assert.deepEqual(at('/teas'), ['/no-such-page-7f3a']);
  assert.deepEqual(at('/teas/sencha'), ['/no-such-page-7f3a', '/teas/no-such-page-7f3a']);
  assert.deepEqual(at('/teas/17/edit'), ['/no-such-page-7f3a', '/teas/999999999/edit']);
  assert.deepEqual(at('/tea?id=17&tab=2'), ['/no-such-page-7f3a', '/tea?id=999999999&tab=2']);
  assert.deepEqual(at('/app/#/teas/17'), ['/app/#/no-such-page-7f3a', '/app/#/teas/999999999']);
  assert.deepEqual(at('/t/7c9e6679-7425-40de-944b-e07fc1f90ae7'), ['/no-such-page-7f3a', '/t/00000000-0000-4000-8000-000000000000']);
});

test('only the page in an address says that it is the one for what is missing, and not its port', () => {
  const judge = (landed) => judgeMissing('http://localhost:40447/teas/9', { lines: ['All teas'], errors: [] }, { landed, lines: ['All teas'], errors: [], ways: 1, status: 200 });
  const lost = (landed) => [`leads to ${landed} and does not say that the page is missing`];
  for (const landed of ['http://localhost:40447/', 'http://localhost:40447/teas', 'http://terror-shop.example/', 'http://localhost:40447/teas/14045']) assert.deepEqual(judge(landed), lost(landed));
  for (const landed of ['http://localhost:3000/404', 'http://localhost:3000/404.html', 'http://localhost:3000/#/not-found', 'http://localhost:3000/?error=missing']) assert.notDeepEqual(judge(landed), lost(landed));
});
