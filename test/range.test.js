import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let phone, desktop, server, body;
before(async () => {
  server = createServer((req, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Teas</title><h1>Teas</h1>${body}<p style="margin-top:1500px">Write to us</p>`)).listen(0);
  [phone, desktop] = await Promise.all(['Pixel 9', 'Desktop Chrome'].map((device) => createDriver('browser', { device })));
});
after(() => Promise.all([phone?.stop(), desktop?.stop(), server?.close()]));

/** A slider that the page draws itself. Each word in `how` takes one thing away that a good one has, or changes it. */
const drawn = (...how) => `<div class="box"><span>Price</span> <b id="out">50</b><div id="t" style="position:relative;width:300px;height:20px;margin:20px;background:#ccc;${how.includes('touch') ? '' : 'touch-action:none'}">
<div id="k" class="thumb" ${how.includes('no-role') ? '' : 'role="slider" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50"'} ${how.includes('no-name') ? '' : 'aria-label="Price"'} ${how.includes('no-stop') ? '' : 'tabindex="0"'} style="position:absolute;width:20px;height:20px;background:#000;transform:translateX(-50%);left:50%"></div></div></div><script>
  const how = '${how.join(' ')}'.split(' ');
  let value = 50, held = false;
  const set = (next) => {
    value = Math.max(0, Math.min(how.includes('over') ? 130 : 100, Math.round(next)));
    k.style.left = Math.min(100, value) + '%';
    if (!how.includes('no-role') && !how.includes('silent')) k.setAttribute('aria-valuenow', value);
    if (!how.includes('stale')) out.textContent = value;
  };
  const at = (e) => { const part = (e.clientX - t.getBoundingClientRect().left) / 3; return how.includes('mirrored') ? 100 - part : part; };
  t.onpointerdown = (e) => { if (e.target !== k && how.includes('no-tap')) return; held = true; if (e.target !== k) set(at(e)); };
  onpointermove = (e) => { if (held) set(at(e)); };
  onpointerup = onpointercancel = () => { held = false; };
  k.onkeydown = (e) => {
    const next = { ArrowLeft: value - 1, ArrowRight: value + (how.includes('over') ? 90 : 1), Home: 0, End: 100 }[e.key];
    if (next === undefined || how.includes('no-keys') || (how.includes('no-ends') && /Home|End/.test(e.key))) return;
    if (!how.includes('scrolls')) e.preventDefault();
    set(next);
  };
</script>`;
/** Two sliders of the browser on each other, as many pages build a price range. */
const pair = (rule, names = ['Lowest price', 'Highest price']) => `<style>.r{position:relative;height:30px;width:300px} .r input{position:absolute;left:0;top:0;width:100%;margin:0;pointer-events:none;appearance:none;background:none} .r input::-webkit-slider-thumb{pointer-events:auto;appearance:none;width:18px;height:18px;background:#000}</style>
<section><p>Price</p><div class="r"><input type="range" id="a" aria-label="${names[0]}" value="20"><input type="range" id="b" aria-label="${names[1]}" value="80"></div><button>Show teas</button></section><script>${rule}</script>`;
const check = async (html, { driver = phone, ...step } = {}) => {
  body = html;
  await driver.open(`http://127.0.0.1:${server.address().port}/`);
  try {
    return (await runStep(driver, normalizeStep({ assertRange: { text: 'Price', timeout: 1000, ...step } }))).text;
  } catch (err) {
    return err.message;
  }
};
const WRONG = 'the slider of "Price" does not work for everybody:\n';

test('sliders that everybody can use pass', async () => {
  assert.equal(await check('<label>Price <input type="range"></label>'), 'moves with a finger, a tap and the keyboard');
  assert.equal(await check(drawn()), 'moves with a finger, a tap and the keyboard');
  assert.equal(await check(drawn('touch'), { driver: desktop }), 'moves with the mouse, a tap and the keyboard');
  assert.equal(await check('<label>Price <input type="range" style="writing-mode:vertical-lr;direction:rtl;height:200px"></label>'), 'moves with a finger, a tap and the keyboard');
});

test('a slider that not everybody can move is found', async () => {
  assert.equal(await check(drawn('touch')), `${WRONG}a finger loses the knob on the way. If the mouse can, give the slider the style touch-action: none and listen for pointer events`);
  assert.equal(await check(drawn('no-tap')), `${WRONG}only dragging moves the knob, which not every hand can do. Let a tap on the line move it as well`);
  assert.equal(await check(drawn('mirrored')), `${WRONG}the knob goes the other way than a finger`);
  assert.equal(await check(drawn('no-keys')), `${WRONG}the arrow keys do not move the knob`);
  assert.equal(await check(drawn('no-stop')), `${WRONG}the Tab key does not reach the knob. Give it tabindex="0"`);
  assert.equal(await check(drawn('no-ends')), `${WRONG}the Home key does not take the knob to the start\nthe End key does not take the knob to the end`);
  assert.equal(await check(drawn('scrolls')), `${WRONG}the keys that move the knob scroll the page too. Call preventDefault() for them`);
});

test('a slider that does not tell its value is found', async () => {
  assert.equal(await check(drawn('no-role')), `${WRONG}screen readers do not learn that it is a slider. Use <input type="range">, or give the knob role="slider" and aria-valuenow`);
  assert.equal(await check(drawn('no-name')), `${WRONG}the slider has no name for screen readers. Give it aria-label`);
  assert.match(await check(drawn('silent'), { except: ['Home', 'End', 'arrow'] }), /screen readers still hear "50" after the knob was moved\. Keep aria-valuenow up to date$/);
  assert.match(await check(drawn('stale')), /the page still says "50" when the slider stands at "(20|80)"$/);
});

test('two knobs that pass or block each other are found', async () => {
  assert.equal(await check(pair('a.oninput = () => { a.value = Math.min(a.value, b.value - 5); }; b.oninput = () => { b.value = Math.max(b.value, +a.value + 5); };')), 'moves with a finger, a tap and the keyboard, and its 2 knobs stay in order');
  assert.equal(await check(pair('')), `${WRONG}the knobs get past each other: the lower one then says "100" and the upper one "80"`);
  assert.equal(await check(pair("b.value = 100; a.oninput = () => { a.value = Math.min(a.value, b.value); }; b.oninput = () => { b.value = Math.max(b.value, a.value); };")), `${WRONG}once both knobs stand at the end, a finger cannot move them apart again. Bring the knob that can still move to the front`);
  assert.match(await check(pair('a.oninput = () => { a.value = Math.min(a.value, b.value - 5); };', ['Price', 'Price']), { text: undefined, id: 'a' }), /screen readers hear "Price" for both knobs/);
});

test('what is no slider says so', async () => {
  assert.match(await check('<button>Price</button>'), /^there is no slider at "Price"/);
  assert.match(await check(drawn().replace('role=', 'aria-disabled="true" role=')), /is switched off/);
});
