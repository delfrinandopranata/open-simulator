import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startCloudRun } from '../src/cloud.js';
import { blank, pngOf } from '../src/film.js';
import { parseFlow } from '../src/flow.js';
import { takePictures } from '../src/saved-pictures.js';
import { fakeGitHub, goodReport, zipOf } from './helpers/fake-github.js';

const bin = fileURLToPath(new URL('../bin/open-simulator.js', import.meta.url));
const [red, blue] = [pngOf(blank(4, 4, [255, 0, 0])), pngOf(blank(4, 4, [0, 0, 255]))];
const newDir = () => mkdtemp(join(tmpdir(), 'os-pictures-'));
const compared = (file, more) => ({ action: 'compare', file, ok: true, ms: 1, screenshot: '01-compare.png', ...more });

test('cloud --update-pictures asks the machine for pictures and saves them here', async (t) => {
  const steps = [
    compared('shots/home.png', { output: 'saved shots/home.png' }),
    compared('shots/cart.png', { screenshot: '02-compare.png', output: 'replaced shots/cart.png: 2.00% of it was different' }),
    compared('shots/same.png', { screenshot: '03-compare.png' }),
  ];
  const github = await fakeGitHub(t, { artifact: zipOf(goodReport({ steps, finalScreenshot: 'final.png' }), { 'final.png': red, '01-compare.png': red, '02-compare.png': blue, '03-compare.png': blue }) });
  const dir = await newDir();
  await mkdir(join(dir, 'shots'));
  await writeFile(join(dir, 'shots/cart.png'), red);
  await writeFile(join(dir, 'flow.yaml'), 'target: ios\nsteps:\n  - compare: shots/home.png\n  - compare: shots/cart.png\n  - compare: shots/same.png\n');
  const child = spawn(process.execPath, [bin, 'cloud', 'flow.yaml', '--repo', 'me/app', '--update-pictures'], { cwd: dir });
  let said = '';
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text) => (said += text));
  const [status] = await once(child, 'close');
  assert.equal(status, 0, said);
  assert.match(said, /📷 Saved 2 pictures: shots\/home\.png, shots\/cart\.png\. Look at them before you commit them/);
  assert.deepEqual(await readFile(join(dir, 'shots/home.png')), red);
  assert.deepEqual(await readFile(join(dir, 'shots/cart.png')), blue);
  assert.equal(existsSync(join(dir, 'shots/same.png')), false, 'one that fits stays as it is');
  const { flow } = JSON.parse(await readFile(join(github, 'body'), 'utf8')).inputs;
  // Only the machine of a request takes this wish. A file that has it would never fail.
  assert.throws(() => parseFlow(flow), /updatePictures does not belong into a flow/);
  process.env.OPEN_SIMULATOR_REQUEST_ID = 'x';
  t.after(() => delete process.env.OPEN_SIMULATOR_REQUEST_ID);
  assert.equal(parseFlow(flow).updatePictures, true);
});

test('a report from elsewhere writes nothing but pictures, and nothing outside this folder', async (t) => {
  const here = process.cwd();
  const root = await newDir();
  await mkdir(join(root, 'project/report'), { recursive: true });
  process.chdir(join(root, 'project'));
  t.after(() => process.chdir(here));
  await writeFile('report/01-compare.png', red);
  await writeFile('report/02-compare.png', 'no picture');
  const take = (step) => takePictures({ steps: [step] }, 'report');
  for (const file of ['../evil.png', 'a/../../evil.png', join(root, 'evil.png'), 'package.json']) await assert.rejects(take(compared(file, { output: `saved ${file}` })), /no picture or outside this folder/, file);
  assert.equal(existsSync(join(root, 'evil.png')), false);
  await assert.rejects(take(compared('a.png', { screenshot: '02-compare.png', output: 'saved a.png' })), /not a PNG/);
  // The picture that a step failed with is the one to take, unless it failed for another reason.
  const differs = compared('a.png', { ok: false, error: '3.10% of the screen differs from a.png, all of it between' });
  assert.deepEqual(await take(differs), ['a.png']);
  assert.deepEqual(await take(differs), [], 'it is there already');
  assert.deepEqual(await take(compared('b.png', { ok: false, error: 'the app crashed' })), []);
});

test('--update-pictures for a flow without compare is refused before GitHub is asked', async (t) => {
  const dir = await fakeGitHub(t);
  await assert.rejects(startCloudRun({ target: 'ios', flow: '- home', repo: 'me/app', updatePictures: true }), /this flow has none/);
  assert.equal(existsSync(join(dir, 'calls')), false);
});
