import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Labels, mayHaveLabels, withLabels } from '../src/drivers/android-labels.js';
import { findUnnamed, parseUiAutomator } from '../src/drivers/android.js';
import { findElement, formatElements } from '../src/elements.js';

const node = (type, place, { text = '', says = '', id = '', more = '' } = {}, inside = '') =>
  `<node${more} text="${text}" resource-id="${id}" class="android.${type}" content-desc="${says}" enabled="true" bounds="[${place[0]},${place[1]}][${place[2]},${place[3]}]"${inside ? `>${inside}</node>` : ' />'}`;
const page = (...parts) => `<hierarchy>${node('view.View', [0, 0, 1080, 2400], {}, parts.join(''))}</hierarchy>`;
const [name, email, size] = [[42, 378, 1038, 525], [42, 525, 1038, 724], [42, 619, 440, 766]];
/** A form of a Flutter app, as Android 15 lists it. */
const FORM = page(node('widget.EditText', name), node('widget.EditText', email, { text: 'old@x.io' }, node('view.View', [42, 682, 300, 724], { says: 'We never share it' })));
const LABELS = [{ hint: 'Name', at: name }, { hint: 'Email "work" & more', at: email }];

test('a field of a Flutter app is found by its label, whether something is in it or not', () => {
  const elements = parseUiAutomator(withLabels(FORM, LABELS));
  const at = (text, field) => findElement(elements, { text, ...(field && { field }) })?.y;
  assert.equal(at('Name', 'text'), 378);
  assert.equal(at('Email', 'text'), 525);
  assert.equal(at('Email'), 525, 'the label stays in sight above the text');
  assert.equal(findElement(elements, { text: 'Email "work" & more', exact: true }).y, 525);
  assert.equal(at('old@x.io'), 525);
  assert.equal(findElement(parseUiAutomator(FORM), { text: 'Email', field: 'text' }), undefined);
});

test('elsewhere the words of an empty field are gone once something is in it, and only a step for a field finds it by them', () => {
  const field = (text) => `<hierarchy>${node('widget.LinearLayout', [0, 0, 1080, 2400], {}, node('widget.EditText', name, { text }))}</hierarchy>`;
  const filled = parseUiAutomator(withLabels(field('tea'), [LABELS[0]]));
  assert.equal(findElement(filled, { text: 'Name', field: 'text' }).y, 378);
  assert.equal(findElement(filled, { text: 'Name' }), undefined);
  assert.doesNotMatch(formatElements(filled), /Name/);
  // Android itself gives the hint as the text of an empty field.
  assert.equal(parseUiAutomator(withLabels(field('Name'), [LABELS[0]])).filter((e) => e.text === 'Name').length, 1);
});

test('a label goes to the field at its place, also where the screen cuts the field off', () => {
  const cut = page(node('widget.EditText', [42, 2300, 1038, 2400]), node('widget.EditText', name));
  const texts = parseUiAutomator(withLabels(cut, [{ hint: 'Note', at: [42, 2300, 1038, 2560] }, { hint: 'Gone', at: [0, 0, 5, 5] }, LABELS[0]])).map((e) => e.text);
  assert.deepEqual(texts, ['', 'Note', 'Name']);
});

test('a list without a name of its own has one once its label is known', () => {
  const list = page(node('widget.Button', size, { more: ' NAF="true"' }));
  assert.equal(findUnnamed(list).length, 1);
  assert.deepEqual(findUnnamed(withLabels(list, [{ hint: 'Size', at: size }])), []);
});

test('only screens that could have labels are asked for them', () => {
  assert.ok(mayHaveLabels(FORM));
  assert.ok(mayHaveLabels(page(node('widget.Button', size))));
  assert.ok(!mayHaveLabels(page(node('widget.Button', size, { says: 'Save' }))));
  assert.ok(!mayHaveLabels(page(node('widget.TextView', name, { id: 'com.a:id/title', text: 'Hi' }), node('view.View', size))), 'a line between two rows');
  assert.ok(!mayHaveLabels(page(node('widget.EditText', name, { more: ' hint="Name"' }))), 'a newer Android tells them itself');
});

test('a device is asked once for each screen, and no more after it failed three times', async () => {
  const calls = [];
  const adbWith = (stdout) => async (args) => (calls.push(args[0]), { stdout });
  const labels = new Labels(adbWith(`${JSON.stringify(LABELS)}\n`));
  assert.match(await labels.addTo(FORM), /hint="Name"/);
  assert.match(await labels.addTo(FORM), /hint="Email &#34;work&#34; &#38; more"/);
  assert.deepEqual(calls.splice(0), ['push', 'shell']);
  await labels.remove();
  assert.deepEqual(calls.splice(0), ['shell']);
  assert.equal(await new Labels(adbWith('null\n')).addTo(FORM), FORM);
  calls.length = 0;
  const broken = new Labels(adbWith('Killed'));
  for (let i = 0; i < 5; i++) assert.equal(await broken.addTo(FORM), FORM);
  assert.deepEqual(calls, ['push', 'shell', 'shell', 'shell']);
});
