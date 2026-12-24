import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { IosDriver } from '../src/drivers/ios.js';

/** A driver with a stand-in `axe`. `outcomes` says what each swipe does: whether it reports a stop, and whether the screen moves. */
async function withAxe(t, outcomes) {
  const dir = await mkdtemp(join(tmpdir(), 'os-axe-'));
  const state = join(dir, 'state.json');
  await writeFile(state, JSON.stringify({ page: 'About', outcomes, calls: [] }));
  await writeFile(
    join(dir, 'axe'),
    `#!${process.execPath}
const fs = require('node:fs');
const state = JSON.parse(fs.readFileSync(${JSON.stringify(state)}));
const args = process.argv.slice(2);
let failure;
if (args[0] === 'describe-ui') console.log(JSON.stringify([{ type: 'Application', AXLabel: state.page, frame: { x: 0, y: 0, width: 402, height: 874 } }]));
else {
  state.calls.push(args.slice(0, args.indexOf('--udid')).join(' '));
  if (args[0] === 'swipe') {
    const { error, moves } = state.outcomes.shift();
    if (moves) state.page = 'General';
    failure = error;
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
  return { driver, calls: async () => JSON.parse(await readFile(state, 'utf8')).calls };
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
