import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const FIELDS = '<label>Name <input id="name"></label><div contenteditable aria-label="Note">Hello</div><x-field></x-field><script>customElements.define("x-field", class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: "open" }).innerHTML = "<input aria-label=Inner>"; } });</script>';
const page = (body, script) => `<!doctype html><html lang="en"><title>Mail</title><h1>Mail</h1><p id="t"></p>${body}<script>${script}</script></html>`;
const PAGES = {
  '/none': page(FIELDS, 'let n = 0; setInterval(() => { t.textContent = "Seconds: " + n++; }, 100); onkeydown = (e) => { if (e.key === "Escape") document.body.append("Closed"); };'),
  // It looks at the tag of what has the cursor only, as many pages do.
  '/naive': page(FIELDS, 'onkeydown = (e) => { if (e.target.tagName === "INPUT") return; if (e.key === "c") t.textContent = "New mail"; if (e.key === "/") { e.preventDefault(); document.getElementById("name").focus(); } };'),
  '/good': page(FIELDS, 'onkeydown = (e) => { const el = e.composedPath()[0]; if (e.ctrlKey || e.metaKey || el.isContentEditable || el.matches?.("input")) return; if (e.key === "c") t.textContent = "New mail"; };'),
  '/delete': page('', 'onkeydown = (e) => { if (e.key === "d") fetch("/mails/3", { method: "DELETE" }); if (e.key === "h") location.href = "/home"; };'),
};
let server, home, driver;
let deleted = 0;
before(async () => {
  server = createServer((req, res) => {
    if (req.method === 'DELETE') deleted++;
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(PAGES[req.url] ?? page('', ''));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(async () => {
  await driver.stop();
  server.close();
});
const check = async (path, step = 'assertShortcuts') => {
  await driver.open(home + path);
  return runStep(driver, normalizeStep(step), {});
};

test('a page without single keys passes, although a clock runs on it', async () => {
  assert.equal((await check('/none')).text, 'no single key does anything');
});

test('keys that act alone, while somebody types and with ctrl are found', async () => {
  await assert.rejects(check('/naive'), (err) => {
    assert.match(err.message, /^single keys do something that people may not want:\n/);
    assert.match(err.message, /\nc alone: "New mail" shows\n/);
    assert.match(err.message, /\nc typed into an editor: "New mail" shows\n/);
    assert.match(err.message, /\nc typed into a field of a web component: "New mail" shows\n/);
    assert.match(err.message, /\nctrl\+c, which copies: "New mail" shows\n/);
    assert.match(err.message, /\n\/ alone: the cursor goes to "Name"\n/);
    assert.doesNotMatch(err.message, /typed into a text field/);
    return true;
  });
});

test('keys that are there on purpose may act alone, and nowhere else', async () => {
  assert.equal((await check('/good', { assertShortcuts: { keys: 'c' } })).text, 'c does nothing while somebody types or copies');
  await assert.rejects(check('/good'), /:\nc alone: "New mail" shows\nPeople who dictate/);
  await assert.rejects(check('/naive', { assertShortcuts: { keys: ['c', '/'], except: ['web component'] } }), /want:\nc typed into an editor: .*\nctrl\+c, which copies: .*\n(\/ typed.*\n)*People/);
});

test('a key that leads away or deletes something is found, and nothing is deleted', async () => {
  await assert.rejects(check('/delete'), /\nd alone: it sends DELETE \S+\/mails\/3\n(ctrl\+d.*\n)h alone: it leads to \S+\/home\n/);
  assert.equal(deleted, 0);
});

test('what the step cannot take is refused', () => {
  for (const keys of [[], ['ctrl+k'], ' ']) assert.throws(() => normalizeStep({ assertShortcuts: { keys } }), /each a single letter/);
  assert.deepEqual(normalizeStep({ assertShortcuts: { keys: 1 } }).keys, ['1']);
});
