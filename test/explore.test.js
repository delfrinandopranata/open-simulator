import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createDriver, parseFlow, runFlow } from '../src/index.js';
import { changesServer } from '../src/drivers/browser.js';
import { readReport } from '../src/evidence.js';
import { pageOf, shapeOf, shortAddress } from '../src/explore.js';

const nav = '<nav><a href="/">Home</a> <a href="/shop">Shop</a> <a href="/about">About</a> <a href="/logout">Log out</a> <a href="https://elsewhere.example/">Elsewhere</a></nav>';
const html = (body) => `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Tea</title><body>${body}`;
const row = (i) => `<p><a href="/product/${i}">Tea ${i}</a> <button onclick="fetch('/api/cart', { method: 'POST', body: '{}' }).then((r) => { if (!r.ok) throw Error('no cart'); })">Add</button></p>`;
const pages = {
  '/': html(`${nav}<button onclick="menu.hidden = false">Menu</button><div id="menu" hidden><button onclick="null.x">Offers</button><button onclick="ask.showModal()">Details</button></div>
    <dialog id="ask"><button onclick="location = '/hidden?token=s3cret'">Go on</button></dialog><button onclick="void 0">Dead</button><button disabled>Off</button>
    <p style="height:3000px"></p><button onclick="window.scrollTo(0, 0)">To the top</button><button onclick="void 0">Dead below</button>`),
  '/shop': html(`${nav}${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(row).join('')}<a href="/missing">Gone</a> <a href="/items/delete/3">Remove</a> <a href="/list.csv">Export</a>`),
  '/about': html(`${nav}<table id="wide" style="width:3000px"><tr><td>Plan</table><button id="cart"><svg width="20" height="20"></svg></button>`),
  '/form': html('<label>Email <input></label>'),
  '/checkout': html(`<form action="/found"><label>Name <input name="q" required></label><label>Plan <select required><option value="">Choose</option><option value="b">Big</option></select></label><label><input type="checkbox" required> I agree</label><button>Search</button></form>`),
  '/found': html('<h1>Results</h1><button onclick="null.z">More</button>'),
  '/join': html(`<div><input placeholder="Your email" oninput="go.disabled = !/@/.test(this.value)"><button id="go" disabled onclick="null.w">Continue</button></div>
    <form onsubmit="fetch('/api/join', { method: 'POST', body: 1 }); return false"><label>City <input required></label><button>Send</button></form>`),
  '/hidden': html('<p>Found</p>'),
  '/fine': html('<h1>Fine</h1><a href="/fine/two">Two</a><button onclick="more.hidden = !more.hidden">More</button><p id="more" hidden>Here it is</p>'),
  '/fine/two': html('<p>Two</p><a href="/fine#top">Back</a>'),
  '/cookies': html(`<button onclick="document.body.append('Hello ')">Say hello</button><button onclick="null.y">Say more</button>
    <div id="veil" style="position:fixed;inset:0;background:#fff8"><button onclick="localStorage.ok = 1; veil.remove()">Accept</button></div><script>if (localStorage.ok) veil.remove()</script>`),
  '/greet': html('<h1>Hello undefined</h1><a href="/greet/two">Two</a>'),
  '/greet/two': html('<h1>Hello undefined</h1><p>Total: NaN</p>'),
  '/empty': html('<a href="/nothing">Next</a>'),
  '/nothing': html(''),
};

let http;
let base;
let driver;
const asked = [];
before(async () => {
  http = createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    asked.push(`${req.method} ${pathname}`);
    const body = req.method === 'POST' ? '{}' : (pages[pathname] ?? (/^\/product\//.test(pathname) ? html('<p>A tea</p>') : undefined));
    res.writeHead(body === undefined ? 404 : 200, { 'content-type': 'text/html' }).end(body ?? html('<p>Not here</p>'));
  });
  await new Promise((resolve) => http.listen(0, resolve));
  base = `http://localhost:${http.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(async () => {
  await driver?.stop();
  http.close();
  http.closeAllConnections();
});

test('a cloud report has to hold the pictures of the pages', () => {
  const png = Buffer.from('\x89PNG\r\n\x1a\n1', 'latin1');
  const files = (pictures) => ({ 'a.png': png, 'report.json': Buffer.from(JSON.stringify({ ok: true, target: 'browser', device: 'x', steps: [{ action: 'explore', ok: true, pictures }] })) });
  const read = (pictures) => readReport(files(pictures), { target: 'browser', steps: 1, run: {} });
  assert.equal(read([{ name: '/', screenshot: 'a.png' }]).ok, true);
  assert.throws(() => read([{ name: '/', screenshot: '../b.png' }]), /is missing/);
  assert.throws(() => read([{ name: '/' }]), /incomplete/);
});

const explore = async (path, options = {}) => {
  asked.length = 0;
  const outDir = mkdtempSync(join(tmpdir(), 'os-explore-'));
  const report = await runFlow(driver, parseFlow([{ open: base + path }, { explore: { time: '60s', ...options } }]), { outDir });
  return { outDir, step: report.steps[1], report };
};

test('pages that differ in a number only are of one kind', () => {
  assert.equal(shapeOf('https://a.example/product/7?b=1&a=2'), shapeOf('https://a.example/product/12?a=9&b=3'));
  assert.notEqual(shapeOf('https://a.example/product/7'), shapeOf('https://a.example/order/7'));
  assert.equal(pageOf('https://a.example/x?utm_source=mail#part'), 'https://a.example/x');
  assert.equal(pageOf('https://a.example/#/cart'), 'https://a.example/#/cart');
  assert.equal(shortAddress('https://a.example/x?token=abc#t', 'https://a.example/'), '/x?token=...#t');
});

test('only requests that read are let through', () => {
  const request = (method, body) => ({ method: () => method, postData: () => body ?? null });
  assert.equal(changesServer(request('GET')), false);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal(changesServer(request(method, '{"a":1}')), true);
  assert.equal(changesServer(request('POST', '{"query":"query Cart { cart { id } }"}')), false);
  assert.equal(changesServer(request('POST', '{"query":"{ cart { id } }"}')), false);
  assert.equal(changesServer(request('POST', '{"query":"mutation { pay }"}')), true);
  assert.equal(changesServer(request('POST', '{"query":"query A { a } mutation B { b }"}')), true);
  assert.equal(changesServer(request('POST', '[{"query":"{ a }"},{"query":"mutation { b }"}]')), true);
  assert.equal(changesServer(request('POST', '[]')), true);
  assert.equal(changesServer(request('POST', JSON.stringify({ query: '# The cart\n  # of today\nquery { cart }' }))), false);
  const started = Date.now();
  assert.equal(changesServer(request('POST', JSON.stringify({ query: '#'.padEnd(5_000, ' #') }))), true);
  assert.ok(Date.now() - started < 1_000, 'a long line of signs takes no time');
  assert.equal(changesServer(request('POST')), true);
});

test('explore finds words that only a program should see', async () => {
  const { step } = await explore('/greet');
  assert.match(step.error, /^found 2 problems:\n1\. "Hello undefined" shows: a value is missing\n {3}at \/greet, and 1 more place\n2\. "Total: NaN" shows: a value is missing\n/);
});

test('explore finds what is broken, and says how to get there', async () => {
  const { outDir, step, report } = await explore('/');
  assert.equal(step.ok, false);
  const text = step.error;
  assert.match(text, /^found 4 problems:\n/);
  assert.match(text, /the page scrolls sideways, because table#wide "Plan" is 3000 wide\n {3}at \/about/);
  assert.match(text, /no name for screen readers: button <button id="cart"> at \d+,\d+\n {3}at \/about/);
  assert.match(text, /a link leads to \/missing, and the server answered 404 Not Found\n {3}at \/shop/);
  assert.match(text, /error in the page: .*null.*\n {3}at \/ > tap "Menu" > tap "Offers"/);
  assert.match(text, /\nExplored 7 pages with \d+ taps in \d+s: .*\/hidden\?token=\.\.\./);
  assert.match(text, /Nothing seemed to happen: \/ > tap "Dead", \/ > tap "Dead below"/);
  assert.doesNotMatch(text, /To the top/);
  assert.match(text, /Left out: 7 pages like others/);
  assert.match(text, /Left alone: what signs out/);
  assert.match(text, /Held back, .*POST http:\/\/localhost:\d+\/api\/cart/);
  assert.doesNotMatch(text, /s3cret|no cart/);
  assert.deepEqual(asked.filter((line) => !line.startsWith('GET ') || /logout|delete|list\.csv/.test(line)), [], 'nothing on the server changed');
  assert.equal(step.pictures.length, 7);
  for (const { screenshot } of step.pictures) assert.ok(existsSync(join(outDir, screenshot)));
  assert.match(readFileSync(join(outDir, 'index.html'), 'utf8'), /<ul class="pages"><li><a href="02-1-/);
  assert.match(report.finalElements, /button "Menu"/, 'the next step finds the page where the exploring began');
});

test('each problem comes with a flow that repeats it', async () => {
  const { outDir, step, report } = await explore('/');
  const repeat = async (file) => (await runFlow(driver, parseFlow(readFileSync(join(outDir, file), 'utf8')), { outDir: mkdtempSync(join(tmpdir(), 'os-explore-')) })).steps.at(-1);
  const problems = step.error.split('\n').filter((line) => /^\d+\. /.test(line));
  assert.deepEqual(step.flows.map(({ file }) => file), ['problem-1.yaml', 'problem-2.yaml', 'problem-3.yaml', 'problem-4.yaml']);
  assert.match(step.error, /\nTo repeat a problem, run its flow: problem-1\.yaml, problem-2\.yaml, /);
  for (const [i, { file, flow }] of step.flows.entries()) {
    assert.ok(flow.startsWith(`# ${problems[i]}\n# at /`), flow);
    const last = await repeat(file);
    assert.equal(last.ok, false, flow);
    const kind = { 'scrolls sideways': /3000 wide/, 'no name': /no name/, 'a link': /404/, 'error in the page': /null/ };
    assert.match(last.error, Object.entries(kind).find(([words]) => problems[i].includes(words))[1]);
  }
  // Once it is repaired, the flow passes.
  const menu = step.flows.find(({ flow }) => flow.includes('tap: Offers') || flow.includes('text: Offers'));
  const broken = pages['/'];
  pages['/'] = broken.replace('null.x', 'void 0');
  assert.equal((await repeat(menu.file)).ok, true);
  pages['/'] = broken;
  assert.match(readFileSync(join(outDir, 'index.html'), 'utf8'), /<a href="problem-1\.yaml">/);
  assert.equal(readReport({ 'report.json': Buffer.from(JSON.stringify(report)), ...Object.fromEntries([report.finalScreenshot, ...step.pictures.map((p) => p.screenshot)].map((name) => [name, 1])) }, { target: 'browser', steps: 2, run: {} }).ok, false);
  const evil = { ...report, steps: [{ ...step, flows: [{ file: '../x.yaml', flow: '' }] }] };
  assert.throws(() => readReport({ 'report.json': Buffer.from(JSON.stringify(evil)) }, { target: 'browser', steps: 2, run: {} }), /one of its flows is incomplete/);
});

test('forms are filled in, so that what lies behind them is seen as well', async () => {
  const { outDir, step } = await explore('/checkout');
  assert.match(step.error, /1\. error in the page: .*null.*\n {3}at \/found\?q=\.\.\. > tap "More"/);
  assert.match(step.error, /, filled in 1 form in/);
  const { steps } = parseFlow(step.flows[0].flow);
  assert.deepEqual(steps.map(({ action }) => action), ['open', 'type', 'select', 'tap', 'tap', 'tap', 'assertNoErrors']);
  const again = await runFlow(driver, parseFlow(readFileSync(join(outDir, 'problem-1.yaml'), 'utf8')), { outDir: mkdtempSync(join(tmpdir(), 'os-explore-')) });
  assert.match(again.steps.at(-1).error, /null/);
});

test('a button that waits for an answer is tapped after it, and what a form sends is held back', async () => {
  const { step } = await explore('/join');
  assert.match(step.error, /^found 1 problem:\n1\. error in the page: .*\n {3}at \/join > fill in "Your email" > tap "Continue"/);
  assert.match(step.error, /Held back, so that nothing changes on the server: POST \S+\/api\/join/);
  assert.ok(!asked.some((line) => /join/.test(line) && /POST/.test(line)));
});

test('explore fails for new problems only, once the known ones are saved', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'os-explore-'));
  const known = join(dir, '{device}.txt');
  const file = join(dir, 'browser.txt');
  const first = await explore('/', { known });
  assert.equal(first.step.ok, false);
  assert.match(first.step.error, /There is no .*browser\.txt yet\. Save problems\.txt from the report under that name/);
  const problems = readFileSync(join(first.outDir, 'problems.txt'), 'utf8');
  assert.equal(problems.trim().split('\n').length, 4);
  writeFileSync(file, `# Known since May\n${problems}`);
  const second = await explore('/', { known });
  assert.equal(second.step.ok, true, second.step.error);
  assert.match(second.step.output, /Known from .*browser\.txt: 4 problems/);
  assert.ok(!existsSync(join(second.outDir, 'problems.txt')));
  // One is repaired, and another one is new.
  const home = pages['/'];
  pages['/'] = home.replace('null.x', 'null.somethingNew');
  const third = await explore('/', { known });
  pages['/'] = home;
  assert.match(third.step.error, /^found 1 problem:\n1\. error in the page: .*somethingNew/);
  assert.match(third.step.error, /Not there any more, so take out of .*: error in the page: .*'x'/);
  assert.equal(third.step.flows.length, 1);
  assert.equal(readFileSync(join(third.outDir, 'problems.txt'), 'utf8').trim().split('\n').length, 4, 'the known ones that are left, and the new one');
});

test('an empty page is known by its address', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'os-explore-')), 'known.txt');
  const { step } = await explore('/empty', { known: file });
  assert.deepEqual(step.problems, ['nothing shows on the page: /nothing']);
  writeFileSync(file, 'nothing shows on the page: /other\n');
  assert.equal((await explore('/empty', { known: file })).step.ok, false);
});

test('a flow that repeats a problem holds nothing that was typed, sent or secret', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'os-explore-'));
  const steps = [{ open: `${base}/form` }, { type: { text: 'ada@example.com', into: 'Email' } }, { open: `${base}/shop` }, { explore: { screens: 2, time: '60s' } }];
  const report = await runFlow(driver, parseFlow(steps), { outDir });
  const [{ flow }] = report.steps[3].flows;
  assert.doesNotMatch(flow, /ada@|•••/);
  assert.match(flow, /# Put the steps that come before the exploring at the start/);
  assert.ok(existsSync(join(outDir, 'problem-1.yaml')));
  await runFlow(driver, parseFlow([{ open: `${base}/fine` }]), { outDir });
  assert.ok(!existsSync(join(outDir, 'problem-1.yaml')), 'the next run removes it');
});

test('explore lets everything through again afterwards, and with send it sends', async () => {
  const again = await runFlow(driver, parseFlow([{ open: `${base}/shop` }, { tap: { text: 'Add', nth: 1 } }, { assertSent: '/api/cart' }]), { outDir: mkdtempSync(join(tmpdir(), 'os-explore-')) });
  assert.equal(again.ok, true, JSON.stringify(again.steps));
  assert.ok(asked.includes('POST /api/cart'));
  const { step } = await explore('/shop', { send: true, screens: 1 });
  assert.ok(asked.includes('POST /api/cart'));
  assert.ok(!asked.includes('GET /logout'), 'it never signs out');
  assert.match(step.output, /Not reached: \d+ more pages\. Raise screens to go on/);
});

test('explore passes on an app without problems, or when they are passed over', async () => {
  const { step } = await explore('/fine');
  assert.equal(step.ok, true, step.error);
  assert.match(step.output, /^Explored 2 pages with 1 tap in \d+s: \/fine, \/fine\/two$/);
  const { step: other } = await explore('/about', { screens: 1, except: ['table#wide', 'id="cart"', 'Offers', '/missing'] });
  assert.equal(other.ok, true, other.error);
});

test('explore closes what lies over the page, and goes on behind it', async () => {
  const { step } = await explore('/cookies');
  assert.match(step.error, /^found 1 problem:\n1\. error in the page: .*null.*\n {3}at \/cookies > tap "Accept" > tap "Say more"/);
  assert.match(step.error, /with 3 taps/);
  assert.doesNotMatch(step.error, /Not tapped/);
});

test('explore reports an empty page', async () => {
  const { step } = await explore('/empty');
  assert.match(step.error, /^found 1 problem:\n1\. nothing shows on the page\n {3}at \/nothing/);
});
