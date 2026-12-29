import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { crc32, deflateSync, gzipSync } from 'node:zlib';
import { isLocal } from '../src/drivers/address.js';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { bytesOf, judgeLight, sizeOf } from '../src/light.js';
import { runStep } from '../src/runner.js';

const SHOP = 'https://shop.example';
const file = (name, size, more) => ({ address: `${SHOP}/${name}`, size, type: 'text/javascript', packed: true, ...more });
const photo = (name, own, shown, dots = 1) => ({ address: `${SHOP}/${name}`, own, shown, dots });
const judge = (files, pictures = [], more = {}) => judgeLight({ files, pictures }, { isLocal, ...more }).problems;

/** A picture in one color that is as heavy as a photo, because nothing in it is compressed. */
function png(width, height) {
  const part = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const head = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 2, 0, 0, 0]); // 8 bits each for red, green and blue
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  const dots = deflateSync(Buffer.alloc((width * 3 + 1) * height), { level: 0 });
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), part('IDAT', dots), part('IEND', Buffer.alloc(0))]);
}

test('sizes are read and said as people write them', () => {
  assert.deepEqual(['500KB', '2 mb', '1.5MB', 'heavy', '0MB', 3, true].map(bytesOf), [500_000, 2_000_000, 1_500_000, undefined, undefined, undefined, undefined]);
  assert.equal(normalizeStep(normalizeStep({ assertLight: '2MB' })).max, 2_000_000);
  assert.deepEqual([2_460_000, 81_200, 90].map(sizeOf), ['2.5 MB', '81 KB', 'less than 1 KB']);
});

test('a page that loads too much names its largest files', () => {
  assert.deepEqual(judge([file('a.js', 2_900_000)]), []);
  const files = [file('small.js', 20_000), ...Array.from({ length: 6 }, (_, i) => file(`${i}.js`, 600_000 + i * 10_000))];
  assert.deepEqual(judge(files), [`it loads 3.8 MB, and 3.0 MB are allowed. The largest files:\n${[5, 4, 3, 2, 1].map((i) => `${600 + i * 10} KB ${SHOP}/${i}.js`).join('\n')}\n... and 2 more`]);
  assert.deepEqual(judge(files, [], { except: ['/5.js', '/4.js'] }), []);
  assert.match(judge(files, [], { max: 500_000, except: ['shop.example/5', '/4.js'] })[0], /^it loads 2\.5 MB, and 500 KB are allowed/);
});

test('text that travels as it is is found, but not on this computer', () => {
  const raw = { packed: false };
  assert.deepEqual(judge([file('a.js', 90_000, raw)]), [`${SHOP}/a.js travels without compression, 90 KB. Let the server send it with gzip or Brotli`]);
  assert.deepEqual(judge([file('a.js', 5_000, raw), file('a.png', 90_000, { ...raw, type: 'image/png' }), { ...file('a.js', 90_000, raw), address: 'http://localhost:3000/a.js' }]), []);
  assert.equal(judge(Array.from({ length: 8 }, (_, i) => file(`${i}.css`, 20_000, { ...raw, type: 'text/css' }))).at(-1), '... and 3 more without compression');
});

test('a picture that is far larger than its place is found', () => {
  const big = file('photo.jpg', 800_000, { type: 'image/jpeg' });
  assert.deepEqual(judge([{ ...big, type: 'image/svg+xml' }], [photo('photo.jpg', [4000, 3000], [400, 300])]), [], 'a drawing is sharp in each size');
  assert.deepEqual(judge([big], [photo('photo.jpg', [4000, 3000], [400, 300])]), [`${SHOP}/photo.jpg is 4000 x 3000 and shows at 400 x 300. A smaller one would save about 768 KB`]);
  assert.deepEqual(judge([big], [photo('photo.jpg', [4000, 3000], [400, 300]), photo('photo.jpg', [4000, 3000], [1200, 900])]), [], 'it also stands in a larger place');
  assert.deepEqual(judge([big], [photo('photo.jpg', [1600, 1200], [300, 225], 3)]), [], 'a sharp screen needs it');
  assert.deepEqual(judge([{ ...big, size: 40_000 }], [photo('photo.jpg', [4000, 3000], [40, 30])]), [], 'little to save');
});

test('assertLight weighs what the open page loaded', async () => {
  const script = 'var a = 1;'.repeat(100_000);
  const server = createServer((req, res) => {
    const send = (type, body, more) => res.writeHead(200, { 'content-type': type, ...more }).end(body);
    if (req.url === '/packed.js') return send('text/javascript', gzipSync(script), { 'content-encoding': 'gzip' });
    if (req.url.startsWith('/raw.js')) return send('text/javascript', script);
    if (req.url === '/photo.png') return send('image/png', png(400, 300));
    const parts = { '/light': '<script src="/packed.js"></script>', '/heavy': '<script src="/raw.js?key=1"></script>', '/photo': '<img src="/photo.png" width="40" height="30" alt="Shoes">' };
    send('text/html', `<!doctype html><title>Shop</title><h1>Shop</h1>${parts[req.url] ?? ''}`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = `http://127.0.0.1:${server.address().port}`;
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  try {
    await run({ open: `${address}/heavy` });
    await assert.rejects(run({ assertLight: '500KB' }), (err) => {
      assert.match(err.message, /^the page is heavier than it has to be:\nit loads 1\.0 MB, and 500 KB are allowed\. The largest files:\n1\.0 MB http:\/\/127\.0\.0\.1:\d+\/raw\.js\n/);
      return true;
    });
    await run({ assertLight: { max: '500KB', except: ['/raw.js'] } });
    // The page before does not count, and packed files count as they travelled.
    await run({ open: `${address}/light` });
    assert.match((await run({ assertLight: '100KB' })).text, /^\d KB in [23] files$/);
    await run({ open: `${address}/photo` });
    await assert.rejects(run('assertLight'), /photo\.png is 400 x 300 and shows at 40 x 30\. A smaller one would save about \d+ KB$/);
    await run({ assertLight: { except: ['photo.png is 400'] } });
  } finally {
    await driver.stop();
    await new Promise((resolve) => server.close(resolve));
  }
});
