import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { judgeEnter } from '../src/enters.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const page = (html, script = '') => `<!doctype html><html lang="en"><title>Sign in</title><h1>Your shop</h1>${html}<p id="says"></p><script>const send = () => fetch('/api/in', { method: 'POST' }).then(() => { says.textContent = 'Welcome'; }, () => { says.textContent = 'Failed'; }); ${script}</script></html>`;
const FIELDS = '<label>Email <input id="email" type="email"></label><label>Password <input id="password" type="password"></label>';
const PAGES = new Map([
  ['/form', page(`<form id="form">${FIELDS}<button>Sign in</button></form>`, 'form.onsubmit = (e) => { e.preventDefault(); send(); };')],
  ['/plain', page(`<form action="/in">${FIELDS}<input type="submit" value="Sign in"></form>`)],
  ['/loose', page(`<div>${FIELDS}<button id="b">Sign in</button></div>`, 'b.onclick = send;')],
  ['/keys', page(`<div>${FIELDS}<button id="b">Sign in</button></div>`, 'b.onclick = send; for (const one of [email, password]) one.onkeydown = (e) => { if (e.key === "Enter") send(); };')],
  ['/eye', page(`<form id="form">${FIELDS}<button id="eye">Show password</button><button>Sign in</button></form>`, 'eye.onclick = (e) => { e.preventDefault(); password.type = "text"; }; form.onsubmit = (e) => { e.preventDefault(); send(); };')],
  ['/twice', page(`<form id="form">${FIELDS}<button>Sign in</button></form>`, 'form.onsubmit = (e) => { e.preventDefault(); send(); }; password.onkeydown = (e) => { if (e.key === "Enter") send(); };')],
  ['/button', page(`<form id="form">${FIELDS}<button type="button" id="b">Sign in</button></form>`, 'b.onclick = send;')],
  ['/tags', page(`<form id="form"><label>Tags <input id="tags"></label><label>Note <textarea></textarea></label><label>Town <input list="towns"></label><datalist id="towns"></datalist><button>Sign in</button></form>`, 'tags.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); says.textContent += tags.value; } };')],
  ['/off', page(`<form id="form">${FIELDS}<button disabled>Sign in</button></form>`)],
]);
let server, home, driver;
let asked = 0;
before(async () => {
  server = createServer((req, res) => {
    const html = PAGES.get(req.url);
    if (!html && req.url !== '/favicon.ico') asked++;
    res.setHeader('content-type', html ? 'text/html; charset=utf-8' : 'application/json');
    res.end(html ?? '{}');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(async () => {
  await driver.stop();
  server.closeAllConnections();
  server.close();
});
const check = async (path, more = {}) => {
  await driver.open(home + path);
  return (await runStep(driver, normalizeStep({ assertEnter: { text: 'Sign in', ...more } }), {})).text;
};

test('a form that Enter sends passes, and nothing reaches the server', async () => {
  asked = 0;
  for (const path of ['/form', '/plain', '/keys']) assert.match(await check(path), /Enter does the same as .*Sign in.* in 2 fields/, path);
  assert.equal(asked, 0);
  assert.equal(await driver.page.title(), 'Sign in');
  await driver.open(`${home}/form`);
  await runStep(driver, normalizeStep({ assertEnter: 'Sign in' }), {});
  await driver.page.click('button');
  await driver.page.waitForFunction(() => document.querySelector('#says').textContent === 'Welcome');
});

test('fields where Enter does nothing are found', async () => {
  await assert.rejects(check('/loose'), /Enter does nothing in "Email", "Password"\. Put the fields and the button into a <form>/);
  await assert.rejects(check('/button'), /Enter does nothing in "Email", "Password"\. Make the button one with type="submit"/);
  await check('/loose', { except: ['does nothing'] });
});

test('Enter that presses another button, or sends twice, is found', async () => {
  await assert.rejects(check('/eye'), /Enter in "Email", "Password" presses "Show password"\. Give that button type="button"/);
  await assert.rejects(check('/twice'), /Enter in "Password" sends twice/);
});

test('fields that keep Enter for themselves are no finding, and a button that is off is told', async () => {
  assert.equal(await check('/tags'), 'the fields keep Enter for themselves');
  await assert.rejects(check('/off', { timeout: 1000 }), /switched off|disabled/);
  assert.deepEqual(judgeEnter([{ name: 'Tags', hits: [{ kind: 'taken' }], sent: [] }]), { nothing: [], wrong: [], twice: [], works: 0 });
});
