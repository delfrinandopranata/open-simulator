import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Pixel 9' }); });
after(() => driver?.stop());
const check = async (body, step = 'assertLimits') => {
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Form</title>${body}`)}`);
  try {
    return (await runStep(driver, normalizeStep(step))).text;
  } catch (err) {
    return err.message;
  }
};
const WRONG = 'the limit of a text does not work as it should:\nfield "Notes" <textarea#t>: ';
/** A field with a counter. `count` is a script that gives the text of the counter for the field `t`. */
const counted = (count, { field = '<textarea id="t" maxlength="60"></textarea>', on = 'input', counter = '<p id="c" role="status"></p>' } = {}) => `<label for="t">Notes</label>${field}${counter}
  <script>const say = () => { c.textContent = ${count}; }; say(); t.addEventListener('${on}', say);</script>`;
const UP = '`${t.value.length}/60`';
const DOWN = '`${60 - t.value.length} characters left`';
const FREE = '<textarea id="t"></textarea>';

test('counters that are right pass, and the old text is there again', async () => {
  const right = 'filled 1 field over the limit';
  assert.equal(await check(counted(UP, { field: '<textarea id="t" maxlength="60">Two words</textarea>' })), right);
  assert.equal(await driver.page.evaluate(() => document.querySelector('textarea').value), 'Two words');
  assert.equal(await check(counted(DOWN)), right);
  assert.equal(await check(counted(DOWN, { field: '<input id="t" maxlength="60">' })), right);
  // The whole text may stay if the page says how much is too much.
  assert.equal(await check(counted(UP, { field: FREE })), right);
  assert.equal(await check(counted('t.value.length > 60 ? `You have ${t.value.length - 60} characters too many` : `You have ${60 - t.value.length} characters left`', { field: FREE })), right);
  assert.equal(await check(counted('`${(1000 + 1000 - t.value.length).toLocaleString("en")} left`', { field: '<textarea id="t" maxlength="2000"></textarea>' })), right);
  // Two elements that stand for one counter, one of them for screen readers, which waits.
  assert.equal(await check(`<label for="t">Notes</label><textarea id="t" maxlength="60"></textarea><div aria-hidden="true"><span id="n">0</span><span> / </span><span>60</span></div><div id="s" role="status" style="position: absolute; width: 1px; height: 1px; overflow: hidden"></div>
    <script>let late; t.oninput = () => { n.textContent = t.value.length; clearTimeout(late); late = setTimeout(() => { s.textContent = n.textContent + ' of 60'; }, 800); };</script>`), right);
  // As in Ant Design: in a label around the field, and in an element without a size.
  assert.equal(await check('<label>Notes<textarea id="t" maxlength="60">Two words</textarea><span style="position: absolute; width: 0"><span id="c" style="position: absolute; white-space: nowrap">9 / 60</span></span></label><script>t.oninput = () => { c.textContent = `${t.value.length} / 60`; };</script>'), right);
  // A text can also say its limit, or that it is reached.
  assert.equal(await check('<label for="t">Notes, up to 60 letters</label><textarea id="t" maxlength="60"></textarea>'), right);
  assert.equal(await check(counted('t.value.length > 59 ? "That is all there is room for" : ""')), right);
});

test('text that is cut off without a word is found', async () => {
  assert.equal(await check('<label for="t">Notes</label><textarea id="t" maxlength="60"></textarea>'), `${WRONG}of a text with 72 letters that somebody pastes, only 60 stay, and the page does not say so. Show a counter, or keep the whole text and say that it is too long`);
  assert.equal(await check('<label for="t">Notes</label><textarea id="t" maxlength="60"></textarea><label>More <textarea maxlength="60"></textarea></label><p>At most 60 letters</p>', { assertLimits: { except: 'Notes' } }), 'filled 2 fields over the limit');
});

test('counters that are wrong are found', async () => {
  assert.equal(await check(counted(UP, { on: 'keydown' })), `${WRONG}the counter says 8 once 9 letters were typed, and not 9. Count in "input", since the field does not hold the letter yet in "keydown"`);
  assert.equal(await check(counted(DOWN, { on: 'keyup' })), `${WRONG}the counter says 51 left once a text was pasted, and the field holds 60 letters. Count in "input", which comes for each way to change a text`);
  assert.equal(await check(counted('`${Math.max(0, 60 - t.value.length)} left`', { field: FREE })), `${WRONG}it takes 12 letters more than it may hold, and the counter stays at 0. Say how many are too many`);
  assert.equal(await check(counted('`${[...t.value].length}/60`')), `${WRONG}the counter counts an emoji as one letter and the field as two, so with emojis it takes nothing more while the counter still has 30 left. Count both in the same way`);
});

test('an emoji that is cut in half is found', async () => {
  const cut = (how) => `<label for="t">Notes</label><textarea id="t"></textarea><p id="c" role="status"></p><script>t.oninput = () => { t.value = ${how}; c.textContent = t.value.length + '/60'; }; t.oninput();</script>`;
  assert.equal(await check(cut('t.value.slice(0, 60)')), `${WRONG}a text that is too long is cut in the middle of an emoji, so it ends in a broken sign. Cut it with Intl.Segmenter or Array.from`);
  assert.equal(await check(cut('t.value.slice(0, 60).toWellFormed().replace(/\\ufffd$/, "")')), 'filled 1 field over the limit');
});

test('a counter that screen readers do not hear is found', async () => {
  const silent = '<p id="c"></p>';
  assert.match(await check(counted(UP, { counter: silent })), /^.*\n.*: screen readers do not say what the counter says, also not when the field is full/);
  assert.equal(await check(counted(UP, { counter: silent, field: '<textarea id="t" maxlength="60" aria-describedby="c"></textarea>' })), 'filled 1 field over the limit');
});

test('fields without a limit, and short ones without a counter, are passed over', async () => {
  const nothing = 'there is no text field here with a counter, and no field for a longer text with a maxlength. Open the form before this step';
  assert.equal(await check('<label>Name <input maxlength="40"></label><label>Code <input maxlength="6"></label><label>Notes <textarea></textarea></label><p>Room 12</p>'), nothing);
  // Words are counted too, and a clock can stand beside a field.
  assert.equal(await check(counted('`${t.value.split(/\\s+/).filter(Boolean).length} of 200 words`', { field: FREE })), nothing);
  assert.equal(await check('<h1>Nothing</h1>'), nothing);
});
