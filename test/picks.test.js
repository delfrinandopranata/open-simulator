import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Desktop Chrome' }); });
after(() => driver?.stop());

/** A form with a field that suggests towns. Each name in `wrong` takes one thing away that a good one has. */
const form = (...wrong) => `<!doctype html><html lang="en"><title>Trip</title><form action="/sent"><label>City <input id="f" autocomplete="off" role="combobox" aria-expanded="false"></label><ul id="list" role="listbox" style="list-style: none; cursor: pointer" hidden></ul><p>Trip</p><label>Date <input></label><button>Go</button></form><script>
  const wrong = ${JSON.stringify(wrong)}; let at = -1; let chosen = '';
  const close = () => { list.hidden = true; at = -1; f.removeAttribute('aria-activedescendant'); };
  const take = (text) => { f.value = chosen = text; close(); };
  const mark = () => { [...list.children].forEach((li, i) => { li.style.background = i === at ? 'yellow' : ''; if (!wrong.includes('said')) li.ariaSelected = i === at; }); if (!wrong.includes('said')) f.setAttribute('aria-activedescendant', 'o' + at); };
  f.oninput = () => setTimeout(() => {
    const fits = ['Bogor', 'Bogota', 'Bandung'].filter((town) => town.toLowerCase().startsWith(f.value.toLowerCase()));
    list.replaceChildren(...fits.map((town, i) => { const li = document.createElement('li'); li.id = 'o' + i; li.role = 'option'; li.textContent = town; li.onmousedown = (e) => { e.preventDefault(); if (!wrong.includes('tap')) take(town); }; return li; }));
    list.hidden = !fits.length;
  }, 150);
  f.onkeydown = (e) => {
    if (e.key === 'Escape' && !wrong.includes('escape')) close();
    if (e.key === 'ArrowDown' && !wrong.includes('keys')) { at = Math.min(at + 1, list.children.length - 1); mark(); }
    if (e.key === 'Enter' && at >= 0) { if (!wrong.includes('sends')) { e.preventDefault(); take(list.children[at].textContent); } }
    else if (e.key === 'Enter' && !list.hidden && !wrong.includes('sends')) e.preventDefault();
  };
  f.onblur = () => { if (wrong.includes('lost')) f.value = ''; if (!wrong.includes('stays')) close(); };
</script></html>`;
const check = async (page, step = {}) => {
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(page)}`);
  try {
    return (await runStep(driver, normalizeStep({ assertPicks: { text: 'Bog', into: 'City', timeout: 2_000, ...step } }))).text;
  } catch (err) {
    return err.message;
  }
};
const WRONG = 'the suggestions in "City" are not right:\n';

test('suggestions that everybody can choose pass', async () => {
  assert.equal(await check(form()), '"Bogor" can be chosen with the keyboard and with a tap');
  assert.equal(await check(form(), { option: 'Bogota' }), '"Bogota" can be chosen with the keyboard and with a tap');
  // One leads to a page, as in the search of a shop.
  const links = '<title>Shop</title><label>City <input id="f"></label><ul id="list"></ul><script>f.oninput = () => { list.innerHTML = f.value && "<li><a href=\'about:blank\'>Bogor</a></li>"; }; f.onkeydown = (e) => { if (e.key === "ArrowDown") { e.preventDefault(); list.querySelector("a").focus(); } }; addEventListener("keydown", (e) => { if (e.key === "Escape") list.innerHTML = ""; });</script>';
  assert.equal(await check(links), '"Bogor" can be chosen with the keyboard and with a tap');
});

test('what the keyboard cannot do is found', async () => {
  assert.equal(await check(form('keys')), `${WRONG}the arrow keys and Enter do not take "Bogor", so nobody can choose without a mouse or a finger`);
  assert.equal(await check(form('sends')), `${WRONG}Enter sends the form, and does not take "Bogor", which the arrow key leads to. Keep the form from being sent while the suggestions are open`);
  assert.equal(await check(form('said')), `${WRONG}screen readers do not say which suggestion the arrow keys lead to. Give the field role="combobox" and aria-activedescendant, and each suggestion role="option"`);
  assert.equal(await check(form('escape')), `${WRONG}Escape does not close the suggestions, which lie over what comes next`);
  assert.equal(await check(form('escape'), { except: 'Escape' }), '"Bogor" can be chosen with the keyboard and with a tap');
});

test('a choice that is lost is found', async () => {
  assert.equal(await check(form('tap')), `${WRONG}a tap on "Bogota" does not take it`);
  assert.equal(await check(form('lost')), `${WRONG}"Bogota" is gone again when the person goes on to the next field`);
});

test('assertPicks says why it cannot tell', async () => {
  assert.equal(await check(form(), { text: 'Xy' }), 'nothing is suggested when "Xy" is typed into "City"');
  assert.equal(await check(form(), { option: 'Bonn' }), 'the suggestions for "Bog" are "Bogor", "Bogota", and not "Bonn"');
  assert.match(await check('<label>City <input list="l"></label><datalist id="l"><option>Bogor</datalist>'), /^the browser itself draws the suggestions of "City"/);
  assert.throws(() => normalizeStep({ assertPicks: 'Bog' }), /assertPicks needs text/);
  assert.throws(() => normalizeStep({ assertPicks: { text: 'Bog', into: 'City', option: ' ' } }), /option must be/);
});
