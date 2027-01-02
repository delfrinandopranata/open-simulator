import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const page = (script) => `<!doctype html><html lang="en"><title>Chat</title><style>body { margin: 0 } #list { height: 400px; overflow-y: auto } #list p { margin: 0; height: 40px } .plain { overflow-anchor: none }</style>
<div id="list"></div><label>Message <input id="message"></label><script>
const entry = (n) => { const p = document.createElement('p'); p.textContent = n; return p; };
const all = Array.from({ length: 60 }, (_, i) => 'Entry ' + i);
list.append(...all.map(entry));
const toEnd = () => { list.scrollTop = list.scrollHeight; };
const isAtEnd = () => list.scrollHeight - list.clientHeight - list.scrollTop < 50;
let seen = 0;
const news = setInterval(async () => { const { count } = await (await fetch('/api/count')).json(); if (seen && count > seen) came(); seen = count; }, 100);
${script}</script></html>`;
const PAGES = new Map([
  ['/good', page('toEnd(); const came = () => { const was = isAtEnd(); list.append(entry("Hello")); if (was) toEnd(); };')],
  ['/yanks', page('const came = () => { list.append(entry("Hello")); toEnd(); };')],
  ['/behind', page('toEnd(); const came = () => list.append(entry("Hello"));')],
  ['/top', page('list.className = "plain"; const came = () => list.prepend(entry("Hello"));')],
  ['/anchored', page('const came = () => list.prepend(entry("Hello"));')],
  ['/redraws', page('const came = () => { const text = document.body.querySelector("label"); text.outerHTML = text.outerHTML; list.append(entry("Hello")); };')],
  ['/closes', page('list.insertAdjacentHTML("beforebegin", "<details open><summary>Filter</summary>All</details>"); const came = () => { document.querySelector("details").open = false; list.append(entry("Hello")); };')],
  ['/drawn', page('list.style.overflow = "hidden"; const came = () => { list.append(entry("Hello")); toEnd(); };')],
  ['/short', page('const came = () => { list.append(Object.assign(document.createElement("div"), { style: "height: 40px" })); };')],
  ['/never', page('const came = () => {};')],
]);
let server, home, driver;
let count = 1;
before(async () => {
  server = createServer((req, res) => {
    const html = PAGES.get(req.url);
    if (req.url === '/api/news') count++;
    res.setHeader('content-type', html ? 'text/html; charset=utf-8' : 'application/json');
    res.end(html ?? JSON.stringify({ count }));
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
const check = async (path, { scroll, type, once = 'Hello', ...more } = {}) => {
  await driver.open(home + path);
  if (scroll !== undefined) await driver.page.evaluate((top) => { document.querySelector('#list').scrollTop = top; }, scroll);
  if (type) await runStep(driver, normalizeStep({ type: { text: type, into: 'Message' } }), {});
  await new Promise((resolve) => setTimeout(resolve, 300));
  return (await runStep(driver, normalizeStep({ assertStaysPut: { meanwhile: [{ request: `${home}/api/news` }], ...(once && { once }), ...more } }), {})).text;
};

test('a chat that goes on at its end, and keeps the place of who reads further up, passes', async () => {
  assert.match(await check('/good'), /the end of the list stays in view/);
  assert.match(await check('/good', { scroll: 800, type: 'Half a' }), /what was on the screen stays where it was, and what was typed or open is still there/);
  assert.match(await check('/anchored', { scroll: 800, once: '' }), /stays where it was/);
  assert.match(await check('/short', { scroll: 800, once: '' }), /stays where it was/, 'a list that draws only what shows');
});

test('a list that jumps or moves what somebody reads is found', async () => {
  await assert.rejects(check('/yanks', { scroll: 800 }), /what was on the screen moves \d+ px up, such as "Entry \d+"/);
  await assert.rejects(check('/top', { scroll: 800 }), /moves 40 px down, such as "Entry \d+"/);
  await assert.rejects(check('/drawn', { scroll: 800 }), /moves \d+ px up/, 'a list whose scrollbar a script draws');
  await check('/top', { scroll: 800, except: ['px down'] });
});

test('a new message that stays below what shows is found', async () => {
  await assert.rejects(check('/behind'), /the list stood at its end, and "Hello" comes below what shows/);
});

test('a page that empties a field, takes the cursor away or closes something is found', async () => {
  await assert.rejects(check('/redraws', { type: 'Half a' }), /the cursor is gone from "Message"\nwhat was typed into "Message" is gone or changed\nDraw only what is new/);
  await assert.rejects(check('/closes'), /"Filter" was open, and is closed/);
});

test('without news, or without anybody who reads, the step says so', async () => {
  await assert.rejects(check('/never', { scroll: 800, timeout: 1000 }), /"Hello" did not come to the page within 1 seconds/);
  await assert.rejects(check('/anchored'), /nobody reads or types here yet/);
  assert.throws(() => normalizeStep({ assertStaysPut: {} }), /needs meanwhile/);
  assert.throws(() => normalizeStep({ assertStaysPut: { meanwhile: [{ tap: 'Send' }] } }), /meanwhile cannot take tap/);
});
