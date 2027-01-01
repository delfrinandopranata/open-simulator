import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { judgeWrong } from '../src/uploads.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEklEQVR4nGP4z8CABzGMSjNgCgAhWgkBXvHuxQAAAABJRU5ErkJggg==', 'base64');
const page = (body, script = '') => `<!doctype html><html lang="en"><title>Profile</title><meta name="viewport" content="width=device-width"><h1>Profile</h1>${body}<script>${script}</script></html>`;
/** A page with a button over a hidden field. `take` is what its script does with the file. */
const app = (take, { clears = true, accept = 'image/*' } = {}) => page(`<label style="border:1px solid;padding:9px">Choose photo<input type="file" accept="${accept}" hidden></label><p></p><button hidden>Remove</button>`, `
const input = document.querySelector('input'), line = document.querySelector('p'), remove = document.querySelector('button');
const show = (file) => { line.textContent = file.name + ', ' + file.size + ' bytes, ' + file.type; remove.hidden = false; };
input.onchange = () => { const [file] = input.files; if (file) { ${take} } };
remove.onclick = () => { line.textContent = ''; remove.hidden = true; ${clears ? "input.value = '';" : ''} };`);
const CAREFUL = "if (!file.type.startsWith('image/')) line.textContent = 'Only pictures, please'; else if (!file.size) line.textContent = 'This file is empty'; else if (file.size > 20000) line.textContent = 'At most 20 KB'; else show(file);";
const form = (action) => page(`<form action="${action}" method="post" enctype="multipart/form-data"><label>Name <input name="name" required></label><label>Photo <input type="file" name="photo" accept="image/*"></label><button>Save</button></form>`);
const PAGES = new Map([
  ['/careful', app(CAREFUL)],
  ['/trusting', app('show(file);')],
  ['/silent', app('')],
  ['/ignores', app("if (file.type.startsWith('image/') && file.size) show(file);")],
  ['/keeps', app(CAREFUL, { clears: false })],
  ['/alerts', app("if (!file.type.startsWith('image/') || !file.size) alert('Pick a picture'); else show(file);")],
  ['/refuses', app("line.textContent = 'Upload failed';")],
  ['/checked', form('/check')],
  ['/unchecked', form('/take')],
]);

let server;
let base;
let driver;
let dir;
let file;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'uploads-test-'));
  file = join(dir, 'me.png');
  await writeFile(file, PNG);
  server = createServer(async (req, res) => {
    res.setHeader('content-type', 'text/html');
    if (req.method !== 'POST') return res.end(PAGES.get(req.url) ?? '');
    const parts = [];
    for await (const part of req) parts.push(part);
    const isRight = Buffer.concat(parts).includes(PNG);
    return res.end(page(req.url === '/check' && !isRight ? '<p>This is no picture</p>' : '<p>Thank you</p>'));
  }).listen(0);
  await new Promise((done) => server.once('listening', done));
  base = `http://localhost:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server.closeAllConnections();
  server.close();
  await rm(dir, { recursive: true, force: true });
});
const run = async (path, more = {}) => {
  await runStep(driver, normalizeStep({ open: base + path }));
  return runStep(driver, normalizeStep({ assertUploads: { text: 'Choose photo', file, ...more } }));
};

test('assertUploads passes a page that refuses wrong files and takes the same one again', async () => {
  const { text } = await run('/careful', { remove: 'Remove', max: '20KB' });
  assert.equal(text, 'me.png shows, a txt file is refused, an empty file is refused, one larger than 20 KB is refused, the same file can be picked again');
  // The page of the flow still has the good file.
  assert.match((await driver.fieldsNow()).text, /me\.png, \d+ bytes/);
  assert.match((await run('/alerts')).text, /a txt file is refused, an empty file is refused/);
});

test('assertUploads finds a page that takes everything', async () => {
  await assert.rejects(run('/trusting', { max: '20KB' }), /a txt file, although the field asks for image\/\*: the page takes it as if it were right\nan empty file: the page takes it as if it were right\na file larger than 20 KB: the page takes it/);
  assert.match((await run('/trusting', { except: ['a txt file', 'an empty file'] })).text, /me\.png shows/);
});

test('assertUploads finds a page that says nothing', async () => {
  await assert.rejects(run('/silent'), /nothing on the page changes when me\.png is picked/);
  await assert.rejects(run('/ignores'), /a txt file, .*: nothing on the page says that it was not taken/);
});

test('assertUploads finds a field that still holds a file after it was taken away', async () => {
  await assert.rejects(run('/keeps', { remove: 'Remove' }), /after "Remove" the field still holds the file/);
});

test('assertUploads says when the good file is refused', async () => {
  await assert.rejects(run('/refuses'), /seems to refuse the good file me\.png: "Upload failed"/);
});

test('assertUploads sends the form where only the server looks at the file', async () => {
  const name = { text: 'Photo', steps: [{ type: { into: 'Name', text: 'Ada' } }], send: 'Save' };
  assert.match((await run('/checked', { text: 'Photo' })).text, /looks at the file only when it is sent, so add send/);
  assert.match((await run('/checked', name)).text, /a txt file is refused, an empty file is refused/);
  await assert.rejects(run('/unchecked', name), /a txt file, .*: the page takes it as if it were right/);
  await assert.rejects(run('/checked', { text: 'Photo', send: 'Save' }), /the form is not sent with me\.png either/);
});

test('texts are compared without the name, the kind and the size of a file', () => {
  const seen = (path, ...texts) => ({ path, texts, questions: [], invalid: 0, hasNewPicture: false, hasMoved: false, hasSent: false });
  assert.match(judgeWrong(seen('a/me.png', 'me.png (PNG, 1.2 MB)'), seen('b/me.txt', 'me.txt (TXT, 3 bytes)')), /as if it were right/);
  assert.match(judgeWrong(seen('a/me.png', '1 Item'), seen('b/me.png', '2 Items')), /as if it were right/);
  assert.equal(judgeWrong(seen('a/me.png', 'me.png'), seen('b/me.txt', 'me.txt', 'Only PNG')), undefined);
});

test('assertUploads needs a file and takes buttons', () => {
  assert.throws(() => normalizeStep({ assertUploads: 'Choose photo' }), /needs file/);
  assert.throws(() => normalizeStep({ assertUploads: { text: 'Photo', file: 'a.png', max: 'big' } }), /max must be/);
  assert.deepEqual(normalizeStep({ assertUploads: { text: 'Photo', file: 'a.png', remove: 'Remove' } }).remove, { action: 'tap', text: 'Remove' });
});
