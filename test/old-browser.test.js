import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { oldStyles } from '../src/drivers/old-styles.js';
import { missingIn, namedIn, newStyles, oldBrowser, unreadableIn } from '../src/old-browsers.js';
import { runStep } from '../src/runner.js';

/** A page whose script draws it, with a button that says how many teas there are. */
const page = ({ start = '', tap = '', head = '' }) => `<!doctype html><html lang="en"><title>Tea</title><meta name="viewport" content="width=device-width">${head}<div id="app"></div><script>
const teas = ['Oolong', 'Assam']; let count = () => '2 teas'; ${start}
app.innerHTML = '<h1>Teas</h1><p id="out">Ready</p><button id="go">Count</button>'; go.onclick = () => { ${tap} out.textContent = count(); };</script></html>`;
const PAGES = {
  '/plain': page({}),
  '/asks': page({ start: "if ('requestIdleCallback' in window) requestIdleCallback(() => {}); else setTimeout(() => {}); const first = Object.groupBy ? Object.groupBy(teas, (tea) => tea[0]) : {};" }),
  '/brings': page({ start: 'if (!Array.prototype.toSorted) Array.prototype.toSorted = function () { return [...this].sort(); }; Promise.withResolvers ??= () => ({}); teas.toSorted(); Promise.withResolvers();' }),
  '/starts': page({ start: 'const first = Object.groupBy(teas, (tea) => tea[0]);' }),
  '/taps': page({ tap: 'requestIdleCallback(() => {});' }),
  '/quiet': page({ tap: 'setTimeout(() => new Set(teas).union(new Set()));' }),
  '/reads': page({ tap: "setTimeout(() => navigator.connection.effectiveType); setTimeout(() => usual.broken);" }),
  '/bundle': page({ start: 'count = () => window.say();', head: '<script src="/say.js"></script>' }),
  '/module': page({ head: '<script type="module" src="/more.js"></script>' }),
  '/visible': page({ start: "count = () => (go.checkVisibility ? 'new' : 'old') + ' browser';" }),
};
const look = (css, { html = '<h1>Teas</h1><button>Buy</button>', head = '' } = {}) => `<!doctype html><html lang="en"><title>Tea</title><meta name="viewport" content="width=device-width">${head}<style>${css}</style>${html}</html>`;
Object.assign(PAGES, {
  '/file': look('', { head: '<link rel="stylesheet" href="/shop.css">' }),
  '/fallback': look('button { color: #fff; background: #00f; background: oklch(0.45 0.3 264) } @supports not (color: oklch(0 0 0)) { h1 { color: #000 } }'),
  '/asked': look('button { color: #fff; background: #00f } @supports (color: color-mix(in lab, red, red)) { button { background: color-mix(in lab, #00f, #000) } }'),
  '/nested': look('.menu { position: static; &:not(.open) { display: none } }', { html: '<h1>Teas</h1><div class="menu">Hidden menu</div>' }),
  '/written': look('', { html: '<h1>Teas</h1><button>Buy</button><script>const sheet = document.head.appendChild(document.createElement("style")); sheet.append("button { color: #fff }"); sheet.sheet.insertRule("button { background: oklch(0.45 0.3 264) }", 1); if (CSS.supports("color", "oklch(0 0 0)")) document.body.insertAdjacentHTML("beforeend", "<p>New colors</p>");</script>' }),
  '/wide': look('.row { width: 2000px } @media (width > 1px) { .row { width: auto } }', { html: '<h1>Teas</h1><div class="row">Oolong</div>' }),
});
const FILES = {
  '/shop.css': ':root { --brand: oklch(0.45 0.3 264) } button { color: #fff; background: var(--brand) } h1 { color: #000 }',
  '/say.js': "window.say = () => 'x2 teas'.replace(/(?<=x)2/, '2');",
  '/more.js': "import { name } from '/name.js'; class Shop { static name2; static { Shop.name2 = name; } } document.body.append(Shop.name2);",
  '/name.js': "export const name = 'Open today'; export const help = 'static { and (?<=a)';",
};
let server, home, driver;
before(async () => {
  server = createServer((req, res) => {
    if (FILES[req.url]) return res.setHeader('content-type', req.url.endsWith('.css') ? 'text/css' : 'text/javascript').end(FILES[req.url]);
    return res.setHeader('content-type', 'text/html; charset=utf-8').end(PAGES[req.url] ?? '');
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
const STEPS = [{ tap: 'Count' }];
const check = async (path, step = { browser: 'iOS 16', steps: STEPS }) => {
  await driver.open(`${home}${path}`);
  return runStep(driver, normalizeStep({ assertOldBrowser: step })).then(({ text }) => text, (err) => err.message);
};
const ADVICE = '\nAsk first whether it is there, bring a stand-in such as core-js, write an older style before a new one, or let the build write for older browsers';

test('a page that asks first, brings a stand-in or needs nothing new passes', async () => {
  assert.equal(await check('/plain', { steps: STEPS }), 'all comes in iOS 16 and Chrome 109 too');
  for (const path of ['/asks', '/brings']) assert.equal(await check(path, { browser: ['iOS 14', 'Firefox 78'], steps: STEPS }), 'all comes in iOS 14 and Firefox 78 too', path);
  assert.equal(await driver.page.evaluate(() => typeof Object.groupBy), 'function');
});

test('a page that stays empty is found, with the function that is missing', async () => {
  const text = await check('/starts');
  assert.ok(text.startsWith('the page does not work in iOS 16:\n') && text.includes('\nthe page is empty\n') && text.endsWith(`Object.groupBy is not a function. Object.groupBy: it came with iOS 17.4${ADVICE}`), text);
  assert.match(await check('/starts', { browser: 'iOS 17.3' }), /in iOS 17\.3:/);
  assert.equal(await check('/starts', { browser: 'iOS 17' }), 'all comes in iOS 17 too');
});

test('a button that stops is found, also where the page shows nothing of it', async () => {
  const text = await check('/taps', { steps: STEPS });
  assert.ok(text.includes('in iOS 16:\n"2 teas" does not come\n') && text.includes('requestIdleCallback is not defined. requestIdleCallback: no iOS has it') && !text.includes('Chrome'), text);
  const quiet = await check('/quiet');
  assert.ok(!quiet.includes('does not come') && quiet.includes('.union is not a function. Set.union: it came with iOS 17'), quiet);
  const reads = await check('/reads');
  assert.ok(reads.includes("(reading 'effectiveType')") && !reads.includes('usual is not defined'), reads);
  assert.equal(await check('/taps', { browser: 'iOS 16', steps: STEPS, except: ['2 teas', 'requestIdleCallback'] }), 'all comes in iOS 16 too');
});

test('a file that an older browser cannot read does not run', async () => {
  const text = await check('/bundle', { browser: 'Safari 16.3', steps: STEPS });
  assert.ok(text.includes('"x2 teas" does not come\nnothing of say.js runs, because of a regular expression that looks behind, (?<=...) or (?<!...): it came with Safari 16.4'), text);
  assert.equal(await check('/bundle'), 'all comes in iOS 16 too');
  const module = await check('/module', { browser: 'Chrome 93' });
  assert.ok(module.includes('"Open today" does not come\nnothing of more.js runs, because of a static block in a class') && !module.includes('name.js'), module);
});

test('the page does not see what the simulator itself uses', async () => {
  assert.match(await check('/visible'), /"new browser" does not come/);
});

test('names, versions and ways to write are told apart', async () => {
  assert.deepEqual(['iOS 16', 'chrome 109.0', 'Safari 15.6', 'iOS 9', 'Opera 80', '16'].map((name) => oldBrowser(name)?.label), ['iOS 16', 'Chrome 109.0', 'Safari 15.6', undefined, undefined, undefined]);
  const has = async (browser, name) => !(await missingIn(oldBrowser(browser))).some((one) => one.name === name);
  assert.deepEqual(await Promise.all([has('iOS 16', 'Array.toSorted'), has('Chrome 109', 'Array.toSorted'), has('iOS 16', 'Set.union'), has('iOS 14', 'Navigator.cookieEnabled')]), [true, false, false, true]);
  const old = oldBrowser('iOS 16.3');
  assert.equal(await unreadableIn(old, "const a = '(?<=x)', b = 'static {', c = 'a/v', d = 4, v = 2, e = d/v;"), undefined);
  assert.match((await unreadableIn(old, 'const a = /[a-z]/v;')).name, /flag v/);
  const missing = await missingIn(old);
  assert.deepEqual(namedIn("Cannot read properties of undefined (reading 'name')", missing), []);
  assert.throws(() => normalizeStep({ assertOldBrowser: 'Opera 12' }), /does not know "Opera 12"/);
  assert.throws(() => normalizeStep({ assertOldBrowser: { steps: ['assertFast'] } }), /cannot take assertFast/);
});

test('what an older browser cannot show in color is found', async () => {
  const text = await check('/file', { browser: 'Chrome 109' });
  assert.equal(text, `the page does not work in Chrome 109:\n"Buy" can hardly be read: #ffffff on #ffffff is 1:1\nstyles that it does not know: oklch() (it came with Chrome 111)${ADVICE}`);
  for (const path of ['/file', '/fallback', '/asked']) assert.equal(await check(path, { browser: 'iOS 16' }), 'all comes in iOS 16 too', path);
  for (const path of ['/fallback', '/asked']) assert.equal(await check(path, { browser: 'Chrome 109' }), 'all comes in Chrome 109 too', path);
});

test('styles that a script writes, rules in rules and questions to the screen count too', async () => {
  const written = await check('/written', { browser: 'Chrome 109' });
  assert.ok(written.includes('"New colors" does not come') && written.includes('"Buy" can hardly be read'), written);
  const nested = await check('/nested', { browser: 'Chrome 109' });
  assert.ok(nested.includes('"Hidden menu" shows there, and not otherwise\nstyles that it does not know: rules inside of rules (it came with Chrome 112)'), nested);
  const wide = await check('/wide', { browser: 'iOS 16.3' });
  assert.ok(wide.includes('so the page scrolls sideways\nstyles that it does not know: @media with < and > (it came with iOS 16.4)'), wide);
});

test('styles lose just what an older browser does not know', () => {
  const read = (css, browser = 'Chrome 109') => oldStyles(css, newStyles(oldBrowser(browser)).news);
  const same = 'a { background: url(data:x;{y}); content: "} oklch(" } /* } */ @font-face { font-family: x; src: url("a") } @media print { b { top: 0; } } .\\31 \\:x { left: 0 }';
  assert.deepEqual(read(same), { css: same, gone: [] });
  assert.deepEqual(read('a{color:#fff;color:oklch(1 0 0)}b:has(i){top:0}'), { css: 'a{color:#fff;}b:has(i){top:0}', gone: ['oklch()'] });
  assert.deepEqual(read('@layer a, b; @layer a { b { top: 0 } } c { height: 100dvh; top: 0 }', 'iOS 15.3').css.replace(/\s+/g, ' ').trim(), 'c {; top: 0 }');
  assert.equal(read('@supports (color: oklch(0 0 0)) and (top: 0) { a { top: 0 } }').css, '@supports (open-simulator: none) and (top: 0) { a { top: 0 } }');
  assert.equal(read('a:is(:has(b), c), d { top: 0 }', 'iOS 15').gone.length, 0);
  assert.deepEqual(read('a:has(b), d { top: 0 }', 'iOS 15.3'), { css: '', gone: [':has()'] });
});
