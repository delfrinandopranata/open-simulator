import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Desktop Chrome' }); });
after(() => driver?.stop());
const check = async (body, step = {}) => {
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html lang="en"><title>Teas</title><style>body { margin: 100px } .box { position: relative; display: inline-block } .tip { position: absolute; top: 100%; left: 0; width: 200px; background: white; display: none } .box:hover .tip, .box:focus-within .tip { display: block }</style>${body}`)}`);
  try {
    return (await runStep(driver, normalizeStep({ assertHover: { text: 'Help', timeout: 700, ...step } }))).text;
  } catch (err) {
    return err.message;
  }
};
const WRONG = 'what comes up when the pointer is on "Help" is not for everybody:\n';
const tip = (more = '', button = '<button>Help</button>') => `<div class="box" id="box">${button}<div class="tip" ${more}>Brew it at 70 degrees</div></div>`;
const ESCAPE = "<script>addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelector('.tip').style.display = 'none'; }); box.onmouseleave = () => { document.querySelector('.tip').style.display = ''; };</script>";

test('what stays and comes for everybody passes', async () => {
  assert.equal(await check(tip()), '"Brew it at 70 degrees" comes up');
  assert.equal(await check(`${tip()}<p>Sencha</p>${ESCAPE}`), '"Brew it at 70 degrees" comes up');
  // It comes late, outside of the button, and waits for the pointer before it goes.
  const late = "<script>let t; const show = () => { clearTimeout(t); t = setTimeout(() => { tip.hidden = false; }, 300); }; const hide = () => { clearTimeout(t); t = setTimeout(() => { tip.hidden = true; }, 200); }; for (const el of [b, tip]) { el.onmouseenter = show; el.onmouseleave = hide; } b.onfocus = show; b.onblur = hide;</script>";
  assert.equal(await check(`<button id="b">Help</button><p id="tip" hidden style="position: fixed; top: 160px">Brew it</p>${late}`), '"Brew it" comes up');
  // A menu opens with a key.
  const menu = "<script>const open = (is) => { m.hidden = !is; b.ariaExpanded = is; }; box.onmouseenter = () => open(true); box.onmouseleave = () => open(false); b.onkeydown = (e) => { if (e.key === 'Enter') open(true); if (e.key === 'Escape') open(false); };</script>";
  assert.equal(await check(`<div class="box" id="box"><button id="b" aria-expanded="false">Help</button><ul id="m" hidden style="position: absolute; margin: 0"><li><a href="/a">Green</a><li><a href="/b">Black</a></ul></div>${menu}`), '"Green Black" comes up');
});

test('what people cannot reach is found', async () => {
  assert.equal(await check(tip('style="margin-top: 30px"')), `${WRONG}"Brew it at 70 degrees" is gone when the pointer goes to it, so nobody can use it, or read it with an enlarged screen. Keep it while the pointer is over it, leave no gap, and wait a moment before it closes`);
  assert.match(await check(tip('style="pointer-events: none"')), /is gone when the pointer goes to it/);
  assert.equal(await check(tip('', '<span>Help</span>')), `${WRONG}"Brew it at 70 degrees" never comes for people without a mouse: the Tab key does not reach "Help". Use a button`);
  assert.equal(await check(`<style>.box:focus-within:not(:hover) .tip { display: none }</style>${tip()}`), `${WRONG}"Brew it at 70 degrees" never comes for people without a mouse: show it on focus too`);
  assert.equal(await check(`${tip()}<p>Sencha</p>`), `${WRONG}Escape does not close "Brew it at 70 degrees", which lies over other words`);
  assert.equal(await check(tip('style="left: -250px"')), `${WRONG}"Brew it at 70 degrees" goes over the left edge of the window\n"Brew it at 70 degrees" is gone when the pointer goes to it, so nobody can use it, or read it with an enlarged screen. Keep it while the pointer is over it, leave no gap, and wait a moment before it closes`);
  assert.equal(await check(`${tip()}<p>Sencha</p>`, { except: 'Escape' }), '"Brew it at 70 degrees" comes up');
});

test('a title, and nothing at all', async () => {
  assert.equal(await check('<button title="Brew it">Help</button>'), `${WRONG}"Brew it" stands only in a title attribute, which people on a phone or without a mouse never see. Show it as a text`);
  assert.equal(await check('<button>Help</button>'), 'nothing comes up when the pointer is on "Help"');
});
