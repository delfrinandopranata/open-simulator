import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

test('answers from files, and answers that end by themselves', async (t) => {
  const server = createServer((req, res) => (req.url === '/' ? res.setHeader('content-type', 'text/html').end('<!doctype html><title>Shop</title><p>Shop</p>') : res.end('real')));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const dir = await mkdtemp(join(tmpdir(), 'mock-'));
  const driver = await createDriver('browser', { device: 'Desktop Chrome' });
  t.after(async () => {
    await driver.stop();
    server.close();
    server.closeAllConnections();
    await rm(dir, { recursive: true });
  });
  const run = (step) => runStep(driver, normalizeStep(step));
  const ask = (method = 'GET') => driver.page.evaluate(async (method) => {
    const answer = await fetch('/api/cart', { method });
    return `${answer.status} ${await answer.text()}`;
  }, method);
  await run({ open: `http://127.0.0.1:${server.address().port}/` });

  // It fails twice, and then the server is back.
  await run({ mock: { address: '/api/cart', status: 503, body: 'busy', times: 2 } });
  assert.deepEqual([await ask(), await ask(), await ask()], ['503 busy', '503 busy', '200 real']);

  // It lies over the answer before it, also for one kind of request only.
  await run({ mock: { address: '/api/cart', body: 'full' } });
  await run({ mock: { address: '/api/cart', method: 'POST', status: 500, times: 1 } });
  assert.deepEqual([await ask(), await ask('POST'), await ask('POST')], ['200 full', '500 ', '200 full']);
  await run({ mock: { address: '/api/cart', status: 500, times: 1 } });
  await run({ mock: { address: '/api/cart', off: true } });
  assert.equal(await ask(), '200 real');

  const file = join(dir, 'cart.json');
  await writeFile(file, '{"items":["Tee"]}');
  await run({ mock: { address: '/api/cart', file } });
  assert.equal(await ask(), '200 {"items":["Tee"]}');
  await run({ mock: { address: '/photo', file: fileURLToPath(new URL('../docs/images/card.png', import.meta.url)) } });
  assert.ok(await driver.page.evaluate(async () => {
    const picture = new Image();
    picture.src = '/photo';
    await picture.decode();
    return picture.naturalWidth;
  }) > 100);
  await assert.rejects(run({ mock: { address: '/api/cart', file: join(dir, 'lost.json') } }), /no such file: .*lost\.json/);
});
