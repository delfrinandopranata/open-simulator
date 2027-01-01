import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Pixel 9' }); });
after(() => driver?.stop());
const check = async (body, step = {}) => {
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Tea</title><h1>Green tea</h1>${body}<p>Write to us</p>`)}`);
  try {
    return (await runStep(driver, normalizeStep({ assertTabs: { text: 'Reviews', timeout: 700, ...step } }))).text;
  } catch (err) {
    return err.message;
  }
};
const WRONG = 'the tabs "Details" and "Reviews" are not right:\n';
const PANELS = { a: '<p>From Japan</p>', b: '<p>Very good</p><label>Your review <input></label>', c: '<p>Two days</p>' };
/** Three tabs. Each name in `wrong` takes one thing away that good ones have. */
const tabs = (...wrong) => `<div role="tablist">${['Details', 'Reviews', 'Delivery'].map((name, i) => `<button role="tab" aria-selected="${i === 0}" tabindex="${i ? -1 : 0}">${name}</button>`).join('')}</div>${Object.values(PANELS).map((panel, i) => `<div role="tabpanel" ${i ? 'hidden' : ''}>${panel}</div>`).join('')}<script>
  const all = [...document.querySelectorAll('[role=tab]')], panels = [...document.querySelectorAll('[role=tabpanel]')], wrong = new Set('${wrong.join(' ')}'.split(' '));
  const open = (i) => {
    all.forEach((tab, n) => { if (!wrong.has('said')) tab.ariaSelected = n === i; tab.tabIndex = n === i ? 0 : -1; });
    panels.forEach((panel, n) => { panel.hidden = n !== i; if (wrong.has('lost') && n !== i) for (const field of panel.querySelectorAll('input')) field.value = ''; });
    if (wrong.has('gone') && i) panels[0].innerHTML = '';
  };
  all.forEach((tab, i) => {
    tab.onclick = () => open(i);
    tab.onkeydown = ({ key }) => { const to = all[i + { ArrowRight: 1, ArrowLeft: -1 }[key]]; if (to && !wrong.has('keys')) { to.focus(); if (!wrong.has('manual')) to.click(); } };
  });
</script>`;
/** Tabs out of plain buttons, which are drawn anew with each tap. */
const plain = (tag, mark) => `<nav id="n"></nav><div id="d"></div><script>
  const panels = { Details: '<p>From Japan</p>', Reviews: '<p>Very good</p>' };
  const open = (name) => { n.innerHTML = Object.keys(panels).map((one) => '<${tag}' + (one === name ? ' ${mark}' : '') + '>' + one + '</${tag}>').join(' '); d.innerHTML = panels[name]; for (const one of n.children) one.onclick = () => open(one.textContent); };
  open('Details');
</script>`;

test('tabs that everybody can use pass', async () => {
  const good = 'from "Details" to "Reviews" and back';
  assert.equal(await check(tabs()), good);
  assert.equal(await check(tabs('manual')), good);
  assert.equal(await check(tabs(), { text: 'Details' }), 'from "Reviews" to "Details" and back');
  assert.equal(await check(plain('button', 'aria-current="true"')), good);
  // Some are a choice of two, with the words beside it.
  assert.equal(await check('<div><span><input type="radio" name="t" id="r1" checked><label for="r1">Details</label></span> <span><input type="radio" name="t" id="r2"><label for="r2">Reviews</label></span></div><p id="d">From Japan</p><script>for (const one of [r1, r2]) one.onchange = () => { d.textContent = r2.checked ? "Very good" : "From Japan"; };</script>'), good);
});

test('what tabs do wrong is found', async () => {
  assert.equal(await check(tabs('lost')), `${WRONG}what somebody types into "Your review" is gone when they go to the other tab and come back to "Reviews". Hide the tab in place of taking it out, or keep what is in it`);
  assert.equal(await check(tabs('gone')), `${WRONG}"From Japan" is missing when somebody comes back to "Details"`);
  assert.equal(await check(tabs('keys')), `${WRONG}the arrow keys do not lead from "Details" to "Reviews", as screen readers promise for role="tab"`);
  assert.equal(await check(tabs('keys'), { except: 'arrow keys' }), 'from "Details" to "Reviews" and back');
  assert.equal(await check(tabs('said')), `${WRONG}screen readers hear that "Details" is open, and it is "Reviews"`);
  assert.equal(await check(plain('button', 'class="on"')), `${WRONG}screen readers do not say which tab is open. Give the tabs role="tab" and aria-selected, or the open one aria-current="true"`);
  assert.equal(await check(plain('span', 'aria-current="true"')), `${WRONG}the Tab key does not reach "Reviews", so nobody can open it without a mouse or a finger. Use a button`);
});

test('what is no tab says so', async () => {
  assert.equal(await check('<button>Reviews</button>'), '"Reviews" is no tab: nothing of its kind stands beside it');
  assert.equal(await check('<div><button>Details</button><button>Reviews</button></div>'), 'the page shows the same after a tap on "Details" and on "Reviews"');
  assert.match(await check('<div><a href="about:blank">Details</a> <a href="about:blank">Reviews</a></div>'), /leads to another page/);
});
