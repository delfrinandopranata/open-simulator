import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createInterface } from 'node:readline';
import { PassThrough } from 'node:stream';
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

/** A reader whose device answers with `answer`, which gets each line, and ends the program with undefined. */
function readerWith(answer, theirs = '<hierarchy>theirs</hierarchy>', options) {
  const calls = [];
  const reader = new ScreenReader(
    async (args) => {
      calls.push(args[0] === 'push' ? 'push' : args[1].match(/uiautomator|rm/)[0]);
      return { stdout: calls.at(-1) === 'uiautomator' ? theirs : '' };
    },
    (args) => {
      assert.match(args.join(' '), /^shell .*Reader --serve/);
      calls.push(args.join(' ').includes('--serve --room') ? 'start in a room' : 'start');
      const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), kill: () => child.emit('close') });
      createInterface({ input: child.stdin }).on('line', (line) => {
        calls.push(line);
        const said = answer(line);
        if (said === undefined) child.emit('close');
        else child.stdout.write(`${said}\n`);
      });
      return child;
    },
    options,
  );
  return { reader, calls };
}

test('the reader is copied to the device once, and goes on between two looks', async () => {
  const { reader, calls } = readerWith(() => FORM);
  assert.equal((await reader.read('', 120.4)).stdout, FORM);
  await reader.read('--compressed', 5000);
  await reader.remove();
  assert.deepEqual(calls.splice(0), ['push', 'start', 'look 120', 'look 5000 --compressed', 'rm']);
});

test('on a headset, the reader counts by the window of the app', async () => {
  const { reader, calls } = readerWith(() => FORM, undefined, { isInRoom: () => true });
  await reader.read();
  assert.deepEqual(calls, ['push', 'start in a room', 'look 0']);
});

test('two screens of an app beside each other are both found', () => {
  const [left, right] = [[0, 0, 540, 2400], [540, 0, 1080, 2400]].map((place, i) => node('widget.FrameLayout', place, {}, node('widget.TextView', [place[0], 100, place[2], 200], { text: ['Inbox', 'Letter'][i] })));
  const elements = parseUiAutomator(`<hierarchy>${left}${right}</hierarchy>`);
  assert.deepEqual(['Inbox', 'Letter'].map((text) => findElement(elements, { text })?.x), [0, 540]);
});

test('a reader that ended while nobody asked is started again', async () => {
  let looks = 0;
  const { reader, calls } = readerWith(() => (++looks === 2 ? undefined : FORM));
  for (let i = 0; i < 3; i++) assert.equal((await reader.read()).stdout, FORM);
  assert.deepEqual(calls, ['push', 'start', 'look 0', 'look 0', 'start', 'look 0', 'look 0']);
});

test("where our reader does not work, Android's own reads the screen", async () => {
  const { reader, calls } = readerWith(() => undefined);
  for (let i = 0; i < 4; i++) assert.match((await reader.read()).stdout, /theirs/);
  assert.deepEqual(calls.splice(0), ['push', ...Array(3).fill(['start', 'look 0', 'uiautomator']).flat(), 'uiautomator']);
  await reader.read('--focused');
  assert.deepEqual(calls, ['uiautomator'], 'which does not know this option and is asked without it');
});

test('a time in which nothing can read the screen does not switch off the reader that finds the labels of Flutter', async () => {
  let own = 'nothing';
  const { reader } = readerWith(() => own, 'cat: No such file or directory');
  for (let i = 0; i < 5; i++) assert.doesNotMatch((await reader.read()).stdout, /hierarchy/);
  own = FORM;
  assert.equal((await reader.read()).stdout, FORM);
});

test('a field gets a text as a whole, and says whether it took it', async () => {
  const { reader, calls } = readerWith((line) => (line === `fill ${Buffer.from('é 14').toString('base64')}` ? 'done' : 'refused'));
  assert.equal(await reader.fill('é 14'), true);
  assert.equal(await reader.fill('15'), false);
  assert.equal(calls.filter((call) => call === 'start').length, 1);
});
