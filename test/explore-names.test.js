import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { compareKnown, withoutMadeUp } from '../src/findings.js';
import { createDriver, parseFlow, runFlow } from '../src/index.js';

const html = (body) => `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Tea</title><body>${body}`;
let loads = 0;
/** As React numbers its ids: others after each load. */
const id = () => `_r_${'abcdefghijk'[loads++ % 11]}_`;
const icon = '<svg width="20" height="20"></svg>';
const pages = {
  '/names': () => html(`<h1>Tea</h1><a href="/names/two">Two</a><button class="Mui css-x${'abcdef'[loads % 6]}q" onclick="void 0">${icon}</button><div id="${id()}"><button onclick="null.menu">Menu</button></div>`),
  '/names/two': () => html(`<h1>Two</h1><button class="Mui css-k${'abcdef'[loads % 6]}9z" onclick="void 0">${icon}</button><p id="${id()}">Green</p>`),
  '/window': () => html(`<h1>Log</h1><button onclick="window.open('/window/log', 'log', 'width=600,height=400')">Show the log</button>`),
  '/window/log': () => html('<h1>Entries</h1><button onclick="opener.postMessage(1, \'*\'); this.after(\' cleared\')">Clear</button><button onclick="null.later">Sort</button>'),
  '/language': () => html(`<h1></h1><button id="de" onclick="KEEP; location.reload()">Deutsch</button><button onclick="menu.hidden = false"></button><div id="menu" hidden><button onclick="null.one"></button><button onclick="null.two"></button></div>
    <script>const isGerman = /de/.test((localStorage.appLanguage ?? '') + document.cookie); const words = isGerman ? ['Tee', 'Deutsch', 'Speisen', 'Kuchen', 'Brot'] : ['Tea', 'Deutsch', 'Menu', 'Cake', 'Bread'];
    [document.querySelector('h1'), ...document.querySelectorAll('button')].forEach((el, i) => { el.textContent = words[i]; });</script>`),
  '/leaving': () => html(`<style>#card { position: absolute; top: 60px; left: 40px; width: 300px; transition: transform .8s linear }</style><button onclick="card.style.transform = 'translateX(-400px)'; this.textContent = 'Closed'">Close</button><p id="card">Welcome to the tea shop</p>`),
  '/required': () => html('<form action="/drawing"><label>Name <input required autofocus></label><button>Send</button></form>'),
  '/drawing': () => html(`<button onclick="g.setAttribute('transform', 'scale(2)')">Zoom in</button><button onclick="i.className = 'fa fa-play'"><i id="i" class="fa fa-pause"></i> Run</button><button onclick="void 0">Dead</button>
    <svg width="100" height="100"><g id="g" transform="scale(1)"><rect width="9" height="9"/></g></svg>`),
};

let keep = '';
let http;
let base;
let driver;
before(async () => {
  http = createServer((req, res) => {
    const page = pages[new URL(req.url, 'http://localhost').pathname];
    res.writeHead(page ? 200 : 404, { 'content-type': 'text/html' }).end(page?.().replace('KEEP', keep) ?? '');
  });
  await new Promise((resolve) => http.listen(0, resolve));
  base = `http://localhost:${http.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(async () => {
  await driver?.stop();
  http.close();
  http.closeAllConnections();
});
const explore = async (path) => {
  const report = await runFlow(driver, parseFlow([{ open: base + path }, { explore: { time: '60s' } }]), { outDir: mkdtempSync(join(tmpdir(), 'os-names-')) });
  return report.steps[1];
};

test('names that a tool made up do not tell one problem from another', () => {
  const same = [
    ['<button class="Mui css-xr3r2o" type="button">', '<button class="Mui css-xhuhkd" type="button">'],
    ['<button class="sc-bdVaJa kPqRst">', '<button class="sc-gsnTZi hYtRew">'],
    ['<a class="nav_link__x7Kq2">', '<a class="nav_link__GlU4n">'],
    ['<a class="_link_1xk2p_12">', '<a class="_link_ab3cd_7">'],
    ['<input id="_r_19_">', '<input id="_r_q_">'],
    ['<input id=":r1a:">', '<input id=":rq:">'],
    ['<b class="svelte-1a2b3c">', '<b class="svelte-z9y8x7">'],
  ];
  for (const [one, other] of same) assert.equal(withoutMadeUp(one), withoutMadeUp(other));
  for (const [one, other] of [['class="card__title"', 'class="card__image"'], ['id="cart"', 'id="menu"'], ['class="_link_1xk2p_12"', 'class="_icon_1xk2p_12"']]) assert.notEqual(withoutMadeUp(one), withoutMadeUp(other));
  const { isKnown, gone } = compareKnown({ file: 'known.txt', lines: [`no name: ${same[0][0]}`] }, [`no name: ${same[0][1]}`]);
  assert.ok(isKnown(`no name: ${same[0][1]}`));
  assert.deepEqual(gone, []);
});

test('explore finds a button again whose box has another id after each load, and lists the same button once', async () => {
  const { error, flows } = await explore('/names');
  assert.match(error, /^found 2 problems:/);
  assert.match(error, /no name for screen readers: button .*\n {3}at \/names, and 1 more place/);
  assert.match(error, /'menu'/);
  assert.doesNotMatch(error, /it was gone/);
  assert.equal(flows.length, 2);
});

test('a window that the page opened keeps the page that it talks to', async () => {
  const { error, flows } = await explore('/window');
  assert.match(error, /^found 1 problem:\n1\. error in the page: .*'later'/);
  assert.match(flows[0].flow, /open: .*\/window\n[\s\S]*Show the log[\s\S]*Sort/);
});

test('a drawing that zooms and an icon that changes are no buttons that do nothing', async () => {
  const { ok, output, error } = await explore('/drawing');
  assert.ok(ok, error);
  assert.match(output, /Nothing seemed to happen: \/drawing > tap "Dead"$/m);
});

test('after another language was chosen, explore goes on in the first one', async () => {
  for (const way of ["localStorage.appLanguage = 'de'", "document.cookie = 'NEXT_LOCALE=de'"]) {
    keep = way;
    const { error } = await explore('/language');
    assert.match(error, /'one'/, way);
    assert.match(error, /'two'/, way);
    assert.doesNotMatch(error, /it was gone/, way);
  }
});

test('a card on its way out of the page is not cut off', async () => {
  const { ok, error } = await explore('/leaving');
  assert.ok(ok, error);
});

test('a form that the browser refuses to send did something', async () => {
  const { output } = await explore('/required');
  assert.doesNotMatch(output, /\/required > tap/);
});
