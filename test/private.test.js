import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { holds } from '../src/signs-out.js';

const html = (body) => `<!doctype html><html lang="en"><title>Tea shop</title><meta name="viewport" content="width=device-width"><h1>Tea shop</h1>${body}`;
/** An app that keeps its key in localStorage, and asks with it. */
const app = (ask) => html(`<div id="app"></div><script>
  const headers = { authorization: 'Bearer ' + localStorage.getItem('who'), 'content-type': 'application/json' };
  (${ask}).then((answer) => answer.json()).then((data) => { app.textContent = data.text ?? 'Not yours'; });
</script>`);
const PAGES = {
  '/app/right': app("fetch('/api/right/7', { headers })"),
  '/app/wrong': app("fetch('/api/wrong/7', { headers })"),
  '/app/slow': app("new Promise((done) => setTimeout(done, 1000)).then(() => fetch('/api/right/7', { headers }))"),
  '/app/open': app("fetch('/api/open/7', { headers })"),
  '/app/graph': app("fetch('/graphql', { method: 'POST', headers, body: JSON.stringify({ query: 'query Order { order(id: 7) { text } }' }) })"),
  '/app/parts': app("fetch('/api/wrong/7', { headers }).then(async (answer) => { const { text } = await answer.json(); return { json: async () => ({ text: text && text.toUpperCase() }) }; })"),
};
let server;
let base;
let driver;
const asked = [];
before(async () => {
  server = createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    const who = /Bearer (\w+)/.exec(req.headers.authorization)?.[1] ?? /who=(\w+)/.exec(req.headers.cookie)?.[1];
    const isKnown = who === 'ada' || who === 'ben';
    const say = (status, text, type = 'text/html') => res.writeHead(status, { 'content-type': type }).end(text);
    const give = (isAllowed) => (isAllowed ? say(200, '{"text":"Order for Ada Lee"}', 'application/json') : say(403, '{}', 'application/json'));
    asked.push(`${req.method} ${req.url} ${who}`);
    if (req.url === '/api/right/7') return give(who === 'ada');
    if (req.url === '/api/wrong/7' || req.url === '/graphql') return give(isKnown);
    if (req.url === '/api/open/7') return give(true);
    if (req.url === '/order/right') return who === 'ada' ? say(200, html('<p>Order for <b>Ada Lee</b></p><p>Assam, 3 bags</p>')) : say(403, html('<p>Not yours</p>'));
    if (req.url === '/order/wrong') return isKnown ? say(200, html('<p>Assam, 3 bags</p>')) : say(302, '');
    return say(200, PAGES[req.url] ?? html('<p>Welcome</p>'));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(async () => {
  await driver?.stop();
  server?.close();
});
const run = (step) => runStep(driver.front ?? driver, normalizeStep(step), {});
const signIn = async (name, key) => {
  await run({ person: name });
  await run({ open: base });
  await driver.front.page.evaluate((who) => {
    document.cookie = `who=${who}; path=/`;
    localStorage.setItem('who', who);
  }, key);
};
const check = async (path, step = 'Order for Ada Lee') => {
  await run({ open: base + path });
  try {
    return (await run({ assertPrivate: step })).text;
  } catch (err) {
    return err.message.replaceAll(base, '');
  }
};

test('a text is found in the values of an answer and in a page', () => {
  assert.equal(holds('{"a":[{"b":"Order for J\\u00fcrgen"}]}', 'for Jürgen'), true);
  assert.equal(holds('{"text":1}', 'text'), false);
  assert.equal(holds('<p>Order\n  7</p>', 'Order 7'), true);
});

test('with one person, somebody who is not signed in asks for it', async () => {
  await signIn('Ada', 'ada');
  assert.equal(await check('/app/right'), 'tried 1 request as somebody who is not signed in');
  assert.equal(await check('/app/slow'), 'tried 1 request as somebody who is not signed in', 'the data of the page comes late');
  assert.equal(await check('/app/open'), '"Order for Ada Lee" is not private:\nthe server gives it to somebody who is not signed in, who asks for GET /api/open/7\nCheck on the server whose it is each time somebody asks');
  assert.match(await check('/app/right', 'Order for Ben'), /^"Order for Ben" is not on this page/);
  assert.match(await check('/app/parts', 'ORDER FOR'), /^no answer of the server has this text word for word/);
  await assert.rejects(run({ assertPrivate: { text: 'ORDER FOR', from: 'Ben' } }), /Ben has not opened a page in this flow yet/);
});

test('another person with a session of their own must not get it, from the page or from the server', async () => {
  await signIn('Ben', 'ben');
  await run({ person: 'Ada' });
  assert.equal(await check('/app/right'), 'tried 1 request as somebody who is not signed in and as Ben');
  assert.equal(await check('/order/right', 'Assam, 3 bags'), 'tried 1 request as somebody who is not signed in and as Ben');
  const wrong = '"Assam, 3 bags" is not private:\nthe server gives it to Ben, who asks for GET /order/wrong\n/order/wrong shows it to Ben\nCheck on the server whose it is each time somebody asks';
  assert.equal(await check('/order/wrong', 'Assam, 3 bags'), wrong);
  assert.match(await check('/app/wrong'), /:\nthe server gives it to Ben, who asks for GET \/api\/wrong\/7\n\/app\/wrong shows it to Ben\n/);
  assert.match(await check('/app/graph'), /:\nthe server gives it to Ben, who asks for POST \/graphql\n/);
  assert.match(await check('/app/parts', { text: 'ORDER FOR ADA LEE', from: 'ben' }), /:\n\/app\/parts shows it to Ben\n/);
  assert.equal(await check('/order/wrong', { text: 'Assam, 3 bags', except: '/order/wrong' }), 'tried 1 request as somebody who is not signed in and as Ben');
  assert.equal(await driver.front.page.locator('p').first().textContent(), 'Assam, 3 bags', 'the page of the flow stays as it is');
});

test('it needs a text, and names of people', () => {
  assert.throws(() => normalizeStep({ assertPrivate: '' }), /needs a text of the page/);
  assert.throws(() => normalizeStep({ assertPrivate: { text: 'Order', from: [] } }), /from must be the name of a person/);
});
