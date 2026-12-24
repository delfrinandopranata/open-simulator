import assert from 'node:assert/strict';
import { chmod, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { runInCloud } from '../src/cloud.js';

/** Put a stand-in `gh` on PATH that answers like GitHub and logs each call. */
async function fakeGitHub({ isPrivate, delivered = false }) {
  const dir = await mkdtemp(join(tmpdir(), 'os-gh-'));
  const report = { ok: true, device: 'iPhone 17, iOS 26.5', steps: [] };
  await writeFile(join(dir, 'a.zip'), zipSync({ 'report.json': strToU8(JSON.stringify(report)), '../final.png': strToU8('x') }));
  await writeFile(
    join(dir, 'gh'),
    `#!${process.execPath}
const fs = require('node:fs');
const [, , , , method, path] = process.argv;
const dir = ${JSON.stringify(dir)};
fs.appendFileSync(dir + '/calls', method + ' ' + path + '\\n');
const out = (v) => process.stdout.write(JSON.stringify(v));
if (path.endsWith('/dispatches')) fs.writeFileSync(dir + '/body', fs.readFileSync(0));
else if (path.endsWith('/zip')) process.stdout.write(fs.readFileSync(dir + '/a.zip'));
else if (path.endsWith('/jobs')) out({ jobs: ${delivered} ? [{ id: 7, name: 'deliver', conclusion: 'success' }] : [] });
else if (path.endsWith('/check-runs/7/annotations')) out([{ title: 'open-simulator-report', message: 'a'.repeat(40) }]);
else if (path.includes('/git/blobs/')) out({ content: fs.readFileSync(dir + '/a.zip').toString('base64') });
else if (path.endsWith('/artifacts')) out({ artifacts: [{ id: 9, name: 'open-simulator' }] });
else if (path.includes('/runs?')) {
  const id = JSON.parse(fs.readFileSync(dir + '/body')).inputs.request_id;
  out({ workflow_runs: [{ id: 1, display_title: 'other' }, { id: 2, display_title: 'x ' + id, status: 'completed', html_url: 'u' }] });
} else out({ private: ${isPrivate}, default_branch: 'main' });
`,
  );
  await chmod(join(dir, 'gh'), 0o755);
  process.env.PATH = dir + delimiter + process.env.PATH;
  return dir;
}

test('a cloud run finds its own run and saves the report inside the folder', async () => {
  await fakeGitHub({ isPrivate: false });
  const outDir = await mkdtemp(join(tmpdir(), 'os-out-'));
  const report = await runInCloud({ target: 'ios', flow: '- home', repo: 'me/app', outDir });
  assert.equal(report.device, 'iPhone 17, iOS 26.5');
  assert.equal(report.url, 'u');
  assert.deepEqual((await readdir(outDir)).sort(), ['final.png', 'report.json']);
});

test('a delivered report is read without downloading the artifact', async () => {
  const dir = await fakeGitHub({ isPrivate: false, delivered: true });
  const outDir = await mkdtemp(join(tmpdir(), 'os-out-'));
  const report = await runInCloud({ target: 'ios', flow: '- home', repo: 'me/app', outDir });
  assert.equal(report.device, 'iPhone 17, iOS 26.5');
  assert.doesNotMatch(await readFile(join(dir, 'calls'), 'utf8'), /artifacts/);
});

test('a private repository is refused before anything starts', async () => {
  const dir = await fakeGitHub({ isPrivate: true });
  await assert.rejects(runInCloud({ target: 'ios', flow: '- home', repo: 'me/app', outDir: dir }), /private.*charge/);
  assert.ok(!(await readdir(dir)).includes('body'));
});
