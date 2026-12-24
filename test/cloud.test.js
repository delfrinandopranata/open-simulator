import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { strToU8 } from 'fflate';
import { runInCloud } from '../src/cloud.js';
import { exec } from '../src/exec.js';
import { timeSpent } from '../src/report.js';
import { fakeGitHub, goodReport, PNG, zipOf } from './helpers/fake-github.js';

const newDir = () => mkdtemp(join(tmpdir(), 'os-out-'));
const callsOf = async (dir) => (await readFile(join(dir, 'calls'), 'utf8')).trim().split('\n');
const home = { target: 'ios', flow: '- home', repo: 'me/app' };

test('a cloud run finds its own run among others and saves the report inside the folder', async (t) => {
  await fakeGitHub(t, { decoys: 150 });
  const outDir = await newDir();
  const report = await runInCloud({ ...home, outDir });
  assert.equal(report.device, 'iPhone 17, iOS 26.5');
  assert.equal(report.url, 'u');
  assert.deepEqual(report.run, { id: 2, attempt: 1, sha: undefined });
  assert.deepEqual((await readdir(outDir)).sort(), ['final.png', 'report.json']);
});

test('a delivered report is read without downloading the artifact', async (t) => {
  const dir = await fakeGitHub(t, { blob: zipOf(goodReport()), artifact: null });
  const report = await runInCloud({ ...home, outDir: await newDir() });
  assert.equal(report.device, 'iPhone 17, iOS 26.5');
  assert.ok((await callsOf(dir)).every((c) => !c.includes('artifacts')));
});

test('a damaged delivery falls back to the artifact', async (t) => {
  await fakeGitHub(t, { blob: Buffer.from('not a zip') });
  assert.equal((await runInCloud({ ...home, outDir: await newDir() })).ok, true);
});

test('missing or inconsistent evidence is never a pass, and leaves the folder alone', async (t) => {
  const failed = { action: 'home', ok: false, error: 'x', ms: 1 };
  const cases = [
    [{ artifact: null }, /flow never ran/],
    [{ artifact: null, run: { conclusion: 'cancelled' } }, /was cancelled/],
    [{ artifact: zipOf('{') }, /not valid JSON/],
    [{ artifact: zipOf(goodReport(), { '../final.png': PNG }) }, /file path/],
    [{ artifact: zipOf(goodReport(), {}) }, /final.png" is missing/],
    [{ artifact: zipOf(goodReport(), { 'final.png': strToU8('<svg>') }) }, /not a PNG/],
    [{ artifact: zipOf(goodReport({ target: 'browser' })) }, /for "browser", not ios/],
    [{ artifact: zipOf(goodReport({ steps: [] })) }, /only 0 of 1 steps/],
    [{ artifact: zipOf(goodReport({ steps: [failed] })) }, /a step failed/],
    [{ artifact: zipOf(goodReport({ request: { id: 'other' } })) }, /another request/],
    [{ run: { conclusion: 'failure' } }, /ended with failure/],
    [{ jobs: [{ name: 'run', conclusion: 'cancelled' }] }, /ended with cancelled/],
  ];
  for (const [options, message] of cases) {
    const outDir = await newDir();
    await fakeGitHub(t, options);
    await assert.rejects(runInCloud({ ...home, outDir }), (e) => message.test(e.message) && e.exitCode === 4, String(message));
    assert.deepEqual(await readdir(outDir), []);
  }
});

test('a report of a failed flow is kept', async (t) => {
  const report = goodReport({ ok: false, steps: [{ action: 'home', ok: false, error: 'x', ms: 1 }] });
  await fakeGitHub(t, { artifact: zipOf(report), run: { conclusion: 'failure' } });
  const result = await runInCloud({ ...home, outDir: await newDir() });
  assert.equal(result.ok, false);
  assert.equal(result.steps[0].error, 'x');
});

test('a simulator that did not start says why and after how long, and never counts as a pass', async (t) => {
  const report = goodReport({ ok: false, steps: [], finalScreenshot: undefined, startError: 'the iOS home screen did not open in time', timings: { bootMs: 215_000 } });
  const dir = await fakeGitHub(t, { artifact: zipOf(report, {}) });
  const got = await runInCloud({ ...home, outDir: join(dir, 'out') });
  assert.match(got.startError, /did not open in time/);
  assert.match(timeSpent(got), /starting the phone 215\.0s/);
  await fakeGitHub(t, { artifact: zipOf({ ...report, ok: true }, {}) });
  await assert.rejects(runInCloud({ ...home, outDir: join(dir, 'other') }), /did not start, and also that it ran/);
});

test('a brief GitHub outage is waited out for reads', async (t) => {
  const dir = await fakeGitHub(t, { failFirst: 2 });
  assert.equal((await runInCloud({ ...home, outDir: await newDir() })).ok, true);
  assert.deepEqual((await callsOf(dir)).slice(0, 3), Array(3).fill('GET repos/me/app'));
});

test('cancelling stops the machine too', async (t) => {
  const dir = await fakeGitHub(t, { neverDone: true });
  const controller = new AbortController();
  const onStatus = (s) => s.startsWith('in progress') && controller.abort();
  await assert.rejects(runInCloud({ ...home, outDir: await newDir(), signal: controller.signal, onStatus }), /cancelled/);
  assert.equal((await callsOf(dir)).at(-1), 'POST repos/me/app/actions/runs/2/cancel');
});

test('a wrong request is refused before GitHub is asked anything', async (t) => {
  const dir = await fakeGitHub(t);
  process.env.OPEN_SIMULATOR_SECRET_PIN = 'synthetic-pin';
  t.after(() => delete process.env.OPEN_SIMULATOR_SECRET_PIN);
  const bad = { runner: 'self-hosted', app: '../x.app', repo: 'me', ref: 'a b', engine: 'webkit', flow: '- type: synthetic-pin' };
  for (const [name, value] of Object.entries(bad)) {
    await assert.rejects(runInCloud({ ...home, [name]: value, outDir: dir }), (e) => e.exitCode === 2 && !e.message.includes('synthetic'), name);
  }
  assert.ok(!(await readdir(dir)).includes('calls'));
});

test('push starts a run from a commit that holds only the request', async (t) => {
  const dir = await fakeGitHub(t);
  const origin = await mkdtemp(join(tmpdir(), 'os-origin-'));
  const work = await mkdtemp(join(tmpdir(), 'os-work-'));
  const git = async (...args) => (await exec('git', ['-C', work, ...args])).stdout.trim();
  await exec('git', ['init', '-q', '--bare', origin]);
  await git('init', '-q', '-b', 'main');
  await git('config', 'user.email', 'a@example.com');
  await git('config', 'user.name', 'a');
  await git('config', 'commit.gpgsign', 'false');
  // The repository name is read from the address, and the push goes to the local folder.
  await git('remote', 'add', 'origin', 'https://github.com/me/app.git');
  await git('config', 'remote.origin.pushurl', origin);
  await git('commit', '-q', '--allow-empty', '-m', 'first');
  await writeFile(join(work, 'other.txt'), 'staged');
  await git('add', 'other.txt');
  const before = process.cwd();
  process.chdir(work);
  try {
    const options = { target: 'ios', flow: '- home', push: true, outDir: join(dir, 'out') };
    await assert.rejects(runInCloud(options), /branch of your own/);
    await git('switch', '-q', '-c', 'feature');
    await runInCloud(options);
  } finally {
    process.chdir(before);
  }
  const { stdout } = await exec('git', ['-C', origin, 'show', '--name-only', '--format=%s', 'feature']);
  const [title, ...files] = stdout.trim().split('\n').filter(Boolean);
  assert.match(title, /^open-simulator ios [\da-f]{12}$/);
  assert.deepEqual(files, ['.open-simulator/run.json']);
  assert.equal(await git('diff', '--cached', '--name-only'), 'other.txt');
});

test('a private repository is refused before anything starts', async (t) => {
  const dir = await fakeGitHub(t, { isPrivate: true });
  await assert.rejects(runInCloud({ ...home, outDir: dir }), /private.*charge/);
  assert.ok(!(await readdir(dir)).includes('body'));
});
