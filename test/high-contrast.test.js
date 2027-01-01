import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Desktop Chrome' }); });
after(() => driver?.stop());
const check = async (body, { step = 'assertHighContrast' } = {}) => {
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Teas</title><style>body { margin: 16px; font: 16px sans-serif } button { border: 0; background: #e5e7eb; padding: 8px }</style>${body}</html>`)}`);
  return runStep(driver, normalizeStep(step)).then(({ text }) => text, (err) => err.message);
};
const WRONG = 'something goes missing in the contrast themes of Windows, which replace the colors of a page:\n';
const MASK = '<style>.cart { display: block; width: 24px; height: 24px; background: #111827; mask: linear-gradient(#000, #000) center / 16px 16px no-repeat }</style><button aria-label="Cart"><i class="cart"></i></button>';
const svg = (fill) => `<svg width="24" height="24" viewBox="0 0 24 24"><path fill="${fill}" d="M4 4h16v16H4z"/></svg>`;
/** A switch as component libraries draw it: a real box that is hidden, and a track with a knob beside it. */
const drawnSwitch = (track = '') => `<style>.box { position: absolute; opacity: 0 } .track { display: block; width: 44px; height: 24px; border-radius: 12px; background: #9ca3af; box-sizing: border-box; ${track} } .track::after { content: ""; display: block; width: 16px; height: 16px; margin: 3px; border-radius: 8px; background: #fff; ${track && 'box-sizing: border-box; border: 8px solid transparent; background: #fff;'} } .box:checked + .track { background: #2563eb } .box:checked + .track::after { margin-left: 23px }</style><label><input type="checkbox" class="box"><span class="track"></span>News</label>`;

test('a page that leaves something for contrast themes passes, and is as before afterwards', async () => {
  assert.equal(await check(`<h1>Teas</h1><button aria-label="Cart">${svg('currentColor')}</button><button>Buy</button><label>Name <input></label><label><input type="checkbox" checked> Gift</label>`), 'all 4 buttons, links, fields and pictures show in the contrast themes of Windows');
  assert.deepEqual(await driver.page.evaluate(() => [matchMedia('(forced-colors: active)').matches, document.querySelector('[type=checkbox]').checked, document.querySelectorAll('[data-open-simulator]').length]), [false, true, 0]);
  assert.equal(await check('<p>Green tea</p>'), 'there is no button, field or picture here that a contrast theme could hide');
});

test('an icon that is gone is found, with what draws it', async () => {
  assert.equal(await check(MASK), `${WRONG}"Cart" <button> shows nothing there: its icon is a mask over a background color, and the theme takes that color. Write @media (forced-colors: active) { i.cart { background-color: CanvasText } }`);
  assert.equal(await check(`<style>@media (forced-colors: active) { i.cart { background-color: CanvasText } }</style>${MASK}<style>@media (forced-colors: active) { i.cart { background-color: CanvasText } }</style>`), 'the button, field or picture shows in the contrast themes of Windows');
  assert.equal(await check(`<button aria-label="Cart">${svg('#111827')}</button>`), `${WRONG}"Cart" <button> shows nothing there: its icon keeps the color that is written into it. Use fill="currentColor" or stroke="currentColor" in the SVG (only in a theme with white on black)`);
  assert.equal(await check(MASK, { step: { assertHighContrast: { except: ['Cart'] } } }), 'the button, field or picture shows in the contrast themes of Windows');
});

test('a switch and a field that are drawn with colors alone are found', async () => {
  assert.equal(await check(drawnSwitch()), `${WRONG}"News" <span.track> shows nothing there: it is drawn with background colors alone, which the theme takes. Give its parts a border: 1px solid transparent, which shows there only`);
  assert.equal(await check(drawnSwitch('border: 1px solid transparent;')), 'the button, field or picture shows in the contrast themes of Windows');
  const field = (style) => `<label>Name <input style="background: #e5e7eb; height: 32px; border: ${style}"></label>`;
  assert.equal(await check(field('0')), `${WRONG}"Name" <input> has no edge, so nobody sees where to type: it is set off by its background or a shadow alone. Give it a border: 1px solid transparent, which shows there only`);
  assert.equal(await check(field('1px solid transparent')), 'the button, field or picture shows in the contrast themes of Windows');
  assert.equal(await check(`<div style="border: 1px solid #ddd; background: #fff; padding: 8px; width: 250px"><input aria-label="Name" style="border: 0; background: #e5e7eb"></div>`), 'the button, field or picture shows in the contrast themes of Windows', 'the box around it has the edge');
});

test('a state that only a color tells is found', async () => {
  const tabs = (style) => `<style>[role=tab][aria-selected=true] { background: #2563eb; color: #fff; ${style} }</style><div role="tablist"><button role="tab" aria-selected="true">Green</button><button role="tab" aria-selected="false">Black</button></div>`;
  const STATE = 'looks the same as one that is not chosen: only colors or a shadow tell it. Add a border, an underline or a tick';
  assert.equal(await check(tabs('')), `${WRONG}"Green" <button> ${STATE}`);
  assert.equal(await check(tabs('text-decoration: underline;')), 'all 2 buttons, links, fields and pictures show in the contrast themes of Windows');
  assert.equal(await check('<style>nav a { padding: 8px; display: inline-block; text-decoration: none } .here { background: #dbeafe }</style><nav><a href="#a" class="here" aria-current="page">Teas</a><a href="#b">Cups</a></nav>'), `${WRONG}"Teas" <a.here> ${STATE}`);
  // The line under the one that is chosen lies beside the tabs.
  assert.equal(await check(`<style>[role=tab][aria-selected=true] { color: #2563eb }</style><div role="tablist" style="position: relative"><button role="tab" aria-selected="true">Green</button><button role="tab" aria-selected="false">Black</button><span style="position: absolute; left: 0; bottom: 0; width: 56px; border-bottom: 2px solid #2563eb"></span></div>`), 'all 2 buttons, links, fields and pictures show in the contrast themes of Windows');
});

test('a focus that only a shadow shows is found', async () => {
  const button = (style) => `<style>button:focus-visible { box-shadow: 0 0 0 3px #2563eb; ${style} }</style><button>Buy</button>`;
  assert.equal(await check(button('outline: none')), `${WRONG}"Buy" <button> does not show when the keyboard is on it: it has a color or a box-shadow in place of an outline. Write outline: 2px solid transparent in place of outline: none`);
  assert.equal(await check(button('outline: 2px solid transparent')), 'the button, field or picture shows in the contrast themes of Windows');
});
