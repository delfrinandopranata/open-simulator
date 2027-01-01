import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readings } from '../src/decimals.js';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Pixel 9' }); });
after(() => driver?.stop());
const check = async (body, more) => {
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Form</title>${body}`)}`);
  return runStep(driver, normalizeStep({ assertDecimals: more ? { text: 'Price', ...more } : 'Price' })).then(({ text }) => text, (err) => err.message);
};
const WRONG = '"Price" does not take an amount as people write it:\n';
const SAME = '10.05 and 10,05 are the same amount';
/** A field, and below it twice the amount that `read` makes of its text `v`. */
const twice = (read, { attrs = 'inputmode="decimal"', on = 'input', show = '(2 * n).toFixed(2)' } = {}) => `<label>Price <input id="p" ${attrs}></label><p>Total: <b id="out">0.00</b></p>
  <script>p.addEventListener('${on}', () => { const v = p.value; const n = ${read}; out.textContent = ${show}; });</script>`;
/** Takes the last sign for the decimal one. */
const CAREFUL = "Number(v.replace(/[.,](?=.*[.,])/g, '').replace(',', '.'))";

test('texts are read in all ways that they can stand for', () => {
  assert.deepEqual(['10,05', '1.234,50 €', '$1,234.50', '1.234', '1 234,5', '1.000.000', '10', 'none'].map(readings), [[10.05], [1234.5], [1234.5], [1.234, 1234], [1234.5], [1000, 1000000], [10], []]);
});

test('a field that takes a comma and a dot passes, and keeps its text', async () => {
  assert.equal(await check(twice(CAREFUL, { attrs: 'inputmode="decimal" value="7"' })), SAME);
  assert.equal(await driver.page.evaluate(() => p.value), '7');
  assert.equal(await check(twice(CAREFUL, { on: 'change', show: 'new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(2 * n)' })), SAME);
  // Nothing on the page goes by it, and the field keeps the text.
  assert.equal(await check('<label>Price <input></label>'), SAME);
  // The field itself writes it in its own way.
  assert.equal(await check(`<label>Price <input id="p"></label><script>p.onchange = () => { p.value = p.value && (${CAREFUL.replaceAll('v.', 'p.value.')}).toLocaleString('en', { minimumFractionDigits: 2 }); };</script>`), SAME);
  assert.equal(await check('<label>Price <input type="number" step="0.01"></label>'), 'it takes 10.05, and the browser itself reads a comma there');
  assert.equal(await check('<label>Price <input type="number" step="0.5" max="9"></label>'), 'it takes 1.5, and the browser itself reads a comma there');
});

test('a comma that gets lost or breaks the result is found', async () => {
  const ADVICE = 'In many countries people write a comma there. Take both, for example with text.replace(",", ".") before the number is read';
  assert.equal(await check('<label>Price <input id="p" inputmode="decimal"></label><script>p.oninput = () => { p.value = p.value.replace(/[^0-9.]/g, ""); };</script>'), `${WRONG}10,05 becomes "1005", and the page says nothing about it. ${ADVICE}`);
  assert.equal(await check(twice('Number(v)')), `${WRONG}after 10,05 the page shows "Total: NaN". ${ADVICE}`);
  assert.equal(await check(twice('parseFloat(v) || 0')), `${WRONG}after 10,05 the page shows "Total: 20.00", and after 10.05 "Total: 20.10". ${ADVICE}`);
  assert.equal(await check(twice('Number(v) || 0')), `${WRONG}after 10,05 the page shows no result, and after 10.05 "Total: 20.10". ${ADVICE}`);
  assert.equal(await check(twice('Number(v)'), { except: 'after 10,05' }), SAME);
});

test('a field that goes by the language of the browser passes', async () => {
  const live = (language) => `<label>Price <input id="p"></label><script>const sign = new Intl.NumberFormat('${language}').format(1.5)[1]; p.oninput = () => { const [whole, part] = p.value.replace(sign === '.' ? /,/g : /[.]/g, '').split(sign); p.value = whole && Number(whole).toLocaleString('${language}') + (part === undefined ? '' : sign + part); };</script>`;
  assert.equal(await check(live('en')), 'it takes 10.05, and shows that a comma stands between thousands, as in en-US. Put a step such as language: de-DE before this one to try it as people in other countries have it');
  assert.equal(await check(live('de')), SAME);
});

test('a page that says why it takes no comma passes', async () => {
  assert.equal(await check(`<label>Price <input id="p" inputmode="decimal"></label><p id="say" role="alert"></p><script>p.onchange = () => { say.textContent = isNaN(p.value) ? 'Write it with a dot' : ''; };</script>`), SAME);
  assert.equal(await check('<label>Price <input pattern="[0-9]*[.]?[0-9]*"></label>'), SAME);
});

test('thousands that make another amount are found', async () => {
  const ADVICE = 'Take the last of the two signs for the decimal one, or say that it cannot be read';
  assert.equal(await check(twice("parseFloat(v.replace(',', '.')) || 0")), `${WRONG}after 1.234,50 the page shows "Total: 2.47", and after 1234.50 "Total: 2469.00". ${ADVICE}\nafter 1,234.50 the page shows "Total: 2.47", and after 1234.50 "Total: 2469.00". ${ADVICE}`);
});

test('a field that loses each decimal, or has no key for it, is found', async () => {
  // As in React, where the field holds a number: "10." is 10.
  assert.equal(await check('<label>Price <input id="p"></label><script>p.oninput = () => { p.value = parseFloat(p.value) || ""; };</script>'), `${WRONG}10.05 becomes "1005", and 10,05 becomes "1005". Keep the text as it is while people type, and read the number once they are done`);
  assert.equal(await check('<label>Price <input type="number"></label>'), `${WRONG}it takes whole numbers only, so the browser refuses 10.05 when the form is sent. Give it step="any" or step="0.01"`);
  // An Android phone has both signs beside its digits.
  assert.equal(await check(twice(CAREFUL, { attrs: 'inputmode="numeric"' })), SAME);
  await driver.page.addInitScript(() => Object.defineProperty(navigator, 'userAgent', { value: 'iPhone' }));
  assert.equal(await check(twice(CAREFUL, { attrs: 'inputmode="numeric"' })), `${WRONG}the keys that an iPhone shows for it have no comma and no dot. Give it inputmode="decimal"`);
  assert.equal(await check('<label>Price <input maxlength="2"></label>'), '"Price" has no room for an amount such as 10.05, by its maxlength, min and max');
});
