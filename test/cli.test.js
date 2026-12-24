import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { FREE_RUNNERS } from '../src/targets.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const bin = join(root, 'bin/open-simulator.js');
const cli = (args, options = {}) => spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', cwd: root, ...options });
const newDir = () => mkdtempSync(join(tmpdir(), 'os-cli-'));

test('version, validate and errors have stable exit codes and one JSON answer', () => {
  const { version } = JSON.parse(readFileSync(join(root, 'package.json')));
  assert.equal(cli(['--version']).stdout.trim(), version);
  const good = cli(['validate', 'examples/browser.yaml', '--json']);
  assert.equal(good.status, 0);
  assert.deepEqual(JSON.parse(good.stdout), { ok: true, version, target: 'browser', steps: 12 });
  const bad = cli(['validate', '- fly: up', '--json']);
  assert.equal(bad.status, 2);
  assert.equal(JSON.parse(bad.stdout).error.code, 'usage');
  assert.equal(cli(['validate', 'examples/browser.yaml', '--device', 'Toaster']).status, 2);
  assert.equal(cli(['run', '- home', '--target', 'ios']).status, process.platform === 'darwin' ? 0 : 3);
  assert.equal(cli(['nonsense']).status, 2);
  assert.equal(cli(['run', '- type: {secret: absent}']).status, 2);
});

test('run --json prints only the report, and a failed flow exits with 1', () => {
  const result = cli(['run', '- assertVisible: {text: Nothing, timeout: 0}', '--json', '--out', newDir()]);
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).failedStep, 1);
});

test('a simulator that cannot start leaves a report that says so', { skip: process.platform === 'darwin' }, () => {
  const out = newDir();
  const summary = join(out, 'summary.md');
  const result = cli(['run', '- home', '--target', 'ios', '--out', out], { env: { ...process.env, GITHUB_STEP_SUMMARY: summary } });
  assert.equal(result.status, 3);
  const report = JSON.parse(readFileSync(join(out, 'report.json')));
  assert.equal(report.ok, false);
  assert.match(report.startError, /macOS only/);
  assert.match(readFileSync(summary, 'utf8'), /did not start: Apple ships/);
  assert.match(readFileSync(join(out, 'index.html'), 'utf8'), /The simulator did not start/);
});

test('init keeps edits, and upgrades only an untouched older workflow', (t) => {
  const cwd = newDir();
  const file = join(cwd, '.github/workflows/open-simulator.yml');
  const template = readFileSync(join(root, 'templates/open-simulator.yml'), 'utf8');
  assert.match(cli(['init'], { cwd }).stdout, /Created/);
  assert.equal(readFileSync(file, 'utf8'), template);
  assert.match(cli(['init'], { cwd }).stdout, /up to date/);
  writeFileSync(file, `${template}# mine\n`);
  assert.match(cli(['init', '--upgrade'], { cwd }).stdout, /your own changes/);
  assert.match(readFileSync(file, 'utf8'), /# mine/);
  let old;
  try {
    old = execFileSync('git', ['show', 'v1.0.0:templates/open-simulator.yml'], { cwd: root, encoding: 'utf8', stdio: 'pipe' });
  } catch {
    return t.diagnostic('no v1.0.0 tag in this checkout, so the upgrade was not tried');
  }
  writeFileSync(file, old);
  assert.match(cli(['init'], { cwd }).stdout, /earlier version/);
  assert.equal(readFileSync(file, 'utf8'), old);
  assert.match(cli(['init', '--upgrade'], { cwd }).stdout, /Upgraded/);
  assert.equal(readFileSync(file, 'utf8'), template);
});

/** Run the check from the workflow's plan job on one request. */
function plan(request) {
  const workflow = parse(readFileSync(join(root, '.github/workflows/open-simulator.yml'), 'utf8'));
  const cwd = newDir();
  const output = join(cwd, 'output');
  writeFileSync(output, '');
  const { run } = workflow.jobs.plan.steps.find((s) => s.id === 'read');
  const { status } = spawnSync('bash', ['-eo', 'pipefail', '-c', run], { cwd, env: { ...process.env, GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_OUTPUT: output, INPUTS: JSON.stringify(request) } });
  return status === 0 ? JSON.parse(readFileSync(output, 'utf8').replace(/^request=/, '')) : null;
}

test('the workflow picks a machine only after the same check as the command line', () => {
  for (const [target, runners] of Object.entries(FREE_RUNNERS)) {
    for (const runner of ['', ...runners]) assert.equal(plan({ target, flow: '- home', runner })?.runner, runner, `${target} ${runner}`);
  }
  assert.equal(plan({ target: 'android', flow: '- home', runner: 'macos-latest' }), null);
  assert.equal(plan({ target: 'browser', flow: '- home', runner: 'self-hosted' }), null);
  assert.equal(plan({ target: 'browser', flow: '- home', runner: ['self-hosted'], allow_paid: true }), null);
  assert.equal(plan({ target: 'browser', flow: '- home', runner: 'my-big-one', allow_paid: true }).allow_paid, true);
  assert.equal(plan({ target: 'toaster', flow: '- home' }), null);
  assert.equal(plan({ target: 'browser', flow: '- home', request_id: 'a\nb=c' }), null);
  assert.equal(plan({ target: 'browser', flow: '- home', extra: 'x' }).extra, undefined);
});
