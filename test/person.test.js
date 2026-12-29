import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { checkRequest, parseFlow } from '../src/flow.js';
import { runFlow } from '../src/runner.js';

const CHAT = `<!doctype html><title>Chat</title><p id="who"></p><p>Code: T42</p><label>Name <input id="name"></label><button onclick="localStorage.who = document.getElementById('name').value; show()">Join</button>
<label>Message <input id="message"></label><button onclick="fetch('/say', { method: 'POST', body: localStorage.who + ': ' + message.value })">Send</button><ul id="list"></ul>
<script>
  const show = () => { who.textContent = localStorage.who ? 'Signed in as ' + localStorage.who : 'Signed out'; };
  show();
  new EventSource('/live').onmessage = ({ data }) => { const li = document.createElement('li'); li.textContent = data; list.append(li); };
</script>`;

test('one flow plays several people', async (t) => {
  const readers = new Set();
  const server = createServer(async (req, res) => {
    if (req.url === '/live') {
      res.writeHead(200, { 'content-type': 'text/event-stream' }).flushHeaders();
      readers.add(res);
      return;
    }
    if (req.url === '/say') {
      let text = '';
      for await (const part of req) text += part;
      for (const reader of readers) reader.write(`data: ${text}\n\n`);
      return void res.end();
    }
    res.setHeader('content-type', 'text/html').end(CHAT);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const outDir = await mkdtemp(join(tmpdir(), 'person-'));
  const driver = await createDriver('browser', { device: 'Desktop Chrome' });
  t.after(async () => {
    await driver.stop();
    server.close();
    server.closeAllConnections();
    await rm(outDir, { recursive: true });
  });
  const run = (steps) => runFlow(driver, parseFlow({ steps }), { outDir });
  const errorOf = (report) => report.steps.at(-1).error;

  const chat = await run([
    { person: 'Ada' }, { open: url }, { type: { text: 'Ada', into: 'Name', reveal: true } }, { tap: 'Join' }, { assertVisible: 'Signed in as Ada' }, { remember: { matches: 'Code: (\\w+)', as: 'code' } },
    { person: { name: 'Ben', device: 'Pixel 9' } }, { open: url }, { assertVisible: 'Signed out' }, { type: { text: 'Ben', into: 'Name', reveal: true } }, { tap: 'Join' },
    { type: { text: 'I have ${code}', into: 'Message', reveal: true } }, { tap: 'Send' },
    { person: 'ada' }, { assertVisible: 'Ben: I have T42' }, { assertVisible: 'Signed in as Ada' },
  ]);
  assert.equal(errorOf(chat), undefined);
  assert.equal(chat.ok, true);
  assert.deepEqual(chat.steps.map((s) => s.person), [undefined, ...Array(5).fill('Ada'), undefined, ...Array(6).fill('Ben'), undefined, 'Ada', 'Ada']);
  assert.equal(chat.steps[6].output, 'Ben comes in, with a Pixel 9, chromium');
  assert.equal(chat.steps[0].output, undefined);
  assert.deepEqual(chat.steps.at(-1).pictures.map(({ name }) => name), ['Ben at the end']);
  assert.ok((await readdir(outDir)).includes(chat.steps.at(-1).pictures[0].screenshot));
  assert.match(await readFile(join(outDir, 'report.md'), 'utf8'), /\| Ben: tap \{"text":"Send"\}/);
  assert.match(await readFile(join(outDir, 'index.html'), 'utf8'), /Ben at the end/);

  // The next flow in the same browsers goes on with whoever acted last, as an agent's next steps do.
  assert.equal((await run([{ assertVisible: 'Signed in as Ada' }, { person: 'Ben' }, { assertVisible: 'Signed in as Ben' }])).ok, true);

  // A group that is tried again begins with the person who acted at its start.
  const again = await run([
    { person: 'Ada' },
    { run: { retry: 1, steps: [{ assertVisible: 'Signed in as Ada' }, { person: 'Ben' }, { assertVisible: { text: 'Nobody', timeout: 200 } }] } },
  ]);
  assert.deepEqual(again.steps.map((s) => [s.action, s.ok, s.person]), [
    ['person', true, undefined], ['assertVisible', true, 'Ada'], ['person', true, undefined], ['assertVisible', false, 'Ben'],
    ['assertVisible', true, 'Ada'], ['person', true, undefined], ['assertVisible', false, 'Ben'],
  ]);

  // A name with a slip in it is a new person, on whose empty page nothing may pass.
  assert.match(errorOf(await run([{ person: 'Bne' }, { assertNotVisible: 'Signed out' }])), /^Bne has not opened a page yet\. Put an open step/);
  assert.match(errorOf(await run([{ person: { name: 'Ben', device: 'iPhone 17' } }])), /^Ben already has a Pixel 9\./);
  assert.equal((await run([{ person: { name: 'Ben', device: 'pixel 9' } }])).ok, true);
  assert.match(errorOf(await run([{ person: 'Cem' }, { person: 'Dewi' }, { person: 'Eva' }])), /^a flow has room for 5 people, and these are there already: Ada, Ben, Bne, Cem, Dewi$/);
});

test('whoever began without a name is "first"', async (t) => {
  const outDir = await mkdtemp(join(tmpdir(), 'person-'));
  const driver = await createDriver('browser', { device: 'Desktop Chrome' });
  t.after(async () => {
    await driver.stop();
    await rm(outDir, { recursive: true });
  });
  const page = (text) => `data:text/html,<p>${text}</p>`;
  const report = await runFlow(driver, parseFlow({ steps: [{ open: page('One') }, { person: 'Ben' }, { open: page('Two') }, { person: 'first' }, { assertVisible: 'One' }] }), { outDir });
  assert.equal(report.ok, true, report.steps.at(-1).error);
  assert.deepEqual(report.steps.map((s) => s.person), [undefined, undefined, 'Ben', undefined, 'first']);
  const [ben] = driver.others();
  await driver.stop();
  assert.equal(ben.browser.isConnected(), false);
});

test('person is checked before anything starts', () => {
  for (const name of ['', '  ', 'x'.repeat(31), { name: 'Ben', device: '' }, { device: 'Pixel 9' }]) assert.throws(() => parseFlow({ steps: [{ person: name }] }), /person needs (a )?name|device must be/);
  for (const target of ['ios', 'android']) assert.throws(() => checkRequest({ target, steps: parseFlow({ steps: [{ person: 'Ben' }] }).steps }), /person works on browser only/);
});
