import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { isLocal } from '../src/drivers/address.js';
import { createDriver } from '../src/drivers/index.js';
import { forbiddenBy, judgeFindable, readRobots } from '../src/findable.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

test('robots.txt is read as Google reads it', () => {
  const by = (text, path) => forbiddenBy(readRobots(text), path);
  assert.equal(by('User-agent: *\nDisallow: /', '/tea'), 'Disallow: /');
  assert.equal(by('User-agent: *\nDisallow:', '/tea'), undefined);
  assert.equal(by('', '/tea'), undefined);
  assert.equal(by('<!doctype html><p>App</p>', '/tea'), undefined);
  // The longest rule counts, and Allow wins a tie.
  assert.equal(by('User-agent: *\nDisallow: /shop\nAllow: /shop/tea', '/shop/tea'), undefined);
  assert.equal(by('User-agent: *\nAllow: /shop\nDisallow: /shop', '/shop'), undefined);
  assert.equal(by('User-agent: *\nAllow: /\nDisallow: /shop # soon', '/shop/tea'), 'Disallow: /shop');
  // Its own group replaces the one for all, and a group can have several names.
  assert.equal(by('User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nDisallow: /old', '/tea'), undefined);
  assert.equal(by('\uFEFFuser-agent: otherbot\r\nuser-agent: googlebot\r\ndisallow: /tea', '/tea'), 'Disallow: /tea');
  assert.equal(by('User-agent: otherbot\nDisallow: /', '/tea'), undefined);
  // Anything in between, and the end.
  assert.equal(by('User-agent: *\nDisallow: /*.pdf$', '/a/b.pdf'), 'Disallow: /*.pdf$');
  assert.equal(by('User-agent: *\nDisallow: /*.pdf$', '/a/b.pdf?x'), undefined);
  assert.equal(by('User-agent: *\nDisallow: /tea$', '/tea/green'), undefined);
  assert.equal(by('User-agent: *\nDisallow: /tea$', '/tea'), 'Disallow: /tea$');
  assert.equal(by('User-agent: *\nDisallow: /*?sort=', '/tea?sort=up'), 'Disallow: /*?sort=');
  assert.equal(by('User-agent: *\nDisallow: /caf%C3%A9', '/caf%c3%a9'), 'Disallow: /caf%C3%A9');
  const started = Date.now();
  by(`User-agent: *\nDisallow: /${'*a'.repeat(5_000)}b`, `/${'a'.repeat(50_000)}`);
  assert.ok(Date.now() - started < 5_000);
});

const PAGE = 'https://shop.example/tea';
const judge = async (html, more = {}, answer = { status: 200 }) =>
  (await judgeFindable({ page: PAGE, status: 200, html, written: html, robots: { status: 404 }, ...more }, { ask: async () => answer, isLocal })).problems;

test('each thing that hides a page is said, and a good one has none', async () => {
  const good = '<title>Tea</title><link rel="canonical" href="https://shop.example/tea/">';
  const fine = [
    [good], [good, { page: `${PAGE}?utm=1` }], [good, { page: 'http://localhost:3000/tea' }], ['<title>Tea</title><meta name="robots" content="index, follow, max-snippet:-1">'],
    ['<title>Tea</title><meta name="otherbot" content="noindex"><!-- <meta name="robots" content="noindex"> -->'],
    [good, { header: 'otherbot: noindex, nofollow' }], [good, { robots: { status: 200, text: `Sitemap: https://shop.example/map.xml` } }],
    ['<p>Tea</p>', { written: good }],
  ];
  for (const [html, more] of fine) assert.deepEqual(await judge(html, more), [], html);
  const hidden = [
    ['<title>Tea</title><META content="NOINDEX, nofollow" name=robots>', {}, /^the page asks not to be listed, with <meta name="robots" content="NOINDEX, nofollow">$/],
    ['<title>Tea</title><meta name="googlebot" content="none">', {}, /^the page asks not/],
    [good, { written: `${good}<meta name="robots" content="noindex">` }, /^a script of the page asks not/],
    [good, { header: 'noindex' }, /header X-Robots-Tag: noindex$/],
    [good, { header: 'otherbot: nofollow, googlebot: noindex' }, /header X-Robots-Tag/],
    [good, { robots: { status: 503 } }, /^robots.txt answers 503/], [good, { robots: { error: 'timed out' } }, /^robots.txt does not answer: timed out/],
    [good, { robots: { status: 200, text: 'User-agent: *\nDisallow: /' } }, /keeps Google away from this page, with "Disallow: \/"$/],
    ['<title>Tea</title><link rel="canonical" href="http://localhost:3000/tea">', {}, /only works on the computer of whoever made it$/],
    ['<title>Tea</title><link rel="canonical" href="/">', {}, /names https:\/\/shop.example\/ as its main address, so/],
    [good.replace('shop.example', 'old.example'), {}, /names https:\/\/old.example\/tea\/ as its main/],
    [good, { written: '<link rel="canonical" href="/">' }, /several main addresses/],
    ['<title>Tea</title><link rel="canonical" href="https://">', {}, /is no address/],
    ['<svg><title>Icon</title></svg>', {}, /^there is no title/], ['<title>Vite App</title>', {}, /^the title is still "Vite App"/],
    [good, { robots: { status: 200, text: 'Sitemap: http://localhost/map.xml' } }, /^robots.txt names http:\/\/localhost\/map.xml/],
    [good, { robots: { status: 200, text: 'Sitemap: /map.xml' } }, /needs its full address/],
    [good, { status: 401 }, /^the page answers 401/], [good, { leadsTo: 'https://shop.example/login' }, /leads somebody who is not signed in/],
  ];
  for (const [html, more, line] of hidden) {
    const problems = await judge(html, more);
    assert.equal(problems.length, 1, `${html} ${JSON.stringify(more)}: ${problems}`);
    assert.match(problems[0], line);
  }
  assert.match((await judge(good, { robots: { status: 200, text: 'Sitemap: https://shop.example/map.xml' } }, { status: 404 }))[0], /which robots.txt names, answers 404$/);
});

test('a page of a real server is asked for as a search engine does', async (t) => {
  const server = createServer((req, res) => {
    if (req.url === '/robots.txt') return void res.end('User-agent: *\nDisallow: /private\nSitemap: https://shop.example/map.xml');
    if (req.url === '/map.xml') return void res.end('<urlset/>');
    if (req.url === '/hidden') res.setHeader('x-robots-tag', 'noindex');
    res.setHeader('content-type', 'text/html').end(`<!doctype html><title>Green tea</title><link rel="canonical" href="https://shop.example${req.url}"><p>Tea</p>`);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const driver = await createDriver('browser', { device: 'Desktop Chrome' });
  t.after(async () => {
    await driver.stop();
    server.close();
    server.closeAllConnections();
  });
  const run = (step) => runStep(driver, normalizeStep(step));
  const base = `http://127.0.0.1:${server.address().port}`;
  await run({ open: `${base}/tea` });
  assert.equal((await run('assertFindable')).text, 'listed as "Green tea"');
  await run({ open: `${base}/hidden` });
  await assert.rejects(run('assertFindable'), /^Error: search engines do not find this page as they should:\nthe server asks not to list the page/);
  assert.equal((await run({ assertFindable: { except: 'X-Robots-Tag' } })).text, 'listed as "Green tea"');
  await run({ open: `${base}/private/tea` });
  await assert.rejects(run('assertFindable'), /with "Disallow: \/private"$/);
});
