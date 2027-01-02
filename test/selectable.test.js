import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { hasLineNumbers } from '../src/selectable.js';

const LONG = 'Our teas come from small gardens in the hills, where people pick them by hand and dry them in the sun for two days.';
const IBAN = '<p>IBAN</p><p>DE89 3704 0044 0532 0130 00</p>';
let driver;
before(async () => {
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(() => driver.stop());
const check = async (body, step = 'assertSelectable') => {
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><meta charset="utf-8"><title>Shop</title><main><h1>Shop</h1>${body}</main>`)}`);
  return (await runStep(driver, normalizeStep(step), {})).text;
};

test('numbers, codes and texts that can be copied pass, and buttons are left out', async () => {
  assert.equal(await check(`${IBAN}<p>${LONG}</p><p>Order <b>#A-10023</b></p><pre>npm install\nnpm test</pre><button style="user-select: none">10023 10024</button>`), '4 texts can be copied as they show');
  assert.equal(await check('<p>On 12/31/2026</p><p style="user-select: none">12/31/2026</p><p style="user-select: none">Short</p>'), 'there is no number, code or longer text here that people would copy');
});

test('what cannot be selected or copied is found, with the reason', async () => {
  await assert.rejects(check(`<section class="app" style="user-select: none"><div>${IBAN}</div><p>${LONG}</p></section>`), /:\n"DE89 3704 0044 0532 0130 00" and 1 more: cannot be selected, because section\.app has user-select: none$/);
  await assert.rejects(check(`${IBAN}<script>document.addEventListener('selectstart', (e) => e.preventDefault())</script>`), /\n"DE89[^\n]+: cannot be selected, because a script/);
  await assert.rejects(check(`${IBAN}<script>document.addEventListener('copy', (e) => e.preventDefault())</script>`), /\n"DE89[^\n]+: can be selected, but a script of the page stops copying it/);
  assert.match(await check(`<div style="user-select: none">${IBAN}</div>`, { assertSelectable: { except: 'DE89' } }), /^1 text/);
});

test('what comes along with a copy is found', async () => {
  const adds = (text) => `<script>document.addEventListener('copy', (e) => { e.clipboardData.setData('text/plain', ${text}); e.preventDefault(); })</script>`;
  await assert.rejects(check(`<p>${LONG}</p>${adds("getSelection() + ' Read more at our shop'")}`), /: brings "Read more at our shop" along, which a script/);
  await assert.rejects(check(`${IBAN}${adds("'No copies please'")}`), /: becomes "No copies please" on the clipboard/);
  await assert.rejects(check('<p>Parcel</p><p>JD0146&shy;0000123&#8203;4567</p>'), /: brings signs along that nobody sees/);
  await assert.rejects(check(`<pre>${['let a', 'let b', 'let c'].map((line, i) => `<i>${i + 1}</i> ${line}\n`).join('')}</pre>`), /: brings the line numbers along/);
  assert.match(await check(`<pre>${['let a', 'let b', 'let c'].map((line, i) => `<i style="user-select: none">${i + 1}</i> ${line}\n`).join('')}</pre>`), /^1 text/);
});

test('numbers in a code are not all line numbers', () => {
  assert.equal(hasLineNumbers('1\nlet a\n2\nlet b\n3\nlet c'), true);
  for (const text of ['1\n2\n3\n4', '10 cups\n20 cups\n30 cups', 'a\nb\n1 c', '1 a\n2 b']) assert.equal(hasLineNumbers(text), false, text);
});
