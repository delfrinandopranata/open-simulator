import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const page = (body, script = '') => `<!doctype html><html lang="en"><title>Notes</title><meta name="viewport" content="width=device-width"><h1>Notes</h1>${body}<script>${script}</script></html>`;
/** A form that sends its text, and does this with the answer. */
const form = (then, before = '', headers = '') => page('<form><label>Note <textarea name="note"></textarea></label><button>Save</button></form><p role="status"></p>', `
const note = document.querySelector('textarea'), said = document.querySelector('p');
${before}
document.querySelector('form').onsubmit = async (e) => {
  e.preventDefault();
  const answer = await fetch('/api/notes', { method: 'POST', body: note.value, headers: { ${headers} } });
  ${then}
};`);
const PAGES = new Map([
  ['/good', form("said.textContent = !document.cookie.includes('banner=closed') ? 'All cookies are gone' : answer.ok ? 'Saved' : 'Your session is over. Sign in to save this';")],
  ['/silent', form("if (answer.ok) said.textContent = 'Saved';")],
  ['/liar', form("said.textContent = 'Your note is saved';")],
  ['/emptied', form("said.textContent = answer.ok ? 'Saved' : 'Please sign in'; note.value = '';")],
  ['/lost', form("if (answer.status === 401) location = '/login?next=lost';")],
  ['/draft', form("if (answer.status === 401) { sessionStorage.draft = note.value; location = '/login?next=draft'; }", "note.value = sessionStorage.draft ?? '';")],
  ['/token', form("said.textContent = answer.ok ? 'Saved' : 'Please sign in again';", "localStorage.token = 'key-of-ada';", "authorization: 'Bearer ' + localStorage.token")],
  ['/login', page('<form method="post"><label>Password <input type="password" name="password"></label><button>Sign in</button></form>')],
]);
const NEXT = new Map([['lost', '/lost'], ['draft', '/draft']]);

let server;
let base;
let driver;
let isOpen = false;
before(async () => {
  server = createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    res.setHeader('content-type', 'text/html');
    if (req.method === 'POST') {
      req.resume();
      if (pathname === '/login') return res.writeHead(303, { location: NEXT.get(searchParams.get('next')) ?? '/good', 'set-cookie': 'sid=ada; HttpOnly; Path=/' }).end();
      res.statusCode = isOpen || /sid=ada/.test(req.headers.cookie) || req.headers.authorization === 'Bearer key-of-ada' ? 200 : 401;
      return res.end('{}');
    }
    if (pathname !== '/login' && pathname !== '/token') res.setHeader('set-cookie', ['sid=ada; HttpOnly; Path=/', 'csrftoken=abc; Path=/', 'banner=closed; Path=/']);
    return res.end(PAGES.get(pathname) ?? '');
  }).listen(0);
  await new Promise((done) => server.once('listening', done));
  base = `http://localhost:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server.closeAllConnections();
  server.close();
});

const steps = [{ type: { into: 'Password', text: 'tea' } }, { tap: 'Sign in' }];
const run = async (path, more = {}) => {
  await runStep(driver, normalizeStep({ open: base + path }));
  await runStep(driver, normalizeStep({ type: { into: 'Note', text: 'Two bags of tea' } }));
  return runStep(driver, normalizeStep({ assertExpires: { text: 'Save', ...more } }));
};

test('assertExpires passes a page that says it and keeps what was typed', async () => {
  assert.match((await run('/good')).text, /^the page says "Your session is over\. Sign in to save this", and 1 field is still filled in$/);
  // The old session is back.
  assert.ok((await driver.context.cookies()).some(({ name }) => name === 'sid'));
  await runStep(driver, normalizeStep({ tap: 'Save' }));
  await runStep(driver, normalizeStep({ waitFor: 'Saved' }));
});

test('assertExpires ends a session whose key stands in a header', async () => {
  await driver.context.clearCookies();
  assert.match((await run('/token')).text, /"Please sign in again"/);
});

test('assertExpires finds pages that say nothing, say the wrong thing or drop the text', async () => {
  await assert.rejects(run('/silent'), /does not cope when the session ends before "Save":\nthe server refused it \(POST \S+\/api\/notes answered 401\), and the page does not say a word/);
  await assert.rejects(run('/liar'), /the page says "Your note is saved", although the server refused it/);
  await assert.rejects(run('/emptied'), /"Note" was filled in, and is empty now\nAsk for the password in a dialog/);
});

test('assertExpires signs in again to see whether the text comes back', async () => {
  await assert.rejects(run('/draft'), /leads to the sign-in, and the form is gone\. Add the steps/);
  assert.match((await run('/draft', { steps })).text, /^the page asks for a new sign-in, and 1 field is still filled in afterwards$/);
  await assert.rejects(run('/lost', { steps }), /"Note" was filled in, and is empty after the new sign-in/);
});

test('assertExpires needs a session and a form', async () => {
  isOpen = true;
  try {
    await assert.rejects(run('/good'), /took what "Save" sent without a session/);
  } finally {
    isOpen = false;
  }
  await runStep(driver, normalizeStep({ open: `${base}/good` }));
  await assert.rejects(runStep(driver, normalizeStep({ assertExpires: 'Save' })), /no field for text .* is filled in/);
  assert.throws(() => normalizeStep({ assertExpires: { text: 'Save', steps: [] } }), /steps must sign in again/);
});
