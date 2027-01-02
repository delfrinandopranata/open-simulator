import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { parseFlow } from '../src/flow.js';
import { bestOf, judgeOnce } from '../src/only-once.js';
import { runFlow } from '../src/runner.js';

test('what the answers tell', () => {
  const made = (id) => ({ status: 201, text: JSON.stringify({ id }) });
  const [no, ok] = [{ status: 409, text: '{"error":"Sold out"}' }, { status: 200, text: '{"ok":true}' }];
  const is = (verdict, taken, ...given) => assert.deepEqual([judgeOnce(...given).verdict, judgeOnce(...given).taken], [verdict, taken]);
  is('once', 1, [no, made(1), no], no);
  is('twice', 2, [made(1), made(2), no], no);
  is('twice', 3, [ok, ok, ok], no);
  is('once', 1, [made(1), made(1)], made(1));
  is('always', 3, [made(1), made(2)], made(3));
  is('same', 2, [ok, ok], ok);
  is('refused', 0, [no, no], no);
  is('lost', 0, [{ error: 'socket hang up' }], { error: 'socket hang up' });
  // A server without scripts answers each with 200 or leads on.
  const [done, late] = [{ status: 200, text: '<p>Seat 7 is yours</p>' }, { status: 200, text: '<p>No seat is left</p>' }];
  is('once', 1, [late, done, late], late);
  is('twice', 2, [done, done, late], late);
  is('once', 1, [{ status: 303, location: '/tickets/7', text: '' }, { status: 303, location: '/sold-out', text: '' }], { status: 303, location: '/sold-out', text: '' });
  assert.equal(bestOf([late, done, late], late), done, 'the page sees the one that was done');
  assert.equal(bestOf([no, ok], no), ok);
  assert.equal(judgeOnce([made(1), { status: 500, text: '' }, no], no).broke, 1);
});

test('a server does once what it allows once', async (t) => {
  const left = new Map();
  const keys = new Set();
  const server = createServer(async (req, res) => {
    const json = (status, data) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
    const html = (text) => res.setHeader('content-type', 'text/html').end(`<!doctype html><title>Seats</title><h1>Seats</h1>${text}`);
    if (req.method === 'HEAD') return void res.writeHead(404).end();
    if (req.method === 'GET') {
      if (/^\/(ticket|sold)$/.test(req.url)) return void html(req.url === '/ticket' ? `<p>It is yours, ${req.headers.cookie ? 'Ada' : 'nobody'}</p>` : '<p>Sold out</p>');
      if (req.url === '/form') return void html('<form method="post" action="/do/form"><button>Book</button></form>');
      return void html(`<button id="go">Book</button><p id="out"></p><script>document.getElementById('go').onclick = async () => {
        ${req.url === '/nothing' ? '' : "const answer = await fetch('/do' + location.pathname, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': 'a' }, body: '{\"seat\":7}' }); document.getElementById('out').textContent = answer.ok ? 'It is yours' : 'Sold out';"} };</script>`);
    }
    for await (const part of req) assert.ok(part.length || true);
    const what = req.url.slice(4);
    keys.add(req.headers['idempotency-key']);
    const isLeft = () => (left.get(what) ?? 1) > 0;
    const take = () => left.set(what, (left.get(what) ?? 1) - 1);
    if (what === 'safe' || what === 'form') {
      const isMine = isLeft();
      if (isMine) take();
      await sleep(20);
      if (what === 'form') return void res.writeHead(303, { location: isMine ? '/ticket' : '/sold', ...(isMine && { 'set-cookie': ['who=ada; path=/', 'mood=good; path=/'] }) }).end();
      return void (isMine ? json(201, { id: 1 }) : json(409, { error: 'Sold out' }));
    }
    if (what === 'race') {
      const isMine = isLeft();
      await sleep(60);
      if (isMine) take();
      return void (isMine ? json(201, { ok: true }) : json(409, { error: 'Sold out' }));
    }
    take();
    return void (what === 'again' ? json(201, { id: 1 - left.get(what) }) : json(200, { ok: true }));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const outDir = await mkdtemp(join(tmpdir(), 'once-'));
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  t.after(async () => {
    await driver.stop();
    await rm(outDir, { recursive: true });
    server.close();
    server.closeAllConnections();
  });
  const check = async (path, ...more) => {
    const { steps } = await runFlow(driver, parseFlow({ steps: [{ open: `http://127.0.0.1:${server.address().port}${path}` }, { assertOnlyOnce: 'Book' }, ...more] }), { outDir });
    return steps.at(-1);
  };
  const fails = async (wanted, ...args) => assert.match((await check(...args)).error ?? 'passed', wanted, args[0]);

  assert.match((await check('/safe')).output, /^8 requests for POST \S+\/do\/safe came at the same moment, and the server did it once$/);
  assert.equal(keys.size, 9, 'each has a key of its own');
  // The page sees the answer to the one that was taken, also where it leads on.
  left.clear();
  assert.equal((await check('/safe', { assertVisible: 'It is yours' })).error, undefined);
  assert.equal((await check('/form', { assertVisible: 'It is yours, Ada' })).error, undefined);
  await fails(/^when 8 requests .*the server did [2-8] of them, although it refuses one that comes later \(409\)\. Two people/, '/race');
  await fails(/the server did each of them, and one more that came later/, '/again');
  await fails(/each got the same answer \(200\)/, '/same');
  await fails(/the server refuses POST \S+, with 409/, '/race');
  await fails(/the page sends nothing that changes something/, '/nothing');
});
