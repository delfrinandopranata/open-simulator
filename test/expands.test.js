import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Pixel 9' }); });
after(() => driver?.stop());
const check = async (body, step = {}) => {
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Help</title><h1>Help</h1>${body}<p>Write to us</p>`)}`);
  try {
    return (await runStep(driver, normalizeStep({ assertExpands: { text: 'Delivery', timeout: 700, ...step } }))).text;
  } catch (err) {
    return err.message;
  }
};
const WRONG = 'what "Delivery" opens is not right:\n';
/** A question and its answer, which slides open as far as `height`. `closed` is how the answer is hidden. */
const faq = ({ button = '<button id="b" aria-expanded="false">Delivery</button>', says = 'b.ariaExpanded = open;', closed = 'visibility: hidden;', height = '300px' } = {}) => `<style>#a { max-height: 0; overflow: hidden; transition: max-height .2s; ${closed} } #a.open { max-height: ${height}; visibility: visible }</style>${button}<div id="a"><p>It takes two days</p><p>Abroad it takes a week</p><a href="/costs">What it costs</a></div><script>
  const b = document.getElementById('b'), a = document.getElementById('a');
  b.onclick = () => { const open = a.classList.toggle('open'); ${says} };
</script>`;

test('what everybody can open and read passes', async () => {
  const good = '"It takes two days" and 2 more come up';
  assert.equal(await check(faq()), good);
  assert.equal(await check('<details><summary>Delivery</summary><p>It takes two days</p></details>'), '"It takes two days" comes up');
  assert.equal(await check('<details open><summary>Delivery</summary><p>It takes two days</p></details>'), '"It takes two days" comes up');
  // A text that is cut off after some lines, and a button that is another one afterwards.
  const long = `<p id="t" style="width: 200px; height: 40px; overflow: hidden">${'Tea from the hills. '.repeat(20)}</p><button id="b" aria-expanded="false">Delivery</button><script>b.onclick = () => { const open = b.ariaExpanded !== 'true'; b.ariaExpanded = open; t.style.height = open ? 'auto' : '40px'; }</script>`;
  assert.match(await check(long), /^"Tea from the hills\..+ comes up$/);
  // A menu at the side that is open at first. What is below it moves in and out of the box around it.
  const side = `<div style="height:170px;overflow:hidden">${faq({ closed: 'visibility: hidden; transition: none;', button: '<button id="b" aria-expanded="true">Delivery</button>' })}<p>Payment</p><p>Returns</p><p>Jobs</p></div><script>a.classList.add('open')</script>`;
  assert.equal(await check(side), good);
  assert.equal(await check('<div id="d"><button id="b" aria-expanded="false">Delivery</button></div><script>b.onclick = () => { d.innerHTML = "<p>It takes two days</p>"; }</script>'), '"It takes two days" comes up');
});

test('what shuts people out is found', async () => {
  assert.equal(await check(faq({ height: '60px' })), `${WRONG}"Abroad it takes a week" and 1 more are cut off while it is open. Let its box grow with what is in it`);
  assert.equal(await check(faq({ button: '<div id="b" aria-expanded="false">Delivery</div>' })), `${WRONG}the Tab key does not reach "Delivery", so nobody can open it without a mouse or a finger. Use a button`);
  assert.equal(await check(faq({ button: '<div id="b" tabindex="0" role="button" aria-expanded="false">Delivery</div>' })), `${WRONG}neither Enter nor the space bar opens it, so nobody can without a mouse or a finger. Use a button`);
  assert.equal(await check(faq({ button: '<button id="b">Delivery</button>', says: '' })), `${WRONG}screen readers do not say that "Delivery" opens something. Give it aria-expanded`);
  assert.equal(await check(faq({ says: '' })), `${WRONG}screen readers hear that it is closed while it is open. Change aria-expanded with it`);
  assert.equal(await check(faq({ closed: '' })), `${WRONG}Tab leads to "What it costs" while it is closed, and nobody sees that. Hide what is closed with the attribute hidden or with visibility: hidden`);
  const stays = faq({ says: "a.classList.add('open'); b.ariaExpanded = true;" });
  assert.equal(await check(stays), `${WRONG}a second tap on "Delivery" does not close it`);
  assert.equal(await check(stays, { except: 'second tap' }), '"It takes two days" and 2 more come up');
});

test('a tap that opens nothing says so', async () => {
  assert.equal(await check('<button>Delivery</button>'), 'nothing opens after a tap on "Delivery"');
  assert.match(await check('<a href="about:blank">Delivery</a>'), /^the tap leads to another page/);
});
