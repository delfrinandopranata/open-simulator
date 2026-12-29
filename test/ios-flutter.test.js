import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setPicker } from '../src/drivers/android-dates.js';
import { androidNodes, isForFlutter } from '../src/drivers/ios-flutter.js';
import { IosDriver, parseAxe } from '../src/drivers/ios.js';
import { runStep } from '../src/runner.js';

const node = (type, AXLabel, [x, y, width, height], children = [], extra = {}) => ({ type, AXLabel, AXValue: null, enabled: true, frame: { x, y, width, height }, children, ...extra });
const SCREEN = [0, 0, 402, 874];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** An element with parts comes as a group as large as the screen, with the element itself first. */
const whole = (self, ...parts) => node('Group', null, SCREEN, [self, ...parts]);
const holds = (f, { x, y }) => x >= f.x && x < f.x + f.width && y >= f.y && y < f.y + f.height;

/** A Flutter app with a field that opens a calendar, as iOS 26.5 lists it. */
function flutterApp({ open = false, last = 9999_12_31 } = {}) {
  const app = { year: 2026, month: 5, day: 28, first: 2013, open, set: undefined };
  const turn = (by) => () => Object.assign(app, { month: ((app.month + by + 11) % 12) + 1, year: app.year + (app.month + by > 12) - (app.month + by < 1) });
  const button = (label, at, act, extra) => node('Button', label, at, [], { act, ...extra });
  const calendar = () => {
    const years = Array.from({ length: 18 }, (_, i) => app.first + i).map((year, i) => button(String(year), [37 + (i % 3) * 109, 354 + Math.floor(i / 3) * 52, 100, 36], () => Object.assign(app, { year, list: false })));
    const days = Array.from({ length: new Date(Date.UTC(app.year, app.month, 0)).getUTCDate() }, (_, i) => i + 1).map((day) =>
      button(`${day}, Someday, ${MONTHS[app.month - 1]} ${day}, ${app.year}`, [33 + (day % 7) * 48, 387 + Math.floor(day / 7) * 48, 48, 48], () => (app.day = day), { enabled: app.year * 10_000 + app.month * 100 + day <= last }),
    );
    return [
      whole(node('GenericElement', 'Select date\nThu, May 28', [21, 167, 360, 120]), whole(node('Group', null, [321, 227, 48, 48]), button('Switch to input', [321, 227, 48, 48], () => {}))),
      button(`Select year\nMay ${app.year}`, [37, 287, 232, 52], () => (app.list = !app.list)),
      ...(app.list ? [] : [button('Previous month', [281, 289, 48, 48], turn(-1)), button('Next month', [329, 289, 48, 48], turn(1))]),
      whole(node('Group', null, [21, 339, 360, 336]), whole(node('ScrollArea', null, [33, 339, 336, 336]), node('Group', null, [33, 339, 48, 48]), ...(app.list ? years : days))),
      button('Cancel', [230, 685, 71, 48], () => (app.open = false)),
      button('OK', [309, 685, 64, 48], () => Object.assign(app, { open: false, set: [app.year, app.month, app.day].join('-') })),
      node('StaticText', 'Dismiss', SCREEN, [], { act: () => (app.open = false) }),
    ];
  };
  // Flutter puts everything into groups that are as large as the screen.
  const page = () => [button('Back', [4, 66, 48, 48], () => {}), node('TextField', 'Name', [0, 300, 402, 56]), node('GenericElement', 'Birthday', [0, 138, 402, 56], [], { act: () => (app.open = true) })];
  app.tree = () => [node('Application', 'Fa', SCREEN, [whole(node('Group', null, SCREEN), ...(app.open ? calendar() : page()))])];
  app.tap = (point) => {
    const all = (nodes) => nodes.flatMap((one) => [one, ...all(one.children)]);
    all(app.tree()).find((one) => one.act && one.enabled && holds(one.frame, point))?.act();
  };
  app.phone = { patience: 40, pause: 1, read: async () => androidNodes(app.tree()), tap: async (point) => app.tap(point), locale: async () => 'en', drag: async (from, to) => void (app.first += Math.sign(from.y - to.y) * 9) };
  return app;
}

test('a date is set in the calendar of a Flutter app on an iPhone', async () => {
  for (const [date, set] of [['2026-05-03', '2026-5-3'], ['2025-12-24', '2025-12-24'], ['1961-02-28', '1961-2-28']]) {
    const app = flutterApp({ open: true });
    await setPicker(app.phone, date);
    assert.equal(app.set, set);
  }
  await assert.rejects(setPicker(flutterApp({ open: true, last: 2026_05_28 }).phone, '2026-05-30'), /the app does not allow 2026-05-30/);
});

test('only a date goes to a calendar of Flutter, and only where one is open', () => {
  assert.ok(isForFlutter(flutterApp({ open: true }).tree(), '2026-05-03'));
  assert.ok(!isForFlutter(flutterApp({ open: true }).tree(), 'Ann'));
  assert.ok(!isForFlutter(flutterApp().tree(), '2026-05-03'));
});

test('type into a field of a Flutter app sets the calendar that the tap opens a moment later', async () => {
  const app = flutterApp();
  const driver = Object.assign(new IosDriver(), { udid: 'FAKE', typingQuiet: 50, patienceToMove: 3_000, simctl: async () => ({ stdout: 'en_US\n' }) });
  driver.axe = async ([command, ...args]) => {
    if (command === 'describe-ui') return { stdout: JSON.stringify(args.length ? [] : app.tree()) };
    assert.equal(command, 'tap');
    const at = { x: Number(args[1]), y: Number(args[3]) };
    if (app.open) app.tap(at);
    else setTimeout(() => app.tap(at), 300);
    return { stdout: '' };
  };
  await runStep(driver, { action: 'type', text: '2025-12-24', into: { text: 'Birthday' }, timeout: 0 });
  assert.equal(app.set, '2025-12-24');
});

test('a slider of a Flutter app on an iPhone is set by the words above it', async () => {
  // iOS lists the knob only. The way of its middle ends half a knob before the end of the track.
  const sliderApp = ({ at, steps, mirrored = false }) => {
    const app = { at, taps: 0 };
    const way = 370 - 48;
    app.tree = () => [node('Application', 'Fa', SCREEN, [node('StaticText', 'Volume', [16, 526, 370, 20]), node('Group', null, [16, 546, 370, 48]), node('Slider', null, [16 + (mirrored ? 1 - app.at : app.at) * way, 546, 48, 48], [], { AXValue: `${Math.round(app.at * 100)}%` })])];
    app.tap = (x) => {
      const share = Math.min(1, Math.max(0, (x - 40) / way));
      const to = mirrored ? 1 - share : share;
      app.at = steps ? Math.round(to * steps) / steps : to;
      app.taps += 1;
    };
    return app;
  };
  const set = async (app, text) => {
    const driver = Object.assign(new IosDriver(), { udid: 'FAKE', patienceToMove: 400 });
    driver.axe = async ([command, ...args]) => {
      if (command === 'tap') app.tap(Number(args[1]));
      return { stdout: command === 'describe-ui' ? JSON.stringify(args.length ? [] : app.tree()) : '' };
    };
    await runStep(driver, { action: 'type', text, into: { text: 'Volume' }, timeout: 0 });
    return Math.round(app.at * 100);
  };
  for (const percent of [80, 37, 0, 100]) assert.equal(await set(sliderApp({ at: 0.3 }), `${percent}%`), percent);
  assert.equal(await set(sliderApp({ at: 0.3, mirrored: true }), '80%'), 80);
  assert.equal(await set(sliderApp({ at: 0.4, steps: 5 }), '80%'), 80);
  await assert.rejects(set(sliderApp({ at: 0.4, steps: 5 }), '50%'), /the slider stops at \d0%, not at 50%. One with steps stops at its steps only/);
});

test('a time is typed into the clock of a Flutter app on an iPhone', async () => {
  const clockApp = ({ halves = true, dial = false } = {}) => {
    const app = { hour: '5', minute: '00', half: 0, open: true, dial };
    const button = (label, at, act) => node('Button', label, at, [], { act });
    const field = (name, label, at) => node('TextField', label, at, [], { AXValue: app[name], act: () => (app.focus = name) });
    const done = () => Object.assign(app, { open: false, set: `${(Number(app.hour) % (halves ? 12 : 24)) + (halves ? app.half * 12 : 0)}:${app.minute}` });
    const days = () => (halves ? [button('AM', [289, 371, 52, 48], () => (app.half = 0)), button('PM', [289, 419, 52, 48], () => (app.half = 1))] : []);
    // The clock opens with a dial, where the hour and the minute are sliders with their number in words.
    const shown = (name, label, at) => node('Slider', null, at, [], { AXValue: `${label} ${app[name]}` });
    const dialled = () => [
      whole(node('ScrollArea', null, [46, 217, 310, 468]), node('Group', null, [46, 217, 310, 420]), node('StaticText', '5:00 AM\nSelect time', [46, 217, 71, 20]), shown('hour', 'Select hours', [46, 257, 111, 80]), shown('minute', 'Select minutes', [181, 257, 111, 80]), ...days(), button('Switch to text input mode', [46, 637, 48, 48], () => (app.dial = false)), button('Cancel', [213, 637, 71, 48], () => (app.open = false)), button('OK', [292, 637, 64, 48], done)),
      node('StaticText', 'Dismiss', SCREEN),
    ];
    const clock = () => app.dial ? dialled() : [
      whole(node('ScrollArea', null, [61, 343, 280, 216]), whole(node('Group', null, [61, 343, 280, 140]), node('StaticText', 'Enter time', [61, 343, 70, 20]), field('hour', 'Hour', [61, 383, 96, 72]), field('minute', 'Minute', [181, 383, 96, 72]), ...days()), button('Switch to dial picker mode', [61, 511, 48, 48], () => assert.fail('the dial is not needed')), button('Cancel', [198.05, 511, 70.95, 48], () => (app.open = false)), button('OK', [277, 511, 64, 48], done)),
      node('StaticText', 'Dismiss', SCREEN),
    ];
    // Once a field has the focus, iOS lists the keys as well, here below the screen because the text comes from a keyboard of its own.
    const keys = () => (app.focus && app.open ? [node('Group', null, [0, 874, 402, 233], [1, 2, 3].map((n) => button(String(n), [5 + (n - 1) * 132, 881, 132, 54], () => assert.fail('no key is tapped'))))] : []);
    const tree = () => [node('Application', 'Fa', SCREEN, [whole(node('Group', null, SCREEN), ...(app.open ? clock() : [node('Button', 'Alarm', [157, 194, 88, 48])])), ...keys()])];
    const all = (nodes) => nodes.flatMap((one) => [one, ...all(one.children)]);
    const write = async (value) => void (app[app.focus] += value);
    const phone = { patience: 40, pause: 1, read: async () => androidNodes(tree()), tap: async (point) => all(tree()).find((one) => one.act && holds(one.frame, point))?.act(), clear: async () => void (app[app.focus] = ''), write, replace: write };
    return Object.assign(app, { phone, tree });
  };
  for (const [time, set] of [['14:31', '14:31'], ['9:05', '9:05'], ['00:10', '0:10'], ['12:00', '12:00']]) {
    const app = clockApp();
    assert.ok(isForFlutter(app.tree(), time));
    await setPicker(app.phone, time);
    assert.equal(app.set, set);
  }
  const dial = clockApp({ dial: true });
  await setPicker(dial.phone, '14:31');
  assert.equal(dial.set, '14:31');
  const app = clockApp({ halves: false });
  await setPicker(app.phone, '14:31');
  assert.equal(app.set, '14:31');
});

test('a Flutter app is launched to draw fewer pictures a second, and other apps are not', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'os-flutter-'));
  await mkdir(join(dir, 'Fa.app', 'Frameworks', 'Flutter.framework'), { recursive: true });
  await mkdir(join(dir, 'Other.app'));
  await writeFile(
    join(dir, 'xcrun'),
    `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args.includes('get_app_container')) console.log(${JSON.stringify(dir)} + (args.includes('com.fa') ? '/Fa.app' : '/Other.app'));
if (args.includes('clang')) fs.existsSync(${JSON.stringify(join(dir, 'broken'))}) ? process.exit(1) : fs.appendFileSync(${JSON.stringify(join(dir, 'built'))}, args.at(-1) + '\\n');
if (args.includes('launch')) fs.writeFileSync(${JSON.stringify(join(dir, 'env'))}, JSON.stringify([process.env.SIMCTL_CHILD_DYLD_INSERT_LIBRARIES, process.env.SIMCTL_CHILD_OPEN_SIMULATOR_FRAMES]));
`,
  );
  await chmod(join(dir, 'xcrun'), 0o755);
  const saved = process.env.PATH;
  process.env.PATH = `${dir}:${saved}`;
  t.after(() => (process.env.PATH = saved));
  const launch = async (driver, app) => (await driver.launch(app), JSON.parse(await readFile(join(dir, 'env'), 'utf8')));
  const driver = Object.assign(new IosDriver(), { udid: 'FAKE' });
  const [library, frames] = await launch(driver, 'com.fa');
  assert.match(library, /frames\.dylib$/);
  assert.equal(frames, '10');
  await launch(driver, 'com.fa');
  assert.equal(await readFile(join(dir, 'built'), 'utf8'), `${library}\n`, 'it is built once');
  assert.deepEqual(await launch(driver, 'com.other'), [null, null]);
  await writeFile(join(dir, 'broken'), '');
  assert.deepEqual(await launch(Object.assign(new IosDriver(), { udid: 'FAKE' }), 'com.fa'), [null, null], 'without the library, the app starts all the same');
});

test('typing letters that go through the clipboard does not make iOS ask whether a Flutter app may paste', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'os-paste-'));
  // A permission note that a real sqlite3 would hold: no answer, or the one of before.
  const sqlite = `#!${process.execPath}
const fs = require('node:fs');
const file = ${JSON.stringify(join(dir, 'answer'))};
const sql = process.argv.at(-1);
if (!sql.includes("'com.fa'") || !sql.includes("'kTCCServicePasteboard'")) process.exit(1);
if (sql.startsWith('SELECT')) process.stdout.write(fs.existsSync(file) ? fs.readFileSync(file) : '');
if (sql.startsWith('INSERT')) fs.writeFileSync(file, '2');
if (sql.startsWith('UPDATE')) fs.writeFileSync(file, sql.match(/auth_value = (\\d)/)[1]);
if (sql.startsWith('DELETE')) fs.rmSync(file);
`;
  await writeFile(join(dir, 'sqlite3'), sqlite, { mode: 0o755 });
  const saved = process.env.PATH;
  process.env.PATH = `${dir}:${saved}`;
  t.after(() => (process.env.PATH = saved));
  const answer = () => readFile(join(dir, 'answer'), 'utf8').catch(() => 'none');
  let [field, clipboard] = ['', ''];
  const driver = Object.assign(new IosDriver(), { udid: 'FAKE', typingQuiet: 50, patienceToMove: 300 });
  driver.simctl = async (args, { input } = {}) => {
    if (args[0] === 'pbcopy') clipboard = input;
    return { stdout: args[0] === 'launch' ? `com.fa: ${process.pid}` : args[0] === 'pbpaste' ? 'mine' : '' };
  };
  driver.takeCrash = async () => undefined;
  driver.axe = async ([command, ...args]) => {
    if (command === 'key-combo' && args.at(-1) === '25' && (await answer()) === '2') field += clipboard;
    return { stdout: command === 'describe-ui' ? JSON.stringify(args.length ? [] : [node('Application', 'Fa', SCREEN, [node('TextField', 'Name', [0, 300, 402, 56], [], { AXValue: field })])]) : '' };
  };
  await driver.launch('com.fa');
  await driver.type('Zoë');
  assert.deepEqual([field, clipboard, await answer()], ['Zoë', 'mine', 'none']);
  await writeFile(join(dir, 'answer'), '0');
  await driver.type(' ñ');
  assert.deepEqual([field, await answer()], ['Zoë ñ', '0'], 'the answer of before is back');
});

test('a line with a switch in a Flutter app is tapped where the switch stands', () => {
  const line = (label, at) => node('CheckBox', label, at, [], { subrole: 'AXSwitch', AXValue: '0' });
  const [, wide, small] = parseAxe([node('Application', 'Fa', SCREEN, [line('Use Wi-Fi', [0, 528, 402, 44]), line('Sound', [300, 600, 64, 28])])]);
  assert.deepEqual([wide.aim, small.aim], [{ x: 354, y: 550 }, undefined]);
});

test('a slider in the look of iOS in a Flutter app is dragged by its knob', async () => {
  const way = 402 - 44;
  const set = async (text, { mirrored = false, steps } = {}) => {
    const app = { at: 0.3 };
    const knob = () => 22 + (mirrored ? 1 - app.at : app.at) * way;
    // The words stand above the slider, and a field above them, as on the page where the text went into that field.
    const tree = () => [node('Application', 'Fa', SCREEN, [node('TextField', 'City', [0, 482, 402, 46], [], { AXValue: 'old' }), node('StaticText', 'Volume', [0, 572, 402, 57]), whole(node('Group', null, [0, 629, 402, 44]), node('Slider', null, [0, 629, 402, 44], [], { AXValue: `${Math.round(app.at * 100)}%` }))])];
    const driver = Object.assign(new IosDriver(), { udid: 'FAKE', patienceToMove: 30 });
    driver.axe = async ([command, ...args]) => {
      const arg = (name) => Number(args[args.indexOf(name) + 1]);
      assert.notEqual(command, 'type', 'nothing is typed');
      if (command === 'drag' && Math.abs(arg('--start-x') - knob()) < 22) {
        const by = arg('--end-x') - arg('--start-x');
        // The first 18 points only tell a drag from a tap, and what the finger was past them when that was noticed is lost too.
        const moved = Math.abs(by) > 18 ? (by - Math.sign(by) * 23) / way : 0;
        const to = Math.min(1, Math.max(0, app.at + (mirrored ? -moved : moved)));
        app.at = steps ? Math.round(to * steps) / steps : to;
      }
      return { stdout: command === 'describe-ui' ? JSON.stringify(args.length ? [] : tree()) : '' };
    };
    await runStep(driver, { action: 'type', text, into: { text: 'Volume' }, timeout: 0 });
    return Math.round(app.at * 100);
  };
  for (const percent of [80, 31, 0, 100]) assert.equal(await set(`${percent}%`), percent);
  assert.equal(await set('80%', { mirrored: true }), 80);
  await assert.rejects(set('50%', { steps: 5 }), /the slider stops at \d0%, not at 50%/);
});

test('a wheel in the look of iOS in a Flutter app is turned to a word or a number', async () => {
  const set = async (rows, at, text) => {
    const app = { at };
    const tree = () => [node('Application', 'Fa', SCREEN, [node('StaticText', 'Now', [0, 106, 402, 40]), node('Slider', null, [0, 606, 402, 150], [], { AXValue: rows[app.at] })])];
    const driver = Object.assign(new IosDriver(), { udid: 'FAKE', patienceToMove: 20 });
    const turn = (by) => (app.at = Math.min(rows.length - 1, Math.max(0, app.at + by)));
    let touches = 0;
    driver.axe = async ([command, ...args]) => {
      const arg = (name) => Number(args[args.indexOf(name) + 1]);
      assert.notEqual(command, 'type', 'nothing is typed');
      if (command === 'tap') turn(Math.round((arg('-y') - 681) / 32));
      if (command === 'drag') assert.ok(Math.abs(arg('--start-y') - 681) < 75, 'the finger starts on the wheel');
      if (command === 'drag') turn(Math.round((arg('--start-y') - arg('--end-y')) / 32));
      if (command === 'tap' || command === 'drag') touches += 1;
      return { stdout: command === 'describe-ui' ? JSON.stringify(args.length ? [] : tree()) : '' };
    };
    await runStep(driver, { action: 'type', text, into: { text: rows[at] }, timeout: 0 });
    return [rows[app.at], touches];
  };
  const colors = ['Red', 'Green', 'Blue', 'Black'];
  assert.deepEqual((await set(colors, 0, 'Black'))[0], 'Black');
  assert.deepEqual((await set(colors, 2, 'red'))[0], 'Red', 'above, after the end below');
  await assert.rejects(set(colors, 0, 'Pink'), /the wheel has no "Pink"/);
  const years = Array.from({ length: 200 }, (_, i) => String(1900 + i));
  const [year, touches] = await set(years, 126, '1961');
  assert.equal(year, '1961');
  assert.ok(touches < 20, `${touches} touches`);
  await assert.rejects(set(years, 126, '2150'), /the wheel has no "2150"/);
});

test('what a Flutter app lists without a place is not on screen', () => {
  const texts = parseAxe([node('Application', 'Fa', SCREEN, [node('TextField', 'City', [0, 482, 402, 46]), node('Slider', null, [0, 0, 0, 0], [], { AXValue: '28' })])]).map((e) => e.text);
  assert.deepEqual(texts, ['Fa', 'City']);
});
