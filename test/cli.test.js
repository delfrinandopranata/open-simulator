import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer as createPages } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { sleep } from '../src/exec.js';
import { findBrowser } from '../src/drivers/installed.js';
import { help, optionNames } from '../src/help.js';
import { toMarkdown } from '../src/report.js';
import { setupBrowser } from '../src/setup.js';
import { FREE_RUNNERS } from '../src/targets.js';
import { groups } from '../site/worker.js';
import { fakeGitHub, goodReport, zipOf } from './helpers/fake-github.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const bin = join(root, 'bin/open-simulator.js');
const cli = (args, options = {}) => spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', cwd: root, ...options });
const newDir = () => mkdtempSync(join(tmpdir(), 'os-cli-'));
// The device that somebody saved on this computer must not change the tests.
process.env.XDG_CONFIG_HOME = newDir();

test('version, validate and errors have stable exit codes and one JSON answer', () => {
  const { version } = JSON.parse(readFileSync(join(root, 'package.json')));
  assert.equal(cli(['--version']).stdout.trim(), version);
  const good = cli(['validate', 'examples/browser.yaml', '--json']);
  assert.equal(good.status, 0);
  assert.deepEqual(JSON.parse(good.stdout), { ok: true, version, target: 'browser', steps: 21 });
  const bad = cli(['validate', '- fly: up', '--json']);
  assert.equal(bad.status, 2);
  assert.equal(JSON.parse(bad.stdout).error.code, 'usage');
  assert.equal(cli(['validate', 'examples/browser.yaml', '--device', 'Toaster']).status, 2);
  assert.equal(cli(['run', '- home', '--target', 'ios']).status, process.platform === 'darwin' ? 0 : 3);
  assert.equal(cli(['nonsense']).status, 2);
  assert.equal(cli(['run', '- type: {secret: absent}']).status, 2);
});

test('proof compares two report folders, and says how it ended with its exit code', () => {
  const report = (ok) => {
    const dir = newDir();
    const flowSteps = ['open {"url":"localhost:3000"}', 'tap {"text":"Pay"}'];
    const steps = [{ action: 'open', url: 'localhost:3000', ok: true }, { action: 'tap', text: 'Pay', ok, ...(!ok && { error: '"Pay" not on screen' }) }];
    writeFileSync(join(dir, 'report.json'), JSON.stringify({ ok, state: ok ? 'passed' : 'failed', target: 'browser', device: 'Pixel 7', planned: 2, flowSteps, steps, ...(!ok && { failedStep: 2, failedFlowStep: 2 }) }));
    return dir;
  };
  const [before, after, out] = [report(false), report(true), newDir()];
  const good = cli(['proof', before, after, '--out', out, '--json']);
  assert.equal(good.status, 0, good.stderr);
  assert.deepEqual([JSON.parse(good.stdout).ok, JSON.parse(good.stdout).failedStep], [true, 2]);
  assert.ok(existsSync(join(out, 'proof.md')) && !existsSync(join(out, 'proof.png')));
  assert.equal(cli(['proof', after, before, '--out', out]).status, 1);
  assert.equal(cli(['proof', before, '--out', out]).status, 2);
  assert.equal(cli(['proof', before, out, '--out', out]).status, 2);
});

test('help shows examples, and every command has a page of its own', () => {
  const short = cli([]);
  const full = cli(['--help']);
  assert.deepEqual([short.status, full.status], [0, 0]);
  assert.ok(short.stdout.length < full.stdout.length / 2);
  for (const text of ['Examples:', 'Exit codes:', '/issues', ...optionNames.map((name) => `--${name}`)]) assert.ok(full.stdout.includes(text), text);
  const names = [...full.stdout.matchAll(/^ {2}open-simulator ([\w-]+).* {2,}[A-Z]/gm)].map(([, name]) => name);
  assert.equal(names.length, 19);
  for (const name of names) {
    const page = cli([name, '--help']);
    assert.match(page.stdout, new RegExp(`Usage: open-simulator ${name}\\b[^]*Examples:[^]*More: https://`), name);
    assert.equal(cli(['help', name]).stdout, page.stdout);
    assert.equal(cli([name, '-h']).stdout, page.stdout);
  }
  assert.doesNotMatch(cli(['init', '--help']).stdout, /--serial/);
});

test('the addresses in the help lead to pages of the website', () => {
  const pages = groups(readFileSync(join(root, 'docs/README.md'), 'utf8')).flatMap((g) => g.pages.map((p) => p.slug));
  for (const name of ['demo', 'run', 'cloud', 'result', 'validate', 'convert', 'init', 'mcp', 'setup', 'doctor', 'list-devices', 'use', 'steps']) assert.ok(pages.includes(/More: \S+\/docs\/(\S+)/.exec(help(name))[1]), name);
});

test('the quick start of the README works from any folder, without the internet and the same each time', () => {
  const commands = /```bash\n([^]*?)```/.exec(readFileSync(join(root, 'README.md'), 'utf8').split('## Try it')[1])[1].trim().split('\n');
  const [setup, demo] = commands.map((line) => /^npx -y github:\S+#v1 (.+)$/.exec(line)[1].split(' '));
  assert.deepEqual([setup, demo], [['setup', 'chromium'], ['demo']]);
  assert.doesNotMatch(readFileSync(join(root, 'examples/demo.html'), 'utf8'), /https?:|src="|<link/);
  const cwd = join(newDir(), 'my app #1');
  mkdirSync(cwd);
  // Whatever would go to the internet ends at a closed port.
  const env = { ...process.env, HTTP_PROXY: 'http://127.0.0.1:9', HTTPS_PROXY: 'http://127.0.0.1:9' };
  const once = () => {
    const done = cli([...demo, '--json'], { cwd, env });
    assert.equal(done.status, 0, done.stderr);
    const { ok, device, steps } = JSON.parse(done.stdout);
    assert.deepEqual([ok, steps.map((s) => s.action)], [true, ['open', 'type', 'tap', 'assertVisible', 'screenshot']]);
    assert.match(device, /Pixel 7/);
    return readFileSync(join(cwd, 'open-simulator-out', steps.at(-1).screenshot));
  };
  const picture = once();
  // As wide as the screen of a Pixel 7: 412 points of 2.625 pixels.
  assert.ok(Math.abs(picture.readUInt32BE(16) - 1081) <= 1, `${picture.readUInt32BE(16)} pixels wide`);
  assert.deepEqual(once(), picture);
  assert.match(cli(['demo'], { cwd, env }).stdout, /Passed[^]*Now your own page: open-simulator run /);
  assert.match(cli(['demo', 'flow.yaml'], { cwd }).stderr, /open-simulator run flow\.yaml/);
  assert.equal(cli(['demo', '--target', 'android'], { cwd }).status, 2);
});

test('the lesson for beginners works as it is written: the test fails, and passes after the repair', () => {
  const lesson = readFileSync(join(root, 'docs/tutorials/first-flow.md'), 'utf8');
  const [page, repaired] = [...lesson.matchAll(/```html\n([^]*?)```/g)].map(([, text]) => text);
  const flow = /```yaml\n([^]*?)```/.exec(lesson)[1];
  const cwd = newDir();
  writeFileSync(join(cwd, 'shop.html'), page);
  writeFileSync(join(cwd, 'order.yaml'), flow.replace('assertVisible: Thank you, Ada', 'assertVisible: { text: "Thank you, Ada", timeout: 1000 }'));
  const look = cli(['run', 'shop.html', '--device', 'Pixel 7'], { cwd });
  assert.match(look.stdout, /Your name[^]*button "Order tea"[^]*Passed/);
  const before = cli(['run', 'order.yaml', '--json'], { cwd });
  assert.equal(before.status, 1);
  assert.equal(JSON.parse(before.stdout).failedStep, 4);
  assert.match(before.stdout, /Thank you,/);
  writeFileSync(join(cwd, 'shop.html'), page.replace(/<button.*\n/, repaired));
  writeFileSync(join(cwd, 'order.yaml'), flow);
  const after = cli(['run', 'order.yaml'], { cwd });
  assert.equal(after.status, 0, after.stdout);
});

test('a mistyped command or option names the one that was probably meant, and runs nothing', () => {
  for (const [args, answer] of [
    [['rnu', 'x.yaml'], 'Did you mean "run"?'],
    [['help', 'claud'], 'Did you mean "cloud"?'],
    [['run', 'x.yaml', '--enginee', 'webkit'], 'Did you mean "--engine"?'],
    [['frobnicate'], 'Run open-simulator --help'],
    [['run', 'x.yaml', '--frobnicate'], 'Run open-simulator --help'],
  ]) {
    const { status, stdout, stderr } = cli(args);
    assert.deepEqual([status, stdout], [2, ''], args.join(' '));
    assert.ok(stderr.includes(answer), stderr);
  }
});

test('opensim is the same program under a short name, and calls itself so', { skip: process.platform === 'win32' }, () => {
  const { bin: commands } = JSON.parse(readFileSync(join(root, 'package.json')));
  assert.equal(commands.opensim, commands['open-simulator']);
  const short = join(newDir(), 'opensim');
  symlinkSync(bin, short);
  const run = (...args) => spawnSync(process.execPath, [short, ...args], { encoding: 'utf8' });
  assert.match(run('--help').stdout, /opensim run <flow>/);
  assert.match(run('rnu').stderr, /^opensim: unknown command/);
});

test('list-devices names every device by an id that needs no quotes', () => {
  const { stdout, status } = cli(['list-devices']);
  assert.equal(status, 0);
  assert.match(stdout, /^ {2}iphone-17-pro +iPhone 17 Pro$/m);
  const { targets, saved } = JSON.parse(cli(['list-devices', '--json']).stdout);
  assert.deepEqual([Object.keys(targets), saved], [['browser', 'ios', 'android'], null]);
  assert.ok(!targets.browser.devices.some((d) => d.id.endsWith('landscape')));
  for (const { devices } of Object.values(targets)) {
    assert.ok(devices.length);
    assert.equal(new Set(devices.map((d) => d.id)).size, devices.length);
    for (const { id } of devices) assert.match(id, /^[a-z0-9-]+$/);
  }
  assert.deepEqual(Object.keys(JSON.parse(cli(['list-devices', '--target', 'ios', '--json']).stdout).targets), ['ios']);
  assert.equal(cli(['list-devices', '--target', 'tv']).status, 2);
});

test('list-devices shows the Android phones that the tools here know', { skip: process.platform === 'win32' }, () => {
  const sdk = newDir();
  mkdirSync(join(sdk, 'cmdline-tools/latest/bin'), { recursive: true });
  writeFileSync(join(sdk, 'cmdline-tools/latest/bin/avdmanager'), '#!/bin/sh\necho "Loading local repository..."\necho "[=====] 100% Computing updates..."\necho pixel_8\necho "Nexus 5X"\n', { mode: 0o755 });
  const { android } = JSON.parse(cli(['list-devices', '--json'], { env: { ...process.env, ANDROID_HOME: sdk } }).stdout).targets;
  assert.deepEqual(android, { here: true, devices: [{ id: 'pixel-8', name: 'pixel_8' }, { id: 'nexus-5x', name: 'Nexus 5X' }] });
});

test('use saves a device for later runs, which --device and the flow come before', () => {
  const env = { ...process.env, XDG_CONFIG_HOME: newDir() };
  const json = (...args) => JSON.parse(cli([...args, '--json'], { env }).stdout);
  const deviceOf = (...args) => json('validate', ...args, 'examples/browser.yaml', 'examples/browser.yaml').flows[0].device;
  assert.equal(deviceOf(), undefined);
  const chosen = cli(['--use', 'iphone-17-pro'], { env });
  assert.equal(chosen.status, 0);
  assert.match(chosen.stdout, /iPhone 17 Pro is the device[^]*webkit/);
  assert.deepEqual(json('use').saved, { device: 'iPhone 17 Pro' });
  assert.match(cli(['list-devices'], { env }).stdout, /iphone-17-pro .*in use/);
  assert.equal(deviceOf(), 'iPhone 17 Pro');
  assert.equal(deviceOf('--device', 'pixel-9'), 'pixel-9');
  assert.equal(json('validate', '[home]', '[home]', '--target', 'ios').flows[0].device, 'iPhone 17 Pro');
  // Android has no iPhone, so it keeps its own default.
  assert.equal(json('validate', '[home]', '[home]', '--target', 'android').flows[0].device, undefined);
  assert.equal(json('validate', '{device: Pixel 7, steps: [{open: "https://example.com"}]}', '[home]').flows[0].device, 'Pixel 7');

  assert.equal(cli(['use', 'pixel-7', '--target', 'android'], { env }).status, 0);
  assert.deepEqual(json('use').saved, { device: 'pixel_7', target: 'android' });
  assert.equal(json('validate', '- home').target, 'android');
  assert.equal(json('validate', '- home', '--target', 'browser').target, 'browser');
  assert.equal(cli(['use', 'medium-phone', '--target', 'android'], { env }).status, 0);
  assert.equal(json('use').saved.device, 'medium_phone');
  assert.equal(cli(['use', 'none'], { env }).status, 0);
  assert.equal(json('validate', '- home').target, 'browser');
});

test('a device that does not exist is not saved, and --use does not mix with a run', () => {
  const env = { ...process.env, XDG_CONFIG_HOME: newDir() };
  const wrong = cli(['use', 'iphone-17-por'], { env });
  assert.equal(wrong.status, 2);
  assert.match(wrong.stderr, /Did you mean "iphone-17-pro"\?/);
  assert.equal(cli(['use', 'pixel-9', '--target', 'ios'], { env }).status, 2);
  assert.match(cli(['run', '- home', '--use', 'iphone-17-pro'], { env }).stderr, /--device iphone-17-pro/);
  assert.equal(JSON.parse(cli(['use', '--json'], { env }).stdout).saved, null);
  mkdirSync(join(env.XDG_CONFIG_HOME, 'open-simulator'));
  writeFileSync(join(env.XDG_CONFIG_HOME, 'open-simulator/device.json'), 'oops');
  assert.match(cli(['validate', '- home'], { env }).stderr, /device\.json cannot be read/);
  assert.equal(cli(['use', 'iphone-17'], { env }).status, 0);
});

test('a dash reads the flow from standard input', () => {
  const good = cli(['validate', '-', '--json'], { input: 'target: ios\nsteps:\n  - home\n' });
  assert.deepEqual([good.status, JSON.parse(good.stdout).target], [0, 'ios']);
  const empty = cli(['validate', '-'], { input: '' });
  assert.equal(empty.status, 2);
  assert.match(empty.stderr, /holds no steps/);
});

test('run --json prints only the report, and a failed flow exits with 1', () => {
  const result = cli(['run', '[{"open":"data:text/html,Hi"},{"assertVisible":{"text":"Nothing","timeout":0}}]', '--json', '--out', newDir()]);
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).failedStep, 2);
});

test('an address or a page takes the place of a flow', async () => {
  const cwd = newDir();
  writeFileSync(join(cwd, 'shop.html'), '<button>Buy</button>');
  const file = cli(['run', 'shop.html', '--json'], { cwd });
  assert.equal(file.status, 0);
  assert.match(JSON.parse(file.stdout).steps[1].output, /button "Buy"/);
  const missing = cli(['run', 'none.html'], { cwd });
  assert.deepEqual([missing.status, /no such flow file/.test(missing.stderr)], [2, true]);
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address(); // free again after this
  await new Promise((done) => server.close(done));
  const down = cli(['run', `localhost:${port}`, '--json'], { cwd });
  assert.equal(down.status, 1);
  assert.match(JSON.parse(down.stdout).steps[0].error, /^nothing answers at localhost:\d+\. Start your app first/);
});

test('explore takes an Android app in place of a flow', () => {
  const { status, stderr } = cli(['explore', 'not-built-yet.apk']);
  assert.equal(status, 2);
  assert.match(stderr, /install needs a file that is not there: not-built-yet\.apk/);
  assert.match(cli(['explore', 'not-built-yet.apk', '--target', 'browser']).stderr, /install works on ios and android only/);
});

test('doctor says where to run what this machine cannot', { skip: process.platform === 'darwin' }, () => {
  const env = { ...process.env };
  delete env.ANDROID_HOME;
  delete env.ANDROID_SDK_ROOT;
  const { status, stdout } = cli(['doctor'], { env });
  assert.equal(status, 0);
  assert.match(stdout, /android: needs the Android SDK, and ANDROID_HOME/);
  assert.match(stdout, /runs free of charge on GitHub's machines.* init\n/);
  assert.equal(Object.keys(JSON.parse(cli(['doctor', '--json'], { env }).stdout).targets).length, 5);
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

test('a missing browser names a command that works without an installation', () => {
  // Firefox is never taken from the system, so an empty folder means it is missing.
  const env = { ...process.env, PLAYWRIGHT_BROWSERS_PATH: newDir(), OPEN_SIMULATOR_BROWSER_PATH: '' };
  const result = cli(['run', '- wait: 1', '--engine', 'firefox', '--out', newDir()], { env });
  assert.equal(result.status, 3);
  assert.match(result.stderr, /Run: npx -y github:delfrinandopranata\/open-simulator#v\d+ setup firefox/);
});

test('init keeps edits, and upgrades only an untouched older workflow', (t) => {
  const cwd = newDir();
  const file = join(cwd, '.github/workflows/open-simulator.yml');
  const template = readFileSync(join(root, 'templates/open-simulator.yml'), 'utf8');
  assert.match(cli(['init'], { cwd }).stdout, /Created.*\n.*no git repository yet.*\n.*open-simulator#v\d+ cloud /);
  assert.equal(readFileSync(file, 'utf8'), template);
  mkdirSync(join(cwd, '.git'));
  assert.match(cli(['init'], { cwd }).stdout, /up to date\.\n$/);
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
function plan(request, { isPrivate = false } = {}) {
  const workflow = parse(readFileSync(join(root, '.github/workflows/open-simulator.yml'), 'utf8'));
  const cwd = newDir();
  const output = join(cwd, 'output');
  writeFileSync(output, '');
  const { run } = workflow.jobs.plan.steps.find((s) => s.id === 'read');
  const { status } = spawnSync('bash', ['-eo', 'pipefail', '-c', run], { cwd, env: { ...process.env, GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_OUTPUT: output, INPUTS: JSON.stringify(request), PRIVATE: String(isPrivate) } });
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
  // In a private repository, GitHub's own machines are the ones that cost money.
  const closed = { isPrivate: true };
  for (const target of ['ios', 'android', 'browser']) assert.equal(plan({ target, flow: '- home', runner: 'self-hosted' }, closed).runner, 'self-hosted');
  for (const runner of ['', 'macos-latest', 'ubuntu-latest', 'my-big-one']) assert.equal(plan({ target: 'browser', flow: '- home', runner }, closed), null, runner);
  assert.equal(plan({ target: 'browser', flow: '- home', allow_paid: true }, closed).runner, '');
  assert.equal(plan({ target: 'browser', flow: '- home', request_id: 'a\nb=c' }), null);
  assert.equal(plan({ target: 'browser', flow: '- home', extra: 'x' }).extra, undefined);
});

test('cloud --no-wait gives an id, and result says 5 until the run has finished', async (t) => {
  const dir = await fakeGitHub(t, { neverDone: true, title: 'open-simulator ios' });
  const started = cli(['cloud', '- home', '--target', 'ios', '--repo', 'me/app', '--no-wait', '--json']);
  assert.equal(started.status, 0, started.stderr);
  const { id, state } = JSON.parse(started.stdout);
  assert.equal(state, 'requested');
  const out = newDir();
  const result = (...args) => cli(['result', id, '--repo', 'me/app', '--out', out, '--json', ...args]);
  const early = result('--no-wait');
  assert.equal(early.status, 5);
  assert.equal(JSON.parse(early.stdout).ok, null);
  writeFileSync(join(dir, 'done'), '');
  const late = result();
  assert.equal(late.status, 0, late.stderr);
  assert.equal(JSON.parse(late.stdout).ok, true);
  assert.match(readFileSync(join(out, 'junit.xml'), 'utf8'), /tests="1" failures="0" errors="0"/);
  assert.equal(cli(['result'], { cwd: newDir() }).status, 2);
});

test('cloud runs a folder of flows at the same time, and result without an id gets all of them', async (t) => {
  const failed = zipOf(goodReport({ ok: false, failedStep: 1, steps: [{ action: 'home', ok: false, ms: 1, error: 'no home' }] }));
  const hub = await fakeGitHub(t, { neverDone: true, title: 'open-simulator ios' });
  writeFileSync(join(hub, 'artifact-10.zip'), failed); // of the second run
  const dir = newDir();
  mkdirSync(join(dir, 'flows'));
  for (const name of 'abc') writeFileSync(join(dir, 'flows', `${name}.yaml`), `target: ios\ntags: [${name === 'c' ? 'slow' : 'quick'}]\nsteps: [home]`);
  const run = (...args) => {
    const { status, stdout, stderr } = cli([...args, '--json'], { cwd: dir });
    return { status, stderr, ...JSON.parse(stdout) };
  };
  const calls = () => readFileSync(join(hub, 'calls'), 'utf8');
  const started = run('cloud', 'flows', '--repo', 'me/app', '--no-wait');
  assert.deepEqual([started.status, started.state, started.flows.map((f) => f.flow)], [0, 'requested', ['a', 'b', 'c']]);
  assert.equal(new Set(started.flows.map((f) => f.id)).size, 3);
  assert.match(started.stderr, /Started 3 of 3 runs\. Get the results with: \S.* result$/m);
  const early = run('result', '--no-wait');
  assert.deepEqual([early.status, early.ok, early.flows.map((f) => f.state)], [5, null, ['pending', 'pending', 'pending']]);
  assert.match(early.stderr, /0 of 3 have ended/);

  writeFileSync(join(hub, 'done'), '');
  const late = run('result');
  assert.deepEqual([late.status, late.ok, late.planned, late.flows.map((f) => [f.flow, f.ok])], [1, false, 3, [['a', true], ['b', false], ['c', true]]]);
  assert.match(late.stderr, /❌ 2 of 3 flows passed\. Not passed: b\. Report/);
  const out = join(dir, 'open-simulator-out');
  assert.match(readFileSync(join(out, 'index.html'), 'utf8'), /<h1>2 of 3 flows passed<\/h1>/);
  assert.match(readFileSync(join(out, 'junit.xml'), 'utf8'), /tests="3" failures="1"/);
  assert.ok(existsSync(join(out, 'c/final.png')));

  // Two devices are two runs, and a tag chooses.
  const both = run('cloud', 'flows', '--tag', 'slow', '--device', 'iPhone 17, iPhone Air', '--repo', 'me/app', '--out', 'two');
  assert.deepEqual([both.status, both.flows.map((f) => f.flow)], [0, ['c-iPhone-17', 'c-iPhone-Air']]);
  const before = calls();
  writeFileSync(join(dir, 'flows/d.yaml'), 'target: ios\nsteps: [{type: {text: x, secret: true}}]');
  assert.equal(run('cloud', 'flows', '--repo', 'me/app').status, 2);
  writeFileSync(join(dir, 'flows/d.yaml'), 'steps: [{useSession: me}, {open: "https://example.com"}]');
  writeFileSync(join(dir, 'flows/e.yaml'), 'steps: [{open: "https://example.com"}, {saveSession: me}]');
  assert.match(run('cloud', 'flows', '--repo', 'me/app').error.message, /^d starts with a session/);
  assert.equal(calls(), before, 'a mistake in one flow starts nothing');
  writeFileSync(join(out, 'cloud.json'), '{"repo":"me/app","runs":[{"name":"../x","id":"1"}]}');
  assert.match(run('result').error.message, /is not what the command cloud writes/);
});

test('cloud --repeat runs a flow on several machines at once and says how often it passes, and --failed takes what is left', async (t) => {
  const report = (error) => zipOf(goodReport({ ok: false, failedStep: 1, steps: [{ action: 'home', ok: false, ms: 1, error }] }));
  const hub = await fakeGitHub(t, { title: 'open-simulator ios' });
  writeFileSync(join(hub, 'artifact-10.zip'), report('no home after 500 ms')); // of the second run
  writeFileSync(join(hub, 'artifact-11.zip'), report('no home after 700 ms'));
  writeFileSync(join(hub, 'artifact-12.zip'), 'no zip');
  const dir = newDir();
  for (const name of 'ab') writeFileSync(join(dir, `${name}.yaml`), 'target: ios\nsteps: [home]');
  const run = (...args) => {
    const { status, stdout, stderr } = cli([...args, '--repo', 'me/app', '--json'], { cwd: dir });
    return { status, stderr, ...JSON.parse(stdout) };
  };
  assert.equal(run('cloud', 'a.yaml', '--repeat', '4', '--no-wait').status, 0);
  const done = run('result');
  assert.deepEqual(done.flows.map((f) => [f.flow, f.ok]), [['a-run-1', true], ['a-run-2', false], ['a-run-3', false], ['a-run-4', false]], done.stderr);
  // The run without a report says nothing about the flow, and two times that differ are one reason.
  assert.match(done.stderr, /❌ 1 of 4 runs passed.*\n❌ a is not reliable: it passed 1 of 3 runs\n {3}2 times, step 1, home: no home.*\(a-run-2, a-run-3\)\n❌ No report came from a-run-4, so this run does not count/);
  assert.deepEqual(done.repeats.map(({ flow, runs, passed }) => [flow, runs, passed]), [['a', 3, 1]]);
  const page = readFileSync(join(dir, 'open-simulator-out/index.html'), 'utf8');
  assert.match(page, /<h1>1 of 4 runs passed<\/h1>/);
  assert.match(page, /a is not reliable: it passed 1 of 3 runs/);
  assert.match(run('cloud', 'a.yaml', 'b.yaml', '--repeat', '26').error.message, /these are 52 runs.*lower number for --repeat/);

  const other = await fakeGitHub(t, { title: 'open-simulator ios' });
  writeFileSync(join(other, 'artifact-10.zip'), report('no home'));
  assert.equal(run('cloud', 'a.yaml', 'b.yaml', '--out', 'two').status, 1);
  await fakeGitHub(t, { title: 'open-simulator ios' });
  const again = run('cloud', 'a.yaml', 'b.yaml', '--out', 'two', '--failed');
  assert.deepEqual([again.status, again.flows.map((f) => f.flow)], [0, ['b']], again.stderr);
  const none = run('cloud', 'a.yaml', 'b.yaml', '--out', 'two', '--failed');
  assert.deepEqual([none.status, none.planned], [0, 0]);
  assert.match(none.stderr, /Nothing to run: every flow passed last time/);
});

test('a cloud run that does not start counts as failed, and the others go on; without the first there is none', async (t) => {
  const dir = newDir();
  for (const name of ['a', 'b']) writeFileSync(join(dir, `${name}.yaml`), `target: ios\nname: flow ${name}\nsteps: [home]`);
  await fakeGitHub(t, { refuse: 'flow b' });
  const some = cli(['cloud', 'a.yaml', 'b.yaml', '--repo', 'me/app', '--json'], { cwd: dir });
  assert.equal(some.status, 4, some.stderr);
  assert.deepEqual(JSON.parse(some.stdout).flows.map((f) => f.ok), [true, false]);
  await fakeGitHub(t, { isPrivate: true });
  const none = cli(['cloud', 'a.yaml', 'b.yaml', '--repo', 'me/app', '--json'], { cwd: dir });
  assert.equal(none.status, 4);
  assert.match(JSON.parse(none.stdout).error.message, /is private/);
});

test('Ctrl-C stops the machines of all cloud runs', { skip: process.platform === 'win32' }, async (t) => {
  const hub = await fakeGitHub(t, { neverDone: true, title: 'open-simulator ios' });
  const dir = newDir();
  for (const name of ['a', 'b']) writeFileSync(join(dir, `${name}.yaml`), 'target: ios\nsteps: [home]');
  const child = spawn(process.execPath, [bin, 'cloud', 'a.yaml', 'b.yaml', '--repo', 'me/app'], { cwd: dir });
  const ended = once(child, 'exit');
  let said = '';
  for await (const chunk of child.stdout) if (((said += chunk).match(/in progress/g) ?? []).length === 2 && !child.killed) child.kill('SIGINT');
  assert.deepEqual(await ended, [130, null]);
  assert.deepEqual(readFileSync(join(hub, 'calls'), 'utf8').match(/runs\/\d+\/cancel/g).sort(), ['runs/2/cancel', 'runs/3/cancel']);
});

test('inside the action, an error is also a note on the job', () => {
  const env = { ...process.env, OPEN_SIMULATOR_ANNOTATE: '1' };
  assert.match(cli(['validate', '- fly: up'], { env }).stderr, /^::error title=open-simulator::.*fly/m);
  assert.doesNotMatch(cli(['validate', '- fly: up']).stderr, /::error/);
});

test('inside the action, a step that failed is a note at its line', () => {
  const dir = newDir();
  mkdirSync(join(dir, 'app/flows'), { recursive: true });
  writeFileSync(join(dir, 'app/flows/a, b.yaml'), 'steps:\n  - open: "data:text/html,50%25 <p>Hi"\n\n  - assertVisible:\n      text: "100%"\n      timeout: 0\n');
  const env = { ...process.env, OPEN_SIMULATOR_ANNOTATE: '1', GITHUB_WORKSPACE: dir };
  const all = ({ stdout, stderr }) => stdout + stderr;
  const run = (...args) => all(cli(['run', ...args], { cwd: join(dir, 'app'), env }));
  const note = /^::error file=app\/flows\/a%2C b\.yaml,line=4,title=a-b failed at step 2%2C assertVisible::"100%25" not on screen/m;
  const one = run('flows/a, b.yaml');
  assert.match(one, note);
  assert.match(one, /^The step that failed: flows\/a, b\.yaml:4$/m);
  assert.match(readFileSync(join(dir, 'app/open-simulator-out/index.html'), 'utf8'), /Written in flows\/a, b\.yaml:4</);
  assert.match(readFileSync(join(dir, 'app/open-simulator-out/report.md'), 'utf8'), /\*\*Where:\*\* flows\/a, b\.yaml:4\n/);
  writeFileSync(join(dir, 'app/flows/good.yaml'), '- wait: 1');
  const both = run('flows');
  assert.match(both, note);
  assert.equal(both.match(/^::/gm).length, 1);
  assert.match(run('- open: "data:text/html,Hi"\n- assertVisible: {text: Bye, timeout: 0}'), /^::error title=flow-1 failed at step 2/m, 'steps without a file have no line');
  // A file outside the repository has no place in a pull request.
  assert.match(all(cli(['run', join(dir, 'app/flows/a, b.yaml')], { cwd: dir, env: { ...env, GITHUB_WORKSPACE: newDir() } })), /^::error title=a-b failed/m);
  assert.doesNotMatch(all(cli(['run', 'flows'], { cwd: join(dir, 'app') })), /^::/m);
});

test('several flows run one after the other, and one that fails does not stop the next', () => {
  const dir = newDir();
  const write = (name, flow) => writeFileSync(join(dir, name), flow);
  write('good.yaml', '- wait: 1');
  write('bad.yaml', '- open: "data:text/html,Hi"\n- assertVisible: {text: Nothing, timeout: 0}');
  write('good.json', '[{"wait": 1}]');
  const run = (...args) => cli([...args, '--json'], { cwd: dir });

  const result = run('run', 'good.yaml', 'bad.yaml', 'good.json');
  assert.equal(result.status, 1, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, false);
  assert.deepEqual(report.flows.map((f) => [f.flow, f.ok]), [['good', true], ['bad', false], ['good-2', true]]);
  for (const f of report.flows) assert.equal(JSON.parse(readFileSync(join(dir, f.folder, 'report.json'))).ok, f.ok);
  assert.match(result.stderr, /2 of 3 flows passed\. Not passed: bad/);

  const passed = run('run', 'good.yaml', 'good.json');
  assert.equal(passed.status, 0, passed.stderr);

  write('wrong.yaml', '- fly: up');
  const wrong = run('run', 'good.yaml', 'wrong.yaml', '--out', 'untouched');
  assert.equal(wrong.status, 2);
  assert.match(JSON.parse(wrong.stdout).error.message, /^wrong\.yaml: step 1: unknown action/);
  assert.ok(!existsSync(join(dir, 'untouched')), 'nothing starts when one flow is wrong');
  assert.deepEqual(JSON.parse(run('validate', 'good.yaml', 'bad.yaml').stdout).flows, [{ flow: 'good', target: 'browser', steps: 1 }, { flow: 'bad', target: 'browser', steps: 2 }]);
  assert.equal(run('cloud', 'good.yaml', 'bad.yaml').status, 2);
});

test('--repeat says whether a flow passes every time, and why not', () => {
  const dir = newDir();
  writeFileSync(join(dir, 'good.yaml'), '- wait: 1');
  writeFileSync(join(dir, 'bad.yaml'), '- open: "data:text/html,Hi"\n- assertVisible: {text: Nothing, timeout: 0}');
  const run = (...args) => cli([...args, '--json'], { cwd: dir });
  const result = run('run', 'good.yaml', 'bad.yaml', '--repeat', '2');
  assert.equal(result.status, 1, result.stderr);
  const { ok, planned, repeats, flows } = JSON.parse(result.stdout);
  assert.deepEqual([ok, planned, flows.map((f) => f.flow)], [false, 4, ['good-run-1', 'good-run-2', 'bad-run-1', 'bad-run-2']]);
  assert.deepEqual(repeats.map((r) => r.verdict), ['good passed each of 2 runs', 'bad failed each of 2 runs, so this is not bad luck']);
  assert.match(result.stderr, /2 of 4 runs passed.*\n✅ good passed each of 2 runs\n❌ bad failed each of 2 runs, so this is not bad luck\n {3}2 times, step 2, assertVisible: .*\(bad-run-1, bad-run-2\)/);
  assert.match(readFileSync(join(dir, 'open-simulator-out/index.html'), 'utf8'), /<strong>bad failed each of 2 runs, so this is not bad luck<\/strong><\/p><ul><li>2 times, step 2/);
  assert.equal(run('run', 'good.yaml', '--repeat', '3').status, 0);
  for (const [args, reason] of [[['run', 'good.yaml', '--repeat', '0'], /from 1 to 100/], [['run', 'good.yaml', '--repeat', 'often'], /from 1 to 100/], [['validate', 'good.yaml', '--repeat', '3'], /with the commands run and cloud only/]]) {
    const wrong = run(...args);
    assert.equal(wrong.status, 2);
    assert.match(JSON.parse(wrong.stdout).error.message, reason);
  }
});

test('--retries runs a failed flow again, and says that it is not reliable', async () => {
  const dir = newDir();
  let asked = 0;
  // Works from the second time on.
  const server = createPages((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(`<p>${req.url === '/' && ++asked > 1 ? 'Ready' : 'Busy'}</p>`));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  mkdirSync(join(dir, 'flows'));
  writeFileSync(join(dir, 'flows/bad.yaml'), '- open: "data:text/html,Hi"\n- assertVisible: {text: Nothing, timeout: 0}');
  writeFileSync(join(dir, 'flows/good.yaml'), '- wait: 1');
  writeFileSync(join(dir, 'flows/shaky.yaml'), `- open: http://127.0.0.1:${server.address().port}/\n- assertVisible: {text: Ready, timeout: 0}`);
  const out = (path) => join(dir, 'open-simulator-out', path);
  const run = async (...args) => {
    const child = spawn(process.execPath, [bin, ...args, '--json'], { cwd: dir, env: { ...process.env, OPEN_SIMULATOR_ANNOTATE: '1' } });
    let [stdout, stderr] = ['', ''];
    child.stdout.on('data', (data) => (stdout += data));
    child.stderr.on('data', (data) => (stderr += data));
    const [status] = await once(child, 'close');
    return { status, stderr, ...JSON.parse(stdout) };
  };
  try {
    const all = await run('run', 'flows', '--retries', '2', '--shard', '1/1');
    assert.deepEqual([all.status, all.flows.map((f) => [f.flow, f.ok, f.earlierTries?.map((t) => `${t.folder} ${t.step}`)])], [1, [['bad', false, ['try-1 2', 'try-2 2']], ['good', true, undefined], ['shaky', true, ['try-1 2']]]], all.stderr);
    assert.match(all.stderr, /2 of 3 flows passed\. Not passed: bad\..*\n🔁 shaky is not reliable: it passed only on try 2\n {3}try 1, step 2, assertVisible: .*Ready/);
    assert.match(all.stderr, /^::warning title=open-simulator::shaky is not reliable: it passed only on try 2%0Atry 1, step 2/m, 'a note on the job in GitHub');
    assert.match(readFileSync(out('index.html'), 'utf8'), /<strong>shaky is not reliable: it passed only on try 2<\/strong><\/p><ul><li>try 1, step 2/);
    assert.match(readFileSync(out('shaky/index.html'), 'utf8'), /This was try 2\..*\n<ul><li><a href="try-1\/index\.html">Try 1<\/a>: step 2, assertVisible/);
    assert.match(readFileSync(out('junit.xml'), 'utf8'), /tests="3" failures="1"[^]*🔁 Try 1 failed at step 2, assertVisible/);
    const before = JSON.parse(readFileSync(out('shaky/try-1/report.json'), 'utf8'));
    assert.ok(!before.ok && existsSync(out(`shaky/try-1/${before.finalScreenshot}`)) && existsSync(out('bad/try-2/index.html')));

    const whole = await run('merge', 'open-simulator-out', '--out', 'whole');
    assert.match(whole.stderr, /🔁 shaky is not reliable: it passed only on try 2/);
    assert.ok(existsSync(join(dir, 'whole/shaky/try-1/index.html')));

    const again = await run('run', 'flows', '--shard', '1/1');
    assert.deepEqual([again.flows.map((f) => f.earlierTries), existsSync(out('shaky/try-1')), existsSync(out('bad/try-1'))], [[undefined, undefined, undefined], false, false], 'the tries of the run before are gone');

    asked = 0;
    const alone = await run('run', 'flows/shaky.yaml', '--retries', '1', '--out', 'alone');
    assert.deepEqual([alone.status, alone.ok, alone.earlierTries.length, existsSync(join(dir, 'alone/try-1/report.json'))], [0, true, 1, true]);
    assert.match(alone.stderr, /🔁 This failed, so it runs again: try 2 of 2/);
  } finally {
    server.close();
  }
  for (const [args, reason] of [[['run', 'flows', '--retries', '6'], /from 1 to 5/], [['run', 'flows', '--retries', '1', '--repeat', '2'], /Leave out one/], [['explore', 'flows', '--retries', '1'], /with the command run only/]]) {
    const wrong = cli([...args, '--json'], { cwd: dir });
    assert.equal(wrong.status, 2);
    assert.match(JSON.parse(wrong.stdout).error.message, reason);
  }
});

/** A folder with a stand-in `adb` that knows two emulators, a real phone and one that waits for a yes. It logs when a phone gets something. */
function fakePhones() {
  const dir = newDir();
  writeFileSync(
    join(dir, 'adb'),
    `#!${process.execPath}
const [first, serial, , command = ''] = process.argv.slice(2);
if (first === 'devices') console.log('List of devices attached\\nemulator-5554\\tdevice\\nemulator-5556\\tdevice\\nemulator-5558\\tdevice\\nPHONE1\\tdevice\\nPHONE2\\tunauthorized');
if (first !== '-s') process.exit(0);
require('node:fs').appendFileSync(${JSON.stringify(join(dir, 'calls'))}, serial + ' ' + command + '\\n');
if (command.includes('avd_name')) console.log(serial === 'emulator-5558' ? 'open-simulator-1-abc' : '');
else if (command.includes('qemu')) console.log(serial.startsWith('emulator') ? '1' : '');
else if (command.includes('ro.product.model')) console.log(serial === 'PHONE1' ? 'SM-S921B' : 'Pixel');
else if (command.includes('device_name')) console.log(serial === 'PHONE1' ? 'Galaxy S24' : 'null');
else if (command.includes('ro.build.version.sdk')) console.log(serial === 'emulator-5556' ? '34' : '35');
else if (command.includes('ro.build')) console.log('15');
else if (command.startsWith('settings get')) console.log('1.0');
else if (command.startsWith('uiautomator')) console.log('<hierarchy><node text="Hello" class="android.widget.TextView" bounds="[0,0][100,50]" /></hierarchy>');
`,
    { mode: 0o755 },
  );
  const env = { ...process.env, PATH: `${dir}:${process.env.PATH}` };
  delete env.ANDROID_HOME;
  delete env.ANDROID_SDK_ROOT;
  return { env, calls: () => readFileSync(join(dir, 'calls'), 'utf8').split('\n').filter(Boolean) };
}

test('--serial runs a flow on several connected phones at the same time, and leaves real ones alone without a yes', { skip: process.platform === 'win32' }, () => {
  const { env, calls } = fakePhones();
  const out = newDir();
  const run = (...args) => cli(['run', '[{"wait": 1500}, {"assertVisible": "Hello"}]', '--target', 'android', '--out', out, '--json', ...args], { env });
  const all = run('--serial', 'all');
  const { flows } = JSON.parse(all.stdout);
  assert.deepEqual(flows.map((f) => [f.flow, f.ok]), [['emulator-5554', true], ['emulator-5556', true]], all.stderr);
  assert.match(all.stderr, /Left out: PHONE2 is unauthorized\. Accept[^]*Left out: PHONE1 \(SM-S921B\) is a real device, and needs --allow-physical/);
  assert.ok(calls().filter((line) => line.startsWith('PHONE1')).every((line) => / getprop | settings get global device_name$/.test(line)), 'a real phone was only asked what it is');
  // Both start before either puts its settings back.
  const marks = calls().filter((line) => /settings put global window_animation_scale/.test(line)).map((line) => line.replace(/^(\S+).* '?([\d.]+)'?$/, '$1 $2'));
  assert.deepEqual(marks.slice(0, 2).sort(), ['emulator-5554 0', 'emulator-5556 0'], marks.join(', '));

  const named = JSON.parse(run('--serial', 'PHONE1, emulator-5556', '--allow-physical', '--repeat', '2').stdout);
  assert.deepEqual([named.ok, named.flows.map((f) => f.flow)], [true, ['PHONE1-run-1', 'PHONE1-run-2', 'emulator-5556-run-1', 'emulator-5556-run-2']]);
  assert.deepEqual(named.repeats.map((r) => r.verdict), ['PHONE1 passed each of 2 runs', 'emulator-5556 passed each of 2 runs']);

  const parts = newDir();
  for (const name of ['one', 'two']) writeFileSync(join(parts, `${name}.yaml`), '- wait: 1');
  const part = cli(['run', parts, '--target', 'android', '--serial', 'all', '--shard', '2/2', '--out', newDir(), '--json'], { env });
  assert.deepEqual(JSON.parse(part.stdout).flows.map((f) => f.flow), ['two-emulator-5554', 'two-emulator-5556'], 'the parts share the flows, not the phones');

  const refused = run('--serial', 'PHONE1,emulator-5554');
  assert.equal(refused.status, 2);
  assert.deepEqual(JSON.parse(refused.stdout).flows.map((f) => f.ok), [false, true]);
  assert.match(refused.stderr, /PHONE1: PHONE1 is a real device.*--allow-physical/);
  assert.match(run('--serial', 'all, PHONE1').stdout, /leave out the others/);
  assert.match(cli(['run', '- open: example.com', '--serial', 'all'], { env }).stderr, /works with the android target only/);
});

test('--serial any takes a phone that no other run uses, so that several runs share the phones', { skip: process.platform === 'win32' }, async () => {
  const { env, calls } = fakePhones();
  const out = newDir();
  const flow = '[{"wait": 1500}, {"assertVisible": "Hello"}]';
  // Four flows share two emulators: two at a time, and never two on one.
  const shared = cli(['run', flow, flow, flow, flow, '--target', 'android', '--serial', 'any', '--parallel', '4', '--out', out, '--json'], { env });
  assert.equal(shared.status, 0, shared.stderr);
  assert.match(shared.stderr, /Waiting: all 2 connected devices are in use by another run/);
  assert.deepEqual([...new Set(JSON.parse(shared.stdout).flows.map((f) => f.device))].sort(), ['Pixel, Android 15 (emulator-5554)', 'Pixel, Android 15 (emulator-5556)'], 'each report names its phone');
  for (const serial of ['emulator-5554', 'emulator-5556']) {
    const scales = calls().filter((line) => line.startsWith(`${serial} settings put global window_animation_scale`)).map((line) => /'?([\d.]+)'?$/.exec(line)[1]);
    assert.deepEqual(scales, ['0', '1.0', '0', '1.0'], serial);
  }
  assert.ok(!calls().some((line) => /^(PHONE1|emulator-5558) (?!getprop|settings get global device_name$)/.test(line)), 'a real phone and the emulator of another run are left alone');

  // The owner of a computer can say that runs use its phones.
  const owned = { ...env, OPEN_SIMULATOR_SERIAL: 'PHONE1', OPEN_SIMULATOR_ALLOW_PHYSICAL: '1' };
  const run = (vars, ...args) => spawn(process.execPath, [bin, 'run', flow, '--target', 'android', '--out', newDir(), '--json', ...args], { cwd: root, env: vars });
  const ended = async (child) => {
    let [stdout, stderr] = ['', ''];
    child.stdout.on('data', (text) => (stdout += text));
    child.stderr.on('data', (text) => (stderr += text));
    const [code] = await once(child, 'close');
    return { code, stderr, report: JSON.parse(stdout) };
  };
  const both = await Promise.all([ended(run(owned)), ended(run(owned))]);
  assert.deepEqual(both.map((each) => [each.code, each.report.device]), [[0, 'SM-S921B, Android 15'], [0, 'SM-S921B, Android 15']], JSON.stringify(both));
  assert.equal(both.filter((each) => /Waiting: PHONE1 is in use by another run/.test(each.stderr)).length, 1);
  assert.match((await ended(run({ ...owned, OPEN_SIMULATOR_SERIAL: 'all' }))).report.error.message, /one connected device, or any/);
});

test('--serial takes the name or model of a phone, and --api picks among the connected ones', { skip: process.platform === 'win32' }, () => {
  const { env } = fakePhones();
  const run = (...args) => cli(['run', '- wait: 1', '--target', 'android', '--out', newDir(), '--json', ...args], { env });
  const device = (...args) => JSON.parse(run(...args).stdout).device;
  assert.equal(device('--serial', 'galaxy s24', '--allow-physical'), 'SM-S921B, Android 15 (PHONE1)', 'the name of a phone stays out of the report, because people put their own in it');
  assert.equal(device('--serial', 'SM-S921B', '--allow-physical'), 'SM-S921B, Android 15 (PHONE1)');
  assert.equal(device('--serial', 'pixel'), 'Pixel, Android 15 (emulator-5554)', 'the emulator of another run is left alone');
  assert.match(run('--serial', 'Galaxy S24').stdout, /PHONE1 is a real device/);
  assert.match(run('--serial', 'Galaxy S25').stdout, /no Android device \\"Galaxy S25\\"/);

  assert.equal(device('--serial', 'any', '--api', '34'), 'Pixel, Android 15 (emulator-5556)');
  assert.match(run('--serial', 'any', '--api', '33').stdout, /no connected device has API 33\. Connected: emulator-5554 \(API 35\), emulator-5556 \(API 34\)/);
  const all = run('--serial', 'all', '--api', '35', '--allow-physical');
  assert.deepEqual(JSON.parse(all.stdout).flows.map((f) => f.flow), ['emulator-5554', 'PHONE1'], all.stderr);
  assert.match(all.stderr, /Left out: emulator-5556 \(Pixel\) has API 34/);
});

test('list-devices shows the Android devices that are connected', { skip: process.platform === 'win32' }, () => {
  const { env } = fakePhones();
  assert.match(cli(['list-devices', '--target', 'android'], { env }).stdout, /emulator-5554 +Pixel, Android 15\n +emulator-5556 .*\n +PHONE1 +Galaxy S24: SM-S921B, Android 15, a real device: add --allow-physical\n +PHONE2 +unauthorized\n/);
  const { connected } = JSON.parse(cli(['list-devices', '--json'], { env }).stdout);
  assert.deepEqual(connected.at(2), { serial: 'PHONE1', state: 'device', name: 'Galaxy S24', model: 'SM-S921B', version: '15', api: 35, isEmulator: false });
  assert.deepEqual(JSON.parse(cli(['list-devices', '--json', '--target', 'ios'], { env }).stdout).connected, []);
});

test('--parallel runs flows at the same time, and keeps their order and their lines apart', () => {
  const dir = newDir();
  // Each waits longer than the next, so the last one ends first.
  for (const [name, ms] of [['a', 1500], ['b', 800], ['c', 100]]) writeFileSync(join(dir, `${name}.yaml`), `- wait: ${ms}\n- open: "data:text/html,Hi ${name}"\n- assertVisible: Hi ${name}`);
  const run = (...args) => cli(['run', ...args, '--json'], { cwd: dir });
  const result = run('a.yaml', 'b.yaml', 'c.yaml', '--parallel', '3');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).flows.map((f) => f.flow), ['a', 'b', 'c']);
  assert.deepEqual([...result.stderr.matchAll(/^▶ (.*)\nReady: .*\n✅ wait\n✅ open.*\n✅ assertVisible/gm)].map((m) => m[1]).sort(), ['a', 'b', 'c'], result.stderr);
  assert.ok(result.stderr.indexOf('▶ c') < result.stderr.indexOf('▶ a'), 'they ran at the same time');
  writeFileSync(join(dir, 'phone.yaml'), 'target: android\nsteps: [home]');
  const wrong = run('a.yaml', 'phone.yaml', '--parallel', '2');
  assert.equal(wrong.status, 2);
  assert.match(JSON.parse(wrong.stdout).error.message, /browsers only, and phone runs on android/);
});

test('--failed runs only what did not pass last time', () => {
  const dir = newDir();
  const write = (name, text) => writeFileSync(join(dir, name), `- open: "data:text/html,Hi"\n- assertVisible: {text: ${text}, timeout: 0}`);
  for (const [name, text] of [['a', 'Hi'], ['b', 'Bye'], ['c', 'Hi']]) write(`${name}.yaml`, text);
  const run = (...args) => {
    const { status, stdout, stderr } = cli(['run', ...args, '--json'], { cwd: dir });
    return { status, flows: JSON.parse(stdout).flows?.map((f) => f.flow), stderr };
  };
  const all = ['a.yaml', 'b.yaml', 'c.yaml'];
  assert.deepEqual(run('a.yaml', 'b.yaml').flows, ['a', 'b']);
  const again = run(...all, '--failed');
  assert.deepEqual([again.status, again.flows], [1, ['b', 'c']], 'also the one that never ran');
  assert.match(again.stderr, /^2 of 3 did not pass last time: b, c$/m);
  write('b.yaml', 'Hi');
  assert.deepEqual(run(...all, '--failed').flows, ['b'], 'the reports of the others still count');
  const none = run(...all, '--failed');
  assert.deepEqual([none.status, none.flows], [0, []]);
  assert.match(none.stderr, /Nothing to run: every flow passed last time/);
});

test('a new report folder is left alone by git, and by the tools that go by it', () => {
  const dir = newDir();
  writeFileSync(join(dir, 'flow.yaml'), '- wait: 1');
  const git = (...args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' }).stdout;
  git('init', '-q');
  const untracked = () => git('status', '--porcelain', '--untracked-files=all').trim().split('\n');
  assert.equal(cli(['run', 'flow.yaml'], { cwd: dir }).status, 0);
  assert.ok(existsSync(join(dir, 'open-simulator-out', 'index.html')));
  assert.deepEqual(untracked(), ['?? flow.yaml']);
  // Somebody wants to commit the reports.
  rmSync(join(dir, 'open-simulator-out', '.gitignore'));
  cli(['run', 'flow.yaml'], { cwd: dir });
  assert.ok(untracked().includes('?? open-simulator-out/index.html'));
  cli(['run', 'flow.yaml', '--out', 'mine'], { cwd: dir });
  assert.ok(untracked().includes('?? mine/index.html'), 'a folder with a name of its own can be meant for git');
});

test('--max-failures starts no more flows once so many failed', () => {
  const dir = newDir();
  mkdirSync(join(dir, 'flows'));
  const bad = '- open: "data:text/html,Hi"\n- assertVisible: { text: Bye, timeout: 0 }';
  for (const name of 'abcde') writeFileSync(join(dir, 'flows', `${name}.yaml`), name === 'a' ? '- wait: 1' : bad);
  const run = (...args) => {
    const { status, stdout, stderr } = cli(['run', 'flows', ...args, '--json'], { cwd: dir });
    const { planned, flows, error } = JSON.parse(stdout);
    return { status, planned, flows: flows?.map((f) => f.flow), stderr, error: error?.message };
  };
  const two = run('--max-failures', '2');
  assert.deepEqual([two.status, two.planned, two.flows], [1, 5, ['a', 'b', 'c']]);
  assert.match(two.stderr, /1 of 5 flows passed\. Not passed: b, c\./);
  assert.match(two.stderr, /2 failures are enough \(--max-failures 2\), so 2 more were not started/);
  assert.match(readFileSync(join(dir, 'open-simulator-out', 'junit.xml'), 'utf8'), /tests="5" failures="2" errors="0" skipped="2"/);
  assert.match(readFileSync(join(dir, 'open-simulator-out', 'index.html'), 'utf8'), /2 were not run/);
  const again = run('--failed', '--max-failures', '9');
  assert.deepEqual(again.flows, ['b', 'c', 'd', 'e'], 'what did not start did not pass either');
  assert.doesNotMatch(again.stderr, /not started/);
  const first = run('--repeat', '3', '--max-failures', '1');
  assert.deepEqual(first.flows, ['a-run-1', 'a-run-2', 'a-run-3', 'b-run-1']);
  assert.match(run('--max-failures', '0').error, /--max-failures takes a number from 1/);
  const step = parse(readFileSync(join(root, 'action.yml'), 'utf8')).runs.steps.find((s) => s.name === 'Run the flow');
  assert.match(step.run, / --max-failures="\$MAX_FAILURES" /);
  assert.equal(step.env.MAX_FAILURES, '${{ inputs.max-failures }}');
});

test('--tag runs only the flows that have the tag, and fails where none has it', () => {
  const dir = newDir();
  mkdirSync(join(dir, 'flows'));
  const tags = { a: 'smoke', b: '[Smoke, slow]', c: '[checkout, 2027]', d: undefined };
  for (const [name, own] of Object.entries(tags)) writeFileSync(join(dir, 'flows', `${name}.yaml`), `${own ? `tags: ${own}\n` : ''}steps: [{ wait: 1 }]`);
  // Its secret is missing here, which is no matter for the others.
  writeFileSync(join(dir, 'flows', 'e.yaml'), 'tags: admin\nsteps: [{ type: { secret: nobody_has_this, into: Password } }]');
  const run = (...args) => {
    const { status, stdout, stderr } = cli([...args, '--json'], { cwd: dir });
    const { flows, error } = JSON.parse(stdout);
    return { status, flows: flows?.map((f) => f.flow), stderr, error: error?.message };
  };
  const smoke = run('run', 'flows', '--tag', 'smoke');
  assert.deepEqual([smoke.status, smoke.flows], [0, ['a', 'b']]);
  assert.match(smoke.stderr, /^Tag smoke: 2 of 5 flows: a, b$/m);
  assert.match(smoke.stderr, /2 of 2 flows passed/);
  const listed = (tag) => run('validate', 'flows', '--tag', tag).flows;
  assert.deepEqual(listed('smoke, 2027'), ['a', 'b', 'c']);
  assert.deepEqual(listed('not slow'), ['a', 'c', 'd', 'e']);
  assert.deepEqual(listed('SMOKE,!slow'), ['a']);
  assert.deepEqual(run('run', 'flows', '--tag', 'smoke', '--shard', '2/2').flows, ['b'], 'the parts share the flows with the tag');
  const none = run('run', 'flows', '--tag', 'smok');
  assert.equal(none.status, 2, 'a typing mistake must not pass');
  assert.match(none.error, /no flow fits --tag "smok"\. The tags here are 2027, Smoke, admin, checkout, slow, smoke/);
  assert.match(run('run', 'flows/d.yaml', '--tag', 'smoke').error, /None has tags/);
  assert.match(run('run', 'flows', '--tag', 'smoke,').error, /--tag takes the tags to run/);
  assert.match(run('explore', 'flows', '--tag', 'smoke').error, /run, cloud and validate only/);
  const step = parse(readFileSync(join(root, 'action.yml'), 'utf8')).runs.steps.find((s) => s.name === 'Run the flow');
  assert.match(step.run, / --tag="\$TAG" /);
  assert.equal(step.env.TAG, '${{ inputs.tag }}');
});

test('--shard runs one part of the flows, the same with --failed and --repeat', () => {
  const dir = newDir();
  mkdirSync(join(dir, 'flows'));
  for (const name of 'abcde') writeFileSync(join(dir, 'flows', `${name}.yaml`), name === 'c' ? '- open: "data:text/html,Hi"\n- assertVisible: {text: Bye, timeout: 0}' : '- wait: 1');
  const run = (...args) => {
    const { status, stdout, stderr } = cli([...args, '--json'], { cwd: dir });
    const { flows, error } = JSON.parse(stdout);
    return { status, flows: flows?.map((f) => f.flow), stderr, error: error?.message };
  };
  const first = run('run', 'flows', '--shard', '1/2');
  assert.deepEqual([first.status, first.flows], [1, ['a', 'c', 'e']]);
  assert.match(first.stderr, /^Part 1\/2: 3 of 5 flows: a, c, e$/m);
  assert.deepEqual(run('run', 'flows', '--shard', '1/2', '--failed').flows, ['c'], 'b and d belong to the other part');
  assert.deepEqual(run('run', 'flows', '--shard', '5/5', '--repeat', '2').flows, ['e-run-1', 'e-run-2']);
  const none = run('run', 'flows', '--shard', '6/6');
  assert.deepEqual([none.status, none.flows], [0, []], 'a matrix with more jobs than flows passes');
  assert.match(none.stderr, /more parts than flows/);
  for (const [args, reason] of [[['run', 'flows', '--shard', '3/2'], /such as --shard 1\/3/], [['validate', 'flows', '--shard', '1/2'], /with the command run only/]]) {
    const wrong = run(...args);
    assert.equal(wrong.status, 2);
    assert.match(wrong.error, reason);
  }
  const step = parse(readFileSync(join(root, 'action.yml'), 'utf8')).runs.steps.find((s) => s.name === 'Run the flow');
  assert.match(step.run, / --shard="\$SHARD" /);
  assert.equal(step.env.SHARD, '${{ inputs.shard }}');
});

test('--times shares the flows by how long they took, and starts the longest first', () => {
  const dir = newDir();
  mkdirSync(join(dir, 'flows'));
  for (const name of 'abcde') writeFileSync(join(dir, 'flows', `${name}.yaml`), name === 'e' ? '- open: "data:text/html,Hi"\n- assertVisible: {text: Bye, timeout: 0}' : '- wait: 1');
  const run = (...args) => {
    const { status, stdout, stderr } = cli([...args, '--json'], { cwd: dir });
    const { flows, error } = JSON.parse(stdout);
    return { status, flows: flows?.map((f) => f.flow), stderr, error: error?.message };
  };
  const times = (folder = 'open-simulator-out') => JSON.parse(readFileSync(join(dir, folder, 'times.json'), 'utf8'));
  run('run', 'flows', '--parallel', '5');
  assert.deepEqual(Object.keys(times()), ['a', 'b', 'c', 'd'], 'a flow that failed says nothing about its time');
  assert.ok(Object.values(times()).every((time) => time > 0 && time < 60));

  writeFileSync(join(dir, 'took.json'), JSON.stringify({ a: 10, b: 20, c: 30, d: 60, gone: 900 }));
  const first = run('run', 'flows', '--shard', '1/2', '--times', 'took.json', '--out', 'parts/1');
  assert.deepEqual(first.flows, ['b', 'd']);
  assert.match(first.stderr, /^took\.json has no time for e, so it counts as 30s$/m);
  assert.match(first.stderr, /^Part 1\/2: 2 of 5 flows, about 80s: b, d$/m);
  assert.deepEqual(run('run', 'flows', '--shard', '2/2', '--times', 'took.json', '--out', 'parts/2').flows, ['a', 'c', 'e']);
  assert.deepEqual(run('merge', 'parts', '--out', 'whole').flows, [...'abcde'], 'in the order of one machine');
  assert.deepEqual(Object.keys(times('whole')), ['a', 'b', 'c', 'd']);
  run('run', 'flows', '--shard', '2/2', '--out', 'parts/2');
  assert.match(run('merge', 'parts', '--out', 'whole').error, /^b ran in part 1 and in part 2\. All parts need/, 'one part had no --times');

  const { stderr } = run('run', 'flows', '--parallel', '2', '--times', 'took.json');
  assert.ok(stderr.indexOf('▶ d') < stderr.indexOf('▶ a'), stderr);
  assert.deepEqual(run('run', 'flows', '--times', 'took.json').flows, [...'abcde'], 'the report keeps the order');
  writeFileSync(join(dir, 'wrong.json'), '{"a":"10s"}');
  for (const [args, reason] of [[['run', 'flows', '--times', 'none.json'], /no such file: none\.json/], [['run', 'flows', '--times', 'wrong.json'], /does not hold the seconds/], [['validate', 'flows', '--times', 'took.json'], /with the command run only/]]) {
    const wrong = run(...args);
    assert.equal(wrong.status, 2);
    assert.match(wrong.error, reason);
  }
  const step = parse(readFileSync(join(root, 'action.yml'), 'utf8')).runs.steps.find((s) => s.name === 'Run the flow');
  assert.match(step.run, / --times="\$TIMES" /);
  assert.equal(step.env.TIMES, '${{ inputs.times }}');
  assert.equal(run('run', 'flows/a.yaml', '--times=', '--shard=').status, 0, 'inputs that nobody filled in');
});

test('merge makes one report from the parts of a run, and tells when one is missing', () => {
  const dir = newDir();
  mkdirSync(join(dir, 'flows'));
  for (const name of 'abcd') writeFileSync(join(dir, 'flows', `${name}.yaml`), name === 'c' ? '- open: "data:text/html,Hi"\n- assertVisible: {text: Bye, timeout: 0}' : '- wait: 1');
  const run = (...args) => cli([...args, '--json'], { cwd: dir });
  const merge = (...args) => {
    const { status, stdout, stderr } = run('merge', ...args);
    const { ok, missing, planned, flows, repeats, error } = JSON.parse(stdout);
    return { status, ok, missing, planned, flows: flows?.map((f) => `${f.flow} ${f.state}`), repeats, stderr, error: error?.message };
  };
  // The fifth part has no flow, and is there all the same.
  for (const part of [1, 2, 3, 4, 5]) run('run', 'flows', '--shard', `${part}/5`, '--out', `parts/${part}`);
  const all = merge('parts');
  assert.deepEqual([all.status, all.ok, all.planned, all.missing, all.flows], [1, false, 4, undefined, ['a passed', 'b passed', 'c failed', 'd passed']]);
  const page = readFileSync(join(dir, 'open-simulator-out/index.html'), 'utf8');
  assert.match(page, /<h1>3 of 4 flows passed<\/h1>/);
  assert.ok(page.includes('src="c/final.png"') && existsSync(join(dir, 'open-simulator-out/c/final.png')));
  assert.match(readFileSync(join(dir, 'open-simulator-out/junit.xml'), 'utf8'), /tests="4" failures="1"/);

  writeFileSync(join(dir, 'flows/c.yaml'), '- wait: 1');
  run('run', 'flows', '--shard', '3/5', '--out', 'parts/3');
  assert.equal(merge('parts').status, 0, 'the report of the failure before is gone');
  const less = merge('parts/1', 'parts/3', 'parts/4', 'parts/5');
  assert.deepEqual([less.status, less.missing, less.flows], [1, [2], ['a passed', 'c passed', 'd passed']]);
  assert.match(less.stderr, /3 of 4 flows passed\..*\n❌ Part 2 of 5 is missing/);
  assert.match(readFileSync(join(dir, 'open-simulator-out/index.html'), 'utf8'), /Part 2 of 5 is missing/);
  const junit = () => readFileSync(join(dir, 'open-simulator-out/junit.xml'), 'utf8');
  assert.match(junit(), /tests="4" failures="0" errors="1" skipped="0"/);
  assert.match(junit(), /<testcase name="Part 2 of 5"[^>]*>\n<error message="Part 2 of 5 is missing/);
  rmSync(join(dir, 'parts/2/b'), { recursive: true });
  const stopped = merge('parts');
  assert.deepEqual([stopped.status, stopped.flows[1]], [1, 'b missing']);
  assert.match(stopped.stderr, /Not passed: b \(never ran\)/);
  assert.match(junit(), /tests="4" failures="0" errors="1" skipped="0"/);
  assert.match(junit(), /<testcase name="b"[^>]*>\n<error message="It did not end: its machine stopped/);

  for (const part of [1, 2]) run('run', 'flows', '--shard', `${part}/2`, '--repeat', '2', '--out', `twice/${part}`);
  const twice = merge('twice');
  assert.deepEqual([twice.status, twice.planned, twice.flows.slice(0, 3)], [0, 8, ['a-run-1 passed', 'a-run-2 passed', 'b-run-1 passed']]);
  assert.equal(twice.repeats.length, 4);
  for (const [args, reason] of [[[], /takes the report folders/], [['flows'], /holds no part/], [['nowhere'], /no such folder/], [['parts', 'parts/1'], /both part 1 of 5/], [['parts/1', 'twice/2'], /different runs/], [['parts', '--out', 'parts/1'], /is one of the parts/]]) {
    const wrong = merge(...args);
    assert.equal(wrong.status, 2);
    assert.match(wrong.error, reason);
  }
  assert.ok(existsSync(join(dir, 'parts/1/part.json')) && existsSync(join(dir, 'parts/1/a/report.json')), 'a refused merge deletes nothing');
});

test('a flow that a stopped run never reached did not pass, whatever an earlier run said', { skip: process.platform === 'win32' }, async () => {
  const dir = newDir();
  writeFileSync(join(dir, 'a.yaml'), '- wait: 1');
  writeFileSync(join(dir, 'b.yaml'), '- wait: 1');
  assert.equal(cli(['run', 'a.yaml', 'b.yaml'], { cwd: dir }).status, 0);
  writeFileSync(join(dir, 'a.yaml'), '- wait: 60000');
  const child = spawn(process.execPath, [bin, 'run', 'a.yaml', 'b.yaml'], { cwd: dir });
  const ended = once(child, 'exit');
  let said = '';
  for await (const chunk of child.stdout) if ((said += chunk).includes('Ready') && !child.killed) child.kill('SIGINT');
  await ended;
  writeFileSync(join(dir, 'a.yaml'), '- wait: 1');
  const { stdout } = cli(['run', 'a.yaml', 'b.yaml', '--failed', '--json'], { cwd: dir });
  assert.deepEqual(JSON.parse(stdout).flows.map((f) => f.flow), ['a', 'b']);
});

test('junit.xml has one test for each flow, in the form that CI servers read', { skip: process.platform === 'darwin' && 'a Mac can start iOS' }, () => {
  const dir = newDir();
  const write = (name, flow) => writeFileSync(join(dir, name), flow);
  const file = join(dir, 'open-simulator-out', 'junit.xml');
  const xml = () => readFileSync(file, 'utf8');
  write('good.yaml', 'name: Tea & "cake"\nsteps:\n  - wait: 1');
  write('bad.yaml', '- open: "data:text/html,Hi"\n- type: { text: hunter22, into: "Key \\e <b>", timeout: 0 }\n- home');
  write('ios.yaml', 'target: ios\nsteps:\n  - wait: 1');

  assert.equal(cli(['run', 'good.yaml', 'bad.yaml', 'ios.yaml'], { cwd: dir }).status, 1);
  assert.match(xml(), /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<testsuites name="open-simulator" tests="3" failures="1" errors="1" skipped="0" time="\d+\.\d{3}">\n<testsuite /);
  assert.match(xml(), /<testcase name="Tea &amp; &quot;cake&quot;" classname="Desktop Chrome[^"]*" time="[\d.]+">\n<system-out>✅ wait/);
  assert.match(xml(), /<testcase name="bad"[^>]*>\n<failure message="Step 2, type: [^"]*Key \uFFFD &lt;b&gt;/);
  assert.match(xml(), /\[\[ATTACHMENT\|open-simulator-out\/bad\/final\.png\]\]/);
  assert.match(xml(), /<testcase name="ios" classname="ios"[^>]*>\n<error message="Apple ships/);
  assert.match(xml(), /On screen at the end:\n.*Hi/);
  assert.doesNotMatch(xml(), /hunter22|\x1b/);
  assert.ok(!existsSync(join(dir, 'open-simulator-out', 'bad', 'junit.xml')), 'a search for all of them must not count a test twice');

  assert.equal(cli(['run', 'good.yaml'], { cwd: dir }).status, 0);
  assert.match(xml(), /tests="1" failures="0" errors="0"/);
  assert.equal(cli(['run', 'ios.yaml'], { cwd: dir }).status, 3);
  assert.match(xml(), /tests="1" failures="0" errors="1"/);
});

test('a flow runs on every device it is given, each with a report of its own', () => {
  const dir = newDir();
  writeFileSync(join(dir, 'narrow.yaml'), `device: [Pixel 7, Desktop Chrome]\nsteps:\n  - open: 'data:text/html,<meta name=viewport content=width=device-width><style>@media(max-width:600px){p{display:none}}</style><p>Menu</p>'\n  - assertVisible: {text: Menu, timeout: 0}`);
  writeFileSync(join(dir, 'wait.yaml'), '- wait: 1');
  const run = (...args) => cli([...args, '--json'], { cwd: dir });
  const answer = (result) => JSON.parse(result.stdout);

  const result = run('run', 'narrow.yaml');
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(answer(result).flows.map((f) => [f.flow, f.ok]), [['Pixel-7', false], ['Desktop-Chrome', true]]);
  for (const f of answer(result).flows) assert.ok(f.device.includes(f.flow.replace('-', ' ')), f.device);
  assert.match(result.stderr, /1 of 2 devices passed\. Not passed: Pixel-7/);
  const page = readFileSync(join(dir, 'open-simulator-out', 'index.html'), 'utf8');
  assert.match(page, /<h1>1 of 2 devices passed/);
  for (const link of [...page.matchAll(/(?:href|src)="([^"]+)"/g)]) assert.ok(existsSync(join(dir, 'open-simulator-out', link[1])), link[1]);

  const flows = (...args) => answer(run('validate', ...args)).flows?.map((f) => [f.flow, f.device]);
  assert.deepEqual(flows('wait.yaml', '--device', 'Pixel 7, iPhone 15,Pixel 7'), [['Pixel-7', 'Pixel 7'], ['iPhone-15', 'iPhone 15']]);
  assert.deepEqual(flows('wait.yaml', 'narrow.yaml'), [['wait', undefined], ['narrow-Pixel-7', 'Pixel 7'], ['narrow-Desktop-Chrome', 'Desktop Chrome']]);
  assert.equal(flows('narrow.yaml', '--device', 'Pixel 7'), undefined, 'an option wins over the flow, and one device answers as before');

  for (const [args, reason] of [
    [['validate', 'wait.yaml', '--device', 'Pixel 7, Toaster'], /Toaster/],
    [['validate', 'wait.yaml', '--device', ' , '], /at least one device/],
    [['validate', '{"device": [], "steps": ["home"]}'], /a name or a list of names/],
    [['cloud', 'narrow.yaml', '--push'], /--push starts one run/],
    [['run', 'wait.yaml', '--target', 'android', '--serial', 'emulator-5554', '--device', 'pixel_7, pixel_9'], /--serial says which devices to use/],
  ]) {
    const wrong = run(...args);
    assert.equal(wrong.status, 2, wrong.stdout);
    assert.match(answer(wrong).error.message, reason);
  }
});

test('a simulator that does not start fails its flow, not the others, and leaves no old report', { skip: process.platform === 'darwin' && 'a Mac can start iOS' }, () => {
  const dir = newDir();
  writeFileSync(join(dir, 'good.yaml'), '- wait: 1');
  writeFileSync(join(dir, 'broken.yaml'), 'target: ios\nsteps:\n  - wait: 1');
  const run = (...flows) => cli(['run', ...flows, '--json'], { cwd: dir });
  const folder = join(dir, 'open-simulator-out', 'broken');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'report.json'), JSON.stringify({ target: 'browser', ok: true, steps: [] }));
  writeFileSync(join(folder, 'index.html'), 'passed');

  const result = run('broken.yaml', 'good.yaml');
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.flows.map((f) => [f.flow, f.ok]), [['broken', false], ['good', true]], result.stderr);
  assert.match(result.stderr, /broken: Apple ships/);
  assert.match(result.stderr, /1 of 2 flows passed\. Not passed: broken/);
  assert.equal(result.status, 3);
  const page = readFileSync(join(folder, 'index.html'), 'utf8');
  assert.notEqual(page, 'passed', 'the report of an earlier run is gone');
  assert.match(page, /Apple ships/);
  assert.equal(JSON.parse(readFileSync(join(folder, 'report.json'), 'utf8')).ok, false);
});

test('a machine that cannot run Android points to the cloud, not to a missing tool', () => {
  const env = { ...process.env, PATH: newDir(), ANDROID_HOME: '', ANDROID_SDK_ROOT: '' };
  const result = cli(['run', '- home', '--target', 'android', '--out', newDir()], { env });
  assert.equal(result.status, 3);
  assert.match(result.stderr, process.platform === 'linux' && !existsSync('/dev/kvm') ? /no \/dev\/kvm.* open-simulator cloud/ : /Android SDK is missing.* open-simulator cloud/);
});

test('a browser flow that opens no page is told so, and does not pass on an empty one', () => {
  const cwd = newDir();
  writeFileSync(join(cwd, 'login.yaml'), 'steps:\n  - tap: Sign in');
  for (const flow of ['["screenshot"]', 'login.yaml', '[{"run":{"when":{"target":"ios"},"steps":[{"open":"https://example.com"}]}},"tree"]']) {
    for (const args of [['run', flow], ['cloud', flow, '--repo', 'a/b']]) {
      const result = cli(args, { cwd });
      assert.equal(result.status, 2, result.stderr);
      assert.match(result.stderr, /no step opens a page.*such as open: /);
    }
  }
  assert.equal(cli(['validate', 'login.yaml'], { cwd }).status, 0, 'shared steps can be checked alone');
});

test('a wrong path to an app or a photo is told before the phone starts', () => {
  const cwd = newDir();
  writeFileSync(join(cwd, 'here.apk'), '');
  const run = (...args) => cli(['run', '--target', 'android', ...args], { cwd, env: { ...process.env, PATH: cwd, ANDROID_HOME: '', ANDROID_SDK_ROOT: '' } });
  for (const args of [['[{"install":"gone.apk"}]'], ['--app', 'gone.apk', '[{"launch":"a.b"}]'], ['[{"addMedia":"gone.png"}]']]) {
    const result = run(...args);
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /needs a file that is not there: gone\.(apk|png) \(looked in /);
  }
  assert.equal(run('[{"install":"here.apk"}]').status, 3, 'the file is there, only the emulator is not');
  assert.equal(cli(['validate', '[{"install":"gone.apk"}]', '--target', 'android'], { cwd }).status, 0, 'the app may not be built yet');
});

test('what did not pass comes first, on the page and in the summary of a GitHub job', () => {
  const dir = newDir();
  const summary = join(dir, 'summary.md');
  writeFileSync(summary, 'From an earlier command\n\n');
  mkdirSync(join(dir, 'flows'));
  for (const name of 'abcd') writeFileSync(join(dir, 'flows', `${name}.yaml`), name === 'c' ? '- open: "data:text/html,Hi"\n- assertVisible: {text: Bye, timeout: 0}' : '- wait: 1');
  const run = (...args) => cli(['run', 'flows', ...args], { cwd: dir, env: { ...process.env, GITHUB_STEP_SUMMARY: summary } });
  run();
  const page = readFileSync(join(dir, 'open-simulator-out/index.html'), 'utf8');
  const order = (text, link) => [...text.matchAll(link)].map((m) => m[1]);
  assert.deepEqual(order(page, /<\/strong> <a href="(.)\/index/g), ['c', 'a', 'b', 'd']);
  assert.match(page, /<h2>Not passed: 1<\/h2>[^]*<pre>step 2, assertVisible: [^]*<h2>Passed: 3<\/h2>/);
  assert.match(page, /src="c\/final\.png" alt="Final screen of c" width="\d{3,4}" height="\d{3,4}">/, 'the page does not jump while its pictures load');
  const text = readFileSync(summary, 'utf8');
  assert.match(text, /^From an earlier command\n\n### open-simulator: ❌ 3 of 4 flows passed\. Not passed: c\n/);
  assert.deepEqual(order(text, /^\*\*(.)\*\*$/gm), ['c', 'a', 'b', 'd'], 'each is there once');
  assert.match(text, /assertVisible[^]*<details><summary>Passed: 3<\/summary>\n\n\*\*a/);

  writeFileSync(summary, '');
  run('--tag', 'none');
  assert.equal(readFileSync(summary, 'utf8'), '', 'nothing ran');
  writeFileSync(join(dir, 'flows/c.yaml'), '- wait: 1');
  run();
  assert.doesNotMatch(readFileSync(join(dir, 'open-simulator-out/index.html'), 'utf8'), /Not passed/);
  assert.match(readFileSync(summary, 'utf8'), /^### open-simulator: ✅ 4 of 4 flows passed\n/);
});

test('several flows share one page, and the page of an earlier run does not stay', () => {
  const dir = newDir();
  writeFileSync(join(dir, 'good.yaml'), '- wait: 1');
  writeFileSync(join(dir, 'bad <b>.yaml'), '- open: "data:text/html,Hi"\n- assertVisible: {text: Nothing <i>, timeout: 0}');
  const out = join(dir, 'open-simulator-out');
  const page = () => readFileSync(join(out, 'index.html'), 'utf8');
  assert.equal(cli(['run', 'good.yaml'], { cwd: dir }).status, 0);
  assert.match(page(), /<h1>Passed on browser/);

  const result = cli(['run', 'good.yaml', 'bad <b>.yaml'], { cwd: dir });
  assert.equal(result.status, 1);
  assert.match(page(), /<h1>1 of 2 flows passed/);
  assert.ok(!existsSync(join(out, 'report.json')) && !existsSync(join(out, 'final.png')), 'nothing of the earlier run is left');
  assert.match(page(), /Nothing &lt;i&gt;/, 'the reason is there, as text');
  const links = [...page().matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => decodeURI(m[1]));
  assert.ok(links.length >= 4);
  for (const link of links) assert.ok(existsSync(join(out, link)), link);
});

test('a cloud run without a GitHub repository is a wrong request that says what to pass', () => {
  const dir = newDir();
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'pipe' });
  // An unreachable GitHub: a request that gets that far ends with 4 and never leaves this machine.
  const env = { ...process.env, GITHUB_TOKEN: '', GH_TOKEN: '', PATH: join(dir, 'bin'), GIT_CEILING_DIRECTORIES: tmpdir() };
  mkdirSync(env.PATH);
  symlinkSync(execFileSync('which', ['git'], { encoding: 'utf8' }).trim(), join(env.PATH, 'git'));
  const ask = () => cli(['cloud', '- home', '--target', 'android'], { cwd: dir, env });
  for (const prepare of [() => {}, () => git('init', '-q'), () => git('remote', 'add', 'origin', 'https://gitlab.com/me/app.git'), () => git('remote', 'set-url', 'origin', 'git@gitlab.example.org:me/app.git')]) {
    prepare();
    const result = ask();
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /--repo owner\/name/);
  }
  for (const address of ['https://github.com/me/app.git', 'git@github.com:me/app.git', 'git@github-work:me/gitlab-tools', 'http://proxy@127.0.0.1:1234/git/me/gitlab.app', 'https://user:token@github.com/gitlab/app']) {
    git('remote', 'set-url', 'origin', address);
    assert.equal(ask().status, 4, address);
  }
});

test('a second run does not touch the report folder of one that is still going', async () => {
  const cwd = newDir();
  const run = (steps, ...more) => [bin, 'run', JSON.stringify(steps), ...more];
  const first = spawn(process.execPath, run([{ open: 'data:text/html,<h1>First</h1>' }, { screenshot: 'one' }, { wait: 4000 }]), { cwd, stdio: 'ignore' });
  const ended = new Promise((resolve) => first.on('close', resolve));
  const picture = join(cwd, 'open-simulator-out', '02-one.png');
  for (let i = 0; i < 150 && !existsSync(picture); i++) await sleep(100);
  assert.ok(existsSync(picture));

  const second = spawnSync(process.execPath, run([{ wait: 0 }]), { cwd, encoding: 'utf8' });
  assert.equal(second.status, 2);
  assert.match(second.stderr, /another run \(process \d+\) is writing its report to open-simulator-out. Pass --out <dir>/);
  assert.equal(spawnSync(process.execPath, run([{ wait: 0 }], '--out', 'other'), { cwd }).status, 0);

  assert.equal(await ended, 0);
  assert.ok(existsSync(picture));
  // The folder is free again, also after a run that was killed.
  const killed = spawn(process.execPath, run([{ wait: 60_000 }]), { cwd, stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((resolve) => killed.stdout.once('data', resolve));
  killed.kill('SIGKILL');
  await new Promise((resolve) => killed.on('close', resolve));
  assert.equal(spawnSync(process.execPath, run([{ wait: 0 }]), { cwd }).status, 0);
});

test('a report folder that cannot be written stops the run before anything starts', () => {
  const cwd = newDir();
  writeFileSync(join(cwd, 'taken'), '');
  const result = cli(['run', '[{"wait":0}]', '--out', 'taken'], { cwd });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /cannot write the report to taken: .* Pass --out <dir>/);
  assert.doesNotMatch(result.stdout, /Ready/);
});

test('the summary shows texts that look like tags, and says when a run was cancelled', () => {
  const step = { action: 'assertVisible', text: 'x', ok: false, ms: 1, error: '"x" not on screen. Visible: a|b C:\\|d <b>Sale</b> &lt;' };
  const report = { ok: false, state: 'cancelled', target: 'browser', device: 'Desktop Chrome', steps: [step] };
  assert.match(toMarkdown(report), /❌ cancelled on browser/);
  assert.ok(toMarkdown(report).includes(String.raw`Visible: a\|b C:\\\|d &lt;b>Sale&lt;/b> &amp;lt;`), 'an even number of backslashes before a | would end the cell');
  assert.match(toMarkdown({ ...report, state: undefined }), /❌ failed on browser/);
  const again = { ...report, steps: [{ action: 'tap', text: 'Refresh', ok: false, retried: true, error: 'x', ms: 1 }] };
  assert.match(toMarkdown(again), /\| 🔁 \| tap \{"text":"Refresh"\} \|/);
});

test('a run goes on when nobody reads its output any more', async () => {
  const cwd = newDir();
  const child = spawn(process.execPath, [bin, 'run', '[{"wait":300},{"wait":300},{"wait":0}]'], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  const ended = new Promise((resolve) => child.on('close', resolve));
  await new Promise((resolve) => child.stdout.once('data', resolve));
  child.stdout.destroy();
  child.stderr.destroy();
  assert.equal(await ended, 0);
  const report = JSON.parse(readFileSync(join(cwd, 'open-simulator-out', 'report.json'), 'utf8'));
  assert.deepEqual([report.state, report.steps.length], ['passed', 3]);
});

test('a folder stands for the flows in it', () => {
  const dir = newDir();
  const flows = join(dir, 'flows');
  mkdirSync(join(flows, 'more.yaml'), { recursive: true });
  writeFileSync(join(flows, 'b.yml'), '- wait: 1');
  const run = (...args) => cli([...args, '--json'], { cwd: dir });
  assert.deepEqual(JSON.parse(run('validate', 'flows').stdout).flows.map((f) => f.flow), ['b'], 'one file gives the same answer as several');
  writeFileSync(join(flows, 'a.json'), '[{"wait": 1}]');
  writeFileSync(join(flows, 'notes.txt'), 'not a flow');

  const result = run('run', 'flows');
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.flows.map((f) => [f.flow, f.ok]), [['a', true], ['b', true]]);
  assert.ok(existsSync(join(dir, report.flows[1].folder, 'index.html')));

  mkdirSync(join(dir, 'empty'));
  const empty = run('run', 'empty');
  assert.equal(empty.status, 2);
  assert.match(JSON.parse(empty.stdout).error.message, /the folder empty has no/);
  assert.match(JSON.parse(run('convert', 'flows').stdout).error.message, /no such file: flows/);
});

test('init in a subfolder puts the workflow where GitHub reads it', () => {
  const dir = realpathSync(newDir());
  const inner = join(dir, 'apps', 'web');
  mkdirSync(inner, { recursive: true });
  const workflow = join('.github', 'workflows', 'open-simulator.yml');
  assert.equal(cli(['init'], { cwd: inner }).status, 0);
  assert.ok(existsSync(join(inner, workflow)), 'without a repository it stays in this folder');
  rmSync(join(inner, '.github'), { recursive: true });

  mkdirSync(join(dir, '.git'));
  const result = cli(['init'], { cwd: inner });
  assert.ok(existsSync(join(dir, workflow)), result.stderr);
  assert.ok(!existsSync(join(inner, '.github')));
  assert.ok(result.stdout.includes(join(dir, workflow)), 'it says where the file is');
});

test('setup installs the browser that the flow needs, and so does the action', () => {
  const dir = newDir();
  writeFileSync(join(dir, 'engine.yaml'), 'engine: firefox\nsteps:\n  - wait: 1');
  writeFileSync(join(dir, 'device.yaml'), 'device: iPhone 15\nsteps:\n  - wait: 1');
  // Without a package manager or a download server it stops right after it chose.
  const env = { ...process.env, PATH: dir, PLAYWRIGHT_DOWNLOAD_HOST: 'http://127.0.0.1:1', PLAYWRIGHT_BROWSERS_PATH: join(dir, 'browsers') };
  const chosen = (...args) => /^Installing (\w+)/m.exec(cli(['setup', ...args], { cwd: dir, env }).stdout)?.[1];
  assert.equal(chosen('engine.yaml'), 'firefox');
  assert.equal(chosen('device.yaml'), 'webkit');
  assert.equal(chosen('--device=', '--engine=', '--', '[{"wait": 1}]'), 'chromium');
  assert.equal(chosen('--engine=webkit', '--', 'engine.yaml'), 'webkit', 'an option wins over the flow');
  assert.equal(chosen('--device=iPhone 15, Pixel 7', '--', '[{"wait": 1}]'), 'webkit', 'the first of several devices');
  assert.equal(chosen('--device=iPhone 15, Pixel 7'), 'webkit');
  assert.equal(cli(['setup', '--target=ios', '--', '- wait: 1']).status, 2);
  assert.match(cli(['setup', 'chrom']).stderr, /unknown engine "chrom"/);

  const install = parse(readFileSync(join(root, 'action.yml'), 'utf8')).runs.steps.find((s) => s.name === 'Install the browser');
  assert.match(install.run, / setup .*-- "\$FLOW"$/);
  assert.equal(install.env.FLOW, '${{ inputs.flow }}');
});

test('the action installs everything before it starts an iPhone, which keeps the Mac busy', () => {
  const names = parse(readFileSync(join(root, 'action.yml'), 'utf8')).runs.steps.map((s) => s.name);
  const start = names.indexOf('Start the iPhone');
  assert.ok(start > 0);
  for (const name of ['Install open-simulator', 'Check the request', 'Install AXe']) assert.ok(names.indexOf(name) >= 0 && names.indexOf(name) < start, name);
});

test('a Chromium that is already here is used when none can be installed', { skip: process.platform !== 'linux' }, () => {
  const dir = newDir();
  const real = process.env.OPEN_SIMULATOR_BROWSER_PATH || findBrowser('chromium');
  const blocked = { ...process.env, PATH: dir, PLAYWRIGHT_DOWNLOAD_HOST: 'http://127.0.0.1:1', PLAYWRIGHT_BROWSERS_PATH: join(dir, 'browsers') };
  const setup = (engine, path) => cli(['setup', engine], { cwd: dir, env: { ...blocked, OPEN_SIMULATOR_BROWSER_PATH: path } });
  const chromium = setup('chromium', real);
  assert.equal(chromium.status, 0, chromium.stderr);
  assert.ok(chromium.stdout.includes(`${real} is here and works`));
  assert.notEqual(setup('chromium', '/bin/false').status, 0, 'one that does not start is no help');
  assert.notEqual(setup('firefox', real).status, 0, 'the path is one of Chromium');
});

test('Chromium of another Playwright version is found, the newest first', { skip: process.platform !== 'linux' }, () => {
  const dir = newDir();
  const add = (path) => (mkdirSync(join(dir, path), { recursive: true }), writeFileSync(join(dir, path, 'chrome'), ''));
  const find = () => {
    const code = `import('${new URL('../src/drivers/installed.js', import.meta.url)}').then((m) => console.log(m.otherChromiums().join()))`;
    const env = { ...process.env, PLAYWRIGHT_BROWSERS_PATH: dir };
    return execFileSync(process.execPath, ['-e', code], { env, encoding: 'utf8' }).trim();
  };
  assert.equal(find(), '');
  add('chromium-999/chrome-linux');
  assert.equal(find(), join(dir, 'chromium-999/chrome-linux/chrome'));
  add('chromium-1243/chrome-linux64');
  assert.equal(find(), [join(dir, 'chromium-1243/chrome-linux64/chrome'), join(dir, 'chromium-999/chrome-linux/chrome')].join());
});

test('system libraries whose download gets stuck are asked for again, and nothing is done when all are there', { skip: process.platform !== 'linux' }, async (t) => {
  const dir = newDir();
  const log = join(dir, 'log');
  const cli = join(dir, 'cli.cjs');
  const state = join(dir, 'state');
  writeFileSync(cli, `const fs = require('fs');
    const [, , command, , dry] = process.argv;
    if (dry && fs.existsSync(${JSON.stringify(state)})) console.log('All system dependencies are installed.');
    else if (dry) { console.log('Missing system dependencies (2):\\n  libone\\n  libtwo1.0-0'); process.exitCode = 1; }
    else fs.appendFileSync(${JSON.stringify(log)}, command + '\\n');`);
  const script = (name, text) => writeFileSync(join(dir, name), `#!/bin/sh\n${text}\n`, { mode: 0o755 });
  script('sudo', 'shift; exec "$@"');
  // The first download stands still.
  script('apt-get', `echo "apt $*" >> ${log}; case "$*" in *download-only*) [ "$(grep -c download-only ${log})" -gt 1 ] || exec sleep 20;; esac`);
  const before = { PATH: process.env.PATH, CI: process.env.CI, RUNNER_ENVIRONMENT: process.env.RUNNER_ENVIRONMENT };
  t.after(() => {
    for (const [name, value] of Object.entries(before)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  });
  Object.assign(process.env, { PATH: `${dir}:${before.PATH}`, CI: 'true', RUNNER_ENVIRONMENT: 'self-hosted' });
  const told = [];
  const mirrors = join(dir, 'mirrors');
  const servers = ['http://azure.example/ubuntu/\tpriority:1\n', 'https://archive.example/ubuntu/\tpriority:2\n'];
  writeFileSync(mirrors, servers.join(''));
  const install = () => setupBrowser('webkit', { cli, mirrors, libraryTimes: [1, 5, 5], onStatus: (s) => told.push(s) });

  await install();
  const download = 'apt -o Acquire::http::Timeout=20 -o Acquire::Retries=3 install -y --no-install-recommends --download-only libone libtwo1.0-0';
  assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n'), ['apt -o Acquire::http::Timeout=20 -o Acquire::Retries=3 update', download, download, 'install-deps', 'install']);
  assert.deepEqual(told, ['The download of system libraries for webkit got stuck. Trying again (2 of 3)']);

  assert.equal(readFileSync(mirrors, 'utf8'), servers.join(''), "a user's own computer keeps its servers");

  // GitHub's machines are thrown away, so there the server that stands still is left out.
  writeFileSync(log, '');
  process.env.RUNNER_ENVIRONMENT = 'github-hosted';
  await install();
  assert.equal(readFileSync(mirrors, 'utf8'), servers[1]);
  assert.equal(told.at(-1), 'Leaving out http://azure.example/ubuntu/, asking https://archive.example/ubuntu/');
  writeFileSync(log, '');
  await install();
  assert.equal(readFileSync(mirrors, 'utf8'), servers[1], 'the last server stays');

  writeFileSync(state, '');
  writeFileSync(log, '');
  await install();
  assert.equal(readFileSync(log, 'utf8'), 'install\n');
});

test('a browser download that gets stuck is stopped with all it started, and tried again', async () => {
  const dir = newDir();
  const log = join(dir, 'log');
  const cli = join(dir, 'cli.cjs');
  // The first download hangs in a program of its own, which keeps the output open, as Playwright's does.
  writeFileSync(cli, `const fs = require('fs');
    if (process.argv[2] === 'install-deps') { console.log('All system dependencies are installed.'); process.exit(0); }
    const tries = fs.existsSync(${JSON.stringify(log)}) ? fs.readFileSync(${JSON.stringify(log)}, 'utf8').trim().split('\\n').length : 0;
    if (tries >= Number(process.env.STUCK_TIMES)) { console.log('done'); process.exit(0); }
    const child = require('child_process').spawn('sleep', ['30'], { stdio: 'inherit' });
    fs.appendFileSync(${JSON.stringify(log)}, child.pid + '\\n');
    setTimeout(() => {}, 30000);`);
  const told = [];
  const install = () => setupBrowser('firefox', { cli, idle: 700, onStatus: (s) => told.push(s) });
  const started = Date.now();
  process.env.STUCK_TIMES = '1';
  try {
    await install();
    assert.match(told.join(), /got stuck. Trying again \(2 of 3\)/);
    process.env.STUCK_TIMES = '9';
    await assert.rejects(install(), /got stuck: no output for 0.7s/);
  } finally {
    delete process.env.STUCK_TIMES;
  }
  assert.ok(Date.now() - started < 15_000, 'nothing waits for the hanging program');
  const running = () => readFileSync(log, 'utf8').trim().split('\n').filter((pid) => {
    try {
      return !/^State:\s+Z/m.test(readFileSync(`/proc/${pid}/status`, 'utf8'));
    } catch {
      return false;
    }
  });
  // A killed program closes its output a moment before the system counts it as gone.
  for (let i = 0; i < 20 && running().length; i++) await sleep(100);
  assert.deepEqual(running(), []);
});
