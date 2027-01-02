import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const AREA = '<div id="area"><b>Drop photos here</b></div>';
const PICKER = '<label>Or choose one <input id="pick" type="file"></label>';
const TAKES = 'area.ondragover = (e) => { e.preventDefault(); area.className = "over"; }; area.ondrop = (e) => { e.preventDefault(); area.className = ""; says.textContent = e.dataTransfer.files[0].name; };';
const LEAVES = 'area.ondragleave = () => { area.className = ""; };';
const SAFE = 'for (const kind of ["dragover", "drop"]) addEventListener(kind, (e) => e.preventDefault());';
const page = (html, script) => `<!doctype html><html lang="en"><title>Photos</title><style>#area { height: 200px; width: 300px; border: 2px dashed gray } #area.over { background: gold } input { display: block }</style><h1>Your photos</h1>${html}<p id="says"></p><script>${script}</script></html>`;
const PAGES = new Map([
  ['/good', page(AREA + PICKER, TAKES + LEAVES + SAFE)],
  ['/lost', page(AREA + PICKER, TAKES + LEAVES)],
  ['/plain', page(AREA + PICKER, TAKES.replace('area.className = "over";', '') + SAFE)],
  ['/stuck', page(AREA + PICKER, TAKES + SAFE)],
  ['/only', page(AREA, TAKES + LEAVES + SAFE)],
  ['/opens', page(AREA, `${TAKES}${LEAVES}${SAFE} area.onclick = () => Object.assign(document.createElement("input"), { type: "file" }).click();`)],
  ['/silent', page(AREA + PICKER, TAKES.replace(/says.*?;/, '') + LEAVES + SAFE)],
  ['/none', page(AREA + PICKER, '')],
]);
let server, home, driver;
before(async () => {
  server = createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(PAGES.get(req.url) ?? '');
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
  return (await runStep(driver, normalizeStep({ assertDrops: { text: 'Drop photos here', file: 'test/fixtures/photo.png', ...more } }), {})).text;
};

test('an area that takes a file, shows it and takes care of what falls beside it passes', async () => {
  assert.match(await check('/good'), /takes photo\.png, and the browser opens none that falls beside it/);
  assert.equal(await driver.page.textContent('#says'), 'photo.png');
  await check('/opens');
});

test('a page that leaves a file beside the area to the browser is found', async () => {
  await assert.rejects(check('/lost'), /a file that falls beside "Drop photos here", such as at \d+,\d+, is not taken: the browser opens it/);
  await check('/lost', { except: ['the browser opens it'] });
});

test('an area that shows nothing while a file is over it, or goes on showing it, is found', async () => {
  await assert.rejects(check('/plain'), /nothing shows that "Drop photos here" takes the file/);
  await assert.rejects(check('/stuck'), /goes on looking as if a file were over it/);
});

test('an area without another way, without a word afterwards, or that takes nothing is found', async () => {
  await assert.rejects(check('/only'), /files can only be dragged here/);
  await assert.rejects(check('/silent'), /nothing on the page changes when photo\.png is dropped/);
  await assert.rejects(check('/none'), /takes no dropped files/);
  assert.throws(() => normalizeStep({ assertDrops: 'Drop photos here' }), /needs file/);
});
