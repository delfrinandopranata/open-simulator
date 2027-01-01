import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { kindOf } from '../src/names.js';
import { runStep } from '../src/runner.js';

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Pixel 9' }); });
after(() => driver?.stop());
const check = async (body, step = 'assertNames') => {
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Form</title>${body}`)}`);
  return runStep(driver, normalizeStep(step)).then(({ text }) => text, (err) => err.message);
};
const WRONG = 'names and mail addresses that real people have are not taken:\n';
const FINE = '1 field takes the names and mail addresses that real people have';
/** A field that says `words` below it once `good` is false for its text `v`. */
const judged = (good, { label = 'Full name', words = 'Only letters are allowed' } = {}) => `<label>${label} <input id="n"></label><p id="say" role="alert"></p>
  <script>n.onblur = () => { const v = n.value; const isGood = !v || ${good}; n.ariaInvalid = String(!isGood); say.textContent = isGood ? '' : '${words}'; };</script>`;

test('fields for people are told from others', () => {
  const kind = (text, more) => kindOf({ type: 'text', names: [text], fills: [], ...more })?.kind;
  assert.deepEqual(['Name', 'Full name', 'Your name', 'Nama lengkap', 'First name', 'lastName', 'Nachname', 'Apellidos'].map((text) => kind(text)), ['full', 'full', 'full', 'full', 'part', 'part', 'part', 'part']);
  assert.deepEqual(['User name', 'Company name', 'Product name', 'Name on card', 'Street', 'Comment'].map((text) => kind(text)), Array(6).fill(undefined));
  assert.deepEqual([kind('', { type: 'email' }), kind('Contact', { fills: ['email'] }), kind('', { fills: ['family-name'] })], ['mail', 'mail', 'part']);
});

test('fields that take every name pass, and keep their text', async () => {
  assert.equal(await check('<label>Name <input value="Ada"></label>'), FINE);
  assert.equal(await driver.page.evaluate(() => document.querySelector('input').value), 'Ada');
  assert.equal(await check('<label>First name <input></label><label>Last name <input></label><label>Email <input type="email"></label>'), '3 fields take the names and mail addresses that real people have');
  // In capitals, as on a passport, and with a greeting that changes.
  assert.equal(await check('<label>Name <input id="n"></label><p id="hi"></p><script>n.oninput = () => { n.value = n.value.toUpperCase(); hi.textContent = `Hello ${n.value}`; };</script>'), FINE);
  // Words that are there for each name, and a counter, say nothing about it.
  assert.equal(await check('<label>Name <input id="n" maxlength="40"></label><p id="hi"></p><script>n.oninput = () => { hi.textContent = `${n.value.length} / 40`; };</script>'), FINE);
});

test('a field that refuses names is found, with its words', async () => {
  assert.equal(await check(judged('/^[a-z ]+$/i.test(v)')), `${WRONG}field "Full name" <input#n>: it calls "Siobhan O'Brien", "José Núñez", "Anne-Marie Bai", "Nguyễn Thị Ánh", "John King Jr." wrong, with "Only letters are allowed"`);
  assert.equal(await check(judged('v.trim().includes(" ")', { words: 'Please give your full name' })), `${WRONG}field "Full name" <input#n>: it calls "Suharto" wrong, with "Please give your full name"`);
  // The browser itself refuses what does not fit to these.
  assert.equal(await check('<label>Last name <input id="n" pattern="[A-Za-z\' ]+" minlength="3"></label>'), `${WRONG}field "Last name" <input#n>: it calls "Núñez", "Smith-Jones", "Nguyễn", "Ng" wrong`);
  assert.equal(await check(judged('v.trim().includes(" ")'), { assertNames: { except: ['Suharto'] } }), FINE);
});

test('a field that changes names is found', async () => {
  assert.equal(await check('<label>Last name <input id="n"></label><script>n.oninput = () => { n.value = n.value.replace(/[^a-z -]/gi, ""); };</script>'), `${WRONG}field "Last name" <input#n>: "O'Brien" becomes "OBrien"\nfield "Last name" <input#n>: "Núñez" becomes "Nez"\nfield "Last name" <input#n>: "Nguyễn" becomes "Nguyn"`);
  assert.equal(await check('<label>Last name <input id="n"></label><script>n.onchange = () => { n.value = n.value.toLowerCase().replace(/(^|[ -])[a-z]/g, (one) => one.toUpperCase()); };</script>'), `${WRONG}field "Last name" <input#n>: "O'Brien" becomes "O'brien"\nfield "Last name" <input#n>: "de la Cruz" becomes "De La Cruz"`);
});

test('mail addresses that a page calls wrong are found', async () => {
  assert.equal(await check(judged('/^[\\\\w.]+@[\\\\w-]+[.][a-z]{2,4}$/.test(v)'.replaceAll('\\\\', '\\'), { label: 'Email', words: 'No valid address' }).replace('<input', '<input type="email"')), `${WRONG}field "Email" <input#n>: it calls "anna+shop@example.com", "anna.de-vries@mail.example.co.uk", "anna@example.photography", "o'brien@example.com" wrong, with "No valid address"`);
  assert.equal(await check('<label>City <input></label>'), 'there is no field here for a name or a mail address. Open the form before this step');
});
