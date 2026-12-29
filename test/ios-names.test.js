import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FieldHints, statesInWords } from '../src/drivers/ios-names.js';
import { findUnnamed, IosDriver, parseAxe } from '../src/drivers/ios.js';
import { matchElements } from '../src/elements.js';
import { runStep } from '../src/runner.js';
import { fakeDriver } from './helpers/fake-driver.js';

const frame = (x, y, width, height) => ({ x, y, width, height });
const app = (...children) => [{ type: 'Application', AXLabel: 'rnapp', frame: frame(0, 0, 402, 874), children }];
const words = (AXLabel, x, y, width = 80) => ({ type: 'StaticText', AXLabel, frame: frame(x, y, width, 17) });
const knob = (y, AXValue = '1', more) => ({ type: 'CheckBox', AXLabel: null, AXValue, frame: frame(323, y, 63, 28), ...more });
const is = (elements, text, state) => runStep(fakeDriver({ target: 'ios', elements: () => elements }), { action: 'assertVisible', text, state, timeout: 0 });

// As a form of React Native 0.88 with `placeholder` only, on iOS 26.5.
const field = (AXValue, y, more) => ({ type: 'TextField', AXLabel: null, AXValue, frame: frame(17, y, 368, 33), ...more });
const fields = (name, password, nick, lower = 0) => [field(name, 121 - lower), field(password, 224 - lower), field(nick, 267 - lower, { AXLabel: 'Nickname' }), field('Note', 310 - lower)];

test('a field keeps the name that it showed while it was empty, so that the next text does not go into another one', () => {
  const hints = new FieldHints();
  const target = (list, text) => matchElements(parseAxe(app(...list), hints), { text, field: 'text' })[0];
  const [empty, filled] = [fields('Name', 'Password', ''), fields('Ann Lee', 'Password', '')];
  assert.equal(target(filled, 'Name').y, 267, 'without the hint, the closest thing is "Nickname"');
  hints.learn(empty, filled, 0);
  assert.equal(target(filled, 'Name').y, 121);
  assert.equal(target(fields('Ann Lee', 'Password', 'Nick', 60), 'Name').y, 61, 'also after the page moved');

  // What was typed first is not the name of the field.
  const again = fields('Zoe', 'Password', '');
  hints.learn(filled, again, 0);
  assert.equal(target(again, 'Name').y, 121);

  // A password field shows its last letter for a moment.
  hints.learn(again, fields('Zoe', '••t', ''), 1);
  assert.equal(target(fields('Zoe', '•••', ''), 'Password').y, 224);
  // Nobody sees these names, so only a step that looks for a field finds them.
  assert.deepEqual(matchElements(parseAxe(app(...fields('Zoe', '•••', '')), hints), { text: 'Password' }), []);

  hints.forget();
  assert.equal(target(again, 'Name').y, 267);
});

test('a field of several lines keeps its name too, which iOS gives in another way', () => {
  const hints = new FieldHints();
  const note = (AXLabel, AXValue) => [{ ...field(AXValue, 310), type: 'TextArea', AXLabel }];
  hints.learn(note('Note', null), note('', 'Two words'), 0);
  assert.equal(matchElements(parseAxe(app(...note('', 'Two words')), hints), { text: 'Note', field: 'text' })[0].text, 'Note');
});

test('of two fields that hold the same, each keeps its own name', () => {
  const hints = new FieldHints();
  const pair = (first, second) => [field(first, 100), field(second, 200)];
  hints.learn(pair('First', 'Second'), pair('x', 'Second'), 0);
  hints.learn(pair('x', 'Second'), pair('x', 'x'), 1);
  const elements = parseAxe(app(...pair('x', 'x')), hints);
  assert.deepEqual(['First', 'Second'].map((text) => matchElements(elements, { text, field: 'text' })[0].y), [100, 200]);
});

test('a switch on the line of words tells their state on an iPhone too, unless it could belong to others', async () => {
  const elements = parseAxe(app(
    words('Wi-Fi', 16, 138), knob(133),
    words('Volume', 16, 170),
    words('Two', 16, 238), knob(233), knob(233, '0', { frame: frame(200, 233, 63, 28) }),
    words('Name', 16, 338), words('Sync', 150, 338), knob(333, '0'),
  ));
  await is(elements, 'Wi-Fi', 'checked');
  await is(elements, 'Sync', 'not checked');
  for (const text of ['Volume', 'Two', 'Name']) await assert.rejects(is(elements, text, 'checked'), /says nothing about its state/);
  assert.equal(matchElements(elements, { rightOf: { text: 'Name' } })[0].role, 'CheckBox', 'words with a state are still words');
});

test('the state that React Native puts into words can be checked', async () => {
  assert.deepEqual(statesInWords('checkbox, unchecked'), ['not checked']);
  assert.deepEqual(statesInWords('radio button, checked'), ['checked']);
  assert.deepEqual(statesInWords('checked, expanded'), ['checked', 'expanded']);
  assert.deepEqual(statesInWords('mixed'), ['partly checked']);
  for (const value of ['checkbox', 'Paid, checked', '50%', 1, null, undefined]) assert.deepEqual(statesInWords(value), []);
  const elements = parseAxe(app({ type: 'GenericElement', AXLabel: 'I agree', AXValue: 'checkbox, checked', frame: frame(16, 451, 370, 41) }, field('checked', 500)));
  await is(elements, 'I agree', 'checked');
  assert.equal(elements.at(-1).states, undefined, 'what a field holds is no state');
});

test('a wheel says how to set it, and belongs to the words right above it', async () => {
  const wheel = { type: 'Slider', AXLabel: null, AXValue: 3, frame: frame(25, 197, 352, 291) };
  const elements = parseAxe(app(words('Volume', 16, 161, 370), words('Country', 16, 218, 370), { type: 'Group', frame: frame(16, 235, 370, 216), children: [wheel] }));
  assert.equal(matchElements(elements, { text: 'Country', field: 'text' })[0].wheels, 1);
  assert.equal(matchElements(elements, { text: 'Volume', field: 'text' })[0].text, 'Volume');
  const driver = fakeDriver({ target: 'ios', elements: () => elements });
  await assert.rejects(runStep(driver, { action: 'select', text: 'Country', option: 'Chile', timeout: 0 }), /"Country" is a wheel, .* by its number/);
});

test('scrolling goes on when the list carried the row out of sight before it came to rest', async () => {
  const row = (y) => ({ role: 'GenericElement', text: 'Row 60', x: 16, y, width: 300, height: 60 });
  let looks = 0;
  let swipes = 0;
  const driver = fakeDriver({
    target: 'ios',
    elements: () => [swipes ? row(swipes === 1 ? 1050 : 400) : { ...row(400), text: 'Row 1' }],
    swipe: async () => void swipes++,
    isAtRest: async () => ++looks !== 1,
    coverOf: async (e) => (e.y > 874 ? 'the edge of the screen' : undefined),
  });
  assert.deepEqual(await runStep(driver, { action: 'scrollTo', text: 'Row 60' }), { text: 'found after 2 swipes' });
  assert.equal(looks, 3, 'moving, at rest outside the screen, at rest in sight');
});

test('a place above the screen is not tapped', async () => {
  await assert.rejects(new IosDriver().tap(182, -1389), /182,-1389 is outside the screen/);
});

test('the keys of the hidden keyboard are no controls of the app', () => {
  const key = { type: 'Button', AXLabel: null, frame: frame(51, 1050, 40, 40) };
  assert.deepEqual(findUnnamed(app({ type: 'Group', AXUniqueId: 'UIKeyboardLayoutStar Preview', frame: frame(0, 952, 402, 233), children: [key] })), []);
  assert.equal(findUnnamed(app(key)).length, 1);
});

test('the wheels of a date need no name, because iOS makes them and reads their rows', () => {
  const wheel = { type: 'Slider', AXLabel: null, AXValue: 5, frame: frame(20, 201, 120, 213) };
  assert.deepEqual(findUnnamed(app({ type: 'Group', frame: frame(20, 201, 362, 213), children: [wheel, { ...wheel, AXValue: 27 }] })), []);
  assert.equal(findUnnamed(app({ ...wheel, AXValue: 0.5, frame: frame(20, 201, 120, 30) })).length, 1);
});
