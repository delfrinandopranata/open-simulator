import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { formatElements, matchElements } from '../src/elements.js';
import { findUnnamed, IosDriver, isAppended, isOtherPage, parseAxe, typedLength } from '../src/drivers/ios.js';
import { runStep } from '../src/runner.js';
import { fakeDriver } from './helpers/fake-driver.js';

/** A driver with a stand-in `axe`. `outcomes` says what each swipe does: whether it reports a stop, and whether the screen moves. */
async function withAxe(t, outcomes, { opening = 0, field, lostKeys = 0, button = false, refusals = 0, tap, toggle, placeholder, knob, track, wheels, home } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'os-axe-'));
  const state = join(dir, 'state.json');
  await mkdir(join(dir, 'axe-hid-501'));
  await writeFile(state, JSON.stringify({ page: 'About', outcomes, opening, field, lostKeys, button, refusals, tap, toggle, placeholder, knob, track, wheels, home, calls: [] }));
  await writeFile(
    join(dir, 'axe'),
    `#!${process.execPath}
const fs = require('node:fs');
const state = JSON.parse(fs.readFileSync(${JSON.stringify(state)}));
const args = process.argv.slice(2);
let failure;
const record = ${JSON.stringify(join(dir, 'axe-hid-501', 'a-v3.sock.quarantine.json'))};
const blocked = 'Device input is quarantined; nothing was sent. Check the simulator, then delete ' + record + ' to allow input again.';
if (state.moveAt && Date.now() > state.moveAt) state.page = 'General';
if (args[0] === 'describe-ui') console.log(JSON.stringify([{ type: 'Application', AXLabel: state.page, frame: state.wide ? { x: 0, y: 0, width: 874, height: 402 } : { x: 0, y: 0, width: 402, height: 874 }, children: state.opening-- > 0 ? [] : [...(state.button ? [{ type: 'Button', AXUniqueId: 'BackButton', AXLabel: 'Settings', frame: { x: 16, y: 62, width: 44, height: 44 } }] : []), { type: 'TextField', AXLabel: 'Name', AXValue: state.field || state.placeholder || '', frame: { x: 16, y: 200, width: 370, height: 40 } }, ...(state.toggle ? [state.toggle] : [])] }]));
else if (fs.existsSync(record)) failure = blocked;
else if (state.refusals-- > 0) failure = 'The input was refused. No input was sent.';
else {
  state.calls.push(args.slice(0, args.indexOf('--udid')).join(' '));
  if (state.lostKeys > 0 && args[0].startsWith('key')) state.lostKeys--;
  else if (args.join(' ').startsWith('key-combo --modifiers 227 --key 25')) state.field = (state.field ?? '') + state.clipboard;
  else if (args[0] === 'key-combo') state.selected = true;
  else if (args.slice(0, 2).join(' ') === 'key 42') (state.field = state.selected ? '' : (state.field ?? '').slice(0, -1)), (state.selected = false);
  if (args[0] === 'type') {
    const text = fs.readFileSync(0, 'utf8');
    const { error, keeps, elsewhere } = state.outcomes.shift();
    if (elsewhere) state.page = 'Terminal';
    state.field = (state.field ?? '') + text.slice(0, keeps);
    failure = error;
  }
  if (args[0] === 'tap' && state.button) state.page = 'General';
  if (args[0] === 'button' && state.home) {
    const { error, isLeft } = state.home.shift();
    if (isLeft) state.page = ' '; // the home screen has no name
    failure = error;
  }
  if (args[0] === 'tap' && state.tap) state.page = state.tap.page ?? state.page, (failure = state.tap.error);
  if (/^(tap|drag)$/.test(args[0]) && state.wheels) {
    // A tap turns a wheel by a few rows, and a pull goes a bit too far. Some rows are not allowed.
    const at = (name) => Number(args[args.indexOf(name) + 1]);
    const [x, y] = args[0] === 'tap' ? [at('-x'), at('-y')] : [at('--start-x'), at('--start-y')];
    const wheel = state.toggle.children.find(({ frame: f }) => x > f.x && x < f.x + f.width);
    const middle = wheel && wheel.frame.y + wheel.frame.height / 2;
    const rows = !wheel ? 0 : args[0] === 'tap' ? Math.round((y - middle) / 32) : Math.round((y - at('--end-y')) / 32) + Math.sign(y - at('--end-y'));
    if (wheel) wheel.AXValue = Math.min(wheel.AXValue + rows, state.wheels.last ?? Infinity);
  }
  if (args[0] === 'tap' && state.track) {
    // The slider of a page jumps to the finger, unless the finger is on its knob.
    const { min, max, step, knob, lost = [] } = state.track;
    const { x, width } = state.toggle.frame;
    const share = Math.min(1, Math.max(0, (Number(args[args.indexOf('-x') + 1]) - x - knob / 2) / (width - knob)));
    const middle = x + knob / 2 + ((Number(state.toggle.AXValue) - min) / (max - min)) * (width - knob);
    if (!lost.shift() && Math.abs(Number(args[args.indexOf('-x') + 1]) - middle) > knob / 2) state.toggle.AXValue = (min + Math.round((share * (max - min)) / step) * step).toFixed(2);
  }
  if (args[0] === 'drag' && state.knob) {
    // As iOS does it: the knob stays put for the first points, and stops at the ends and at its steps.
    const [from, to] = ['--start-x', '--end-x'].map((name) => Number(args[args.indexOf(name) + 1]));
    const { step, cut, losses = [] } = state.knob;
    const lost = losses.shift() ?? 10;
    const way = state.toggle.frame.width;
    const at = state.toggle.AXValue + (Math.sign(to - from) * Math.max(0, Math.abs(to - from) - lost)) / way;
    if (to >= 402) failure = 'The input was refused. No input was sent.';
    else if (cut) (state.knob.cut = false), (failure = 'Input stopped. Some input may have been sent; it was not repeated.');
    else state.toggle.AXValue = Math.min(1, Math.max(0, step ? Math.round(at / step) * step : at));
    if (state.knob.blocks) (state.knob.blocks = false), fs.writeFileSync(record, '{}'), (failure = blocked);
  }
  if (args[0] === 'swipe') {
    const { error, moves, blocks, movesAfter } = state.outcomes.shift();
    if (moves) state.page = 'General';
    if (movesAfter) state.moveAt = Date.now() + movesAfter;
    failure = error;
    if (blocks) fs.writeFileSync(record, '{}'), (failure = blocked);
  }
}
fs.writeFileSync(${JSON.stringify(state)}, JSON.stringify(state));
if (failure) { console.error('Error: ' + failure); process.exit(1); }
`,
  );
  await chmod(join(dir, 'axe'), 0o755);
  await writeFile(
    join(dir, 'xcrun'),
    `#!${process.execPath}
const fs = require('node:fs');
const state = JSON.parse(fs.readFileSync(${JSON.stringify(state)}));
const args = process.argv.slice(2).join(' ');
if (args.includes('notifyutil')) (state.notes = [...(state.notes ?? []), args.split('notifyutil ')[1]]), args.includes('-g') && console.log('com.apple.BiometricKit.enrollmentChanged 0');
if (args === 'simctl pbpaste FAKE') process.stdout.write(state.clipboard ?? 'mine');
if (args.startsWith('simctl launch')) state.launched = [args.split(' FAKE ')[1], process.env.SIMCTL_CHILD_TZ];
if (args.startsWith('simctl spawn FAKE defaults ')) args.endsWith('read -g') ? console.log('{\\n    AppleLocale = "en_US";\\n    KeyboardAutocorrection = 1;\\n    SmartDashesEnabled = 0;\\n}') : fs.appendFileSync(${JSON.stringify(join(dir, 'defaults'))}, args.slice(27) + '\\n');
if (args.startsWith('simctl openurl')) fs.appendFileSync(${JSON.stringify(join(dir, 'defaults'))}, 'open\\n');
if (/^simctl (openurl|spawn FAKE defaults )/.test(args)) process.exit(0); // several at once would spoil the state for each other
if (args === 'simctl pbcopy FAKE') state.clipboard = fs.readFileSync(0, process.env.LC_ALL === 'en_US.UTF-8' ? 'utf8' : 'latin1');
fs.writeFileSync(${JSON.stringify(state)}, JSON.stringify(state));
`,
  );
  await chmod(join(dir, 'xcrun'), 0o755);
  const saved = process.env.PATH;
  process.env.PATH = `${dir}:${saved}`;
  t.after(() => (process.env.PATH = saved));
  const driver = new IosDriver();
  driver.udid = 'FAKE';
  driver.typingQuiet = 100;
  driver.patienceToMove = 3000;
  return { driver, settings: async () => (await readFile(join(dir, 'defaults'), 'utf8')).trim().split('\n'), launched: async () => JSON.parse(await readFile(state, 'utf8')).launched, clipboard: async () => JSON.parse(await readFile(state, 'utf8')).clipboard, field: async () => JSON.parse(await readFile(state, 'utf8')).field, calls: async () => JSON.parse(await readFile(state, 'utf8')).calls };
}

test('an app is launched in the language and time zone of the flow', async (t) => {
  const { driver, launched } = await withAxe(t, []);
  await driver.launch('com.example');
  assert.doesNotMatch((await launched())[0], /Apple/);
  assert.equal((await launched())[1], null);
  await driver.setLanguage('zh-Hant-TW');
  await driver.setTimezone('Asia/Taipei');
  await driver.launch('com.example');
  assert.match((await launched())[0], /^com\.example .*-AppleLanguages \(zh-Hant-TW\) -AppleLocale zh_Hant_TW$/);
  assert.equal((await launched())[1], 'Asia/Taipei');
});

test('the iPhone keyboard is told not to correct what a flow types', async (t) => {
  const { driver, launched } = await withAxe(t, []);
  await driver.launch('com.example');
  const [given] = await launched();
  for (const setting of ['KeyboardAutocapitalization', 'KeyboardAutocorrection', 'KeyboardPeriodShortcut', 'SmartQuotesEnabled', 'SmartDashesEnabled']) assert.ok(given.includes(` -${setting} NO`), setting);
});

test('a link opens Safari without keyboard corrections and tips, and the simulator gets its settings back', async (t) => {
  const { driver, settings } = await withAxe(t, []);
  await driver.open('https://example.com');
  await driver.open('https://example.com/2');
  const during = await settings();
  const off = ['KeyboardAutocapitalization', 'KeyboardAutocorrection', 'KeyboardPeriodShortcut', 'SmartQuotesEnabled'];
  const tip = 'WBSOnboardingStatesDefaultsKeyV0.2';
  assert.deepEqual(during.slice(0, 5).sort(), [`write -g ${tip} -dict TipForMoreButton -int 3`, ...off.map((name) => `write -g ${name} -bool NO`)].sort(), 'before the link, and what is off already stays');
  assert.deepEqual(during.slice(5), ['open', 'open']);
  await driver.stop();
  assert.deepEqual((await settings()).slice(7).sort(), [`delete -g ${tip}`, 'delete -g KeyboardAutocapitalization', 'delete -g KeyboardPeriodShortcut', 'delete -g SmartQuotesEnabled', 'write -g KeyboardAutocorrection -bool YES'].sort());
  const launched = await withAxe(t, []);
  await launched.driver.launch('com.apple.mobilesafari');
  assert.equal((await launched.settings()).length, 5);
});

const stopped = 'Input stopped. Some input may have been sent; it was not repeated. Read the screen before trying again.';

test('a swipe that axe cut short counts when the screen moved', async (t) => {
  const { driver, calls } = await withAxe(t, [{ error: stopped, moves: true }]);
  await driver.back();
  assert.equal((await calls()).length, 1, 'going back twice would leave the wrong page');
});

test('a swipe that axe cut short is repeated when nothing moved, but not for ever', async (t) => {
  const once = await withAxe(t, [{ error: stopped }, { moves: true }]);
  await once.driver.back();
  assert.equal((await once.calls()).length, 2);
  const never = await withAxe(t, Array(5).fill({ error: stopped }));
  await assert.rejects(never.driver.swipe('up'), /Input stopped/);
  assert.equal((await never.calls()).length, 3);
});

test('a swipe after which axe blocks all input counts when the screen moves late, and later steps work', async (t) => {
  const { driver, calls } = await withAxe(t, [{ blocks: true, movesAfter: 3000 }]);
  await driver.back();
  await driver.tap(5, 5);
  assert.deepEqual((await calls()).map((c) => c.split(' ')[0]), ['swipe', 'tap']);
});

test('going back is repeated when the drag got lost although axe reports success', async (t) => {
  const lost = await withAxe(t, [{}, { moves: true }]);
  assert.equal(await lost.driver.back(), true);
  assert.equal((await lost.calls()).length, 2);
  const late = await withAxe(t, [{ movesAfter: 2000 }]);
  assert.equal(await late.driver.back(), true);
  assert.equal((await late.calls()).length, 1, 'going back twice would leave the wrong page');
  const first = await withAxe(t, [{}, {}]);
  assert.equal(await first.driver.back(), false);
});

test('going back taps the back button when there is one', async (t) => {
  const { driver, calls } = await withAxe(t, [], { button: true });
  assert.equal(await driver.back(), true);
  assert.deepEqual(await calls(), ['tap -x 38 -y 84']);
});

test('a page that went on loading is not another page', () => {
  const page = (title, ...texts) => [{ role: 'Application', text: 'Settings' }, { role: 'Heading', text: title }, ...texts.map((text) => ({ role: 'StaticText', text }))];
  const about = page('About', 'Songs', '0', 'Capacity', 'Name');
  assert.equal(isOtherPage(about, page('About', 'Songs', '0', 'Capacity', 'Name', '64 GB', 'Serial number')), false);
  assert.equal(isOtherPage(about, page('General', 'About', 'Songs', 'Capacity', 'Name')), true);
  assert.equal(isOtherPage(about, page('About', 'Copyright', 'Licence')), true);
});

test('what lies under the bar at the bottom, or below the screen, is scrolled up before a tap', async (t) => {
  const { driver, calls } = await withAxe(t, [{ moves: true }, { moves: true }]);
  assert.equal(await driver.approach(200, 800), false);
  assert.deepEqual(await calls(), []);
  assert.equal(await driver.approach(200, 844), true);
  assert.deepEqual(await calls(), ['swipe --start-x 200 --start-y 612 --end-x 200 --end-y 205']);
});

test('a screen that cannot scroll is tapped as it is', async (t) => {
  const { driver, calls } = await withAxe(t, [{}]);
  assert.equal(await driver.approach(200, 850), false);
  assert.equal((await calls()).length, 1);
});

test('a tap that axe cut short counts when the screen changed, and is never repeated', async (t) => {
  const opened = await withAxe(t, [], { tap: { error: stopped, page: 'General' } });
  await opened.driver.elements();
  await opened.driver.tap(5, 5);
  assert.equal((await opened.calls()).length, 1);
  const nothing = await withAxe(t, [], { tap: { error: stopped } });
  await nothing.driver.elements();
  await assert.rejects(nothing.driver.tap(5, 5), /Input stopped/);
  assert.equal((await nothing.calls()).length, 1);
  const unseen = await withAxe(t, [], { tap: { error: stopped, page: 'General' } });
  await assert.rejects(unseen.driver.tap(5, 5), /Input stopped/, 'without a look before, nobody can tell');
});

test('the home button that axe cut short counts when the home screen shows, and is pressed once more otherwise', async (t) => {
  const arrived = await withAxe(t, [], { home: [{ error: stopped, isLeft: true }] });
  await arrived.driver.home();
  assert.deepEqual(await arrived.calls(), ['button home']);
  const again = await withAxe(t, [], { home: [{ error: stopped }, { isLeft: true }] });
  again.driver.patienceToMove = 300;
  await again.driver.home();
  assert.deepEqual(await again.calls(), ['button home', 'button home']);
  const never = await withAxe(t, [], { home: [{ error: stopped }, { error: stopped }] });
  never.driver.patienceToMove = 300;
  await assert.rejects(never.driver.home(), /Input stopped/);
  const other = await withAxe(t, [], { home: [{ error: 'No such simulator' }] });
  await assert.rejects(other.driver.home(), /No such simulator/);
});

test('input that axe refused before sending any is sent again, but not for ever', async (t) => {
  const some = await withAxe(t, [], { refusals: 2 });
  await some.driver.tap(5, 5);
  assert.equal((await some.calls()).length, 1);
  const all = await withAxe(t, [], { refusals: 9 });
  await assert.rejects(all.driver.tap(5, 5), /The input was refused/);
});

test('other swipe errors are not repeated', async (t) => {
  const { driver, calls } = await withAxe(t, [{ error: 'Input stopped and AXe could not confirm that every touch or key was released.' }]);
  await assert.rejects(driver.swipe('up'), /could not confirm/);
  assert.equal((await calls()).length, 1);
});

test('a field is emptied by selecting everything first', async (t) => {
  const { driver, calls } = await withAxe(t, []);
  await driver.clear();
  assert.deepEqual(await calls(), ['key-combo --modifiers 227 --key 4', 'key 42']);
});

test('emptying a field is repeated when axe loses a key, and says so when nothing helps', async (t) => {
  for (const lostKeys of [1, 2]) {
    const { driver, field } = await withAxe(t, [], { field: 'Wrong', lostKeys });
    assert.equal(await driver.clear(), true);
    assert.equal(await field(), '');
  }
  const { driver } = await withAxe(t, [], { field: 'Wrong', lostKeys: 99 });
  assert.equal(await driver.clear(), false);
});

test('emptying a field fails when what the flow typed stays in it', async (t) => {
  const { driver, field } = await withAxe(t, [{ keeps: 99 }], { placeholder: 'Your name', lostKeys: 99 });
  await driver.type('Wrong');
  assert.equal(await field(), 'Wrong');
  await assert.rejects(driver.clear(), /^Error: the field still holds what was typed into it/);
  const late = await withAxe(t, [{ keeps: 99 }], { placeholder: 'Your name', lostKeys: 7 });
  await late.driver.type('Wrong');
  assert.equal(await late.driver.clear(), true, 'a slow Mac gets more tries');
  assert.equal(await late.field(), '');
});

test('text goes into an empty field without waiting for its placeholder to go away', async (t) => {
  const { driver, field, calls } = await withAxe(t, [{ keeps: 99 }], { placeholder: 'Your name' });
  await runStep(driver, { action: 'type', text: 'Ada', into: { text: 'Your name' } });
  assert.equal(await field(), 'Ada');
  assert.deepEqual((await calls()).slice(1), ['key-combo --modifiers 227 --key 4', 'key 42', 'type --stdin'], 'the field is emptied once');
});

test('text that ended up behind the old text is typed again into an empty field', async (t) => {
  for (const lostKeys of [1, 2]) {
    const { driver, field } = await withAxe(t, [{ keeps: 99 }, { keeps: 99 }], { field: 'Wrong', lostKeys });
    await runStep(driver, { action: 'type', text: 'Ada', into: { text: 'Name' } });
    assert.equal(await field(), 'Ada');
  }
  const again = await withAxe(t, [{ keeps: 99 }], { field: 'Ada', lostKeys: 2 });
  await runStep(again.driver, { action: 'type', text: 'Ada', into: { text: 'Name' } });
  assert.equal(await again.field(), 'Ada', 'the same text');
});

test('old text that was not removed is told from a placeholder and from what an app adds', () => {
  assert.equal(isAppended(['Wrong'], ['WrongAda'], 'Ada'), true);
  assert.equal(isAppended(['Wrong'], ['WronAda'], 'Ada'), true, 'Delete took one letter');
  assert.equal(isAppended(['Wrong'], ['Wrong Zoë'], 'Zoë'), true, 'pasted');
  assert.equal(isAppended(['••••'], ['•••••••'], 'Ada'), true, 'a password');
  assert.equal(isAppended(['••••'], ['•••'], 'Ada'), false);
  assert.equal(isAppended(['Your name'], ['Ada'], 'Ada'), false);
  assert.equal(isAppended(['Your name'], ['Your name'], 'name'), false);
  assert.equal(isAppended(['Phone'], ['+1 555'], '555'), false);
  assert.equal(isAppended([''], ['Ada'], 'Ada'), false);
});

// As an iPhone 17 with iOS 26 lists them: the number of the row in the middle, and no words.
const wheel = (AXValue, x, width) => ({ type: 'Slider', AXLabel: null, AXUniqueId: null, AXValue, frame: frame(x, 308, width, 291) });
const turn = async (t, text, children, wheels = {}) => {
  const { driver, calls } = await withAxe(t, [], { toggle: { type: 'Group', AXLabel: 'Birthday', frame: frame(82, 345, 320, 216), children }, wheels });
  driver.patienceToMove = 0;
  const error = await runStep(driver, { action: 'type', text, into: { text: 'Birthday' } }).then(() => undefined, (err) => err.message);
  const rows = JSON.parse((await driver.axe(['describe-ui'])).stdout)[0].children.at(-1).children.map((n) => n.AXValue);
  return { error, rows, calls: await calls() };
};

test('the wheels of a date are turned until they show it, whatever their order', async (t) => {
  const american = await turn(t, '2025-12-03', [wheel(4996, 109, 133), wheel(4987, 247, 49), wheel(2025, 301, 75)]);
  assert.deepEqual([american.error, american.rows], [undefined, [4991, 4993, 2024]]);
  const british = await turn(t, '1990-01-31', [wheel(4987, 109, 49), wheel(4996, 160, 133), wheel(2025, 301, 75)]);
  assert.deepEqual([british.error, british.rows], [undefined, [4990, 4992, 1989]]);
  const late = await turn(t, '2030-05-28', [wheel(4996, 109, 133), wheel(4987, 247, 49), wheel(2025, 301, 75)], { last: 5000 });
  assert.deepEqual([late.error, late.rows], [undefined, [4996, 4987, 2029]]);
});

test('the wheels of a time are turned until they show it, with and without AM and PM', async (t) => {
  const half = await turn(t, '09:05', [wheel(4999, 111, 55), wheel(5006, 171, 50), wheel(1, 226, 65)]);
  assert.deepEqual(half.calls.filter((call) => /^tap .*-y 45\d/.test(call)), [], 'a tap in the middle opens a keyboard');
  assert.deepEqual([half.error, half.rows], [undefined, [5000, 4985, 0]]);
  const noon = await turn(t, '12:26', [wheel(4999, 111, 55), wheel(5006, 171, 50), wheel(1, 226, 65)]);
  assert.deepEqual([noon.error, noon.rows], [undefined, [5003, 5006, 1]]);
  const whole = await turn(t, '20:59', [wheel(5006, 111, 55), wheel(5006, 171, 50)]);
  assert.deepEqual([whole.error, whole.rows], [undefined, [5011, 4979]]);
});

test('a single wheel is turned to a row, and says so where it cannot', async (t) => {
  assert.deepEqual((await turn(t, '8', [wheel(3, 90, 300)])).rows, [7]);
  assert.match((await turn(t, '8', [wheel(3, 90, 300)], { last: 5 })).error, /the wheel does not turn to 8. The app may not allow it/);
  assert.match((await turn(t, 'Blue', [wheel(3, 90, 300)])).error, /wheels take a date like 2026-12-25, a time like 14:30 or, where there is only one, the number of a row/);
  assert.match((await turn(t, '2026-12-25', [wheel(3, 90, 300)])).error, /do not hold a year, a month and a day/);
  assert.match((await turn(t, '2025-02-29', [wheel(4996, 109, 133), wheel(4987, 247, 49), wheel(2025, 301, 75)])).error, /there is no day 2025-02-29/);
});

test('words beside wheels name them, as beside a field', () => {
  // SwiftUI lists its DatePicker as the words, and beside them a group in a group.
  const wheels = { type: 'Group', frame: frame(82, 345, 320, 216), children: [{ type: 'Group', frame: frame(82, 345, 320, 216), children: [wheel(4996, 109, 133), wheel(4987, 247, 49), wheel(2025, 301, 75)] }] };
  const elements = parseAxe([{ ...CONTROLS[0], children: [{ type: 'StaticText', AXLabel: 'Birthday', frame: frame(0, 443, 64, 20) }, wheels] }]);
  assert.equal(matchElements(elements, { text: 'Birthday', field: 'text' })[0].x, 82);
});

test('a slider on a web page is set by taps, whatever its smallest and largest values are', async (t) => {
  const set = async (percent, track, AXValue) => {
    const { driver } = await withAxe(t, [], { toggle: { type: 'Slider', AXLabel: 'Amount', AXValue, frame: frame(77, 300, 130, 17) }, track });
    driver.patienceToMove = 0;
    const error = await runStep(driver, { action: 'type', text: percent, into: { text: 'Amount' } }).then(() => undefined, (err) => err.message);
    return error ?? (await driver.axe(['describe-ui']).then(({ stdout }) => JSON.parse(stdout)[0].children.at(-1).AXValue));
  };
  assert.equal(await set('80%', { min: 0, max: 100, step: 1, knob: 28 }, '50.00'), '80.00');
  assert.equal(await set('25%', { min: -20, max: 20, step: 1, knob: 16 }, '0.00'), '-10.00');
  assert.equal(await set('7%', { min: 0, max: 100, step: 1, knob: 20 }, '50.00'), '7.00');
  assert.equal(await set('0%', { min: 1, max: 5, step: 1, knob: 28 }, '1.00'), '1.00');
  assert.equal(await set('80%', { min: 0, max: 100, step: 1, knob: 28, lost: [true, true] }, '50.00'), '80.00', 'a lost tap is sent again');
  assert.match(await set('60%', { min: 1, max: 5, step: 1, knob: 28 }, '3.00'), /the slider stops at (50|75)%, not at 60%/);
});

test('a slider is dragged until it is at a percentage, and shows it', async (t) => {
  const slider = (more) => ({ type: 'Slider', AXLabel: 'Volume', AXValue: 0.8, frame: frame(100, 300, 120, 30), ...more });
  const set = async (text, knob, more) => {
    const { driver, calls } = await withAxe(t, [], { toggle: slider(more), knob });
    await driver.elements();
    const error = await runStep(driver, { action: 'type', text, into: { text: 'Volume' } }).then(() => '', (err) => err.message);
    const drags = (await calls()).filter((line) => line.startsWith('drag')).length;
    return { error, drags, shows: (await driver.elements()).find((e) => e.role === 'Slider').text };
  };
  assert.deepEqual(await set('33 %', {}), { error: '', drags: 1, shows: 'Volume: 33%' });
  assert.deepEqual(await set('83%', {}), { error: '', drags: 1, shows: 'Volume: 83%' });
  assert.deepEqual(await set('33%', { losses: [0] }), { error: '', drags: 2, shows: 'Volume: 33%' }, 'a drag that went too far is taken back');
  assert.deepEqual(await set('100%', {}, { frame: frame(16, 300, 370, 30) }), { error: '', drags: 1, shows: 'Volume: 100%' });
  assert.deepEqual(await set('80%', {}), { error: '', drags: 0, shows: 'Volume: 80%' });
  assert.deepEqual(await set('0%', { losses: [12] }), { error: '', drags: 1, shows: 'Volume: 0%' });
  assert.deepEqual(await set('100%', { losses: [12, 12], cut: true }), { error: '', drags: 2, shows: 'Volume: 100%' }, 'a drag that axe cut short is repeated');
  assert.deepEqual(await set('33%', { losses: [30], blocks: true }), { error: '', drags: 2, shows: 'Volume: 33%' }, 'a drag after which axe blocks all input is finished by another one');
  const steps = await set('33%', { step: 0.1 });
  assert.match(steps.error, /the slider stops at 30%, not at 33%/);
  for (const text of ['7', '101%', 'loud']) assert.match((await set(text, {})).error, /from 0% to 100%/);
  assert.deepEqual(parseAxe([slider({ AXLabel: null, AXValue: 5003 }), slider({ AXLabel: 'Color', AXValue: 0 })]).map((e) => e.text), ['', 'Color: 0%'], 'a wheel says nothing');
});

test('a long press holds the finger down', async (t) => {
  const { driver, calls } = await withAxe(t, []);
  await driver.longPress(5, 6);
  assert.deepEqual(await calls(), ['tap -x 5 -y 6 --hold 1']);
});

test('a double tap is one command with a short gap, because a second one would come too late', async (t) => {
  const { driver, calls } = await withAxe(t, []);
  await driver.doubleTap(5, 6);
  assert.deepEqual(await calls(), ['gesture double-tap -x 5 -y 6 --interval 0.02']);
});

test('two fingers start inside the element and stay on the screen', async (t) => {
  const { driver, calls } = await withAxe(t, []);
  await driver.zoom('in', { x: 100, y: 200, width: 200, height: 100 });
  await driver.zoom('out', { x: 100, y: 200, width: 200, height: 100 });
  assert.deepEqual((await calls()).filter((line) => line.startsWith('gesture')), ['gesture pinch -x 200 -y 250 --radius 80 --scale 2', 'gesture pinch -x 200 -y 250 --radius 80 --scale 0.5']);
});

test('typing that axe cut short goes on where it stopped', async (t) => {
  const { driver, field } = await withAxe(t, [{ error: stopped, keeps: 3 }, { error: stopped, keeps: 0 }, { error: stopped, keeps: 99 }]);
  await driver.type('synthetic');
  assert.equal(await field(), 'synthetic');
});

test('a text field is tapped again when its tap got lost, and nothing else is', async (t) => {
  const { driver, field, calls } = await withAxe(t, [{ keeps: 0 }, { keeps: 3 }]);
  await driver.tap(200, 220);
  await driver.type('Ada');
  assert.equal(await field(), 'Ada');
  assert.deepEqual(await calls(), ['tap -x 200 -y 220', 'type --stdin', 'tap -x 200 -y 220', 'type --stdin']);

  const emptied = await withAxe(t, [{ keeps: 0 }, { keeps: 3 }]);
  await emptied.driver.tap(200, 220);
  await emptied.driver.clear({ toType: true, text: 'Ada' });
  await emptied.driver.type('Ada');
  assert.equal((await emptied.calls()).filter((call) => call.startsWith('tap')).length, 2, 'also after the field was emptied');

  const elsewhere = await withAxe(t, [{ keeps: 0 }, { keeps: 3 }]);
  await elsewhere.driver.tap(200, 500);
  await elsewhere.driver.type('Ada');
  assert.deepEqual(await elsewhere.calls(), ['tap -x 200 -y 500', 'type --stdin', 'type --stdin']);
});

test('typing goes on when a part got lost although axe reports success', async (t) => {
  const { driver, field } = await withAxe(t, [{ keeps: 1 }, { keeps: 99 }]);
  await driver.type('Battery');
  assert.equal(await field(), 'Battery');
  const lossy = await withAxe(t, Array(5).fill({ keeps: 1 }));
  await assert.rejects(lossy.driver.type('synthetic'), /^Error: only 5 of 9 characters arrived/);
  const nothing = await withAxe(t, [{ keeps: 0 }, { keeps: 99 }]);
  await nothing.driver.type('Battery');
  assert.equal(await nothing.field(), 'Battery');
  const elsewhere = await withAxe(t, [{ keeps: 0, elsewhere: true }]);
  await elsewhere.driver.type('synthetic');
  assert.equal((await elsewhere.calls()).length, 1, 'something else than a field can take the text');
});

test('text that an English keyboard lacks is pasted, also when the first paste gets lost', async (t) => {
  const { driver, field, clipboard, calls } = await withAxe(t, [], { lostKeys: 1 });
  await driver.type('Zoë 中文 🎉');
  assert.equal(await field(), 'Zoë 中文 🎉');
  assert.equal((await calls()).length, 2);
  assert.equal(await clipboard(), 'mine', 'the clipboard gets its content back');
});

test('the clipboard of the iPhone is read and set', async (t) => {
  const { driver, clipboard } = await withAxe(t, []);
  assert.equal(await driver.copied(), 'mine');
  await driver.copy('Zoë 中文');
  assert.equal(await clipboard(), 'Zoë 中文');
});

test('typing that axe cut short counts when the page was still opening', async (t) => {
  const { driver, field, calls } = await withAxe(t, [{ error: stopped, keeps: 99 }], { opening: 1 });
  await driver.type('Wrong');
  assert.equal(await field(), 'Wrong');
  assert.equal((await calls()).length, 1);
});

test('a type step fails when what it names is no field, and waits for a page that opens with one', async (t) => {
  const { driver, calls } = await withAxe(t, [], { opening: 99 });
  driver.patienceToMove = 0;
  await driver.tap(100, 170);
  await assert.rejects(driver.clear({ toType: true, text: '50%' }), /^Error: no text field is selected/);
  assert.deepEqual(await calls(), ['tap -x 100 -y 170']);
  const opens = await withAxe(t, [], { opening: 2 });
  assert.equal(await opens.driver.clear({ toType: true, text: 'Ada' }), true);
});

test('typing gives up without repeating the text when the field is not clear', async (t) => {
  const { driver } = await withAxe(t, [{ error: 'synthetic is not a key' }]);
  await assert.rejects(driver.type('synthetic'), (err) => /exit 1/.test(err.message) && !err.message.includes('synthetic'));
});

test('how much was typed comes from the one field that changed', () => {
  assert.equal(typedLength(['', 'x'], ['ab', 'x'], 'abc'), 2);
  assert.equal(typedLength(['Search'], ['ab'], 'abc'), 2, 'a placeholder goes away');
  assert.equal(typedLength(['Old '], ['Old abc'], 'abc'), 3);
  assert.equal(typedLength(['••'], ['•••'], 'abc'), 1, 'a password field');
  assert.equal(typedLength(['a'], ['a'], 'abc'), 0);
  assert.equal(typedLength([''], ['Corrected'], 'abc'), undefined);
  assert.equal(typedLength(['', ''], ['a', 'a'], 'abc'), undefined);
  assert.equal(typedLength([''], [], 'abc'), undefined);
  assert.equal(typedLength([], [], 'abc'), undefined);
  assert.equal(typedLength([], ['abc'], 'abc'), 3, 'a page that was still opening');
  assert.equal(typedLength(['Search', ''], ['ab'], 'abc'), 2);
  assert.equal(typedLength([], ['ab', ''], 'abc'), undefined);
});

test('a filled field shows its name and its content', () => {
  const texts = parseAxe([{ type: 'TextField', AXLabel: 'Email', AXValue: 'ada@example.com' }, { type: 'TextField', AXLabel: 'Search', AXValue: 'Search' }, { type: 'Slider', AXLabel: 'Volume', AXValue: '50%' }]).map((e) => e.text);
  assert.deepEqual(texts, ['Email: ada@example.com', 'Search', 'Volume']);
});

// As an iPhone 17 with iOS 26 lists them.
const frame = (x, y, width, height) => ({ x, y, width, height });
const toggle = (AXLabel, AXValue, y, enabled = true) => ({
  type: 'CheckBox', subrole: 'AXSwitch', AXLabel, AXValue, enabled, frame: frame(16, y, 370, 52), children: [
    { type: 'StaticText', AXLabel, enabled, frame: frame(32, y + 16, 53, 20) },
    { type: 'CheckBox', subrole: 'AXSwitch', AXValue, enabled, frame: frame(309, y + 12, 63, 28) },
  ],
});
const tab = (AXLabel, AXValue, x) => ({ type: 'RadioButton', subrole: 'AXTabButton', AXLabel, AXValue, enabled: true, frame: frame(x, 795, 94, 54) });
const CONTROLS = [{ type: 'Application', AXLabel: 'Demo', enabled: true, frame: frame(0, 0, 402, 874), children: [
  toggle('Wifi', '1', 97), toggle('Alerts', '0', 149), toggle('Locked', '1', 201, false),
  { type: 'Button', AXLabel: 'Pay', enabled: false, frame: frame(16, 317, 370, 52) },
  tab('Home', 1, 111), tab('Cart', 0, 197),
] }];

test('the state of switches, tabs and disabled buttons can be checked', async () => {
  const elements = parseAxe(CONTROLS);
  const driver = fakeDriver({ target: 'ios', elements: () => elements });
  const is = (text, state) => runStep(driver, { action: 'assertVisible', text, state, timeout: 0 });
  for (const [text, state] of [['Wifi', 'checked'], ['Wifi', 'enabled'], ['Alerts', 'not checked'], ['Locked', 'checked'], ['Locked', 'disabled'], ['Pay', 'disabled'], ['Home', 'selected'], ['Cart', 'not selected']]) await is(text, state);
  await assert.rejects(is('Wifi', 'not checked'), /It is: checked/);
  await assert.rejects(is('Cart', 'selected'), /not "selected"/);
  await assert.rejects(is('Pay', 'not selected'), /not "not selected"/, 'iOS does not tell whether a button is chosen');
  assert.equal(formatElements(elements).split('\n').filter((line) => line.includes('CheckBox')).length, 3, 'each switch once');
});

test('a radio button on a web page is not called "not checked", because iOS says so of a chosen one too', async () => {
  const radio = { type: 'RadioButton', subrole: null, AXLabel: 'Card', AXValue: 0, enabled: true, frame: frame(8, 347, 64, 23) };
  const elements = parseAxe([{ ...CONTROLS[0], children: [radio] }]);
  const is = (state) => runStep(fakeDriver({ target: 'ios', elements: () => elements }), { action: 'assertVisible', text: 'Card', state, timeout: 0 });
  await assert.rejects(is('checked'), /The screen says nothing about its state/);
  await assert.rejects(is('not checked'), /The screen says nothing about its state/);
});

test('the answer to the question of a page goes to the field below it, and not to the words', () => {
  // As Safari on iOS 26 lists what `prompt` opens.
  const question = { type: 'StaticText', AXUniqueId: 'SFDialogViewMessageText', AXLabel: null, frame: frame(20, 345, 362, 54), children: [
    { type: 'TextArea', AXLabel: null, AXValue: 'Your name?', frame: frame(20, 345, 362, 54), children: [{ type: 'StaticText', AXLabel: 'Your name?', frame: frame(40, 361, 89, 22) }] },
  ] };
  const answer = { type: 'TextField', AXLabel: null, AXValue: '', frame: frame(40, 399, 322, 36) };
  const [first] = matchElements(parseAxe([{ ...CONTROLS[0], children: [question, answer] }]), { text: 'Your name?', field: 'text' });
  assert.deepEqual([first.role, first.y], ['TextField', 399]);
});

test('a tap on the words of a switch goes to the switch, whose "1" is no text', async () => {
  const elements = parseAxe(CONTROLS);
  const driver = fakeDriver({ target: 'ios', elements: () => elements });
  await runStep(driver, { action: 'tap', text: 'Alerts' });
  await runStep(driver, { action: 'tap', text: 'Pay' });
  assert.deepEqual(driver.calls, [['tap', 341, 175], ['tap', 201, 343]]);
  assert.deepEqual(elements.filter((e) => /^[01]$/.test(e.text)), []);
});

test('the finger stays on a switch for a moment, which iOS would ignore otherwise', async (t) => {
  const { driver, calls } = await withAxe(t, [], { toggle: toggle('Alerts', '0', 300) });
  await runStep(driver, { action: 'tap', text: 'Alerts' });
  await runStep(driver, { action: 'tap', x: 200, y: 700 });
  assert.deepEqual((await calls()).filter((c) => c.startsWith('tap')), ['tap -x 341 -y 326 --hold 0.1', 'tap -x 200 -y 700']);
});

test('rotate turns the phone, and the picture of a turned screen is turned too', async (t) => {
  const { driver } = await withAxe(t, []);
  const dir = process.env.PATH.split(':')[0];
  const state = join(dir, 'state.json');
  const program = async (name, code) => {
    await writeFile(join(dir, name), `#!${process.execPath}\nconst fs = require('node:fs');\nconst args = process.argv.slice(2);\n${code}`);
    await chmod(join(dir, name), 0o755);
  };
  const turn = `#!${process.execPath}
const fs = require('node:fs');
const state = JSON.parse(fs.readFileSync(${JSON.stringify(state)}));
state.turns = [...(state.turns ?? []), process.argv.slice(2).join(' ')];
if (!state.fixed) state.wide = process.argv[3] !== '1';
fs.writeFileSync(${JSON.stringify(state)}, JSON.stringify(state));
`;
  await program('xcrun', `if (args[0] === 'clang') fs.writeFileSync(args.at(-1), ${JSON.stringify(turn)}, { mode: 0o755 });\nif (args[3] === 'screenshot') fs.writeFileSync(args[4], 'picture');`);
  await program('sips', "fs.appendFileSync(args[2], ' ' + args.slice(0, 2).join(' '));");
  const now = async () => JSON.parse(await readFile(state, 'utf8'));

  assert.equal(String(await driver.screenshot()), 'picture');
  assert.equal(await driver.rotate('landscape'), true);
  assert.equal(String(await driver.screenshot()), 'picture --rotate 270');
  assert.equal(await driver.rotate('portrait'), true);
  assert.equal(String(await driver.screenshot()), 'picture');

  await writeFile(state, JSON.stringify({ ...(await now()), fixed: true }));
  driver.patienceToMove = 100;
  assert.equal(await driver.rotate('landscape'), false, 'an app that stays upright');
  assert.equal(String(await driver.screenshot()), 'picture');

  await driver.stop();
  assert.deepEqual((await now()).turns, ['FAKE 3', 'FAKE 1', 'FAKE 3', 'FAKE 1'], 'a simulator that was already on is put back');
});

test('Face ID answers only once iOS asks, and is switched off again', async (t) => {
  const { driver } = await withAxe(t, []);
  const state = join(process.env.PATH.split(':')[0], 'state.json');
  const now = async () => JSON.parse(await readFile(state, 'utf8'));
  driver.patienceToMove = 100;
  await driver.biometrics('enrolled');
  await assert.rejects(driver.biometrics('match'), /no app is asking for Face ID/);
  await writeFile(state, JSON.stringify({ ...(await now()), page: ' ' }));
  await driver.biometrics('noMatch');
  await driver.stop();
  const name = 'com.apple.BiometricKit';
  assert.deepEqual((await now()).notes, [
    `-g ${name}.enrollmentChanged`,
    `-s ${name}.enrollmentChanged 1 -p ${name}.enrollmentChanged`,
    `-p ${name}_Sim.pearl.nomatch -p ${name}_Sim.fingerTouch.nomatch`,
    `-s ${name}.enrollmentChanged 0 -p ${name}.enrollmentChanged`,
  ]);
});

test('controls that VoiceOver could not name are found, as axe lists them', () => {
  const frame = { x: 10, y: 20, width: 30, height: 40 };
  const app = (...children) => [{ type: 'Application', AXLabel: 'Demo', frame, children }];
  const unnamed = (...children) => findUnnamed(app(...children)).map(({ role, id }) => `${role} ${id}`.trim());
  assert.deepEqual(
    unnamed(
      { type: 'Button', AXLabel: null, AXUniqueId: 'cart', frame, children: [{ type: 'Image', AXLabel: null, frame }] },
      { type: 'TextField', AXLabel: null, AXValue: null, frame },
      { type: 'CheckBox', AXLabel: null, AXValue: '0', frame, children: [{ type: 'CheckBox', AXLabel: null, AXValue: '0', frame }] },
      { type: 'Group', frame, children: [{ type: 'Slider', AXLabel: null, AXValue: '0.5', frame }] },
    ),
    ['Button cart', 'TextField', 'CheckBox', 'Slider'],
  );
  assert.deepEqual(
    unnamed(
      { type: 'Button', AXLabel: 'Shopping Cart', AXUniqueId: 'cart', frame },
      { type: 'Button', AXLabel: null, frame, children: [{ type: 'StaticText', AXLabel: 'Buy', frame }] },
      { type: 'TextField', AXLabel: null, AXValue: 'Your name', frame },
      { type: 'CheckBox', AXLabel: 'Named', AXValue: '0', frame, children: [{ type: 'CheckBox', AXLabel: null, AXValue: '0', frame }] },
      { type: 'Image', AXLabel: null, frame },
      { type: 'Button', AXLabel: null, frame: { x: 0, y: 0, width: 0, height: 0 } },
    ),
    [],
  );
});
