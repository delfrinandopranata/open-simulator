import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { parseFlow } from '../src/flow.js';
import { withPlace } from '../src/photo-place.js';
import { runFlow } from '../src/runner.js';

const page = (to) => `<!doctype html><html lang="en"><title>Profile</title><meta name="viewport" content="width=device-width"><h1>Profile</h1>
<label style="border:1px solid;padding:9px">Choose photo<input type="file" accept="image/*" hidden></label><p></p><script>
document.querySelector('input').onchange = async (e) => {
  const body = new FormData(); body.append('photo', e.target.files[0]);
  const { url } = await (await fetch('${to}', { method: 'POST', body })).json();
  document.querySelector('p').innerHTML = '<img width=200 alt=You>'; document.querySelector('img').src = url; };</script></html>`;
const PAGES = { '/keeps': page('/api/keep'), '/forgets': page('/api/forget'), '/other': page('/api/other') };
/** What a server does that makes the picture anew without a look at the note: here only the note is gone. */
const forget = (photo) => Buffer.concat([photo.subarray(0, 2), photo.subarray(4 + photo.readUInt16BE(4))]);

let server;
let base;
let driver;
let outDir;
before(async () => {
  const files = [];
  server = createServer(async (req, res) => {
    if (req.method === 'POST') {
      const parts = [];
      for await (const part of req) parts.push(part);
      const body = Buffer.concat(parts);
      const photo = body.subarray(body.indexOf(Buffer.from([0xff, 0xd8])), body.lastIndexOf('\r\n------'));
      files.push(req.url === '/api/other' ? Buffer.from('another picture') : req.url === '/api/forget' ? forget(photo) : photo);
      return res.setHeader('content-type', 'application/json').end(JSON.stringify({ url: `/uploads/${files.length - 1}.jpg` }));
    }
    const at = /^\/uploads\/(\d{1,3})\.jpg$/.exec(req.url)?.[1];
    if (at) return res.setHeader('content-type', 'image/jpeg').end(files[Number(at)]);
    return res.setHeader('content-type', 'text/html').end(PAGES[req.url] ?? '');
  }).listen(0);
  await new Promise((done) => server.once('listening', done));
  base = `http://localhost:${server.address().port}`;
  outDir = await mkdtemp(join(tmpdir(), 'upright-'));
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server.closeAllConnections();
  server.close();
  await rm(outDir, { recursive: true, force: true });
});
const run = async (path) => {
  const { steps } = await runFlow(driver, parseFlow({ steps: [{ open: base + path }, { assertUpright: { text: 'Choose photo', timeout: 3000 } }] }), { outDir });
  return steps.at(-1);
};

test('assertUpright finds photos that lie on their side after an upload', async () => {
  assert.match((await run('/forgets')).error ?? '', /lies on its side after the upload:\nhttp:\/\/localhost:\d+\/uploads\/\d+\.jpg/);
  const { error, output } = await run('/keeps');
  assert.equal(error, undefined);
  assert.match(JSON.stringify(output), /the photo stands upright: http/);
  assert.match((await run('/other')).error ?? '', /shows no new picture/, 'another picture does not count');
});

test('the way up of a photo is told as a browser shows it', async () => {
  const lying = await driver.takePhoto({ isLying: true });
  assert.equal(await driver.quartersOf(lying), 3);
  for (const [up, quarters] of [[6, 0], [1, 3], [3, 1], [8, 2]]) assert.equal(await driver.quartersOf(withPlace(lying, { up }).photo), quarters, `Orientation ${up}`);
  assert.equal(await driver.quartersOf(await driver.takePhoto()), undefined);
  assert.equal(await driver.quartersOf(Buffer.from('no picture')), undefined);
});

test('assertUpright takes what sends the photo, and no file', () => {
  assert.doesNotThrow(() => parseFlow({ steps: [{ assertUpright: { text: 'Photo', steps: [{ tap: 'Save' }], page: '/me' } }] }));
  assert.throws(() => parseFlow({ steps: [{ assertUpright: { text: 'Photo', file: 'me.jpg' } }] }), /file/);
});
