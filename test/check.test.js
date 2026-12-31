import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { CHECK_NAMES, checkAll } from '../src/check.js';
import { createDriver } from '../src/drivers/index.js';
import { UsageError } from '../src/errors.js';
import { compareKnown } from '../src/findings.js';
import { isFor, normalizeStep } from '../src/flow.js';
import { isBehindSignIn } from '../src/preview.js';
import { runStep } from '../src/runner.js';

test('every check needs no settings, and an app gets those that it has', () => {
  for (const name of CHECK_NAMES) assert.equal(normalizeStep(name).action, name);
  assert.ok(CHECK_NAMES.every((name) => isFor('browser', name)));
  assert.deepEqual(CHECK_NAMES.filter((name) => isFor('ios', name)), ['assertNoErrors', 'assertLight', 'assertCleanText', 'assertLabels', 'assertContrast', 'assertTapSize', 'assertSecure', 'assertNoSecrets']);
});

test('what fails is listed by topic, and what cannot be checked is named', async () => {
  const results = { assertFast: new UsageError('not in this engine'), assertLinks: new Error(`links:\n${Array.from({ length: 20 }, (_, i) => `link ${i}`).join('\n')}`) };
  const asked = [];
  const tools = { run: async (action, except) => { asked.push([action, except]); if (results[action]) throw results[action]; }, has: async () => false, canRun: (action) => action !== 'assertPrints' };
  const without = CHECK_NAMES.filter((name) => !['assertFast', 'assertLinks', 'assertPrints', 'assertInstallable', 'assertKeyboard'].includes(name));
  await assert.rejects(checkAll({ without, except: ['ads'] }, tools), (err) => {
    assert.equal(err.message, `1 check of 2 failed:
1. Links (assertLinks): links:
${Array.from({ length: 7 }, (_, i) => `   link ${i}`).join('\n')}
   ... and 13 more lines. The step assertLinks alone shows them
passed: assertKeyboard
not for this page or device: assertFast, assertPrints, assertInstallable`);
    return true;
  });
  assert.deepEqual(asked.map(([action]) => action), ['assertFast', 'assertLinks', 'assertKeyboard']);
  assert.ok(asked.every(([, except]) => except[0] === 'ads'));
  delete results.assertLinks;
  assert.deepEqual(await checkAll({ without }, tools), { text: 'passed: assertLinks, assertKeyboard\nnot for this page or device: assertFast, assertPrints, assertInstallable' });
});

test('a page for people who signed in needs no search engine and no preview', async () => {
  for (const [stranger, isPrivate] of [[{ status: 401 }, true], [{ status: 403 }, true], [{ status: 404 }, false], [{ status: 200, leadsTo: 'http://localhost/admin/login/?next=/' }, true], [{ status: 200, leadsTo: 'http://localhost/users/sign_in' }, true], [{ status: 200, leadsTo: 'http://localhost/en/' }, false], [{ status: 200, leadsTo: 'http://localhost/blog/design-in-tea' }, false]]) {
    assert.equal(isBehindSignIn(stranger), isPrivate, JSON.stringify(stranger));
  }
  const server = createServer((req, res) => {
    const isIn = /in=1/.test(req.headers.cookie ?? '');
    if (req.url === '/orders' && !isIn) return res.writeHead(302, { location: '/login' }).end();
    return res.writeHead(200, { 'content-type': 'text/html', ...(req.url === '/start' && { 'set-cookie': 'in=1; HttpOnly' }) }).end('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Orders</title><h1>Orders</h1>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    await run({ open: `${base}/start` });
    await run({ open: `${base}/orders` });
    const without = CHECK_NAMES.filter((name) => !['assertFindable', 'assertPreview', 'assertFits'].includes(name));
    assert.deepEqual((await run({ check: { without } })).text, 'passed: assertFits\nnot for this page or device: assertFindable, assertPreview');
    await assert.rejects(run('assertFindable'), /leads somebody who is not signed in/);
  } finally {
    await driver.stop();
    server.closeAllConnections();
    server.close();
  }
});

test('a real page is checked in one go', async () => {
  const page = `<!doctype html><html lang="en"><head><title>Tea shop</title><meta name="viewport" content="width=device-width"></head><body>
    <h1>Tea shop</h1><p style="color: #bbb">Tea from small farms</p><p><a href="/gone">Help</a></p></body></html>`;
  const server = createServer((req, res) => res.writeHead(req.url === '/' ? 200 : 404, { 'content-type': 'text/html' }).end(req.url === '/' ? page : ''));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  try {
    await run({ open: `http://127.0.0.1:${server.address().port}/` });
    await assert.rejects(run({ check: { without: 'assertPreview' } }), ({ message }) => {
      assert.match(message, /^2 checks of 20 failed:\n1\. Contrast \(assertContrast\): .*\n {3}"Tea from small farms"/);
      assert.match(message, /\n2\. Links \(assertLinks\): a link leads nowhere:\n {3}"Help" leads to/);
      assert.match(message, /\nnot for this page or device: assertInstallable, assertWorksOffline$/);
      return true;
    });
    const { text } = await run({ check: { without: ['assertPreview', 'assertContrast'], except: ['/gone'] } });
    assert.match(text, /^passed: assertFast, .*assertLinks.*assertKeyboard\n/);
  } finally {
    await driver.stop();
    server.closeAllConnections();
    server.close();
  }
});

test('known problems pass, new ones and more of the hidden ones do not', async () => {
  let body = '<p style="color: #bbb">Since 1990</p>';
  const server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang="en"><title>Tea shop</title><meta name="viewport" content="width=device-width"><h1>Tea shop</h1>${body}</html>`));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const folder = await mkdtemp(join(tmpdir(), 'known-'));
  const known = join(folder, 'known.txt');
  const without = CHECK_NAMES.filter((name) => !['assertLabels', 'assertContrast'].includes(name));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const check = async (more) => {
    await driver.open(url);
    return runStep(driver, normalizeStep({ check: { known, without, ...more } }));
  };
  const failure = (more) => check(more).then(() => assert.fail('it passed'), (err) => err);
  try {
    const first = await failure();
    assert.match(first.message, /^1 check of 2 failed:\n1\. Contrast[^]*"Since 1990"[^]*\nThere is no .*known\.txt yet\. Save problems\.txt/);
    assert.deepEqual(first.problems, ['assertContrast: "Since 1990": #bbbbbb on #ffffff is 1.91:1, needs 4.5:1']);
    await writeFile(known, `# old\n${first.problems.join('\n')}\n`);
    for (const pages of [1, 5]) assert.match((await check({ pages })).text, /Known from .*known\.txt: 1 problem\npassed: assertLabels$/);

    body += '<p style="color: #ccc">Closed on Monday</p>';
    for (const pages of [1, 5]) {
      const { message, problems } = await failure({ pages });
      assert.match(message, /^1 check of 2 failed/);
      assert.match(message, /Closed on Monday/);
      assert.doesNotMatch(message, /Since 1990/);
      assert.equal(problems.length, 2);
    }
    assert.match((await failure()).message, /\(assertContrast\): 1 of 2 is new:\n {3}"Closed on Monday"/);

    body = '';
    for (const pages of [1, 5]) assert.match((await check({ pages })).text, /Not there any more, so take out of .*known\.txt: assertContrast: "Since 1990"/);
    // A check that did not run says nothing about its problems.
    assert.doesNotMatch((await check({ without: CHECK_NAMES.filter((name) => name !== 'assertLabels') })).text, /Not there any more/);
  } finally {
    await driver.stop();
    await rm(folder, { recursive: true });
    server.closeAllConnections();
    server.close();
  }
});

test('a cut list is known until more is hidden in it', () => {
  const { isKnown } = compareKnown({ file: 'known.txt', lines: ['assertFits: a wide table', 'assertFits: ... and 5 more'] }, []);
  assert.deepEqual(['assertFits: ... and 5 more', 'assertFits: ... and 4 more', 'assertFits: ... and 6 more', 'assertLabels: ... and 1 more'].map(isKnown), [true, true, false, false]);
});

test('the list of a site says each problem once, however often it is on a page', async () => {
  const said = {
    '/': '2 controls do not work with the keyboard alone:\na.menu at 1,2: Tab never reaches it, and 3 more like it\n... and 14 more\nGive :focus-visible an outline',
    '/teas': '2 controls do not work with the keyboard alone:\na.menu at 1,99: Tab never reaches it, and 1 more like it\n... and 6 more\nUse a <button> or a link with an address. Give :focus-visible an outline',
  };
  let at = '/';
  const check = (known) => checkAll({ pages: 5, known, without: CHECK_NAMES.filter((name) => name !== 'assertKeyboard') }, {
    run: async () => { throw new Error(said[at]); },
    canRun: () => true,
    here: async () => `http://a.example${at}`,
    links: async () => ['http://a.example/teas'],
    mapped: async () => [],
    open: async (address) => { at = new URL(address).pathname; },
  });
  const err = await check().then(() => assert.fail('it passed'), (e) => e);
  assert.equal(err.message, `1 check of 1 failed on 2 pages:
1. Keyboard (assertKeyboard):
   a.menu: Tab never reaches it (every page)
   ... and 20 more
   Use a <button> or a link with an address. Give :focus-visible an outline
checked 2 pages: /, /teas`);
  assert.deepEqual(err.problems, ['assertKeyboard: a.menu: Tab never reaches it', 'assertKeyboard: ... and 14 more', 'assertKeyboard: ... and 6 more']);
  assert.match((await check({ file: 'known.txt', lines: err.problems })).text, /Known from known\.txt: 3 problems/);
});

test('a whole site is checked, and each line says on which pages it is', async () => {
  const page = (body) => `<!doctype html><html lang="en"><head><title>Tea shop</title><meta name="viewport" content="width=device-width"></head><body><h1>Tea shop</h1>${body}<p style="color: #bbb">Since 1990</p></body></html>`;
  const FILES = {
    '/': page('<a href="/teas">Teas</a> <a href="/teas#best">Best</a> <a href="/old">Old</a> <a href="/list.pdf">List</a> <a href="/logout">Log out</a> <a href="https://other.example/">Partner</a>'),
    '/teas': page('<p>More to read than elsewhere</p><button></button><a href="/">Home</a> <a href="/teas/assam">Assam</a>'),
    '/teas/assam': page('<button></button>'),
    '/robots.txt': 'Sitemap: https://tea.example/maps.xml',
    '/maps.xml': '<sitemapindex><sitemap><loc>https://tea.example/pages.xml</loc></sitemap></sitemapindex>',
    '/pages.xml': '<urlset><url><loc>https://tea.example/teas</loc></url><url><loc>https://tea.example/hidden?a=1&amp;b=2</loc></url><url><loc>https://tea.example/logout</loc></url></urlset>',
    '/hidden?a=1&b=2': page(''),
  };
  const asked = new Set();
  const server = createServer((req, res) => {
    asked.add(req.url);
    if (req.url === '/old') return res.writeHead(302, { location: '/teas' }).end();
    res.writeHead(FILES[req.url] ? 200 : 404, { 'content-type': 'text/html' }).end(FILES[req.url]);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  const without = CHECK_NAMES.filter((name) => !['assertLabels', 'assertContrast', 'assertFits'].includes(name));
  try {
    await run({ open: `${base}/` });
    await assert.rejects(run({ check: { pages: 10, without } }), (err) => {
      assert.equal(err.message, `2 checks of 3 failed on 4 pages:
1. Names for screen readers (assertLabels):
   button <button> (2 pages, such as /teas)
   Give each a text, a label or an aria-label
2. Contrast (assertContrast):
   "Since 1990": #bbbbbb on #ffffff is 1.91:1, needs 4.5:1 (every page)
   Make the words darker or the background lighter, or the other way round in a dark design
checked 4 pages: /, /teas, /teas/assam, /hidden?a=1&b=2
passed: assertFits`);
      return true;
    });
    assert.ok(!asked.has('/logout') && !asked.has('/list.pdf'), [...asked].join());
    await run({ assertVisible: 'Partner' }); // the flow goes on where it was
    assert.deepEqual(await run({ check: { pages: 2, without, except: ['Since', '<button>'] } }), { text: 'checked 2 pages: /, /teas\n3 more pages were found and not checked\npassed: assertFits, assertLabels, assertContrast' });
  } finally {
    await driver.stop();
    server.closeAllConnections();
    server.close();
  }
});

test('the checks of a page count from when the first one began, so that they do not all wait for the same things', async () => {
  const began = Date.now();
  const starts = new Set();
  await checkAll({}, { run: async (action, except, since) => { starts.add(since); await new Promise((resolve) => setTimeout(resolve, 2)); }, has: async () => true, canRun: () => true });
  assert.equal(starts.size, 1);
  assert.ok([...starts][0] >= began && [...starts][0] <= Date.now());
});
