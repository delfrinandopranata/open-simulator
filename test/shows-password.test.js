import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Pixel 9' }); });
after(() => driver?.stop());
const check = async (body, step = 'assertShowsPassword') => {
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Sign in</title><h1>Sign in</h1>${body}`)}`);
  try {
    return (await runStep(driver, normalizeStep(step))).text;
  } catch (err) {
    return err.message;
  }
};
const WRONG = 'showing the password does not work as it should:\n';
const GOOD = 'showed and hid 1 password';
const SAFE = 'autocapitalize="off"';
const TURN = "const on = p.type === 'password'; p.type = on ? 'text' : 'password'; eye.ariaLabel = on ? 'Hide password' : 'Show password';";
const form = ({ input = SAFE, button = 'type="button" aria-label="Show password"', turn = TURN, tag = 'button', value = '' } = {}) => `<form onsubmit="document.title = 'sent'"><label>Mail <input type="email" required></label>
  <label for="p">Password</label><span style="white-space: nowrap"><input id="p" type="password" value="${value}" ${input}><${tag} id="eye" ${button} style="cursor: pointer">👁</${tag}></span><a href="#x">Forgot? Show help</a><button>Sign in</button></form>
  <script>eye.addEventListener('click', () => { ${turn} });</script>`;

test('a password that can be shown and hidden by everybody passes, and the old text is there again', async () => {
  assert.equal(await check(form({ value: 'old' })), GOOD);
  assert.deepEqual(await driver.page.evaluate(() => [p.value, p.type, document.title]), ['old', 'password', 'Sign in']);
  assert.equal(await check(form({ button: 'type="button" aria-label="Show password" aria-pressed="false"', turn: "const on = p.type === 'password'; p.type = on ? 'text' : 'password'; eye.ariaPressed = String(on);" })), GOOD);
  // One that is drawn anew in the other state.
  assert.equal(await check(form({ turn: '' }).replace('<script>', "<script>const turn = () => { const on = p.type === 'password'; p.type = on ? 'text' : 'password'; const other = document.getElementById('eye').cloneNode(true); other.ariaLabel = on ? 'Hide password' : 'Show password'; other.onclick = turn; document.getElementById('eye').replaceWith(other); }; eye.onclick = turn;")), GOOD);
  // A box for both fields.
  assert.equal(await check(`<form><label>New password <input type="password" id="a" ${SAFE}></label><label>Again <input type="password" id="b" ${SAFE}></label><label><input type="checkbox" onchange="a.type = b.type = this.checked ? 'text' : 'password'"> Show passwords</label></form>`), GOOD);
  // One that shows it only while a finger is on it.
  assert.equal(await check(form({ turn: '' }).replace('<script>', "<script>eye.onpointerdown = () => { p.type = 'text'; }; eye.onpointerup = () => { p.type = 'password'; };")), GOOD);
});

test('an eye that sends the form is found', async () => {
  assert.equal(await check(form({ button: 'aria-label="Show password"' })), `${WRONG}field "Password": a tap on "Show password" sends the form, which the browser then refuses. Give it type="button"`);
  assert.equal(await check(form({ button: 'aria-label="Show password"' }).replace('type="email" required', '')), `${WRONG}field "Password": a tap on "Show password" sends the form. Give it type="button"`);
  assert.equal(await driver.page.title(), 'Sign in');
});

test('an eye that not everybody can use is found', async () => {
  const silent = "p.type = p.type === 'password' ? 'text' : 'password';";
  assert.equal(await check(form({ turn: silent })), `${WRONG}field "Password": screen readers hear "Show password" in both cases, and not whether the password shows. Change its name to "Hide password", or set aria-pressed`);
  assert.equal(await check(form({ button: 'type="button" tabindex="-1" aria-label="Show password"' })), `${WRONG}field "Password": the Tab key does not reach "Show password"`);
  assert.equal(await check(form({ tag: 'span', button: 'tabindex="0" role="button" aria-label="Show password"' })), `${WRONG}field "Password": the space bar does nothing at "Show password"`);
  assert.match(await check(form({ button: 'type="button" class="eye"', turn: silent }).replace('👁', '<svg width="20" height="20"></svg>')), /the button with the eye has no name/);
});

test('a text that a phone writes in another way while it shows is found', async () => {
  assert.equal(await check(form({ input: '' })), `${WRONG}field "Password": while it shows, iPhones write its first letter large. Give the field autocapitalize="off"`);
  assert.equal(await check(form({ input: '' }), { assertShowsPassword: { except: 'first letter' } }), GOOD);
});

test('an eye that does nothing, loses the text or never hides it is found', async () => {
  assert.equal(await check(form({ turn: '' })), `${WRONG}field "Password": a tap on "Show password" does not show the password`);
  assert.match(await check(form({ turn: `${TURN} p.value = '';` })), /what was typed is gone once the password shows/);
  assert.match(await check(form({ turn: "p.type = 'text'; eye.ariaLabel = 'Hide password';" })), /a second tap on "Show password" does not hide the password again/);
});

test('a page without a password or an eye is named', async () => {
  assert.equal(await check('<label>Name <input></label>'), 'there is no password field here. Open the form before this step');
  assert.match(await check('<form><label>Password <input type="password"></label><a href="#f">Forgot password?</a><button>Sign in</button></form>'), /^no button that shows the password was found at the password field/);
});
