import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { parseFlow } from '../src/flow.js';
import { holdsPlace, placesIn, withOriginal, withPlace } from '../src/photo-place.js';
import { runFlow } from '../src/runner.js';

const page = (body, script = '') => `<!doctype html><html lang="en"><title>Profile</title><meta name="viewport" content="width=device-width"><h1>Profile</h1>${body}<script>${script}</script></html>`;
const field = '<label style="border:1px solid;padding:9px">Choose photo<input type="file" accept="image/*" hidden></label><p></p>';
/** Sends the photo as it is picked, and shows what `show` makes of the answer. */
const atOnce = (to, show) => page(field, `document.querySelector('input').onchange = async (e) => {
  const body = new FormData(); body.append('photo', e.target.files[0]);
  const { url } = await (await fetch('${to}', { method: 'POST', body })).json();
  ${show} };`);
const SHOWS = "document.querySelector('p').innerHTML = '<img width=200 alt=You>'; document.querySelector('img').src = url;";
const PAGES = {
  '/keeps': atOnce('/api/keep', SHOWS),
  '/strips': atOnce('/api/strip', SHOWS),
  // The page shows a small picture without the place, and the answer tells where the original is.
  '/small': atOnce('/api/keep', `${SHOWS.replace('= url', "= '/small?url=' + encodeURIComponent(url)")}`),
  '/answers': atOnce('/api/keep', "document.querySelector('p').innerHTML = '<img width=200 alt=You src=/plain.jpg>';"),
  '/elsewhere': atOnce('/api/keep', "document.querySelector('p').textContent = 'Saved';"),
  '/silent': page(field),
  '/later': page(`${field}<button>Save</button>`, "document.querySelector('button').onclick = async () => { const body = new FormData(); body.append('photo', document.querySelector('input').files[0]); await fetch('/api/mine', { method: 'POST', body }); document.querySelector('p').textContent = 'Saved'; };"),
  '/me': page('<img width="200" alt="You" src="/avatar.jpg">'),
};

const withoutPlace = (photo) => Buffer.concat([photo.subarray(0, 2), photo.subarray(4 + photo.readUInt16BE(4))]);
const files = new Map();
let server;
let base;
let driver;
let outDir;
before(async () => {
  const picture = (fill) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0, 4]), Buffer.from(fill)]);
  files.set('/avatar.jpg', picture('first')).set('/plain.jpg', picture('plain'));
  server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'POST') {
      const parts = [];
      for await (const part of req) parts.push(part);
      const body = Buffer.concat(parts);
      const photo = body.subarray(body.indexOf(Buffer.from([0xff, 0xd8])), body.lastIndexOf('\r\n------'));
      const name = url.pathname === '/api/mine' ? '/avatar.jpg' : `/uploads/${files.size}.jpg`;
      files.set(name, url.pathname === '/api/strip' ? withoutPlace(photo) : photo);
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify(url.pathname === '/api/mine' ? { ok: true } : { url: name }));
    }
    const file = files.get(url.pathname === '/small' ? url.searchParams.get('url') : url.pathname);
    if (file) return res.setHeader('content-type', 'image/jpeg').end(url.pathname === '/small' ? withoutPlace(file) : file);
    return res.setHeader('content-type', 'text/html').end(PAGES[url.pathname] ?? '');
  }).listen(0);
  await new Promise((done) => server.once('listening', done));
  base = `http://localhost:${server.address().port}`;
  outDir = await mkdtemp(join(tmpdir(), 'hides-place-'));
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server.closeAllConnections();
  server.close();
  await rm(outDir, { recursive: true, force: true });
});
const run = async (path, more = {}) => {
  const { steps } = await runFlow(driver, parseFlow({ steps: [{ open: base + path }, { assertHidesPlace: { text: 'Choose photo', timeout: 4000, ...more } }] }), { outDir });
  return steps.at(-1);
};

test('assertHidesPlace finds photos that still tell where they were taken', async () => {
  for (const path of ['/keeps', '/small', '/answers']) {
    const { error } = await run(path);
    assert.match(error ?? '', /still tells where it was taken[\s\S]*here 51\.4\d+, 0\.0\d+:\nhttp:\/\/localhost:\d+\/uploads\/\d+\.jpg/, path);
  }
  const { error } = await run('/later', { steps: [{ tap: 'Save' }], page: '/me' });
  assert.match(error ?? '', /\/avatar\.jpg/, 'the new photo has the address of the old one');
  assert.equal(new URL(driver.page.url()).pathname, '/later', 'the flow goes on where it was');
});

test('assertHidesPlace passes photos without the place, and says when it saw none', async () => {
  const { error, output } = await run('/strips');
  assert.equal(error, undefined);
  assert.match(JSON.stringify(output), /does not tell any more where it was taken: http/);
  assert.match((await run('/silent')).error, /sends nothing after the photo is picked/);
  assert.match((await run('/later', { steps: [{ tap: 'Save' }] })).error, /was sent, but the page shows no new picture/);
});

test('assertHidesPlace puts a place into a photo of your own', async () => {
  const own = join(outDir, 'me.jpg');
  await writeFile(own, files.get('/plain.jpg'));
  assert.match((await run('/keeps', { file: own })).error, /still tells where/);
  await writeFile(own, 'no photo');
  assert.match((await run('/keeps', { file: own })).error, /is no JPEG/);
});

test('a photo gets one place, which is found in either order of bytes', () => {
  const plain = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0, 2, 1, 2, 3]);
  const first = withPlace(plain);
  const second = withPlace(first.photo);
  assert.ok(holdsPlace(first.photo, first.seconds));
  assert.ok(!holdsPlace(plain, first.seconds));
  assert.ok(holdsPlace(second.photo, second.seconds));
  assert.equal(second.photo.length, first.photo.length, 'the older place is gone');
  const turned = Buffer.concat(first.seconds.map((value) => { const part = Buffer.alloc(8); part.writeUInt32LE(value); part.writeUInt32LE(1000, 4); return part; }));
  assert.ok(holdsPlace(turned, first.seconds));
});

test('addresses of pictures are found in answers and behind smaller pictures', () => {
  const answer = { url: '/uploads/1', avatar: 'https://cdn.example/a.webp?v=1', next: '/orders/7', remove: '/uploads/1/delete', name: 'me.jpg' };
  assert.deepEqual(placesIn(JSON.stringify(answer), 'http://localhost/api'), ['http://localhost/uploads/1', 'https://cdn.example/a.webp?v=1']);
  assert.deepEqual(placesIn('<p>', 'http://localhost'), []);
  assert.deepEqual(withOriginal('http://localhost/_next/image?url=%2Fuploads%2F1.jpg&w=640'), ['http://localhost/_next/image?url=%2Fuploads%2F1.jpg&w=640', 'http://localhost/uploads/1.jpg']);
});

test('assertHidesPlace takes what sends the photo and the page that shows it', () => {
  const step = (params) => () => parseFlow({ steps: [{ assertHidesPlace: { text: 'Photo', ...params } }] });
  assert.doesNotThrow(step({ steps: [{ tap: 'Save' }], page: '/me', file: 'me.jpeg' }));
  assert.throws(step({ file: 'me.png' }), /must be a JPEG/);
  assert.throws(step({ page: '' }), /page must be the address/);
  assert.throws(step({ steps: [] }), /must send the photo/);
});
