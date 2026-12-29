import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const LONG = 'Tea from small farms, picked by hand and sent to you in a week. '.repeat(9);
const PIC = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'/>";
const PAGES = {
  '/good': `<html lang="en"><title>Tea</title><h1>Tea</h1><h2>Green</h2><h3>Sencha</h3><h2>Black</h2><p>${LONG}</p>
    <img alt="A cup of tea" src="${PIC}"><img alt="" src="${PIC}"><img role="presentation" src="${PIC}"><img aria-label="A pot" src="${PIC}">
    <div aria-hidden="true"><img src="${PIC}"><button tabindex="-1">x</button><button disabled>y</button><button style="display:none">z</button></div>
    <img src="${PIC}" style="display:none"><iframe title="Map" srcdoc="<img src=x width=20 height=20>"></iframe>
    <span id="name">Total</span><p role="group" aria-labelledby="name gone">3</p><svg role="img" width="20" height="20"><title>Chart</title></svg><h2><img alt="Offers" src="${PIC}"></h2>
    <img id="late" src="${PIC}"><script>setTimeout(() => (document.getElementById('late').alt = 'Leaves'), 700)</script>`,
  '/bad': `<h1>Tea</h1><h3>Sencha</h3><h2> </h2><p><img class="hero" src="/tea.jpg?token=t0ken" width="20" height="20"></p><p><img alt="IMG_2041.jpg" src="${PIC}"></p><p><img alt="image" src="${PIC}"></p>
    <p><span role="img" class="star" style="display:inline-block;width:20px;height:20px"></span></p><iframe src="about:blank" name="map"></iframe>
    <div aria-hidden="true" class="menu"><a href="/a">Prices</a></div><p role="group" id="sum" aria-labelledby="gone">3</p><div id="host"></div>
    <script>document.getElementById('host').attachShadow({ mode: 'open' }).innerHTML = '<img class="inner" width="20" height="20">'</script>`,
  '/flat': `<html lang="en"><title>Tea</title><p>${LONG}</p>`,
  '/left': `<html lang="en"><title>Чай</title><h1>Чай</h1><p>Чай с маленьких ферм, собранный вручную и отправленный вам за неделю</p>`,
  '/odd': '<html lang="english_us"><title>Tea</title><h1>Tea</h1>',
};

let server;
let driver;
let base;
const run = (step) => runStep(driver, normalizeStep(step, 'step'));
before(async () => {
  server = createServer((req, res) => {
    const page = PAGES[req.url.split('?')[0]];
    res.writeHead(page ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(page && `<!doctype html>${page}`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.close();
});

test('a page that says everything passes, also when a part comes late', async () => {
  await run({ open: `${base}/good` });
  assert.deepEqual(await run('assertScreenReader'), {});
});

test('what a screen reader leaves out is listed with its place and what to write', async () => {
  await run({ open: `${base}/bad` });
  const err = await run('assertScreenReader').then(() => assert.fail('passed'), (error) => error);
  const [first, ...lines] = err.message.split('\n');
  assert.equal(first, '12 things go wrong for people who hear the page with a screen reader:', err.message);
  const wanted = [
    /^<html> has no lang, .*<html lang="en">$/, /^the page has no <title>/,
    /^<h3> at \d+,\d+: a heading of level 3 right after one of level 1\. Level 2 is missing/, /^<h2> at \d+,\d+: an empty heading$/,
    /^<img class="hero" src="\/tea\.jpg"> at \d+,\d+: a picture without alt/, /^<img src="data:\.\.\."> at .*: alt="IMG_2041\.jpg" does not say/, /: alt="image" does not say/,
    /^<span class="star"> at .*: a picture \(role="img"\) without aria-label/, /^<iframe src="about:blank" name="map"> at .*: a frame without title/,
    /^<a href="\/a"> at .*: the Tab key stops here, but <div class="menu"> around it has aria-hidden="true", which keeps a screen reader silent$/,
    /^<p id="sum"> at .*: aria-labelledby names "gone", which the page does not have$/, /^<img class="inner"> at .*: a picture without alt/,
  ];
  wanted.forEach((line) => assert.ok(lines.some((l) => line.test(l)), `${line} is not in\n${err.message}`));
  assert.doesNotMatch(err.message, /t0ken/);
  const except = ['lang', '<title>', 'heading', 'alt', 'role="img"', 'frame', 'aria-hidden', '"gone"'];
  assert.deepEqual(await run({ assertScreenReader: { except } }), {});
});

test('a long page without headings, and a language that does not fit', async () => {
  for (const [page, why] of [['flat', /1 thing goes wrong .*\nthe page has \d+ words and no heading/], ['left', /<html lang="en"> does not fit the page, whose letters are mostly Cyrillic$/], ['odd', /<html lang="english_us"> is no language/]]) {
    await run({ open: `${base}/${page}` });
    await assert.rejects(run('assertScreenReader'), why);
  }
});
