import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ScreenReader } from '../src/drivers/android-reader.js';
import { findUnnamed, parseUiAutomator } from '../src/drivers/android.js';
import { findElement, formatElements } from '../src/elements.js';

const node = (type, place, { text = '', hint = '', says = '', id = '', more = '' } = {}, inside = '') =>
  `<node${more} text="${text}" hint="${hint}" resource-id="${id}" class="android.${type}" content-desc="${says}" enabled="true" bounds="[${place[0]},${place[1]}][${place[2]},${place[3]}]"${inside ? `>${inside}</node>` : ' />'}`;
const page = (...parts) => `<hierarchy>${node('view.View', [0, 0, 1080, 2400], {}, parts.join(''))}</hierarchy>`;
const [name, email, size] = [[42, 378, 1038, 525], [42, 525, 1038, 724], [42, 619, 440, 766]];
/** A form of a Flutter app, as our reader lists it on Android 15. */
const FORM = page(node('widget.EditText', name, { hint: 'Name' }), node('widget.EditText', email, { text: 'old@x.io', hint: 'Email &#34;work&#34; &amp; more' }, node('view.View', [42, 682, 300, 724], { says: 'We never share it' })));
test('a field of a Flutter app is found by its label, whether something is in it or not', () => {
  const elements = parseUiAutomator(FORM);
  const at = (text, field) => findElement(elements, { text, ...(field && { field }) })?.y;
  assert.equal(at('Name', 'text'), 378);
  assert.equal(at('Email', 'text'), 525);
  assert.equal(at('Email'), 525, 'the label stays in sight above the text');
  assert.equal(findElement(elements, { text: 'Email "work" & more', exact: true }).y, 525);
  assert.equal(at('old@x.io'), 525);
});

test('elsewhere the words of an empty field are gone once something is in it, and only a step for a field finds it by them', () => {
  const field = (text) => parseUiAutomator(`<hierarchy>${node('widget.LinearLayout', [0, 0, 1080, 2400], {}, node('widget.EditText', name, { text, hint: 'Name' }))}</hierarchy>`);
  assert.equal(findElement(field('tea'), { text: 'Name', field: 'text' }).y, 378);
  assert.equal(findElement(field('tea'), { text: 'Name' }), undefined);
  assert.doesNotMatch(formatElements(field('tea')), /Name/);
  // Android itself gives the hint as the text of an empty field.
  assert.equal(field('Name').filter((e) => e.text === 'Name').length, 1);
});

test('a list with only a label has a name', () => {
  const list = (hint) => findUnnamed(page(node('widget.Button', size, { hint, more: ' NAF="true"' })));
  assert.equal(list('').length, 1);
  assert.deepEqual(list('Size'), []);
});

test("the reader is copied to the device once, and Android's own reads the screen where it does not work", async () => {
  const calls = [];
  const adbWith = (own) => async (args) => {
    const what = args[0] === 'push' ? 'push' : args[1].match(/app_process .*Reader (\S*)|uiautomator|rm/)[0].replace(/^app_process \S+ /, '').trim();
    calls.push(what);
    return { stdout: what.startsWith('Reader') ? own : what === 'uiautomator' ? '<hierarchy>theirs</hierarchy>' : '' };
  };
  const good = new ScreenReader(adbWith(FORM));
  assert.equal((await good.read()).stdout, FORM);
  await good.read('--compressed');
  await good.remove();
  assert.deepEqual(calls.splice(0), ['push', 'Reader', 'Reader --compressed', 'rm']);
  const bad = new ScreenReader(adbWith('Killed'));
  for (let i = 0; i < 4; i++) assert.match((await bad.read()).stdout, /theirs/);
  assert.deepEqual(calls, ['push', 'Reader', 'uiautomator', 'Reader', 'uiautomator', 'Reader', 'uiautomator', 'uiautomator']);
});

test('a time in which nothing can read the screen does not switch off the reader that finds the labels of Flutter', async () => {
  let own = '';
  const reader = new ScreenReader(async (args) => ({ stdout: /Reader/.test(args[1]) ? own : 'cat: No such file or directory' }));
  for (let i = 0; i < 5; i++) assert.doesNotMatch((await reader.read()).stdout, /hierarchy/);
  own = FORM;
  assert.equal((await reader.read()).stdout, FORM);
});

test('a field gets a text as a whole through the standard input, and says whether it took it', async () => {
  const calls = [];
  const readerSaying = (stdout) => new ScreenReader(async (args, options) => (calls.push([args.join(' '), options?.input]), { stdout }));
  assert.equal(await readerSaying('done\n').fill('14'), true);
  assert.equal(await readerSaying('refused\n').fill('14'), false);
  assert.match(calls[1][0], /^shell .*Reader --fill$/);
  assert.equal(calls[1][1], '14');
});
