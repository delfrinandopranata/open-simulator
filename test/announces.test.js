import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** A shop whose button runs this script. `toast(html, ms, attributes)` shows a message at the bottom for a while. */
const shop = (script, more = '') => `data:text/html,${encodeURIComponent(`<!doctype html><html lang="en"><title>Tea</title><meta name="viewport" content="width=device-width"><h1>Sencha</h1><p>Green tea</p><button id="add">Add to cart</button><p id="count">Cart 0</p>${more}<script>
const toast = (html, ms, attributes = '') => {
  const box = document.createElement('div');
  box.innerHTML = '<div style="position:fixed;bottom:20px;left:20px;background:white" ' + attributes + '>' + html + '</div>';
  document.body.append(box);
  if (ms) setTimeout(() => box.remove(), ms);
};
add.onclick = () => { ${script} };
</script></html>`)}`;

let driver;
before(async () => (driver = await createDriver('browser', { device: 'Pixel 9' })));
after(() => driver?.stop());
const check = async (script, { more, ...step } = {}) => {
  await driver.open(shop(script, more));
  return runStep(driver, normalizeStep({ assertAnnounces: { text: 'Add to cart', timeout: 2_000, ...step } }));
};

test('messages that screen readers say', async () => {
  const says = /^the page says "Added to cart"$/;
  assert.match((await check(`toast('Added to cart', 4000, 'role="status"')`)).text, says);
  assert.match((await check(`setTimeout(() => (note.textContent = 'Added to cart'), 300)`, { more: '<p id="note" aria-live="polite"></p>' })).text, says);
  // Some show one text and let a hidden one be said.
  assert.match((await check(`toast('Added to cart'); note.textContent = 'Added to cart'`, { more: '<p id="note" role="status" style="position:absolute;width:1px;height:1px;overflow:hidden"></p>' })).text, says);
  // The focus goes to the message.
  assert.match((await check(`toast('<div tabindex="-1" id="box">Added to cart</div>'); box.focus()`)).text, says);
});

test('messages that screen readers do not say', async () => {
  const silent = /^Error: what the page says after a tap on "Add to cart" does not reach everybody:\nscreen readers do not say "Added to cart"\. Put it into an element with role="status"/;
  await assert.rejects(check(`toast('Added to cart', 4000)`), silent);
  await assert.rejects(check(`toast('Added to cart', 4000, 'role="status" aria-hidden="true"')`), silent);
  await assert.rejects(check(`count.textContent = 'Cart one'`), /do not say "Cart one"/);
  assert.match((await check(`toast('Added to cart', 4000)`, { except: 'screen readers' })).text, /Added/);
});

test('messages that are gone too soon', async () => {
  await assert.rejects(check(`toast('Added to cart', 700, 'role="status"')`), /"Added to cart" is gone after 0\.\d s, too soon to read it\. Let it stay for 1\.9 s at least$/);
  await assert.rejects(check(`toast('Removed from cart <button>Undo</button>', 2500, 'role="status"')`), /"Removed from cart" is gone after 2\.\d s, and with it the button "Undo"\. .*5\.0 s at least$/);
  // One text in place of another, and a word that says that it goes on.
  assert.match((await check(`note.textContent = 'Adding'; setTimeout(() => (note.textContent = 'Added to cart'), 400)`, { more: '<p id="note" role="status"></p>' })).text, /"Added to cart"/);
  assert.match((await check(`toast('Adding…', 300, 'role="status"'); setTimeout(() => toast('Added to cart', 0, 'role="status"'), 300)`)).text, /"Added to cart"/);
});

test('a message that is named, one out of sight and none at all', async () => {
  const both = `count.textContent = 'Cart one'; toast('Added to cart', 0, 'role="status"')`;
  assert.match((await check(both, { says: 'added' })).text, /"Added to cart"/);
  await assert.rejects(check(both, { says: 'Cart one' }), /do not say "Cart one"/);
  await assert.rejects(check(both, { says: 'Sold out' }), /"Sold out" did not show after a tap on "Add to cart"\. The page says "Cart one", "Added to cart"/);
  await assert.rejects(check(`document.body.insertAdjacentHTML('beforeend', '<p role="status" style="margin-top:3000px">Added to cart</p>')`), /"Added to cart" is below the edge of the screen, so nobody sees it/);
  await assert.rejects(check(''), /the page says nothing after a tap on "Add to cart"/);
  assert.match((await check(`add.textContent = 'In your cart'`)).text, /^only "Add to cart" itself changed/);
  assert.match((await check(`location.href = 'about:blank'`)).text, /opens a new page, which screen readers read from its start$/);
});
