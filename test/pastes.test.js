import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Pixel 9' }); });
after(() => driver?.stop());
const check = async (body, step = 'assertPastes') => {
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Form</title>${body}`)}`);
  try {
    return (await runStep(driver, normalizeStep(step))).text;
  } catch (err) {
    return err.message;
  }
};
const WRONG = 'pasting does not work as it should:\n';
const boxes = (script, count = 6) => `<fieldset><legend>Code</legend>${'<input maxlength="1" inputmode="numeric" aria-label="Digit">'.repeat(count)}</fieldset><script>const all = [...document.querySelectorAll('input')]; ${script}</script>`;
const SHARES = "all[0].onpaste = (e) => { e.preventDefault(); [...e.clipboardData.getData('text')].forEach((digit, i) => { if (all[i]) all[i].value = digit; });";

test('fields that take what people copy pass, and have their old text again', async () => {
  const page = `<label>City <input value="Bogor"></label><label>Email <input type="email"></label><label>Password <input type="password"></label>
    <label>Card number <input inputmode="numeric" oninput="this.value = this.value.replace(/\\D/g, '').slice(0, 16)"></label>
    <label>Phone <input type="tel" maxlength="20"></label><label>IBAN <input></label><label>Age <input type="number"></label><label>Short <input maxlength="3"></label>
    <label>Amount <input oninput="this.value = this.value.replace(/\\D/g, '')"></label><label>Month <input maxlength="1"></label><textarea aria-label="Notes">Two words</textarea><div contenteditable aria-label="Text"></div>
    <label>Date <input oninput="this.value = ''"></label>`;
  assert.equal(await check(page), 'pasted into 12 fields');
  assert.deepEqual(await driver.page.evaluate(() => [...document.querySelectorAll('input, textarea')].map((el) => el.value)), ['Bogor', '', '', '', '', '', '', '', '', '', 'Two words', '']);
});

test('fields that refuse a paste are found', async () => {
  assert.equal(await check('<label>Password <input type="password" id="p" onpaste="return false"></label><label>City <input></label>'), `${WRONG}field "Password" <input#p>: it takes nothing of what somebody pastes, also from a password manager, although people can type into it`);
  assert.equal(await check('<label>Password <input type="password" id="p" onpaste="return false"></label>', { assertPastes: { except: 'Password' } }), 'pasted into 1 field');
  assert.match(await check('<label>PIN number <input id="p" onpaste="return false" oninput="this.value = this.value.replace(/[^0-9]/g, ``)"></label>'), /<input#p>: it takes nothing of what somebody pastes/);
  // It can write the text itself.
  assert.equal(await check('<label>City <input onpaste="event.preventDefault(); this.value = event.clipboardData.getData(`text`)"></label>'), 'pasted into 1 field');
});

test('numbers that are cut off because of their spaces are found', async () => {
  assert.equal(await check('<label>Card number <input id="c" maxlength="16"></label>'), `${WRONG}field "Card number" <input#c>: it takes the card number "4242424242424242", but of "4242 4242 4242 4242", the way people copy it, only "4242 4242 4242 4" stays. Take the other signs off before you cut or check it`);
  assert.match(await check('<label>Login code <input id="c" maxlength="6" autocomplete="one-time-code"></label>'), /of "123 456", the way people copy it, only "123 45" stays/);
  assert.equal(await check('<label>Login code <input maxlength="4"></label>'), 'pasted into 1 field');
  assert.match(await check('<label>Email <input id="e" required pattern="[^ @]+@[^ @]+"></label>'), /<input#e>: with a space in front or behind, as copying leaves it, the address counts as wrong/);
});

test('boxes for a code have to share what is pasted', async () => {
  assert.equal(await check(boxes('')), `${WRONG}field "Digit" <input>: each digit of the code has a box of its own, and of "123456", pasted into the first, only "1" arrives. Share what is pasted between the boxes`);
  assert.equal(await check(boxes(`${SHARES} };`)), 'pasted into 1 field');
  assert.deepEqual(await driver.page.evaluate(() => [...document.querySelectorAll('input')].map((el) => el.value)), ['', '', '', '', '', '']);
  // Many libraries do not say that a box takes one letter.
  const free = (script) => boxes(script).replaceAll('maxlength="1"', 'style="width: 30px"');
  assert.match(await check(free('all.forEach((el) => { el.oninput = () => { el.value = el.value.slice(0, 1); }; });')), /only "1" arrives/);
  assert.equal(await check(free(`${SHARES} };`)), 'pasted into 1 field');
  // Many send a whole code by themselves, and some lead on.
  assert.equal(await check(boxes(`${SHARES} setTimeout(() => all.forEach((el) => { el.value = ''; }), 120); };`)), 'pasted into 1 field');
  assert.equal(await check(boxes(`${SHARES} location = 'about:blank'; };`, 4)), 'pasted into 1 field');
  assert.equal(await check('<h1>Nothing</h1>'), 'there is no text field to paste into. Open the form before this step');
});
