import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let server, home, body;
const drivers = {};
before(async () => {
  server = createServer((req, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(`<!doctype html><html lang="en"><title>Tea</title><meta name="viewport" content="width=device-width"><style>body { margin: 0 } .bar { left: 0; right: 0; background: #fff; box-sizing: border-box }</style>${body}</html>`));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}`;
  for (const device of ['Pixel 9', 'Desktop Chrome']) drivers[device] = await createDriver('browser', { device });
});
after(async () => {
  for (const driver of Object.values(drivers)) await driver.stop();
  server?.closeAllConnections();
  server?.close();
});
const check = async (html, more, device = 'Pixel 9') => {
  body = html;
  const driver = drivers[device];
  await driver.open(home);
  return runStep(driver, normalizeStep(more ? { assertBars: more } : 'assertBars')).then(({ text }) => text, (err) => err.message);
};
/** A page with a bar at the top and one at the bottom, each as high as this, and room for them above and below the text. */
const page = ({ top = 60, bottom = 60, above = top, below = bottom, kind = 'fixed', last = '<div style="height:60px"><button>Pay now</button></div>' } = {}) => `${top ? `<header class="bar" style="position:${kind};top:0;height:${top}px">Shop</header>` : ''}<main style="padding:${above}px 0 ${below}px"><h1 style="margin:0;height:60px">Teas</h1>${Array.from({ length: 60 }, (_, i) => `<p>Tea ${i}</p>`).join('')}${last}</main>${bottom ? `<nav class="bar" id="tabs" style="position:fixed;bottom:0;height:${bottom}px">Home</nav>` : ''}`;
const WRONG = 'bars that stay in their place are in the way:\n';

test('bars with room for them pass, on a phone and on a desktop', async () => {
  assert.match(await check(page()), /^2 bars hide nothing for good and leave at least \d\d% of the screen free$/);
  assert.match(await check(page(), undefined, 'Desktop Chrome'), /^2 bars hide nothing for good/);
  assert.match(await check(page({ bottom: 0, kind: 'sticky', above: 0 })), /^the bar hides nothing for good and leaves at least 8\d%/);
  assert.equal(await check(page({ top: 0, bottom: 0 })), 'no bar stays in its place on this page');
  assert.deepEqual(await drivers['Pixel 9'].page.evaluate(() => [innerWidth > innerHeight, scrollY]), [false, 0], 'the phone is as before');
});

test('what lies behind a bar at the end or the start of the page is found once', async () => {
  assert.equal(await check(page({ below: 0 })), `${WRONG}"Pay now" at the end of the page lies behind nav#tabs, and no scrolling brings it out. Give the page a padding at the bottom of 60px`);
  assert.equal(await check(page({ above: 0 })), `${WRONG}"Teas" at the start of the page lies behind header.bar, and no scrolling brings it out. Give the page a padding at the top of 60px`);
  assert.match(await check(page({ below: 0 }), { except: 'Pay now' }), /^2 bars hide/);
  // A page that scrolls in a box of its own.
  assert.match(await check(`<div style="height:100vh;overflow:auto">${page({ below: 0 })}</div>`), /"Pay now" at the end of the page lies behind nav#tabs/);
});

test('bars that leave little of a phone held sideways are found', async () => {
  assert.match(await check(page({ top: 120, bottom: 110 })), /^bars that stay in their place are in the way:\nwith the phone held sideways, header\.bar \(120px\) and nav#tabs \(110px\) leave only \d\d% of the \d+px of the screen for the page\. .*\nwith text of twice the size, /);
  const away = page({ top: 120, bottom: 110 }).replace('<header', '<style>@media (max-height: 500px) { .bar { position: static !important } }</style><header');
  assert.match(await check(away), /^2 bars hide nothing for good/);
});

test('dialogs, cookies and small buttons are no bars, and an endless list has no end', async () => {
  const over = (attributes, text) => page({ top: 0, bottom: 0 }) + `<div ${attributes} class="bar" style="position:fixed;bottom:0;height:300px">${text}</div>`;
  assert.equal(await check(over('role="dialog"', 'Hello')), 'no bar stays in its place on this page');
  assert.equal(await check(over('', 'We use cookies')), 'no bar stays in its place on this page');
  assert.equal(await check(page({ top: 0, bottom: 0 }) + '<button style="position:fixed;right:8px;bottom:8px">Chat</button>'), 'no bar stays in its place on this page');
  assert.match(await check(page({ below: 0, last: '' }) + "<script>onscroll = () => { if (scrollY + innerHeight > document.body.scrollHeight - 50) document.querySelector('main').insertAdjacentHTML('beforeend', '<p>More</p>'.repeat(20)); }</script>"), /^2 bars hide/);
});

test('what scrolls in a small box of its own or shows with the focus only is not hidden', async () => {
  const side = `<div style="position:absolute;top:0;left:0;width:90px;height:200px;overflow:auto">${'<p>Kind</p>'.repeat(20)}</div>`;
  const skip = '<a href="#end" style="position:absolute;top:10px;left:10px;clip:rect(0 0 0 0);padding:8px">Skip to content</a>';
  assert.match(await check(page().replace('<main', `${skip}${side}<main`)), /^2 bars hide nothing/);
});
