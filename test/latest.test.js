import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const page = (script) => `<!doctype html><title>Shop</title><h1>Shop</h1><label>Search <input id="q"></label><button onclick="find('tea')">Tea</button><button onclick="find('coffee')">Coffee</button><p id="clock"></p><p id="list"></p><script>
  const get = (word, more) => fetch('/api/find?q=' + word, more).then((answer) => answer.text());
  ${script}
</script>`;
const FILES = {
  '/race': page(`setInterval(() => { clock.textContent = Math.round(performance.now() / 100) + ' seconds'; }, 100); const find = async (word) => { list.textContent = await get(word); };
    let timer; q.oninput = () => { clearTimeout(timer); timer = setTimeout(() => find(q.value), 200); };`),
  // Its own data comes slowly, and belongs to no step.
  '/opens': page(`const own = document.body.appendChild(document.createElement('p')); fetch('/api/own').then((answer) => answer.text()).then((text) => { own.textContent = text; });
    let newest; const find = async (word) => { newest = word; const found = await get(word); if (newest === word) list.textContent = found; };`),
  '/drops': page('let newest; const find = async (word) => { newest = word; const found = await get(word); if (newest === word) list.textContent = found; };'),
  '/cancels': page('let control; const find = async (word) => { control?.abort(); control = new AbortController(); list.textContent = await get(word, { signal: control.signal }).catch(() => list.textContent); };'),
  '/queue': page('let last = Promise.resolve(); const find = (word) => { last = last.then(async () => { list.textContent = await get(word); }); };'),
  '/nothing': page('const find = () => {};'),
  '/leaves': page(`const find = (word) => { get(word); if (word === 'coffee') location.href = '/thanks'; };`),
  '/thanks': '<!doctype html><title>Shop</title><p>Thanks',
};
const TAPS = [{ tap: 'Tea' }, { tap: 'Coffee' }];

test('the answer to the first step comes last', async () => {
  const server = createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    const file = pathname === '/api/find' ? `Results for ${searchParams.get('q')}` : FILES[pathname];
    if (pathname === '/api/own') return void setTimeout(() => res.end('Our teas'), 1_500);
    res.writeHead(file ? 200 : 404, { 'content-type': 'text/html' }).end(file);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  const on = async (path, value = TAPS) => {
    await run({ open: base + path });
    return run({ assertLatestWins: value });
  };
  const old = `an old answer replaces the new one. The answer to GET ${base}/api/find, from the first step, came last, and it now shows "Results for tea", and no longer shows "Results for coffee". Cancel the older request with an AbortController, or drop an answer when a newer request has begun`;
  try {
    await assert.rejects(on('/race'), { message: old });
    await assert.rejects(on('/race', [{ type: { text: 'tea', into: 'Search', reveal: true } }, { type: { text: 'coffee', into: 'Search', reveal: true } }]), { message: old });
    assert.match((await on('/race', { steps: TAPS, except: 'Results for' })).text, /changed nothing$/);
    assert.deepEqual(await on('/drops'), { text: `the late answer to GET ${base}/api/find changed nothing` });
    await run({ assertVisible: 'Results for coffee' });
    assert.match((await on('/opens')).text, /find changed nothing$/);
    assert.deepEqual(await on('/cancels'), { text: `the page gave up GET ${base}/api/find when it no longer needed it` });
    assert.deepEqual(await on('/queue'), { text: 'the page asks for the next only once it has the answer before' });
    await run({ assertVisible: 'Results for coffee' });
    await assert.rejects(on('/nothing'), /the first step asked the server for nothing/);
    await assert.rejects(on('/leaves'), /these steps lead to another page/);
    await assert.rejects(on('/race', [{ tap: 'Tea' }, { tap: { text: 'Cocoa', timeout: 300 } }]), /the later steps, tap .*Cocoa/);
    // Nothing waits any longer after a step that failed.
    await run({ tap: 'Coffee' });
    await run({ assertVisible: 'Results for coffee' });
  } finally {
    await driver.stop();
    server.closeAllConnections();
    server.close();
  }
});

test('the step takes two steps or more', () => {
  assert.equal(normalizeStep({ assertLatestWins: TAPS }).steps.length, 2);
  assert.throws(() => normalizeStep({ assertLatestWins: [{ tap: 'Tea' }] }), /needs two steps/);
  assert.throws(() => normalizeStep({ assertLatestWins: [{ tap: 'Tea' }, { open: 'https://example.com' }] }), /cannot take open/);
  assert.throws(() => normalizeStep({ assertLatestWins: [{ tap: 'Tea' }, { type: { secret: 'PASSWORD' } }] }), /cannot type a secret/);
});
