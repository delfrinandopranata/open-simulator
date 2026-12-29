import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { checkRequest, parseFlow } from '../src/flow.js';
import { runFlow } from '../src/runner.js';
import { ageOf, keepSession, keysIn, readSession } from '../src/sessions.js';

const KEY = 'k3y-abcdefghijklmnopqrstuvwxyz';
const TOKEN = 't0ken-abcdefghijklmnopqrstuvwxyz';
const APP = `<!doctype html><title>Shop</title><p id="who">Loading</p><p id="stored"></p><p id="kept"></p><button onclick="signIn()">Sign in</button>
<script>
  const database = () => new Promise((done) => {
    const asked = indexedDB.open('auth', 1);
    asked.onupgradeneeded = () => asked.result.createObjectStore('users');
    asked.onsuccess = () => done(asked.result);
  });
  const show = async () => {
    stored.textContent = 'Token: ' + (localStorage.token ?? 'none');
    const db = await database();
    const read = db.transaction('users').objectStore('users').get('me');
    read.onsuccess = () => { kept.textContent = 'Database: ' + (read.result ?? 'empty'); };
    who.textContent = await (await fetch('/me')).text();
  };
  const signIn = async () => {
    await fetch('/login', { method: 'POST' });
    localStorage.token = '${TOKEN}';
    const db = await database();
    const write = db.transaction('users', 'readwrite');
    write.objectStore('users').put('Ada', 'me');
    write.oncomplete = show;
  };
  show();
</script>`;

/** Run with a home of its own, so that a test never touches the sessions of whoever runs it. */
async function ownHome(t) {
  const home = await mkdtemp(join(tmpdir(), 'sessions-'));
  const before = process.env.XDG_STATE_HOME;
  process.env.XDG_STATE_HOME = home;
  t.after(async () => {
    if (before === undefined) delete process.env.XDG_STATE_HOME;
    else process.env.XDG_STATE_HOME = before;
    await rm(home, { recursive: true });
  });
  return home;
}

test('one flow signs in, and the next ones start signed in', async (t) => {
  const home = await ownHome(t);
  const server = createServer((req, res) => {
    if (req.url === '/login') return void res.setHeader('set-cookie', `sid=${KEY}; HttpOnly; Path=/`).end();
    if (req.url === '/me') return void res.end(req.headers.cookie?.includes(KEY) ? `Welcome, Ada (${KEY})` : 'Signed out');
    res.setHeader('content-type', 'text/html').end(APP);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const outDir = await mkdtemp(join(tmpdir(), 'sessions-out-'));
  t.after(async () => {
    server.close();
    server.closeAllConnections();
    await rm(outDir, { recursive: true });
  });
  const run = async (steps) => {
    const driver = await createDriver('browser', { device: 'Desktop Chrome' });
    try {
      return await runFlow(driver, parseFlow({ steps }), { outDir });
    } finally {
      await driver.stop();
    }
  };
  const noKeys = async () => {
    for (const file of await readdir(outDir)) {
      if (!file.endsWith('.png')) assert.doesNotMatch(await readFile(join(outDir, file), 'utf8'), /k3y-abc|t0ken-abc/, file);
    }
  };

  const nothing = await run([{ open: url }, { assertVisible: 'Database: empty' }, { saveSession: 'empty' }]);
  // The empty database counts as something stored, so only a page without one has nothing to keep.
  assert.equal(nothing.ok, true, nothing.steps.at(-1).error);
  const blank = await run([{ open: 'data:text/html,<p>Hi</p>' }, { saveSession: 'blank' }]);
  assert.match(blank.steps.at(-1).error, /nothing to keep/);

  const first = await run([{ open: url }, { tap: 'Sign in' }, { assertVisible: { matches: 'Welcome, Ada.*' } }, { assertVisible: 'Database: Ada' }, { saveSession: 'ada' }]);
  assert.equal(first.ok, true, first.steps.at(-1).error);
  assert.match(first.steps.at(-1).output, /^kept as "ada": 1 cookie and what 1 site stored$/);
  await noKeys();

  const next = await run([{ useSession: 'ada' }, { localStorage: { name: 'theme', value: 'dark', address: url } }, { language: 'id-ID' }, { open: url }, { assertVisible: { matches: 'Welcome, Ada.*' } }, { assertVisible: { matches: 'Token: t0ken.*' } }, { assertVisible: 'Database: Ada' }]);
  assert.equal(next.ok, true, next.steps.at(-1).error);
  assert.match(next.steps[0].output, /^"ada", kept just now$/);
  await noKeys();

  const late = await run([{ open: url }, { useSession: 'ada' }]);
  assert.match(late.steps.at(-1).error, /useSession has to come before the first open/);
  const unknown = await run([{ useSession: 'ben' }, { open: url }]);
  assert.match(unknown.steps.at(-1).error, /no session "ben" is kept .* saveSession: ben/);

  const [project] = await readdir(join(home, 'open-simulator', 'sessions'));
  const folder = join(home, 'open-simulator', 'sessions', project);
  assert.deepEqual((await readdir(folder)).sort(), ['ada.json', 'empty.json'], 'no half files stay');
  if (process.platform !== 'win32') {
    assert.equal((await stat(join(folder, 'ada.json'))).mode & 0o777, 0o600);
    assert.equal((await stat(folder)).mode & 0o777, 0o700);
  }
});

test('a session whose cookies have all ended says so', async (t) => {
  await ownHome(t);
  await keepSession('old', { cookies: [{ name: 'sid', value: 'x', expires: 1_000_000 }], origins: [] });
  await assert.rejects(readSession('old'), /has ended: its cookies were valid until 1970-01-12/);
  await keepSession('mixed', { cookies: [{ name: 'sid', value: 'x', expires: 1_000_000 }, { name: 'here', value: 'y', expires: -1 }], origins: [] });
  assert.equal((await readSession('mixed')).state.cookies.length, 2);
});

test('keys are found, and plain words are not', () => {
  const state = { cookies: [{ value: 'eyJhbGciOi1.J9.abcdefgh12' }, { value: 'dark' }], origins: [{ origin: 'https://shop.example', localStorage: [{ name: 'user', value: '{"token":"abcdef0123456789abcdef","name":"Ada Lovelace"}' }] }] };
  assert.deepEqual(keysIn(state), ['eyJhbGciOi1.J9.abcdefgh12', 'abcdef0123456789abcdef']);
  assert.equal(ageOf(0, 60_000), '1 minute ago');
  assert.equal(ageOf(0, 3 * 3_600_000), '3 hours ago');
  assert.equal(ageOf(0, 72 * 3_600_000), '3 days ago');
});

test('a name cannot lead out of the folder', () => {
  for (const name of ['../ada', 'a/b', '', '.x']) assert.throws(() => parseFlow({ steps: [{ saveSession: name }] }));
  assert.throws(() => checkRequest({ target: 'ios', steps: parseFlow({ steps: [{ useSession: 'ada' }] }).steps }), /useSession works on browser only/);
});
