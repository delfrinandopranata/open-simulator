import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let phone, desktop, server, body;
before(async () => {
  server = createServer((req, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Teas</title>${body}`)).listen(0);
  [phone, desktop] = await Promise.all(['Pixel 9', 'Desktop Chrome'].map((device) => createDriver('browser', { device })));
});
after(() => Promise.all([phone?.stop(), desktop?.stop(), server?.close()]));

const BAR = '<header style="position:sticky;top:0;height:60px;background:#fff">Tea shop</header>';
/** A page with a table of contents. */
const page = ({ bar = '', style = '', script = '', links = '<a href="#green">Green</a> <a href="#black">Black</a>' } = {}) => `<style>h2{${style}} section{min-height:1200px}</style>${bar}<h1>Teas</h1><nav>${links}</nav>
<section><h2 id="green">Green teas</h2><a href="/sencha">Sencha</a></section><section><h2 id="black">Black teas</h2><a href="/assam">Assam</a></section><script>${script}</script>`;
const check = async (html, { driver = phone, step = 'assertJumps' } = {}) => {
  body = html;
  await driver.open(`http://127.0.0.1:${server.address().port}/`);
  try {
    return (await runStep(driver, normalizeStep(step))).text;
  } catch (err) {
    return err.message;
  }
};
const WRONG = 'links to parts of this page do not lead there for everybody:\n';
const FINE = '2 links lead to their parts of the page, also by its address';

test('links that lead to their part pass', async () => {
  assert.equal(await check(page()), FINE);
  assert.equal(await check(page({ bar: BAR, style: 'scroll-margin-top:70px' })), FINE);
  assert.equal(await check(page({ script: 'document.documentElement.style.scrollBehavior = "smooth";' }), { driver: desktop }), FINE);
  assert.equal(await check(page({ links: '<a href="#green" style="position:absolute;left:-9999px">Skip to the teas</a>' })), '1 link leads to its part of the page, also by its address');
});

test('a part behind a bar is found', async () => {
  const line = (name) => `"${name}" leads to a part that lies behind "Tea shop" that stays at the top. Give the part the style scroll-margin-top: 60px`;
  assert.equal(await check(page({ bar: BAR })), `${WRONG}${line('Green')}\n${line('Black')}`);
  assert.equal(await check(page({ bar: BAR }), { step: { assertJumps: { except: 'Green' } } }), `${WRONG}${line('Black')}`);
});

test('a link that a script follows halfway is found', async () => {
  const follow = (then) => `document.querySelectorAll('nav a').forEach((a) => { a.onclick = (e) => { e.preventDefault(); ${then} }; });`;
  assert.equal(await check(page({ links: '<a href="#black">Black</a>', script: follow('') })), `${WRONG}"Black" does not bring its part #black to the screen`);
  assert.equal(await check(page({ links: '<a href="#top-2">Up</a> <a href="#black">Black</a>', script: follow('document.querySelector(a.hash).scrollIntoView();') })), `${WRONG}"Black" does not put #black into the address, so nobody can go back or share that part\nafter "Black", the Tab key goes to "Sencha" above that part. Move the focus to the part too, or let the browser follow the link`);
});

test('a part that comes too late for its address is found', async () => {
  const late = `<h1>Teas</h1><nav></nav><main></main><script>setTimeout(() => { document.querySelector('nav').innerHTML = '<a href="#black">Black</a>'; document.querySelector('main').innerHTML = '<p style="height:1500px">Green</p><h2 id="black">Black teas</h2><p style="height:1500px">Assam</p>'; }, location.hash ? 400 : 0);</script>`;
  assert.equal(await check(late), `${WRONG}whoever opens the address with #black does not see that part`);
});

test('a page without such links says so', async () => {
  assert.equal(await check('<a href="/teas">Teas</a> <a href="#">Menu</a> <a href="#/cart">Cart</a> <a href="#a" role="tab">A</a><p id="a">A</p>'), 'no link on this page leads to a part of it');
});

// As in Furo's documentation: the Tab key after a jump makes the page glide on to the next link, at its end, and the next jump came in the middle of that.
test('a page that glides to its parts is not taken for one that stays', async () => {
  const kinds = [...Array(12).keys()];
  body = `<style>html { scroll-behavior: smooth } section { height: 100px; scroll-margin-top: 4px }</style><nav style="position: fixed; top: 0; right: -300px; width: 300px">${kinds.slice(6).map((i) => `<p><a href="#kind-${i}">Kind ${i}</a></p>`).join('')}</nav>${kinds.map((i) => `<section id="kind-${i}"><h2>Tea ${i}</h2></section>`).join('')}<div style="height: 500px"></div><a href="/about">About</a>`;
  const phones = await Promise.all(Array.from({ length: 6 }, () => createDriver('browser', { device: 'Pixel 9' })));
  try {
    await Promise.all(phones.map(async (phone) => {
      await phone.open(`http://127.0.0.1:${server.address().port}/`);
      const { jumps } = await phone.followJumps();
      assert.deepEqual(jumps.filter(({ landed }) => !landed.isIn), []);
    }));
  } finally {
    await Promise.all(phones.map((phone) => phone.stop()));
  }
});
