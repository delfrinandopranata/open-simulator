import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (data) => { let c = 0xffffffff; for (const byte of data) c = TABLE[(c ^ byte) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** A gray PNG of this size. */
const png = (width, height) => {
  const part = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const size = Buffer.alloc(4);
    const sum = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), part('IDAT', deflateSync(Buffer.alloc((width + 1) * height, 120))), part('IEND', Buffer.alloc(0))]);
};
const FILES = new Map([
  ['/wide.png', ['image/png', png(400, 200)]],
  ['/tiny.png', ['image/png', png(40, 20)]],
  ['/dot.png', ['image/png', png(1, 1)]],
  ['/leaf.svg', ['image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"/></svg>']],
]);
let body = '';
let server;
let driver;
before(async () => {
  server = createServer((req, res) => {
    if (req.url === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Teas</title>${body}`);
    const [type, data] = FILES.get(req.url) ?? [];
    return type ? res.writeHead(200, { 'content-type': type }).end(data) : res.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.close();
});
const check = async (html, step = 'assertPictures') => {
  body = html;
  await driver.open(`http://127.0.0.1:${server.address().port}/`);
  try {
    await runStep(driver, normalizeStep(step));
    return 'fine';
  } catch (err) {
    return err.message.replace(/ at \d+,\d+/g, '');
  }
};

test('pictures that look right pass', async () => {
  assert.equal(await check(`<img src="/wide.png" width="200"><img src="/wide.png" style="width: 100px; height: 100px; object-fit: cover"><img src="/wide.png" style="width: 100px; height: 100px; object-fit: contain; padding: 10px; border: 3px solid">
    <img src="/leaf.svg" width="300" height="100"><img src="/dot.png" width="300" height="3"><img src="/tiny.png" width="200" style="image-rendering: pixelated"><img src="/tiny.png" width="200" style="filter: blur(8px)">
    <img src="/gone.png" style="display: none"><img alt="Later"><img src="/gone.png" onerror="this.onerror = null; this.src = '/wide.png'" width="200"><img srcset="/tiny.png 40w, /wide.png 400w" sizes="300px" style="width: 300px">
    <div style="width: 300px; height: 150px; background: url(/wide.png) center / cover"></div><div style="width: 300px; height: 50px; background: url('/tiny.png') repeat"></div><h1>Teas</h1>`), 'fine');
  assert.equal(await check('<h1>No pictures</h1>'), 'fine');
});

test('pictures that did not load are found, also further down', async () => {
  const wrong = '2 pictures do not look right:\npicture hero.png <div#hero> is the background and does not load\npicture "Sencha" gone.png <img> does not load, so people see an empty place or a broken picture';
  assert.equal(await check('<div id="hero" style="height: 200px; background-image: url(/a/hero.png)"></div><div style="height: 6000px"></div><img loading="lazy" src="/gone.png?v=2" alt="Sencha" width="100" height="100">'), wrong);
  assert.equal(await driver.page.evaluate(() => scrollY), 0);
  assert.equal(await check('<img src="/gone.png" alt="Sencha" width="99" height="99">'.repeat(3)), '3 pictures do not look right:\npicture "Sencha" gone.png <img> does not load, so people see an empty place or a broken picture, and 2 more like it');
});

test('pictures that are out of shape or blurry are found', async () => {
  assert.equal(await check('<img src="/wide.png" id="w" width="200" height="200">'), '1 picture does not look right:\npicture wide.png <img#w> is 400 x 200 and drawn 200 x 200, so it looks squeezed. Give it only one size, or object-fit: cover');
  assert.match(await check('<img src="/wide.png" width="300" height="50">'), /drawn 300 x 50, so it looks flattened/);
  assert.equal(await check('<img src="/tiny.png" class="t" width="200">'), '1 picture does not look right:\npicture tiny.png <img.t> has only 40 x 20 dots and is drawn 200 x 100, so it looks blurry. Use a larger one');
  // The browser counts such a picture as 300 wide.
  assert.match(await check('<img srcset="/tiny.png 40w" sizes="300px" style="width: 300px">'), /has only 40 x 20 dots and is drawn 300 x 150/);
  assert.match(await check('<div style="width: 300px; height: 300px; background: url(/tiny.png) center / cover"></div>'), /has only 40 x 20 dots and fills a background of 300 x 300/);
  assert.equal(await check('<img src="/tiny.png" width="200">', { assertPictures: { except: 'tiny.png' } }), 'fine');
});
