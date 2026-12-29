import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { parseFlow } from '../src/flow.js';
import { keysOf, partOf, request } from '../src/request.js';
import { runFlow } from '../src/runner.js';

async function serve(t, answer) {
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    answer(req, res, body);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  return `http://127.0.0.1:${server.address().port}`;
}

test('a request says what is wrong with the answer', async (t) => {
  const url = await serve(t, (req, res) => {
    if (req.url === '/slow') return;
    if (req.url === '/gone') return void res.writeHead(410).end('Gone  for\ngood');
    res.end(JSON.stringify({ method: req.method, type: req.headers['content-type'], sign: req.headers.authorization }));
  });
  const ask = async (step, more) => JSON.parse((await request({ url, ...step }, more)).text);
  assert.deepEqual(await ask({}), { method: 'GET' });
  assert.deepEqual(await ask({ body: { a: 1 } }, { token: 'abc' }), { method: 'POST', type: 'application/json', sign: 'Bearer abc' });
  assert.equal((await ask({ method: 'PUT', body: 'x', headers: { 'Content-Type': 'text/csv' } })).type, 'text/csv');
  await assert.rejects(request({ url: `${url}/gone` }), /^Error: the server answered 410: Gone for good$/);
  assert.equal((await request({ url: `${url}/gone`, status: 410 })).status, 410);
  await assert.rejects(request({ url, status: 201 }), /answered 200 instead of 201/);
  assert.equal((await request({ url, contains: { method: 'GET' } })).status, 200);
  await assert.rejects(request({ url, contains: { method: 'PUT' } }), /does not hold \{"method":"PUT"\}: \{"method":"GET"/);
  await assert.rejects(request({ url, contains: 'paid' }), /does not hold "paid"/);
  await assert.rejects(request({ url: `${url}/slow`, timeout: 100 }), /no answer after 0\.1s/);
  await assert.rejects(request({ url: 'http://127.0.0.1:9' }), /nothing answers at 127\.0\.0\.1:9|did not get through/);
  await assert.rejects(request({ url: '/api/reset' }), /needs the whole address, such as http:\/\/localhost:3000\/api\/reset/);
  await assert.rejects(request({ url: 'package.json' }), /needs the address of a server/);
  const stop = new AbortController();
  const cancelled = request({ url: `${url}/slow` }, { signal: stop.signal });
  stop.abort();
  await assert.rejects(cancelled, /abort/);
});

test('a value is read from an answer', () => {
  const text = JSON.stringify({ items: [{ id: 7, tags: ['a'] }], next: null, done: false });
  assert.equal(partOf(text, 'items.0.id'), '7');
  assert.equal(partOf(text, 'done'), 'false');
  assert.equal(partOf(text, 'items.0.tags'), '["a"]');
  assert.throws(() => partOf(text, 'items.0.name'), /"items\.0" has no "name"\. It has id, tags/);
  assert.throws(() => partOf(text, 'toString'), /the answer has no "toString"/);
  assert.throws(() => partOf(text, 'next'), /"next" in the answer is empty/);
  assert.throws(() => partOf('<p>Hi</p>', 'id'), /no JSON/);
  assert.deepEqual(keysOf({ Authorization: 'a', 'X-Api-Key': 'b', 'X-Author': 'c', Accept: 'd' }), ['a', 'b']);
});

test('a flow prepares its data, and its report keeps the keys to itself', async (t) => {
  const orders = new Map();
  const url = await serve(t, (req, res, body) => {
    if (req.url === '/login') return void res.end('{"token":"t0ken-from-server"}');
    if (req.method === 'POST') {
      if (req.headers.authorization !== 'Bearer t0ken-from-server') return void res.writeHead(401).end();
      orders.set('A-17', JSON.parse(body));
      return void res.writeHead(201).end('{"order":{"id":"A-17"}}');
    }
    res.setHeader('content-type', 'text/html').end(`<!doctype html><title>Order</title><p>${orders.get(req.url.slice(1))?.tea ?? 'No'} teas</p>`);
  });
  const outDir = await mkdtemp(join(tmpdir(), 'request-'));
  const driver = await createDriver('browser', { device: 'Desktop Chrome' });
  t.after(async () => {
    await driver.stop();
    await rm(outDir, { recursive: true });
  });
  const report = await runFlow(driver, parseFlow({ steps: [
    { request: { url: `${url}/login`, method: 'post', headers: { 'X-Api-Key': 'my-0wn-key' }, read: 'token', as: 'token' } },
    { request: { url: `${url}/orders`, headers: { Authorization: 'Bearer ${token}' }, body: { tea: 2 }, status: 201, read: 'order.id', as: 'order' } },
    { open: `${url}/\${order}` }, { assertVisible: '2 teas' },
  ] }), { outDir });
  assert.equal(report.ok, true, report.steps.at(-1).error);
  assert.equal(report.steps[1].output, 'the server answered 201; remembered "A-17" as order');
  for (const file of ['report.json', 'report.md', 'index.html']) assert.doesNotMatch(await readFile(join(outDir, file), 'utf8'), /t0ken-from-server|my-0wn-key/, file);
});

test('a request is checked before anything starts', () => {
  const bad = [{}, { url: 'x', method: 'P T' }, { url: 'x', method: 'GET', body: 'a' }, { url: 'x', headers: ['a'] }, { url: 'x', status: 20 }, { url: 'x', read: 'id' }, { url: 'x', read: 'a..b', as: 'id' }, { url: 'x', as: '1' }, { url: 'x', contains: '' }];
  for (const step of bad) assert.throws(() => parseFlow({ steps: [{ request: step }] }), /request|method|headers|status|read|as must|contains/, JSON.stringify(step));
});
