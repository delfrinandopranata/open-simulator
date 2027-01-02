import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const page = (part) => `<!doctype html><meta name="viewport" content="width=device-width"><title>Shop</title><body style="margin: 0"><h1>Shop</h1><p style="height: 900px">Teas</p>${part}<p style="height: 1200px">More</p>`;
const drivers = {};
before(async () => {
  for (const device of ['Pixel 9', 'Desktop Chrome']) drivers[device] = await createDriver('browser', { device });
});
after(() => Promise.all(Object.values(drivers).map((driver) => driver.stop())));
const check = async (device, html, step = 'assertScrolls') => {
  await drivers[device].open(`data:text/html,${encodeURIComponent(html)}`);
  return (await runStep(drivers[device], normalizeStep(step), {})).text;
};
const box = (style, inside = '') => `<div id="map" style="height: 500px; ${style}">${inside}</div>`;
const TALL = '<p style="height: 2000px">Roads</p>';

test('a finger gets past a map that leaves it alone, and not past one that catches it', async () => {
  assert.equal(await check('Pixel 9', page(box('touch-action: pan-y'))), 'the page goes on over 1 map, frame or box');
  assert.equal(await check('Pixel 9', page(box('overflow: auto', TALL))), 'the page goes on over 1 map, frame or box', 'a box hands over at its end');
  assert.match(await check('Pixel 9', page(box('touch-action: none; width: 70%'))), /^nothing large/, 'there is room beside it');
  await assert.rejects(check('Pixel 9', page(box('touch-action: none'))), /\ndiv#map catches the finger and fills the width of the screen, so the page stands still over it\. Let one finger/);
  await assert.rejects(check('Pixel 9', page(box('overflow: auto; overscroll-behavior: contain', TALL).replace('id="map"', 'id="list"'))), /\ndiv#list catches the finger[^\n]+ Give it touch-action: pan-y and no overscroll-behavior: contain/);
});

test('the wheel of a mouse gets past a frame, and not past a map that zooms with it', async () => {
  assert.match(await check('Desktop Chrome', page('<iframe title="Video" style="width: 100%; height: 500px" srcdoc="Hello"></iframe>')), /^the page goes on over 1 map/);
  const zooms = page(`${box('')}<script>map.addEventListener('wheel', (e) => e.preventDefault(), { passive: false })</script>`);
  const whole = zooms.replace('height: 500px', 'height: 100vh').replace(/height: 900px|height: 1200px/g, 'height: 20px');
  assert.match(await check('Desktop Chrome', whole), /^nothing large/, 'there is next to nothing beyond a map that fills the page');
  await assert.rejects(check('Desktop Chrome', zooms), /\ndiv#map catches the wheel, so the page stands still over it\. Let it zoom only with Ctrl held/);
  assert.match(await check('Desktop Chrome', zooms, { assertScrolls: { except: '#map' } }), /^the page goes on over/);
  await drivers['Desktop Chrome'].open(`data:text/html,${encodeURIComponent(zooms)}`);
  await drivers['Desktop Chrome'].page.evaluate(() => scrollTo(0, 120));
  await assert.rejects(runStep(drivers['Desktop Chrome'], normalizeStep('assertScrolls'), {}));
  assert.equal(await drivers['Desktop Chrome'].page.evaluate(() => scrollY), 120, 'the page stands where it stood');
});

test('a page that a closed menu left locked is found, and one that fits on the screen passes', async () => {
  await assert.rejects(check('Pixel 9', page('').replace('margin: 0', 'margin: 0; overflow: hidden')), /\nthe page is longer than the screen and does not scroll, because overflow: hidden/);
  assert.match(await check('Pixel 9', '<title>Shop</title><meta name="viewport" content="width=device-width"><p>Short</p>'), /^the page fits on the screen/);
  const shell = (more) => `<!doctype html><meta name="viewport" content="width=device-width"><title>Shop</title><body style="margin: 0; overflow: hidden"><main style="height: 100vh; overflow: auto"><p style="height: 900px">Teas</p>${more}<p style="height: 1200px">More</p></main>`;
  assert.match(await check('Pixel 9', shell('')), /^nothing large/, 'the box that scrolls in place of the page is the page');
  await assert.rejects(check('Pixel 9', shell(box('touch-action: none'))), /div#map catches the finger/);
});
