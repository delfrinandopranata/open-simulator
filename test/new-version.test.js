import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { judgeOldTab } from '../src/new-version.js';
import { runStep } from '../src/runner.js';

/** An app that loads its reports with a script of their own. `fails` is what it does when that does not come. */
const app = (fails = '', { early = '', route = false } = {}) => `<!doctype html><html lang="en"><title>Tea</title><meta name="viewport" content="width=device-width">${early}<h1>Teas</h1><div id="main"><p>Oolong</p></div>
<button id="reports">Reports</button><button id="menu" onclick="main.append('Green tea')">More</button><script type="module">
const show = async () => { ${route ? "history.pushState(null, '', '?reports');" : ''} try { const { draw } = await import('/assets/reports-a1.js?v=1'); draw(main); } catch (err) { ${fails || 'throw err'} } };
reports.onclick = show; ${route ? "if (location.search === '?reports') show();" : ''}</script></html>`;
const PAGES = {
  '/plain': app(),
  '/reloads': app('location.reload();'),
  '/routes': app('location.reload();', { route: true }),
  '/tells': app("main.textContent = 'There is a new version. Load the page again'; main.insertAdjacentHTML('beforeend', '<button onclick=\"location.reload()\">Reload</button>');"),
  '/router': app("main.textContent = 'Unexpected Application Error! ' + err.message;"),
  '/sorry': app("main.textContent = 'Something went wrong';"),
  '/white': app("document.body.textContent = '';"),
  '/early': app('', { early: '<link rel="modulepreload" href="/assets/reports-a1.js?v=1">' }),
  '/styled': app().replace("const { draw } = await import('/assets/reports-a1.js?v=1'); draw(main);", "document.head.insertAdjacentHTML('beforeend', '<link rel=stylesheet href=/assets/reports-b2.css>'); main.textContent = 'Sales 2026';"),
};
let server, home, driver;
before(async () => {
  server = createServer((req, res) => {
    const path = req.url.split('?')[0];
    if (path.endsWith('.js')) return res.setHeader('content-type', 'text/javascript').end("export const draw = (main) => { main.textContent = 'Sales 2026'; };");
    if (path.endsWith('.css')) return res.setHeader('content-type', 'text/css').end('p { color: green }');
    return res.setHeader('content-type', 'text/html; charset=utf-8').end(PAGES[path] ?? '');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.closeAllConnections();
  server?.close();
});
const run = async (path, steps = [{ tap: 'Reports' }], more = {}) => {
  await driver.open(`${home}${path}`);
  return runStep(driver, normalizeStep({ assertNewVersion: { steps, ...more } })).then(({ text }) => text, (err) => err.message);
};
const ADVICE = '.\nLoad the page again once when a part of the app does not come, as with the event "vite:preloadError" or a catch behind import(), or keep the files of the last version online';
const LOST = 'a tab that was open during a release breaks: the server no longer has "/assets/reports-a1.js", and ';

test('an app that opens itself anew or says what to do passes', async () => {
  assert.equal(await run('/routes'), 'the page opens itself anew and goes on');
  assert.equal(await run('/reloads'), 'the page opens itself anew, and doing the same once more leads on');
  assert.equal(await run('/tells'), 'people learn that they have to load the page again');
  assert.match(await driver.page.evaluate(() => document.body.innerText), /Oolong/, 'the page is opened anew afterwards');
  assert.deepEqual(driver.takeErrors(), []);
});

test('a page that leaves people stuck is found', async () => {
  assert.equal(await run('/plain'), `${LOST}nothing happens. "Sales 2026" does not come, and nobody learns why${ADVICE}`);
  assert.match(await run('/router'), /and the page shows "Unexpected Application Error! Failed to fetch dynamically/);
  assert.equal(await run('/sorry'), `${LOST}the page says "Something went wrong", but not to load it again${ADVICE}`);
  assert.equal(await run('/white'), `${LOST}the page is empty${ADVICE}`);
  assert.equal(await run('/styled'), `a tab that was open during a release breaks: the server no longer has "/assets/reports-b2.css", and the page goes on without that design${ADVICE}`);
  assert.deepEqual(driver.takeErrors(), [], 'the errors of the files that this step took away are its own');
});

test('steps that need no further file pass and say so', async () => {
  const none = 'these steps load no further part of the app, so a tab from before a release has all that it needs for them';
  assert.equal(await run('/plain', [{ tap: 'More' }]), none);
  assert.equal(await run('/early'), none);
  assert.throws(() => normalizeStep({ assertNewVersion: [] }), /needs the steps that lead to another part/);
  assert.throws(() => normalizeStep({ assertNewVersion: [{ open: 'https://example.com' }] }), /assertNewVersion cannot take open/);
});

test('what people read in such a tab', () => {
  const old = { before: ['Teas'], usual: ['Teas', 'Sales'], parts: ['/a.js', '/b.js'] };
  assert.equal(judgeOldTab({ ...old, now: ['Teas', 'Loading...'] }), 'the server no longer has "/a.js" and 1 more, and the page goes on loading');
  assert.equal(judgeOldTab({ ...old, now: ['Teas', 'Bitte neu laden'] }), undefined);
  assert.equal(judgeOldTab({ ...old, now: ['Teas'], passes: (line) => line === 'Sales' }), undefined);
});
