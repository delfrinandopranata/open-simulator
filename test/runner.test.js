import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseFlow } from '../src/flow.js';
import { toMarkdown } from '../src/report.js';
import { pngOf } from '../src/film.js';
import { readPicture } from '../src/picture.js';
import { runFlow, runStep } from '../src/runner.js';
import { box, fakeDriver } from './helpers/fake-driver.js';

const newDir = () => mkdtemp(join(tmpdir(), 'os-run-'));
const everything = async (dir) => (await Promise.all((await readdir(dir)).map((f) => readFile(join(dir, f), 'latin1')))).join('\n');
const typedOnScreen = (driver, text) => (driver.screen = [box(`Hello ${text.toUpperCase()}`), box('Other')]);

test('typed text stays out of every report file, message and screen list', async () => {
  const outDir = await newDir();
  const seen = [];
  const driver = fakeDriver({ onType: typedOnScreen });
  const flow = parseFlow([{ type: 'synthetic value' }, 'tree', { assertVisible: { text: 'synthetic value!', timeout: 0 } }]);
  const report = await runFlow(driver, flow, { outDir, onStep: (e) => seen.push(e) });
  assert.equal(driver.calls[0][1], 'synthetic value');
  assert.equal(report.ok, false);
  assert.match(report.finalElements, /Hello •••/);
  assert.match(report.steps[2].error, /Visible: Hello •••/);
  assert.doesNotMatch((await everything(outDir)) + JSON.stringify([report, seen]), /synthetic value/i);
});

test('reveal shows typed text, and a short value hides whole words only', async () => {
  const shown = await runFlow(fakeDriver({ onType: typedOnScreen }), parseFlow([{ type: { text: 'Ada', reveal: true } }]), { outDir: await newDir() });
  assert.match(shown.finalElements, /Hello ADA/);
  const hidden = await runFlow(fakeDriver({ onType: (d) => (d.screen = [box('ab cab ab')]) }), parseFlow([{ type: 'ab' }]), { outDir: await newDir() });
  assert.match(hidden.finalElements, /"••• cab •••"/);
});

test('a secret is typed from the environment and hides the screen from then on', async (t) => {
  process.env.OPEN_SIMULATOR_SECRET_LOGIN = 'synthetic-secret';
  t.after(() => delete process.env.OPEN_SIMULATOR_SECRET_LOGIN);
  const outDir = await newDir();
  const driver = fakeDriver({ elements: [box('Form')], onType: typedOnScreen });
  const flow = parseFlow([{ screenshot: 'before' }, { type: { secret: 'login' } }, { screenshot: 'after' }, 'tree', { tap: { text: 'Gone', timeout: 0 } }]);
  const report = await runFlow(driver, flow, { outDir });
  assert.deepEqual(driver.calls[0], ['type', 'synthetic-secret']);
  assert.equal(report.capture, 'hidden');
  assert.deepEqual((await readdir(outDir)).filter((f) => f.endsWith('.png')), ['01-before.png']);
  assert.doesNotMatch((await everything(outDir)) + JSON.stringify(report), /synthetic-secret|SYNTHETIC|Hello/);
  // The next flow on the same simulator can still see it.
  const next = await runFlow(driver, parseFlow(['back']), { outDir: await newDir() });
  assert.equal(next.finalScreenshot, undefined);

  const shown = await runFlow(fakeDriver({ onType: typedOnScreen }), parseFlow([{ type: { secret: 'login', reveal: true } }]), { outDir });
  assert.equal(shown.finalScreenshot, 'final.png');
  assert.match(shown.finalElements, /Hello •••/);
});

test('a secret on the clipboard hides the screen, and a text there can have a name', async (t) => {
  process.env.OPEN_SIMULATOR_SECRET_LOGIN = 'synthetic-secret';
  t.after(() => delete process.env.OPEN_SIMULATOR_SECRET_LOGIN);
  const driver = () => Object.assign(fakeDriver({ onType: typedOnScreen }), { copy(text) { this.calls.push(['copy', text]); } });
  const named = driver();
  const shown = await runFlow(named, parseFlow([{ clipboard: { text: 'SAVE20', as: 'code' } }, { type: { text: '${code}!', reveal: true } }]), { outDir: await newDir() });
  assert.deepEqual(named.calls.slice(0, 2), [['copy', 'SAVE20'], ['type', 'SAVE20!']]);
  assert.equal(shown.finalScreenshot, 'final.png');
  const outDir = await newDir();
  const hiding = driver();
  const hidden = await runFlow(hiding, parseFlow([{ clipboard: { secret: 'login' } }]), { outDir });
  assert.deepEqual(hiding.calls[0], ['copy', 'synthetic-secret']);
  assert.equal(hidden.capture, 'hidden');
  assert.doesNotMatch(await everything(outDir), /synthetic-secret/);
});

test('a comparison that fails leaves its picture in the report, unless a secret was typed', async (t) => {
  process.env.OPEN_SIMULATOR_SECRET_LOGIN = 'synthetic-secret';
  t.after(() => delete process.env.OPEN_SIMULATOR_SECRET_LOGIN);
  const photo = await readFile('test/fixtures/photo.png');
  const outDir = await newDir();
  const driver = () => fakeDriver({ screenshot: async () => photo });
  const first = await runFlow(driver(), parseFlow([{ compare: 'nothing/here.png' }]), { outDir });
  assert.match(first.steps[0].error, /there is no picture nothing\/here\.png yet/);
  assert.equal(first.steps[0].screenshot, '01-compare.png');
  assert.deepEqual(await readFile(join(outDir, '01-compare.png')), photo);
  const flow = parseFlow([{ type: { secret: 'login' } }, { compare: 'test/fixtures/photo.png' }, { compare: 'nothing/here.png' }]);
  const hidden = await runFlow(driver(), flow, { outDir });
  assert.deepEqual(hidden.steps.map((s) => s.ok), [true, true, false]);
  assert.match(hidden.steps[2].error, /the screen is hidden/);
  assert.deepEqual((await readdir(outDir)).filter((f) => f.endsWith('.png')), []);
});

test('--update-pictures saves what is missing or differs, and leaves the others alone', async (t) => {
  const photo = await readFile('test/fixtures/photo.png');
  const { width, height } = readPicture(photo, 'photo.png');
  const dark = pngOf({ width, height, pixels: Buffer.alloc(width * height * 3) });
  const dir = await newDir();
  const file = join(dir, 'shots', 'home.png');
  const outDir = await newDir();
  const compare = async (png, steps = [{ compare: { file, timeout: '1s' } }], options = { updatePictures: true }) => (await runFlow(fakeDriver({ screenshot: async () => png, copy: async () => {} }), parseFlow(steps), { outDir, ...options })).steps.at(-1);
  assert.equal((await compare(photo)).output, `saved ${file}`);
  assert.deepEqual(await readFile(file), photo);
  assert.equal((await compare(photo)).output, undefined);
  const failed = await compare(dark, undefined, {});
  assert.match(failed.error, /of the screen differs from .*--update-pictures$/);
  assert.deepEqual(failed.pictures.map((p) => p.name), ['The saved picture', 'What changed, in red']);
  assert.deepEqual(await readFile(join(outDir, failed.pictures[0].screenshot)), photo);
  assert.deepEqual(await readFile(file), photo, 'nothing is replaced without the option');
  assert.match((await compare(dark)).output, /^replaced .*home\.png: \d+\.\d\d% of it was different$/);
  assert.deepEqual(await readFile(file), dark);
  // A screen that moves all the time is no picture to compare with.
  let looks = 0;
  const moving = await runFlow(fakeDriver({ screenshot: async () => (looks++ % 2 ? dark : photo) }), parseFlow([{ compare: { file: join(dir, 'moving.png'), timeout: '1s' } }]), { outDir, updatePictures: true });
  assert.match(moving.steps[0].error, /does not come to rest within 1s, so .*moving\.png was not saved/);
  // Neither a secret nor a name that the page chose gets onto the disk.
  process.env.OPEN_SIMULATOR_SECRET_LOGIN = 'synthetic-secret';
  t.after(() => delete process.env.OPEN_SIMULATOR_SECRET_LOGIN);
  assert.match((await compare(photo, [{ type: { secret: 'login' } }, { compare: join(dir, 'secret.png') }])).error, /the screen is hidden/);
  const chosen = await compare(photo, [{ clipboard: { text: join(dir, 'chosen'), as: 'name' } }, { compare: '${name}.png' }]);
  assert.match(chosen.error, /is outside this folder, and a text from the screen is part of its name/);
  assert.deepEqual(await readdir(join(dir)), ['shots']);
});

test('each device compares with a picture of its own', async () => {
  const dir = await newDir();
  await writeFile(join(dir, 'iPad-gen-7.png'), await readFile('test/fixtures/photo.png'));
  const driver = () => fakeDriver({ screenshot: () => readFile('test/fixtures/photo.png') });
  const compare = async (options) => (await runFlow(driver(), parseFlow([{ compare: join(dir, '{device}.png') }]), { outDir: await newDir(), ...options })).steps[0];
  assert.equal((await compare({ deviceName: 'iPad (gen 7)' })).ok, true);
  assert.match((await compare({ deviceName: 'Pixel 9' })).error, /no picture .*Pixel-9\.png yet/);
  assert.match((await compare()).error, /no picture .*[\\/]\w+\.png yet/, 'without a name it is the kind of simulator');
});

test('one look that takes longer than the time limit is not the last', async () => {
  let looks = 0;
  const elements = async () => {
    if (looks++) return [box('About')];
    await new Promise((r) => setTimeout(r, 200));
    return [];
  };
  const report = await runFlow(fakeDriver({ elements }), parseFlow([{ tap: { text: 'About', timeout: 100 } }]), { outDir: await newDir() });
  assert.equal(report.ok, true, report.steps[0].error);
});

test('a missing secret names the variable to set', async () => {
  const report = await runFlow(fakeDriver(), parseFlow([{ type: { secret: 'nope' } }]), { outDir: await newDir() });
  assert.match(report.steps[0].error, /OPEN_SIMULATOR_SECRET_NOPE/);
});

test('a failed screenshot keeps the elements and the original failure, and the other way round', async () => {
  const broken = () => Promise.reject(new Error('camera broke'));
  const one = await runFlow(fakeDriver({ elements: [box('Here')], screenshot: broken }), parseFlow([{ tap: { text: 'Gone', timeout: 0 } }]), { outDir: await newDir() });
  assert.match(one.steps[0].error, /"Gone" not on screen/);
  assert.match(one.finalElements, /Here/);
  assert.equal(one.capture, 'partial');
  assert.deepEqual(one.captureErrors, { screenshot: 'camera broke' });

  const two = await runFlow(fakeDriver({ elements: broken }), parseFlow(['back']), { outDir: await newDir() });
  assert.equal(two.ok, true, 'a capture problem is not a failed flow');
  assert.equal(two.finalScreenshot, 'final.png');
  assert.equal(two.capture, 'partial');
});

test('a reused folder loses the old report and nothing else', async () => {
  const outDir = await newDir();
  await writeFile(join(outDir, 'mine.png'), 'user data');
  await writeFile(join(outDir, '99-mine.png'), 'user data');
  await runFlow(fakeDriver(), parseFlow([{ screenshot: 'old' }]), { outDir });
  const broken = () => Promise.reject(new Error('camera broke'));
  await runFlow(fakeDriver({ screenshot: broken }), parseFlow(['back']), { outDir });
  assert.deepEqual((await readdir(outDir)).sort(), ['99-mine.png', 'index.html', 'mine.png', 'report.json', 'report.md']);
});

test('somebody else\'s report.json never makes us delete files', async () => {
  const outDir = await newDir();
  await writeFile(join(outDir, 'report.json'), JSON.stringify({ target: 'x', steps: [{ screenshot: '../keep.png' }, { screenshot: 'photo.png' }] }));
  await writeFile(join(outDir, 'photo.png'), 'user data');
  await runFlow(fakeDriver(), parseFlow(['back']), { outDir });
  assert.ok(existsSync(join(outDir, 'photo.png')));
});

test('a run that dies leaves a report that does not say passed', async () => {
  const outDir = await newDir();
  let during;
  const driver = fakeDriver({ back: async () => (during = JSON.parse(await readFile(join(outDir, 'report.json'), 'utf8'))) });
  await runFlow(driver, parseFlow(['back']), { outDir });
  assert.equal(during.ok, false);
  assert.equal(during.state, 'running');
});

test('cancelling ends a wait at once and still captures the screen', async () => {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 50);
  const started = Date.now();
  const report = await runFlow(fakeDriver(), parseFlow([{ wait: 60_000 }, 'back']), { outDir: await newDir(), signal: controller.signal });
  assert.ok(Date.now() - started < 5_000);
  assert.equal(report.state, 'cancelled');
  assert.equal(report.steps.length, 1);
  assert.equal(report.finalScreenshot, 'final.png');
});

test('a tap near a text waits for its own button, and names both when it is missing', async () => {
  const driver = fakeDriver({ elements: [box('Tea'), box('Remove', { x: 100 }), box('Milk', { y: 40 }), box('Remove', { x: 100, y: 40, disabled: true })] });
  const run = async (step) => (await runFlow(driver, parseFlow([{ tap: { timeout: 0, ...step } }]), { outDir: await newDir() })).steps[0];
  assert.equal((await run({ text: 'Remove', near: 'Tea' })).output, 'tapped 150,10');
  assert.match((await run({ text: 'Remove', near: 'Milk' })).error, /"Remove" near "Milk" is disabled/);
  assert.match((await run({ text: 'Remove', near: { id: 'rice' } })).error, /"Remove" near id=rice not on screen/);
});

test('an optional tap goes on without its target, and still fails for one that cannot be tapped', async () => {
  const driver = fakeDriver({ elements: [box('Accept all'), box('Send', { y: 40, disabled: true })] });
  const run = async (step) => (await runFlow(driver, parseFlow([{ tap: { optional: true, timeout: 0, ...step } }]), { outDir: await newDir() })).steps[0];
  assert.equal((await run({ text: 'Accept all' })).output, 'tapped 50,10');
  const skipped = await run({ text: 'Allow cookies' });
  assert.deepEqual([skipped.ok, skipped.output], [true, 'skipped, because "Allow cookies" did not show']);
  assert.match((await run({ text: 'Send' })).error, /"Send" is disabled/);
});

test('exact refuses unclear matches, and plain text keeps choosing the smallest', async () => {
  const elements = [box('Save', { width: 50 }), box('Save', { y: 100 }), box('save', { y: 200, width: 5 })];
  const run = async (tap) => {
    const driver = fakeDriver({ elements });
    return { report: await runFlow(driver, parseFlow([{ tap }]), { outDir: await newDir() }), driver };
  };
  const exact = await run({ text: 'Save', exact: true, timeout: 0 });
  assert.match(exact.report.steps[0].error, /matches 2 elements.*button at 25,10; button at 50,110/);
  const loose = await run('Save');
  assert.deepEqual(loose.driver.calls, [['tap', 3, 210]]);
  assert.match(loose.report.steps[0].output, /first of 3 matches/);
  const nested = fakeDriver({ elements: [box('Go'), box('Go', { x: 10, width: 20 })] });
  assert.equal((await runFlow(nested, parseFlow([{ tap: { text: 'Go', exact: true } }]), { outDir: await newDir() })).ok, true);
});

test('a covered control is waited for, and exact never taps what covers it', async () => {
  const covered = box('Buy', { coveredBy: 'div "Cookies"' });
  const driver = fakeDriver({ elements: [covered] });
  setTimeout(() => (driver.screen = [box('Buy')]), 100);
  const opened = await runFlow(driver, parseFlow([{ tap: 'Buy' }]), { outDir: await newDir() });
  assert.equal(opened.steps[0].output, 'tapped 50,10');
  const stuck = fakeDriver({ elements: [covered] });
  const report = await runFlow(stuck, parseFlow([{ tap: { text: 'Buy', exact: true, timeout: 0 } }]), { outDir: await newDir() });
  assert.match(report.steps[0].error, /covered by div "Cookies"/);
  assert.match(toMarkdown(report), /From under a bar at the edge of the screen, a scrollTo step brings it out/);
  assert.deepEqual(stuck.calls, []);
});

test('a row under a bar is scrolled clear before the tap, and scrollTo does not stop under the bar', async () => {
  const low = box('Row 12', { y: 800 });
  const clear = box('Row 12', { y: 400 });
  const phone = (moves) => {
    const driver = fakeDriver({ elements: [low], coverOf: async (e) => (e.y > 780 ? 'RadioButton "Cart"' : undefined), swipe: async () => void (driver.screen = [clear]) });
    driver.uncover = async () => (driver.calls.push(['uncover']), moves && (driver.screen = [clear]), moves);
    return driver;
  };
  const list = phone(true);
  await runFlow(list, parseFlow([{ tap: 'Row 12' }]), { outDir: await newDir() });
  assert.deepEqual(list.calls, [['uncover'], ['tap', 50, 410]]);
  const fixed = phone(false);
  const report = await runFlow(fixed, parseFlow([{ tap: { text: 'Row 12', timeout: 0 } }]), { outDir: await newDir() });
  assert.equal(report.steps[0].output, 'tapped 50,810 (covered by RadioButton "Cart")');
  assert.equal(fixed.calls.filter(([name]) => name === 'uncover').length, 1);
  const search = await runFlow(phone(true), parseFlow([{ scrollTo: 'Row 12' }]), { outDir: await newDir() });
  assert.equal(search.steps[0].output, 'found after 1 swipe');
});

test('an element further down the page gets that advice, also in the report', async () => {
  const asked = [];
  const driver = { ...fakeDriver({ elements: [{ ...box('Save'), disabled: true }] }), reveal: async (...args) => asked.push(args) > 0 };
  const report = await runFlow(driver, parseFlow([{ tap: { text: 'Save', timeout: 0 } }]), { outDir: await newDir() });
  assert.match(report.steps[0].error, /"Save" is disabled after 0s\. Another one is on another part of the page/);
  assert.deepEqual(asked.map(([, how]) => how), [{ onlyAsk: true, enabled: true }]);
  assert.match(toMarkdown(report), /Add a scrollTo step with the same text/);
});

test('the HTML report names the failed step, what to do next, and escapes what it shows', async () => {
  const outDir = await newDir();
  await runFlow(fakeDriver({ elements: [box('<script>x</script>')] }), parseFlow(['back', { tap: { text: '<b>', timeout: 0 } }, 'back']), { outDir });
  const html = await readFile(join(outDir, 'index.html'), 'utf8');
  assert.match(html, /<html lang="en">/);
  assert.match(html, /href="#step-2">Step 2</);
  assert.match(html, /<strong>Next:<\/strong> Compare the text/);
  assert.match(html, /1 later step was not run/);
  assert.match(html, /alt="Final screen"/);
  assert.doesNotMatch(html, /<script>|<b>/);
});

test('page messages never show typed text, and are left out once a secret was typed', async (t) => {
  process.env.OPEN_SIMULATOR_SECRET_LOGIN = 'synthetic-secret';
  t.after(() => delete process.env.OPEN_SIMULATOR_SECRET_LOGIN);
  const takeNotes = () => ['the page showed the alert "Hello synthetic value, reversed terces-citehtnys"'];
  const typed = await runFlow(Object.assign(fakeDriver(), { takeNotes }), parseFlow([{ type: 'synthetic value' }]), { outDir: await newDir() });
  assert.match(typed.steps[0].notes[0], /Hello •••, reversed/);
  assert.equal(typed.steps[0].notes.length, 1);
  const secret = await runFlow(Object.assign(fakeDriver(), { takeNotes }), parseFlow([{ type: { secret: 'login' } }]), { outDir: await newDir() });
  assert.match(secret.steps[0].notes.join(), /^page messages are hidden/);
});

test('scrolling stops at its time limit and when it is cancelled', async () => {
  let n = 0;
  const endless = () => Object.assign(fakeDriver(), { elements: async () => [box(`Row ${++n}`)], swipe: () => new Promise((done) => setTimeout(done, 5)) });
  const late = await runFlow(endless(), parseFlow([{ scrollTo: { text: 'Missing', timeout: 50 } }]), { outDir: await newDir() });
  const patient = await runFlow({ ...endless(), scrollPatience: 50 }, parseFlow([{ scrollTo: 'Missing' }]), { outDir: await newDir() });
  assert.match(patient.steps[0].error, /in 0.05s/, 'a slow device sets its own limit');
  assert.match(late.steps[0].error, /not found after \d+ swipes?, in 0\.05s/);
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 50);
  const cancelled = await runFlow(endless(), parseFlow([{ scrollTo: 'Missing' }]), { outDir: await newDir(), signal: controller.signal });
  assert.equal(cancelled.state, 'cancelled');
  assert.equal(cancelled.steps[0].error, 'cancelled');
});

test('a tap outside the screen fails instead of doing nothing', async () => {
  const driver = fakeDriver({ screenSize: async () => ({ width: 402, height: 681 }) });
  const inside = await runFlow(driver, parseFlow([{ tap: { x: 401, y: 680 } }]), { outDir: await newDir() });
  assert.equal(inside.ok, true);
  for (const point of [{ x: 402, y: 10 }, { x: 10, y: 1275 }]) {
    const report = await runFlow(driver, parseFlow([{ tap: point }]), { outDir: await newDir() });
    assert.match(report.steps[0].error, /outside the screen, which is 402x681/);
  }
  assert.deepEqual(driver.calls, [['tap', 401, 680]]);
  const held = await runFlow(driver, parseFlow([{ longPress: { x: 5, y: 6 } }, { longPress: { x: 5000, y: 6 } }]), { outDir: await newDir() });
  assert.deepEqual(held.steps.map((s) => s.ok), [true, false]);
  assert.deepEqual(driver.calls.at(-1), ['longPress', 5, 6]);
});

const crashing = (after, overrides = {}) => {
  let looks = 0;
  return fakeDriver({ takeCrash: async () => (++looks === after ? { app: 'com.example', text: 'java.lang.Error: no cart for ada\nat com.example.Main' } : undefined), ...overrides });
};

test('a step fails when the app behind it crashed, and says why', async () => {
  const steps = [{ tap: { x: 1, y: 1 } }, 'back'];
  const report = await runFlow(crashing(1), parseFlow(steps), { outDir: await newDir() });
  assert.equal(report.steps.length, 1);
  assert.match(report.steps[0].error, /^com\.example crashed:\njava\.lang\.Error: no cart/);

  const missing = await runFlow(crashing(1), parseFlow([{ tap: { text: 'Pay', timeout: 0 } }]), { outDir: await newDir() });
  assert.match(missing.steps[0].error, /crashed:[^]*"Pay" not on screen/);
});

test('a crash after the last step still fails the flow', async () => {
  const outDir = await newDir();
  const seen = [];
  const report = await runFlow(crashing(2), parseFlow(['back']), { outDir, onStep: (e) => seen.push(e.ok) });
  assert.deepEqual([report.ok, report.state, report.failedStep, report.steps[0].ok], [false, 'failed', 1, false]);
  assert.equal(seen.length, 2);
  assert.match(await readFile(join(outDir, 'report.md'), 'utf8'), /Fix the error that the app crashed with/);
});

test('a crash and app logs do not give away what was typed', async (t) => {
  process.env.OPEN_SIMULATOR_SECRET_LOGIN = 'synthetic-secret';
  t.after(() => delete process.env.OPEN_SIMULATOR_SECRET_LOGIN);
  const logs = async () => 'I/App: hello ada';
  const report = await runFlow(crashing(3, { logs }), parseFlow([{ type: 'ada' }, 'logs', 'back']), { outDir: await newDir() });
  assert.equal(report.steps[1].output, 'I/App: hello •••');
  assert.match(report.steps[2].error, /no cart for •••/);
  const long = await runFlow(fakeDriver({ logs: async () => `${'x'.repeat(295)} synthetic value` }), parseFlow([{ type: 'synthetic value' }, 'logs']), { outDir: await newDir() });
  assert.equal(long.steps[1].output, `${'x'.repeat(295)} •••`);
  const secret = await runFlow(crashing(2, { logs }), parseFlow([{ type: { secret: 'login' } }, 'logs']), { outDir: await newDir() });
  assert.match(secret.steps[1].output, /hidden, because a secret/);
  assert.doesNotMatch(secret.steps[1].error, /cart/);
});

test('a typed text at the end of a long page message is hidden whole', async () => {
  const takeNotes = () => [`${'x'.repeat(290)} synthetic value`];
  const report = await runFlow(Object.assign(fakeDriver(), { takeNotes }), parseFlow([{ type: 'synthetic value' }]), { outDir: await newDir() });
  assert.deepEqual(report.steps[0].notes, [`${'x'.repeat(290)} •••`]);
});

test('what the page does after the last step is still reported', async () => {
  const driver = fakeDriver();
  let captured = false;
  const { screenshot } = driver;
  driver.screenshot = (...args) => {
    captured = true;
    return screenshot.apply(driver, args);
  };
  driver.takeNotes = () => (captured ? ['POST /save answered 500'] : []);
  const report = await runFlow(driver, parseFlow([{ tap: { x: 1, y: 1 } }]), { outDir: await newDir() });
  assert.deepEqual(report.steps.at(-1).notes, ['POST /save answered 500']);
});

test('steps under a condition run together or not at all', async () => {
  const run = async (when, screen = [box('Menu')]) => {
    const driver = fakeDriver({ elements: screen, onType: (d) => (d.screen = [box('Closed')]) });
    const report = await runFlow(driver, parseFlow([{ run: { when, steps: [{ type: 'a' }, 'back'] } }, { tap: { x: 1, y: 1 } }]), { outDir: await newDir() });
    assert.equal(report.ok, true);
    assert.equal(report.steps.length, 3);
    return [driver.calls.map(([name]) => name).join(' '), report.steps[1].output];
  };
  // Typing closes the menu, and the next step runs all the same.
  assert.deepEqual(await run('Menu'), ['type back tap', undefined]);
  assert.deepEqual(await run({ visible: { text: 'Offer', timeout: 0 } }), ['tap', 'skipped, because "Offer" did not show']);
  assert.deepEqual(await run({ notVisible: { text: 'Menu', timeout: 0 } }), ['tap', 'skipped, because "Menu" is on screen']);
  assert.deepEqual(await run({ notVisible: 'Offer' }), ['type back tap', undefined]);
  assert.deepEqual(await run({ target: 'ios' }), ['tap', 'skipped, because this is not ios']);
});

test('a pattern stands for the whole text, and percent for a part of the screen', async () => {
  const driver = fakeDriver({ elements: [box('My order #12 is late'), { ...box('ORDER #12'), x: 40, y: 60 }], screenSize: () => ({ width: 400, height: 800 }) });
  const report = await runFlow(driver, parseFlow([{ tap: { matches: 'Order #\\d+' } }, { tap: { x: '50%', y: '100%' } }, { assertNotVisible: { matches: 'order' } }, { waitFor: { matches: '\\d+', timeout: 0 } }]), { outDir: await newDir() });
  const { x, y, width, height } = { ...box('ORDER #12'), x: 40, y: 60 };
  assert.deepEqual(driver.calls.filter(([name]) => name === 'tap'), [['tap', x + width / 2, y + height / 2], ['tap', 200, 799]]);
  assert.match(report.steps[3].error, /^\/\\d\+\/ not on screen/);
});

test('a text from one screen is remembered for later steps', async () => {
  const driver = fakeDriver({ elements: [box('Order #12 (new)', { id: 'order' }), box('Your order 12 is ready', { y: 50 })] });
  const run = async (steps) => runFlow(driver, parseFlow(steps), { outDir: await newDir() });
  const report = await run([
    { remember: { matches: 'Order #(\\d+).*', as: 'number' } },
    { remember: { id: 'order', as: 'whole' } },
    { assertVisible: { text: 'Your order ${number} is ready', timeout: 0 } },
    { assertVisible: { matches: '${whole}', timeout: 0 } }, // its brackets are no pattern
    { type: '${number}, ${unknown}' },
    { run: { when: { visible: 'order ${number}' }, steps: ['back'] } },
  ]);
  assert.deepEqual(report.steps.map((s) => s.error).filter(Boolean), []);
  assert.equal(report.steps[0].output, 'remembered "12"');
  assert.deepEqual(driver.calls, [['type', '12, ${unknown}'], ['back']]);
  assert.match((await run([{ assertNotVisible: { text: 'order ${number}', timeout: 0 } }])).steps[0].error, /"order 12" is still on screen/);
  driver.screen = [box('', { id: 'empty' })];
  assert.match((await run([{ remember: { id: 'empty', as: 'x' } }])).steps[0].error, /has no text to remember/);
});

test('a group of steps is tried again from its first one, and the report shows every try', async () => {
  const flow = parseFlow([
    { run: { retry: 2, when: { notVisible: 'Done' }, steps: [{ tap: 'Refresh' }, { run: { when: 'Error', steps: [{ tap: 'Close' }] } }, 'tree', { assertVisible: { text: 'Ready', timeout: 0 } }] } },
    'back',
  ]);
  const start = async (readyAfter) => {
    const outDir = await newDir();
    let taps = 0;
    const elements = [box('Refresh')];
    const driver = fakeDriver({ elements });
    driver.tap = async () => {
      taps++;
      elements.length = 1;
      if (taps === 1) elements.push(box('Error', { y: 50 }), box('Close', { y: 90 }));
      if (taps === readyAfter) elements.push(box('Ready', { y: 50 }));
    };
    return { report: await runFlow(driver, flow, { outDir }), html: async () => readFile(join(outDir, 'index.html'), 'utf8') };
  };
  const { report, html } = await start(3); // the second tap closes the error
  assert.equal(report.ok, true);
  assert.equal(report.failedStep, undefined);
  assert.deepEqual(report.steps.map((s) => [s.action, s.ok, Boolean(s.retried)]), [
    ['tap', true, false], ['tap', true, false], ['tree', true, false], ['assertVisible', false, true],
    ['tap', true, false], ['tap', true, false], ['tree', true, false], ['assertVisible', true, false], ['back', true, false],
  ]);
  assert.match(report.steps[5].output, /^skipped, because "Error" did not show/);
  assert.equal(report.planned, 9);
  assert.doesNotMatch(await html(), /What failed/);
  const never = (await start(99)).report;
  assert.deepEqual([never.ok, never.failedStep, never.steps.length, never.planned], [false, 12, 12, 13]);
});

test('scrollTo passes a longer number on the way to a row', async () => {
  let first = 40;
  const list = (last) => fakeDriver({
    elements: async () => [0, 1, 2].map((i) => ({ ...box(`Row ${first + i}, Milk`), y: 100 + i * 40 })),
    swipe: async () => {
      if (first <= last) return false;
      first -= 3;
      return true;
    },
  });
  const scroll = async (last, step) => (await runFlow(list(last), parseFlow([{ scrollTo: { direction: 'down', ...step } }]), { outDir: await newDir() })).steps[0];
  assert.equal((await scroll(1, { text: 'Row 2' })).error, undefined);
  assert.equal(first, 1, 'not at Row 28');
  first = 40;
  assert.match((await scroll(10, { text: 'Row 3' })).error, /It passed "Row 37, Milk", which holds another number/);
  first = 40;
  assert.equal((await scroll(10, { text: 'Row 1' })).error, undefined, 'at the end, a longer number will do');
});

test('scrollTo goes on when a busy phone loses the first swipes', async () => {
  const scroll = async (lost, canScroll) => {
    let swipes = 0;
    const driver = fakeDriver({
      elements: async () => [{ ...box(swipes > lost ? 'System' : 'Battery'), y: 100 }],
      swipe: async () => void swipes++,
      canScroll: () => canScroll,
    });
    return (await runFlow(driver, parseFlow([{ scrollTo: 'System' }]), { outDir: await newDir() })).steps[0];
  };
  assert.equal((await scroll(2, true)).output, 'found after 3 swipes');
  assert.match((await scroll(2, false)).error, /not found after 2 swipes, at the end/);
  assert.match((await scroll(99, true)).error, /not found after 5 swipes, at the end/);
});

test('scrollTo follows a list that moves along with the page', async () => {
  let top = 700;
  let first = 1;
  const driver = fakeDriver({
    elements: async () => [0, 1, 2].map((i) => ({ ...box(`Row ${first + i}`), y: top + i * 40 })),
    scrollArea: async () => ({ x: 0, y: top, width: 300, height: 120 }),
    // While only the upper edge of the list shows, the page moves instead.
    swipe: async (direction, on) => {
      if (on.y !== top) return false;
      if (top > 400) top -= 300;
      else first++;
      return true;
    },
  });
  const report = await runFlow(driver, parseFlow([{ scrollTo: { text: 'Row 6', in: 'Row 1' } }]), { outDir: await newDir() });
  assert.equal(report.steps[0].error, undefined);
});

test('a control that only says it is disabled gets a moment to wake up, and is tapped then anyway', async () => {
  const off = box('Pay', { states: ['disabled'] });
  const driver = fakeDriver({ elements: [off] });
  setTimeout(() => (driver.screen = [box('Pay')]), 700);
  const tap = async (step) => {
    const started = Date.now();
    const report = await runFlow(driver, parseFlow([step]), { outDir: await newDir() });
    return [report.ok, Date.now() - started];
  };
  let [ok, took] = await tap({ tap: 'Pay' });
  assert.ok(ok && took >= 600 && took < 1_900, `${ok} after ${took} ms`);
  driver.screen = [off];
  [ok, took] = await tap({ tap: 'Pay' });
  assert.ok(ok && took >= 1_900, `${ok} after ${took} ms`);
  // Another one with these words that is on goes first.
  driver.screen = [off, box('Pay', { y: 300 })];
  [ok, took] = await tap({ tap: 'Pay' });
  assert.ok(ok && took < 1_000, `${ok} after ${took} ms`);
  assert.deepEqual(driver.calls.at(-1), ['tap', 50, 310]);
});

test('typing into a field taps it, empties it and never shows the text', async () => {
  const driver = fakeDriver({ elements: [box('Email')], clear: async () => void driver.calls.push(['clear']) });
  const outDir = await newDir();
  const report = await runFlow(driver, parseFlow([{ type: 'a@b.example', into: 'Email' }]), { outDir });
  assert.equal(report.ok, true);
  assert.deepEqual(driver.calls, [['tap', 50, 10], ['clear'], ['type', 'a@b.example']]);
  assert.deepEqual(report.steps[0].into, { text: 'Email' });
  assert.doesNotMatch(await readFile(join(outDir, 'report.json'), 'utf8'), /a@b/);
});

test('typing into a field that something covers says what is in the way', async () => {
  const clear = async () => {
    throw new Error('no text field is selected. Tap one first');
  };
  const into = (more) => runStep(fakeDriver({ elements: [{ ...box('Zip'), ...more }], clear }), parseFlow([{ type: 'x', into: 'Zip', timeout: 0 }]).steps[0]);
  await assert.rejects(into({}), /^Error: "Zip" is no text field$/);
  await assert.rejects(into({ coveredBy: 'div "Bar (new)"' }), /^Error: "Zip" is covered by div "Bar \(new\)"( after 0s)?$/);
});

test('a number of things that show is waited for', async () => {
  const row = (n, more) => box(`Row ${n}`, { y: n * 50, ...more });
  const driver = fakeDriver({ elements: [row(1), row(2), row(3, { coveredBy: 'a dialog' })] });
  const step = (count, timeout = 0) => runStep(driver, { action: 'assertVisible', matches: 'Row \\d', count, timeout });
  await step(2);
  await assert.rejects(step(3), /should show 3 times on the screen, but after 0s it shows 2: button at 50,60; button at 50,110$/);
  await assert.rejects(runStep(driver, { action: 'waitFor', text: 'Gone', count: 1, timeout: 0 }), /should show 1 time on the screen, but after 0s it shows none/);
  setTimeout(() => (driver.screen = [row(1), row(2), row(4)]), 50);
  await step(3, 2_000);
});

/** A phone whose list opens with a tap on it, over the screen or in its place. `rows` options are in sight at a time. */
function phoneWithList({ options, chosen, covers = false, rows = 12, first = 0 }) {
  const at = (text, y, extra = {}) => box(text, { role: 'StaticText', x: 32, y, width: 60, ...extra });
  const form = () => [at('Color', 256), box(`Color, ${driver.chosen}`, { role: 'PopUpButton', x: 32, y: 249, width: 338, height: 34, takes: 'option' }), at(driver.chosen, 257, { x: 307 })];
  const list = () => options.slice(driver.first, driver.first + rows).map((text, i) => box(text, { role: 'Button', x: 120, y: 260 + i * 42, width: 250, height: 42 }));
  const driver = fakeDriver({
    target: 'ios',
    elements: async () => (driver.open ? [...(covers ? [] : form()), ...list()] : form()),
    tap: async (x, y) => {
      const option = driver.open && list().find((e) => x >= e.x && x <= e.x + e.width && y >= e.y && y <= e.y + e.height);
      if (option) driver.chosen = option.text;
      driver.open = !driver.open;
    },
    swipe: async (direction) => void (driver.first = Math.min(Math.max(driver.first + (direction === 'up' ? 5 : -5), 0), Math.max(options.length - rows, 0))),
  });
  return Object.assign(driver, { chosen, first, open: false });
}
const COLORS = ['Red', 'Orange', 'Yellow', 'Green', 'Blue'];
const choose = (driver, option) => runStep(driver, { action: 'select', text: 'Color', option, timeout: 0 });

test('select opens a list on a phone and taps the option, not the same words beside it', async () => {
  for (const covers of [false, true]) {
    const driver = phoneWithList({ options: COLORS, chosen: 'Green', covers });
    await choose(driver, 'blue');
    assert.deepEqual([driver.chosen, driver.open], ['Blue', false]);
    await choose(driver, 'Blue');
    assert.deepEqual([driver.chosen, driver.open], ['Blue', false], 'what is chosen already can be chosen again');
  }
});

test('scrollTo goes on when only the edge of the row shows, and stops where no more comes', async () => {
  const rows = (last) => [box('Row 1', { x: 0, y: 700, width: 402, height: 80 }), box('Row 2', { x: 0, y: 780, width: 402, height: last })];
  const driver = fakeDriver({ elements: rows(6), swipe: async () => void (driver.screen = rows(80)) });
  await runStep(driver, { action: 'scrollTo', text: 'Row 2', timeout: 5_000 });
  assert.equal(driver.screen[1].height, 80);
  const end = fakeDriver({ elements: rows(6), swipe: async () => false });
  await runStep(end, { action: 'scrollTo', text: 'Row 2', timeout: 5_000 });
  const above = fakeDriver({ elements: [box('Row 1', { x: 0, y: 48, width: 402, height: 6 }), box('Row 2', { x: 0, y: 54, width: 402, height: 80 })], swipe: () => assert.fail('it would only move further away') });
  await runStep(above, { action: 'scrollTo', text: 'Row 1', timeout: 5_000 });
});

test('select on a phone tells when the list stays open after the tap', async () => {
  const driver = phoneWithList({ options: COLORS, chosen: 'Green' });
  const tap = driver.tap;
  driver.tap = async (x, y) => void (driver.open || (await tap(x, y)));
  assert.deepEqual(await choose(driver, 'Blue'), { text: 'the list with "Blue" is still open' });
});

test('select on a phone scrolls to an option of which only the edge shows', async () => {
  // As in a Flutter menu: "Chile" shows 2 of its 48 points at the top, or at the bottom, and a tap there misses.
  const names = ['Austria', 'Brazil', 'Chile', 'Denmark', 'Egypt', 'France'];
  const field = box('Country', { role: 'Button', x: 32, y: 500, width: 338, height: 34, takes: 'option' });
  const [top, bottom] = [48, 192];
  for (const start of [142, -46]) {
    const list = () =>
      names.flatMap((text, i) => {
        const y = Math.max(top, top + i * 48 - driver.scrolled);
        const height = Math.min(bottom, top + (i + 1) * 48 - driver.scrolled) - y;
        return height > 0 ? [box(text, { role: 'Button', x: 0, y, width: 402, height })] : [];
      });
    const driver = fakeDriver({
      target: 'ios',
      elements: async () => (driver.open ? list() : [field]),
      tap: async (x, y) => {
        const option = driver.open && list().find((e) => e.height >= 16 && y >= e.y && y <= e.y + e.height);
        if (option) driver.chosen = option.text;
        driver.open = driver.open ? !option : true;
      },
      swipe: async (direction) => void (driver.scrolled = Math.min(Math.max(driver.scrolled + (direction === 'up' ? 60 : -60), -46), 144)),
    });
    Object.assign(driver, { open: false, scrolled: start });
    await runStep(driver, { action: 'select', text: 'Country', option: 'Chile', timeout: 0 });
    assert.deepEqual([driver.chosen, driver.open], ['Chile', false], `from ${start}`);
  }
});

test('select looks further down and up in a long list on a phone, and says what the list has', async () => {
  const options = Array.from({ length: 40 }, (_, i) => `Room ${i + 1}`);
  for (const [option, first] of [['Room 38', 0], ['Room 2', 20]]) {
    const driver = phoneWithList({ options, chosen: 'Room 21', first });
    await choose(driver, option);
    assert.equal(driver.chosen, option);
  }
  await assert.rejects(choose(phoneWithList({ options: COLORS, chosen: 'Red' }), 'Pink'), /the list has no option "Pink". It has: Red, Orange, Yellow, Green, Blue/);
});
