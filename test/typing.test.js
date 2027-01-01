import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Pixel 9' }); });
after(() => driver?.stop());
const check = async (body, step = 'assertTyping') => {
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Form</title>${body}`)}`);
  try {
    return (await runStep(driver, normalizeStep(step))).text;
  } catch (err) {
    return err.message;
  }
};
const field = (script, more = '') => `<label>City <input id="city" ${more} oninput="${script}"></label>`;

test('fields that take what is typed pass, and have their old text again', async () => {
  const digits = "const d = this.value.replace(/\\D/g, ``); const at = this.value.slice(0, this.selectionStart).replace(/\\D/g, ``).length; this.value = d.replace(/(\\d{4})(?=\\d)/g, `$1 `); let p = 0; for (let n = 0; n < at; p++) if (/\\d/.test(this.value[p])) n++; this.setSelectionRange(p, p);";
  const page = `${field('')}<label>Mail <input type="email" value="ada@shop.example"></label><label>Card <input inputmode="numeric" oninput="${digits}"></label><label>Age <input type="number"></label>
    <label>User name <input oninput="this.value = this.value.trim()"></label><label>Notes <textarea>Two words</textarea></label><div contenteditable aria-label="Text"></div><div contenteditable><b>Old</b></div>
    <input value="off" disabled><input value="fixed" readonly><input type="checkbox"><label>PIN <input maxlength="1"></label><label>Expiry <input inputmode="numeric" maxlength="5" oninput="const d = this.value.replace(/\\D/g, ''); this.value = d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d"></label>`;
  assert.equal(await check(page), 'typed into 8 fields');
  assert.deepEqual(await driver.page.evaluate(() => [...document.querySelectorAll('input:not([type=checkbox]), textarea')].map((el) => el.value)), ['', 'ada@shop.example', '', '', '', 'Two words', 'off', 'fixed', '', '']);
});

test('a field that moves the cursor to the end is found', async () => {
  assert.equal(await check(field('this.value = this.value.toUpperCase()')), 'typing does not work as it should:\nfield "City" <input#city>: the cursor jumps to the end when somebody types in the middle, so "mn" behind the first letter of "AC DF" gives "AMC DFN"');
  // As when React gets the new value only later.
  assert.match(await check(field('const now = this.value; this.value = this.dataset.old ?? ``; setTimeout(() => { this.value = this.dataset.old = now; }, 5)')), /the cursor jumps to the end/);
});

test('a field that loses the focus is found', async () => {
  const anew = '<div id="form"></div><script>const draw = (value) => { form.innerHTML = `<label>City <input id="city"></label>`; city.value = value; city.oninput = () => draw(city.value); }; draw(``)</script>';
  assert.match(await check(anew), /^typing does not work as it should:\nfield "City" <input#city>: the focus is gone after the first letter, so people have to tap it again\. The page draws the field anew\. In React/);
  assert.match(await check(field('if (this.value.length > 2) this.blur()')), /the focus is gone after 3 letters, so people have to tap it again$/);
});

test('fields that swallow what is typed are found', async () => {
  assert.match(await check(field('this.value = this.value.trim()')), /it takes a space away at once, so "ac df" becomes "acdf"$/);
  assert.match(await check(field('this.value = ``')), /nothing can be typed into it$/);
  assert.match(await check(field('this.value = this.value.slice(0, 2)')), /it loses letters: of "ac df", "ac" stays$/);
  assert.match(await check(field('this.setSelectionRange(0, 0)')), /comes out backwards/);
  assert.equal(await check(field('this.value = this.value.trim()'), { assertTyping: { except: ['takes a space'] } }), 'typed into 1 field');
});

test('boxes for one letter of a code each may pass the focus on', async () => {
  assert.equal(await check(`<div oninput="event.target.nextElementSibling?.focus()">${'<input aria-label="Letter">'.repeat(4)}</div>`), 'typed into 4 fields');
  // The last one has nothing to pass it on to, and keeps the last letter.
  const boxes = `<div oninput="const el = event.target; el.value = el.value.slice(-1); el.nextElementSibling?.focus()">${'<input aria-label="Digit" style="width: 40px">'.repeat(4)}</div>`;
  assert.equal(await check(`${boxes}${field('')}`), 'typed into 1 field');
});

test('a field that takes digits only is typed into with digits', async () => {
  assert.equal(await check(field('this.value = this.value.replace(/\\D/g, ``)', 'maxlength="4"')), 'typed into 1 field');
  assert.match(await check('<p>Hello</p>'), /^there is no text field to type into/);
});
