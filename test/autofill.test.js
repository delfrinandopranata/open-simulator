import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { judgeField, meaningOf } from '../src/autofill.js';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const FORM = `<form onsubmit="return false"><label>Name <input name="name" autocomplete="name"></label><label>Email <input type="email" name="email"></label>
<label>Country <select name="country"><option value="">Choose</option><option value="DE">Germany</option><option value="US">United States</option></select></label>
<label>State <select name="state"><option value="">Choose</option></select></label><label>Coupon <input name="coupon"></label><button>Order</button></form>
<form><label>Email <input type="email" id="news"></label><button>Subscribe</button></form><script>
const [name, email, country, state, coupon, order] = document.forms[0].elements;
country.onchange = () => setTimeout(() => state.innerHTML = country.value === 'US' ? '<option value="">Choose</option><option value="OR">Oregon</option>' : '', 50);`;
let driver;
before(async () => (driver = await createDriver('browser', { device: 'Pixel 9' })));
after(() => driver?.stop());
const run = async (script = '', more = {}) => {
  await driver.open(`data:text/html,${encodeURIComponent(`<!doctype html><html lang="en"><title>Order</title><meta name="viewport" content="width=device-width">${FORM}${script}</script></html>`)}`);
  return runStep(driver, normalizeStep({ assertAutofills: more }));
};
const WRONG = 'the form does not take what the browser fills in:\n';

test('a form that takes what the browser fills in passes', async () => {
  const button = 'order.disabled = true; document.forms[0].oninput = () => { order.disabled = !email.value; };';
  assert.equal((await run(button)).text, 'filled in 4 fields');
  assert.deepEqual(await driver.page.evaluate(() => [...document.querySelectorAll('input, select')].map((el) => el.value)), ['Ada Lovelace', 'ada@example.com', 'US', 'OR', '', '']);
});

test('a form that only hears keys is found', async () => {
  const script = `order.disabled = true; email.addEventListener('keyup', (e) => { if (e.key) order.disabled = false; });
    let typed = ''; name.onkeypress = () => { typed = 'keys'; }; name.onchange = () => { if (!typed) name.value = ''; };`;
  await assert.rejects(run(script), { message: `${WRONG}field "Name" <input[name=name]> is empty after the browser filled in "Ada Lovelace", and keeps it when somebody types it\nthe button "Order" stays off after the browser filled in the form, and is on when somebody types the same` });
  assert.equal((await run(script, { except: ['Name', 'Order'] })).text, 'filled in 4 fields');
});

test('an error over the key that is not there is found', async () => {
  await assert.rejects(run("email.onkeydown = (e) => { if (e.key.toLowerCase() === 'enter') order.click(); };"), /has an error while the browser fills in the form: .*toLowerCase.*event\.key is undefined there/);
});

test('a page without such a field says so', async () => {
  await driver.open('data:text/html,<label>Coupon <input></label>');
  await assert.rejects(runStep(driver, normalizeStep('assertAutofills')), /there is no field here that a browser fills in/);
});

test('what a field is for comes from autocomplete, else from its type and name', () => {
  const field = (names, more = {}) => meaningOf({ type: 'text', fills: [], names: [names], ...more });
  assert.deepEqual(['First name', 'Full name', 'Your name *', 'City', 'ZIP code', 'Address line 2', 'Coupon', 'Product name of the day'].map((name) => field(name)), ['given-name', 'name', 'name', 'address-level2', 'postal-code', 'address-line2', undefined, undefined]);
  assert.equal(field('City', { fills: ['shipping', 'postal-code'] }), 'postal-code');
  assert.equal(field('City', { fills: ['off'] }), undefined);
  assert.equal(field('Code', { fills: ['one-time-code'] }), undefined);
  assert.equal(judgeField({ value: '+12025550123', filled: { value: '(202) 555-0123' }, typed: { value: '202-555-0123' } }), undefined);
  assert.equal(judgeField({ value: '2025550123', filled: { value: '(202) 555-0123' }, typed: { value: '' } }), undefined, 'typing that goes wrong is none of its business');
  assert.match(judgeField({ value: 'a', filled: { value: 'a', isWrong: true }, typed: { value: 'a' } }), /marked as wrong/);
});
