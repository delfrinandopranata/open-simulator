import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { IosDriver, parseAxe, typedLength } from '../src/drivers/ios.js';

/** A driver with a stand-in `axe`. `outcomes` says what each swipe does: whether it reports a stop, and whether the screen moves. */
async function withAxe(t, outcomes, { opening = 0 } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'os-axe-'));
  const state = join(dir, 'state.json');
  await mkdir(join(dir, 'axe-hid-501'));
  await writeFile(state, JSON.stringify({ page: 'About', outcomes, opening, calls: [] }));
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
if (args[0] === 'describe-ui') console.log(JSON.stringify([{ type: 'Application', AXLabel: state.page, frame: { x: 0, y: 0, width: 402, height: 874 }, children: state.opening-- > 0 ? [] : [{ type: 'TextField', AXLabel: 'Name', AXValue: state.field ?? '' }] }]));
else if (fs.existsSync(record)) failure = blocked;
else {
  state.calls.push(args.slice(0, args.indexOf('--udid')).join(' '));
  if (args[0] === 'type') {
    const text = fs.readFileSync(0, 'utf8');
    const { error, keeps } = state.outcomes.shift();
    state.field = (state.field ?? '') + text.slice(0, keeps);
    failure = error;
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
  const saved = process.env.PATH;
  process.env.PATH = `${dir}:${saved}`;
  t.after(() => (process.env.PATH = saved));
  const driver = new IosDriver();
  driver.udid = 'FAKE';
  driver.typingQuiet = 100;
  return { driver, field: async () => JSON.parse(await readFile(state, 'utf8')).field, calls: async () => JSON.parse(await readFile(state, 'utf8')).calls };
}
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

test('a long press holds the finger down', async (t) => {
  const { driver, calls } = await withAxe(t, []);
  await driver.longPress(5, 6);
  assert.deepEqual(await calls(), ['tap -x 5 -y 6 --hold 1']);
});

test('typing that axe cut short goes on where it stopped', async (t) => {
  const { driver, field } = await withAxe(t, [{ error: stopped, keeps: 3 }, { error: stopped, keeps: 0 }, { error: stopped, keeps: 99 }]);
  await driver.type('synthetic');
  assert.equal(await field(), 'synthetic');
});

test('typing goes on when a part got lost although axe reports success', async (t) => {
  const { driver, field } = await withAxe(t, [{ keeps: 1 }, { keeps: 99 }]);
  await driver.type('Battery');
  assert.equal(await field(), 'Battery');
  const lossy = await withAxe(t, Array(5).fill({ keeps: 1 }));
  await assert.rejects(lossy.driver.type('synthetic'), /^Error: only 5 of 9 characters arrived/);
  const elsewhere = await withAxe(t, [{ keeps: 0 }]);
  await elsewhere.driver.type('synthetic');
  assert.equal((await elsewhere.calls()).length, 1, 'something else than a field can take the text');
});

test('typing that axe cut short counts when the page was still opening', async (t) => {
  const { driver, field, calls } = await withAxe(t, [{ error: stopped, keeps: 99 }], { opening: 1 });
  await driver.type('Wrong');
  assert.equal(await field(), 'Wrong');
  assert.equal((await calls()).length, 1);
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
