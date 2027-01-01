import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Pixel 9' }); });
after(() => driver?.stop());

const ROWS = ['Milk', 'Tea', 'Bread', 'Rice'];
const RIGHT = { all: 'boxes.forEach((b) => { b.checked = all.checked; });', one: 'all.checked = boxes.every((b) => b.checked); all.indeterminate = !all.checked && boxes.some((b) => b.checked);', count: 'boxes.filter((b) => b.checked).length' };
/** A list with a box for all, made in different ways. */
const page = ({ all, one, count } = {}, hide = '') => `data:text/html,${encodeURIComponent(`<!doctype html><html lang="en"><title>List</title><meta name="viewport" content="width=device-width">
<p id="count"></p><table><tr><th><input type="checkbox" id="all" aria-label="Select all"><th>Name</tr>${ROWS.map((name) => `<tr${name === hide ? ' hidden' : ''}><td><input type="checkbox" class="one" aria-label="${name}"><td>${name}</tr>`).join('')}</table>
<script>const boxes = [...document.querySelectorAll('.one')]; const all = document.querySelector('#all'); const say = () => { const n = ${count ?? RIGHT.count}; document.querySelector('#count').textContent = n ? n + ' selected' : ''; };
all.onchange = () => { ${all ?? RIGHT.all} say(); }; boxes.forEach((b) => { b.onchange = () => { ${one ?? RIGHT.one} say(); }; });</script></html>`)}`;
const run = async (address, more) => {
  await driver.open(address);
  return (await runStep(driver, normalizeStep({ assertSelectsAll: { text: 'Select all', ...more } }))).text;
};
const wrong = (...lines) => ({ message: `"Select all" and the entries of the list do not fit together:\n${lines.join('\n')}` });

test('a box that ticks all entries passes, and nothing is ticked afterwards', async () => {
  assert.equal(await run(page()), 'it ticks 4 entries and takes the ticks away again');
  assert.equal(await driver.page.evaluate(() => document.querySelectorAll(':checked').length), 0);
  await driver.page.evaluate(() => document.querySelector('.one').click());
  assert.equal((await runStep(driver, normalizeStep({ assertSelectsAll: { leftOf: 'Name' } }))).text, 'it ticks 4 entries and takes the ticks away again', 'from some ticks, and without a name');
});

test('a box that does not follow the entries is found', async () => {
  await assert.rejects(run(page({ one: '' })), wrong('it stays ticked when "Milk" is taken out'));
  await assert.rejects(run(page({ one: 'if (!boxes.every((b) => b.checked)) all.checked = false;' })), wrong('it stays empty although every entry is ticked again, so the next tap does not take the ticks away'));
});

test('entries that are left out or that nobody sees are found', async () => {
  await assert.rejects(run(page({ all: 'boxes.slice(0, 3).forEach((b) => { b.checked = all.checked; });' })), wrong('it leaves out "Rice"'));
  await assert.rejects(run(page({}, 'Tea')), wrong('it also ticks what does not show, so people delete or send more than they see: "Tea"'));
});

test('a wrong count is found', async () => {
await assert.rejects(run(page({ count: 'boxes.some((b) => b.checked) ? 4 : 0' })), wrong('the page says "4 selected" after one of 4 was taken out'));
  await assert.rejects(run(page({ count: 'all.checked ? 4 : 0' })), wrong('the page no longer says how many are ticked after "Milk" was taken out'));
  await assert.rejects(run(page({ count: 'boxes.filter((b) => b.checked).length - 1' })), /the page says "3 selected" when 4 entries are ticked/);
});

test('boxes of a library, which are no real ones, work too, and the keyboard has to reach them', async () => {
  const own = (stop, role = 'table') => `data:text/html,${encodeURIComponent(`<!doctype html><html lang="en"><title>L</title><style>[role=checkbox]{display:inline-block;width:20px;height:20px;border:1px solid}</style><div role="${role}">${['Select all', 'Milk', 'Tea'].map((name) => `<div role="row"><span role="checkbox" ${stop} aria-checked="false" aria-label="${name}"></span> ${name === 'Select all' ? '' : name}</div>`).join('')}</div>
<script>const [all, ...rest] = document.querySelectorAll('[role=checkbox]'); const on = (b) => b.ariaChecked === 'true'; const turn = (b) => { const to = String(!on(b)); b.ariaChecked = to; if (b === all) rest.forEach((r) => { r.ariaChecked = to; }); else all.ariaChecked = rest.every(on) ? 'true' : rest.some(on) ? 'mixed' : 'false'; };
for (const b of [all, ...rest]) { b.onclick = () => turn(b); b.onkeydown = (e) => { if (e.key === ' ') { e.preventDefault(); turn(b); } }; }</script></html>`)}`;
  assert.equal(await run(own('tabindex="0"')), 'it ticks 2 entries and takes the ticks away again');
  await assert.rejects(run(own('')), wrong('the Tab key does not reach it'));
  assert.equal(await run(own('tabindex="-1"', 'grid')), 'it ticks 2 entries and takes the ticks away again', 'the arrow keys lead there');
  assert.equal(await run(own(''), { except: 'Tab key' }), 'it ticks 2 entries and takes the ticks away again');
});

test('something else than such a box says so', async () => {
  await assert.rejects(run('data:text/html,<button>Select all</button>'), /"Select all" is no box to tick/);
  await assert.rejects(run('data:text/html,<label><input type=checkbox> Select all</label>'), /no entry with a box to tick shows/);
  await assert.rejects(run(page({ all: '' })), /ticks no entry of the list/);
});
