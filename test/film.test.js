import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { crc32 } from 'node:zlib';
import { readNodes } from '../src/drivers/android.js';
import { blank, filmOf, framesOf, paste } from '../src/film.js';
import { parseFlow } from '../src/flow.js';
import { prove } from '../src/proof.js';
import { folderName, runFlow } from '../src/runner.js';
import { box, fakeDriver } from './helpers/fake-driver.js';

const newDir = () => mkdtemp(join(tmpdir(), 'os-film-'));
const one = (picture) => {
  const film = filmOf();
  film.add(picture);
  return film.png();
};
const colorAt = ({ width, pixels }, x, y) => [...pixels.subarray((y * width + x) * 3, (y * width + x) * 3 + 3)];
const RED = [200, 0, 0];
const BLUE = [0, 0, 200];

test('a film holds each picture, in the size of the first', () => {
  const film = filmOf();
  film.add(blank(40, 80, RED));
  film.add(blank(40, 80, RED));
  film.add(blank(80, 40, BLUE));
  const png = film.png();
  const frames = framesOf(png, 'film.png');
  assert.deepEqual(frames.map((f) => [f.width, f.height]), [[40, 80], [40, 80], [40, 80]]);
  assert.deepEqual(frames.map((f) => colorAt(f, 20, 40)), [RED, RED, BLUE]);
  assert.deepEqual(colorAt(frames[2], 20, 2), [128, 128, 128]);
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    if (crc32) assert.equal(png.readUInt32BE(at + 8 + length), crc32(png.subarray(at + 4, at + 8 + length)));
    at += 12 + length;
  }
});

test('a large screen gets smaller, and keeps the average of its colors', () => {
  const large = blank(1000, 2000, [0, 0, 0]);
  paste(large, blank(1000, 1000, [100, 100, 100]), 0, 1000);
  const [small] = framesOf(one(large), 'film.png');
  assert.deepEqual([small.width, small.height], [400, 800]);
  assert.deepEqual([colorAt(small, 200, 100), colorAt(small, 200, 700)], [[0, 0, 0], [100, 100, 100]]);
});

/** A phone whose button works only after the repair. */
const app = (repaired) => {
  const driver = fakeDriver({ elements: [box('Pay')] });
  let color = RED;
  driver.screenshot = async () => one(blank(40, 80, color));
  driver.tap = async () => {
    if (!repaired) return;
    color = BLUE;
    driver.screen = [box('Thank you')];
  };
  return driver;
};
const steps = [{ screenshot: 'start' }, { tap: 'Pay' }, { assertVisible: { text: 'Thank you', timeout: 0 } }, 'back'];
const run = async (repaired, flow = { film: true, steps }) => {
  const outDir = await newDir();
  await runFlow(app(repaired), parseFlow(flow), { outDir });
  return outDir;
};

test('a run with film saves one picture for each step', async () => {
  const dir = await run(true);
  const report = JSON.parse(await readFile(join(dir, 'report.json')));
  assert.equal(report.film, 'film.png');
  assert.deepEqual(framesOf(await readFile(join(dir, 'film.png')), 'film.png').map((f) => colorAt(f, 20, 40)), [RED, BLUE, BLUE, BLUE]);
  assert.match(await readFile(join(dir, 'index.html'), 'utf8'), /film\.png/);
  await runFlow(app(true), parseFlow(steps), { outDir: dir });
  assert.ok(!(await readdir(dir)).includes('film.png'), 'the next run removes it');
});

test('a step that is tried again has one picture, and no secret is filmed', async (t) => {
  const dir = await run(false, { film: true, steps: ['back', { run: { retry: 2, steps } }] });
  assert.equal(framesOf(await readFile(join(dir, 'film.png')), 'film.png').length, 4);
  assert.equal(JSON.parse(await readFile(join(dir, 'report.json'))).failedFlowStep, 4);

  process.env.OPEN_SIMULATOR_SECRET_LOGIN = 'synthetic-secret';
  t.after(() => delete process.env.OPEN_SIMULATOR_SECRET_LOGIN);
  const secret = await run(true, { film: true, steps: ['back', { type: { secret: 'login' } }, 'back'] });
  assert.equal(framesOf(await readFile(join(secret, 'film.png')), 'film.png').length, 1);
  assert.match(JSON.parse(await readFile(join(secret, 'report.json'))).filmError, /secret/);
  // A step can spell the secret out, also one that is never reached.
  const named = await run(true, [{ tap: { text: 'Nothing', timeout: 0 } }, { type: { secret: 'login' } }, { assertVisible: 'synthetic-secret' }]);
  for (const file of ['report.json', 'report.md', 'index.html']) assert.doesNotMatch(await readFile(join(named, file), 'utf8'), /synthetic-secret/);
});

test('a repair is proven by the same flow that failed before and passes now', async () => {
  const [before, after, out] = [await run(false), await run(true), await newDir()];
  const proof = await prove(before, after, out);
  assert.deepEqual([proof.ok, proof.failedStep, proof.passedSteps, proof.film], [true, 3, 4, true]);
  const frames = framesOf(await readFile(join(out, 'proof.png')), 'proof.png');
  assert.equal(frames.length, 4);
  assert.deepEqual(frames.map((f) => [colorAt(f, 20, 40), colorAt(f, 88, 40)]), [[RED, RED], [RED, BLUE], [RED, BLUE], [RED, BLUE]]);
  const text = await readFile(join(out, 'proof.md'), 'utf8');
  assert.match(text, /✅ Repaired/);
  assert.match(text, /step 3 failed \| 4 of 4 steps passed/);
  assert.match(await readFile(join(out, 'index.html'), 'utf8'), /proof\.png/);
});

test('runs that prove nothing say why', async () => {
  const [bad, good, out] = [await run(false), await run(true), await newDir()];
  const why = async (before, after) => {
    const proof = await prove(before, after, out);
    assert.equal(proof.ok, false);
    assert.match(await readFile(join(out, 'proof.md'), 'utf8'), /❌ Not proven/);
    return proof.reason;
  };
  assert.match(await why(good, good), /before the repair passed/);
  assert.match(await why(bad, bad), /failed as well/);
  assert.match(await why(bad, await run(true, { steps: steps.slice(0, 2) })), /flow was changed.*Step 3/);
  const elsewhere = await run(true);
  const report = JSON.parse(await readFile(join(elsewhere, 'report.json')));
  await writeFile(join(elsewhere, 'report.json'), JSON.stringify({ ...report, device: 'Other' }));
  assert.match(await why(bad, elsewhere), /different devices/);
  await assert.rejects(prove(out, good, out), /holds no report/);
});

test('names with very many dashes are read at once', () => {
  const dashes = '-'.repeat(100_000);
  const started = Date.now();
  assert.equal(folderName(`Pixel${dashes}7`), 'Pixel-7');
  assert.equal(readNodes(`<hierarchy><node ${dashes} text="Pay"/></hierarchy>`)[0].attr('text'), 'Pay');
  assert.ok(Date.now() - started < 1_000);
});
