import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let phone, desktop, server, body;
before(async () => {
  server = createServer((req, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>List</title><h1>To buy</h1>${body}`)).listen(0);
  [phone, desktop] = await Promise.all(['Pixel 9', 'Desktop Chrome'].map((device) => createDriver('browser', { device })));
});
after(() => Promise.all([phone?.stop(), desktop?.stop(), server?.close()]));
/** A list that is sorted by dragging. Each word in `how` changes how it works. */
const list = (...how) => `<style>li { padding: 16px; margin: 4px; border: 1px solid; touch-action: ${how.includes('stuck') ? 'none' : 'pan-y'}; user-select: none } li b { cursor: ${how.includes('handle') ? 'grab' : 'auto'}; touch-action: none; padding: 8px }</style>
<ul id="u"></ul><p style="height:2000px">Write to us</p><script>
  const how = '${how.join(' ')}'.split(' ');
  sessionStorage.page ??= '';
  let all = JSON.parse(sessionStorage.order ?? '["Milk","Bread","Eggs","Salt"]'), held, picked;
  const store = () => { if (!how.includes('forgets')) sessionStorage.order = JSON.stringify(all); };
  const move = (name, to) => { all = all.filter((one) => one !== name); all.splice(to, 0, name); if (how.includes('doubles')) all.push(name); store(); draw(); };
  const draw = () => {
    u.innerHTML = all.map((name, i) => '<li data-name="' + name + '"' + (how.includes('keys') ? ' tabindex="0"' : '') + '>' + (i + 1) + '. <span>' + name + '</span>' + (how.includes('handle') ? ' <b' + (how.includes('grip') ? ' tabindex="0" role="button"' : '') + '>::</b>' : '') + (how.includes('buttons') ? ' <button>Move up</button>' : '') + '</li>').join('');
    for (const li of u.children) {
      const grip = li.querySelector('b') ?? li;
      let rest;
      grip.onpointerdown = (e) => { if (how.includes('press') && e.pointerType === 'touch') rest = setTimeout(() => (held = li.dataset.name), 250); else held = li.dataset.name; };
      li.onpointermove = () => {};
      grip.onpointercancel = () => { clearTimeout(rest); held = undefined; };
      grip.onkeydown = li.onkeydown = (e) => {
        if (!how.includes('keys') && !how.includes('grip')) return;
        e.stopPropagation();
        if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); picked = picked ? undefined : li.dataset.name; }
        const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
        if (picked && by) { e.preventDefault(); const name = picked; move(name, all.indexOf(name) + by); const now = u.querySelector('[data-name=' + name + ']'); (how.includes('grip') ? now.querySelector('b') : now).focus(); }
      };
    }
  };
  addEventListener('touchmove', (e) => held && e.cancelable && e.preventDefault(), { passive: false });
  addEventListener('pointerup', (e) => {
    const name = held; held = undefined;
    const over = [...u.children].findIndex((li) => { const box = li.getBoundingClientRect(); return e.clientY >= box.top && e.clientY <= box.bottom; });
    if (name && over >= 0 && !how.includes('still') && all[over] !== name) move(name, over);
  });
  draw();
</script>`;
const check = async (driver, how, step = {}) => {
  body = list(...how);
  await driver.forget?.();
  await driver.open(`http://127.0.0.1:${server.address().port}/${how.join('-')}-${Math.random()}`);
  await driver.page.evaluate(() => { sessionStorage.clear(); });
  await driver.reload();
  try {
    return (await runStep(driver, normalizeStep({ assertReorders: { text: 'Milk', to: 'Eggs', timeout: 1500, ...step } }))).text;
  } catch (err) {
    return err.message;
  }
};
const WRONG = 'not everybody can sort the list of "Milk", or it does not last:\n';

test('lists that everybody can sort pass', async () => {
  assert.equal(await check(desktop, ['keys']), 'moves behind "Eggs", and back with the keyboard');
  assert.equal(await check(desktop, ['handle', 'grip']), 'moves behind "Eggs", and back with the keyboard');
  assert.equal(await check(desktop, ['buttons']), 'moves behind "Eggs"');
  assert.equal(await check(desktop, ['keys'], { text: 'Salt', to: 'Bread' }), 'moves before "Bread", and back with the keyboard');
  assert.equal(await check(phone, ['press', 'keys']), 'moves behind "Eggs", and back with the keyboard');
  assert.equal(await check(phone, ['handle', 'grip']), 'moves behind "Eggs", and back with the keyboard');
});

test('what shuts people out of sorting is found', async () => {
  assert.equal(await check(desktop, ['forgets', 'keys']), `${WRONG}after a reload the old order is back. Store the new one when something is dropped`);
  assert.equal(await check(desktop, []), `${WRONG}the keyboard reaches nothing that moves "Milk", and it has no button for that. Add buttons such as "Move up", or let the arrow keys move it`);
  assert.equal(await check(desktop, [], { except: 'keyboard' }), 'moves behind "Eggs"');
  assert.match(await check(desktop, ['doubles', 'keys']), /after the drop the list shows "Milk" 2 times/);
  assert.equal(await check(phone, ['stuck', 'buttons']), `${WRONG}a finger that scrolls down over the list does not move the page. Give the entries a handle, or let them move only after a long press`);
});

test('what cannot be sorted says so', async () => {
  assert.equal(await check(desktop, ['still']), 'nothing moves when "Milk" is dragged to "Eggs". Name two entries of one list that can be sorted, or what it is dragged by');
  assert.match(await check(phone, ['still']), /^nothing moves when a finger drags "Milk" to "Eggs"\. If a mouse does it, nobody can sort this list on a phone/);
  assert.throws(() => normalizeStep({ assertReorders: 'Milk' }), /assertReorders needs to/);
  assert.throws(() => normalizeStep({ assertReorders: { text: 'Milk', to: { x: 1, y: 2 } } }), /to must be the text of an entry/);
});
