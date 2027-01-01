import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let server, home, body, driver;
const sent = [];
before(async () => {
  server = createServer((req, res) => {
    if (req.url !== '/') sent.push(`${req.method} ${req.url}`);
    res.setHeader('content-type', 'text/html; charset=utf-8').end(`<!doctype html><html lang="en"><title>Chat</title><meta name="viewport" content="width=device-width">${body}</html>`);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(async () => {
  await driver?.stop();
  server?.closeAllConnections();
  server?.close();
});
const check = async (html, more) => {
  body = html;
  sent.length = 0;
  await driver.open(home);
  return runStep(driver, normalizeStep({ assertComposes: more ? { text: 'Message', ...more } : 'Message' })).then(({ text }) => text, (err) => err.message);
};
const FIELD = '<textarea id="f" aria-label="Message"></textarea>';
/** A chat that puts a message into its list when this is true for the key. */
const chat = (when, { field = FIELD, send = "list.append(Object.assign(document.createElement('li'), { textContent: f.value ?? f.innerText })); if ('value' in f) f.value = ''; else f.textContent = '';" } = {}) => `<ul id="list"></ul>${field}<script>f.onkeydown = (event) => { if (${when}) { event.preventDefault(); ${send} } };</script>`;
const GOOD = '"日本" was written as on a Japanese keyboard, and Enter only took it';
const ADVICE = "Leave it out with if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) return";

test('a field that leaves out the Enter of the keyboard passes, and keeps its text', async () => {
  assert.equal(await check(chat("event.key === 'Enter' && !event.isComposing && event.keyCode !== 229")), GOOD);
  assert.equal(await check(chat("event.key === 'Enter' && !event.isComposing && event.keyCode !== 229", { field: '<textarea id="f" aria-label="Message">A draft</textarea>' })), GOOD);
  assert.deepEqual(await driver.page.evaluate(() => [f.value, list.children.length]), ['A draft', 0]);
  // A plain form waits for the real key, and a field can look for suggestions with each letter.
  assert.equal(await check('<form action="/search"><input name="q" id="f" aria-label="Message"></form><script>f.oninput = () => fetch("/hints?q=" + f.value);</script>'), GOOD);
  assert.ok(sent.length && sent.every((one) => one.startsWith('GET /hints')), sent.join());
});

test('a field that sends with every Enter is found, whatever it does then', async () => {
  const all = "event.key === 'Enter'";
  assert.equal(await check(chat(all)), `"Message" does not work for people who write Japanese or Chinese:\nthe Enter that only takes a word of the keyboard puts "日本" on the page, empties the field. ${ADVICE}`);
  assert.match(await check(chat(all, { field: '<div id="f" contenteditable="true" role="textbox" aria-label="Message"></div>' })), /puts "日本" on the page, empties the field\./);
  assert.match(await check(chat(all, { send: "fetch('/api/messages', { method: 'POST' });" })), /the keyboard sends POST \/api\/messages\./);
  assert.match(await check(chat(all, { send: "location.href = '/search?q=' + f.value;" })), /the keyboard leaves the page/);
  assert.equal(await check(chat(all), { except: ['only takes a word'] }), GOOD);
});

test('a field that goes by isComposing alone is found for Safari', async () => {
  assert.equal(await check(chat("event.key === 'Enter' && !event.isComposing")), `"Message" does not work for people who write Japanese or Chinese:\nin older versions of Safari, the Enter that only takes a word of the keyboard puts "日本" on the page, empties the field, since event.isComposing is false there by then. ${ADVICE}`);
});

test('a field that changes the text while it is written is found', async () => {
  assert.match(await check(`${FIELD}<script>f.oninput = () => { f.value = f.value + ' '; };</script>`), /"日本" becomes ".+"\. Do not change the text between compositionstart and compositionend/);
  assert.match(await check(`${FIELD}<script>f.oninput = () => { f.value = f.value.replace(/[^a-z ]/gi, ''); };</script>`), /"日本" becomes nothing\./);
});
