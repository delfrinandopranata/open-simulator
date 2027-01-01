import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Pixel 9' }); });
after(() => driver?.stop());
const check = async (body, { step = 'assertRightToLeft', html = 'lang="en"' } = {}) => {
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html ${html}><meta name="viewport" content="width=device-width"><title>Teas</title><style>* { box-sizing: border-box } body { margin: 16px }</style>${body}</html>`)}`);
  return runStep(driver, normalizeStep(step)).then(({ text }) => text, (err) => err.message);
};
const WRONG = 'the page is not right for people who read from right to left, as in Arabic or Hebrew:\n';
const FINE = 'everything changes sides when the page is laid out from right to left';

test('a page that goes by start and end passes, and is as before afterwards', async () => {
  assert.equal(await check(`<h1>Teas</h1><p>Green tea is <a href="#a">grown</a> in Japan and <b>China</b>.</p>
    <div style="display: flex; gap: 8px"><svg width="20" height="20"></svg><span>Oolong</span><b style="margin-inline-start: auto">5.00</b></div>
    <div style="position: relative"><svg width="16" height="16" style="position: absolute; inset-inline-start: 8px; top: 8px"></svg><input aria-label="Search" style="height: 32px; padding-inline-start: 32px"></div>
    <p style="text-align: center">Made with care</p><pre>npm install tea</pre><button style="position: fixed; bottom: 16px; inset-inline-end: 16px">Help</button>`), FINE);
  assert.equal(await driver.page.evaluate(() => document.documentElement.hasAttribute('dir')), false);
  await check('<h1>Teas</h1>', { html: 'lang="en" dir="ltr"' });
  assert.equal(await driver.page.evaluate(() => document.documentElement.dir), 'ltr');
});

test('what stays at its old side is found, with the line of CSS that keeps it there', async () => {
  assert.equal(await check('<button id="help" style="position: fixed; bottom: 16px; right: 16px">Help</button><p>Teas</p>'), `${WRONG}"Help" <button#help> stays at the right. Use inset-inline-start and inset-inline-end in place of left and right`);
  assert.equal(await check('<div>Oolong <b class="price" style="float: right">5.00</b></div>'), `${WRONG}"5.00" <b.price> stays at the right. Use float: inline-end in place of float: right`);
  // One line of CSS is one finding, for all that it does.
  assert.equal(await check('<style>body { text-align: left }</style><h1>Teas</h1><p>Green</p><p>Black</p>'), `${WRONG}"Teas" <h1> and 2 more like it stay at the left, since <body> has text-align: left. Use text-align: start there`);
  assert.equal(await check('<style>body { direction: ltr }</style><p>Green</p>'), `${WRONG}the page does not turn with dir="rtl": its CSS says direction: ltr for body. Take that line out`);
});

test('what touches or covers something, sticks out or makes the page scroll is found', async () => {
  assert.equal(await check('<div style="display: flex"><svg class="leaf" width="20" height="20"></svg><span style="margin-left: 8px">Oolong</span></div>'), `${WRONG}"Oolong" <span> touches <svg.leaf>, from which it is 8px away else. Use margin-inline-start and margin-inline-end, or gap, in place of margin-left and margin-right`);
  assert.equal(await check('<div style="position: relative; width: 200px"><svg class="glass" width="16" height="16" style="position: absolute; inset-inline-start: 8px; top: 8px"></svg><input id="q" aria-label="Search" style="width: 200px; height: 32px; padding: 0 2px 0 32px"></div>'), `${WRONG}"Search" <input#q> and <svg.glass> lie over each other. Use padding-inline-start and inset-inline-start in place of padding-left and left`);
  assert.match(await check('<a href="#main" style="position: absolute; left: -9999px">Skip</a><p>Teas</p>'), /the page scrolls \d+px to the side, as far as "Skip" <a>\. .*Hide it with clip-path: inset\(50%\)$/);
});

test('a page in Arabic is looked at as it is', async () => {
  const text = 'الشاي الأخضر من اليابان وله طعم خفيف ورائحة جميلة في كل صباح';
  assert.equal(await check(`<h1>الشاي</h1><p>${text}</p><p class="price" style="text-align: left">السعر</p>`, { html: 'lang="ar" dir="rtl"' }), 'the page is laid out from right to left');
  assert.equal(await check('<h1>الشاي</h1>', { html: 'lang="ar"' }), `${WRONG}the page is in a language that is written from right to left and is laid out from left to right. Write <html lang="ar" dir="rtl">`);
  assert.match(await check(`<p>${text}</p>`), /Write <html lang="ar" dir="rtl">$/);
  assert.equal(await check('<button>العربية</button>'), FINE, 'a button that leads to another language');
  assert.equal(await check('<style>body { text-align: left }</style><h1>الشاي</h1>', { html: 'lang="ar" dir="rtl"' }), `${WRONG}"الشاي" <h1> stays at the left, since <body> has text-align: left. Use text-align: start there`);
  assert.match(await check('<h1>الشاي</h1><div style="position: relative; width: 200px"><svg class="glass" width="16" height="16" style="position: absolute; right: 8px; top: 8px"></svg><input id="q" aria-label="بحث" style="width: 200px; height: 32px; padding: 0 2px 0 32px"></div>', { html: 'lang="ar" dir="rtl"' }), /"بحث" <input#q> and <svg\.glass> lie over each other/);
});

test('except passes over what is meant to stay', async () => {
  assert.equal(await check('<button style="position: fixed; bottom: 16px; right: 16px">Help</button><p>Teas</p>', { step: { assertRightToLeft: { except: ['Help'] } } }), FINE);
});
