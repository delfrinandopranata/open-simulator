import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const page = (style, body) => `<!doctype html><html lang="en"><title>Shop</title><style>body { margin: 0 } ${style}</style>${body}</html>`;
const TALL = '<div style="height: 3000px">Teas</div>';
const PAGES = new Map([
  ['/good', page('.hero { width: 100% } .drawn { overflow-y: scroll; scrollbar-color: #888 transparent } .own { overflow-y: scroll } .own::-webkit-scrollbar { width: 8px } .frame { width: 200px; overflow: hidden } .behind { width: 220px; overflow-y: scroll } .list { overflow: auto; height: 90px }', `<div class="drawn">Part 1</div><div class="own">Part 2</div><div class="frame"><div class="behind">Part 3</div></div><div class="hero">Welcome</div><div class="list">${TALL}</div>${TALL}`)],
  ['/wide', page('.hero { width: 100vw }', `<div class="hero"><p>Welcome</p></div>${TALL}`)],
  // Nothing can be moved here, and a page that fits the window has no bar.
  ['/held', page('html { overflow-x: clip } .hero { width: 100vw }', `<div class="hero">Welcome</div>${TALL}`)],
  ['/short', page('.hero { width: 100vw }', '<div class="hero">Welcome</div>')],
  ['/boxes', page('.menu { overflow: scroll; height: 90px } .list { overflow: auto; width: 300px; height: 90px }', `<div class="menu">Open</div><div class="list"><div style="width: 300px">${TALL}</div></div>`)],
  ['/kept', '<!doctype html><title>Shop</title><body style="margin: 0"><div id="t"></div><script>t.textContent = localStorage.who + sessionStorage.tab + document.cookie; if (!localStorage.who) { localStorage.who = "Ada"; sessionStorage.tab = "7"; document.cookie = "a=1"; } else t.style.cssText = "width: 100vw; height: 3000px";</script>'],
]);
let server, home, driver;
before(async () => {
  server = createServer((req, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(PAGES.get(req.url) ?? ''));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(async () => {
  await driver.stop();
  server.close();
});
const check = async (path, step = 'assertScrollbars') => {
  await driver.open(home + path);
  return runStep(driver, normalizeStep(step), {});
};

test('pages that leave room for scrollbars, or cannot be moved, pass', async () => {
  for (const path of ['/good', '/held', '/short']) assert.equal((await check(path)).text, 'the page fits beside scrollbars that are 15 px wide', path);
});

test('a page that moves sideways because of the scrollbar is found', async () => {
  await assert.rejects(check('/wide'), /15 px wide:\nthe page moves 15 px sideways, because this sticks out: <div\.hero> "Welcome"\n.*100vw/);
  await check('/wide', { assertScrollbars: { except: ['hero'] } });
});

test('boxes with a bar that has nothing to scroll, or that needs a second one, are found', async () => {
  await assert.rejects(check('/boxes'), /\n<div\.menu> "Open" shows an empty scrollbar at its side\n<div\.menu> "Open" shows an empty scrollbar at its bottom\n<div\.list> "Teas" gets a second scrollbar at its bottom, for 15 px\n/);
});

test('the page is the one that the person sees, with what the browser keeps', async () => {
  await assert.rejects(check('/kept'), /sticks out: <div#t> "Ada7a=1"/);
});

test('phones lay their scrollbars over the page', async () => {
  const phone = await createDriver('browser', { device: 'Pixel 7' });
  try {
    await phone.open(`${home}/wide`);
    await assert.rejects(runStep(phone, normalizeStep('assertScrollbars'), {}), /phones lay scrollbars over the page/);
  } finally {
    await phone.stop();
  }
});
