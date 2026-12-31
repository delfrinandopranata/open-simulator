import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { IosDriver } from '../src/drivers/ios.js';
import { keptName, startEarly, UNNEEDED } from '../src/drivers/ios-start.js';

/** A Mac with one iPhone, which hangs while its services are off if `hangs` is set. */
async function fakeMac(t, { hangs }) {
  const dir = await mkdtemp(join(tmpdir(), 'os-mac-'));
  const list = { devices: { 'com.apple.CoreSimulator.SimRuntime.iOS-26-5': [{ name: 'iPhone 17', udid: 'FAKE', state: 'Shutdown', isAvailable: true }] } };
  const program = async (name, body) => {
    await writeFile(join(dir, name), `#!${process.execPath}\nconst fs = require('node:fs');\nconst args = process.argv.slice(2).join(' ');\nfs.appendFileSync(${JSON.stringify(join(dir, 'calls'))}, args + '\\n');\n${body}`);
    await chmod(join(dir, name), 0o755);
  };
  await program(
    'xcrun',
    `if (args.includes('list devices')) console.log(${JSON.stringify(JSON.stringify(list))});
if (args.includes('bootstatus') && ${hangs} && fs.existsSync(${JSON.stringify(join(dir, 'services-FAKE/disabled.plist'))})) setTimeout(() => {}, 60_000);`,
  );
  const frame = { x: 0, y: 0, width: 100, height: 100 };
  // The one of a Mac copies without taking space; this one has no such option.
  await program('cp', 'fs.cpSync(...process.argv.slice(3), { recursive: true });');
  await program('axe', `if (args.includes('describe-ui')) console.log(${JSON.stringify(JSON.stringify([{ AXLabel: 'Home', frame, children: [{ AXLabel: 'Maps', frame }] }]))});`);
  const saved = { PATH: process.env.PATH, HOME: process.env.HOME, OPEN_SIMULATOR_KEEP: undefined, OPEN_SIMULATOR_KEPT: undefined, OPEN_SIMULATOR_STARTED: undefined, GITHUB_ENV: process.env.GITHUB_ENV, GITHUB_OUTPUT: process.env.GITHUB_OUTPUT, ImageOS: process.env.ImageOS, ImageVersion: process.env.ImageVersion, OPEN_SIMULATOR_ALL_SERVICES: process.env.OPEN_SIMULATOR_ALL_SERVICES, RUNNER_ENVIRONMENT: process.env.RUNNER_ENVIRONMENT };
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.assign(process.env, { PATH: `${dir}:${saved.PATH}`, RUNNER_ENVIRONMENT: 'github-hosted', HOME: dir });
  Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' });
  t.after(() => {
    Object.defineProperty(process, 'platform', platform);
    for (const [name, value] of Object.entries(saved)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  });
  return {
    dir,
    driver: new IosDriver({ servicesFolder: join(dir, 'services-'), quietTimeout: hangs ? 1_000 : 30_000 }),
    boots: async () => (await readFile(join(dir, 'calls'), 'utf8')).split('\n').filter((call) => /bootstatus|shutdown|erase/.test(call)),
  };
}

test('an iPhone that hangs without its services is started again with them', async (t) => {
  const { driver, boots } = await fakeMac(t, { hangs: true });
  await driver.start();
  assert.deepEqual(await boots(), ['simctl bootstatus FAKE -b', 'simctl shutdown FAKE', 'simctl bootstatus FAKE -b']);
  assert.ok(driver.timings.failedStartMs >= 1_000);
});

test('an iPhone that starts without its services starts once', async (t) => {
  const { driver, boots } = await fakeMac(t, { hangs: false });
  await driver.start();
  assert.deepEqual(await boots(), ['simctl bootstatus FAKE -b']);
  assert.equal(driver.timings.failedStartMs, undefined);
});

test('the services stay on that apps freeze without, or that iOS cannot start without', () => {
  for (const name of ['assistantd', 'biomed', 'dmd', 'sleepd', 'diagnosticd']) assert.ok(!UNNEEDED.includes(`com.apple.${name}`), name);
});

const GITHUB = { RUNNER_ENVIRONMENT: 'github-hosted', ImageOS: 'macos26', ImageVersion: '20261215.1' };

test('only a new iPhone on a machine of GitHub is kept, by the version of that machine', () => {
  const sim = { udid: 'FAKE', state: 'Shutdown' };
  assert.equal(keptName(sim, GITHUB), 'open-simulator-iphone-6-macos26-20261215.1-FAKE');
  assert.equal(keptName({ ...sim, lastBootedAt: '2026-12-29T16:00:00Z' }, GITHUB), undefined, 'somebody used it');
  assert.equal(keptName({ ...sim, state: 'Booted' }, GITHUB), undefined);
  assert.equal(keptName(sim, { ...GITHUB, RUNNER_ENVIRONMENT: 'self-hosted' }), undefined);
  assert.equal(keptName(sim, { ...GITHUB, OPEN_SIMULATOR_ALL_SERVICES: 'true' }), undefined);
});

test('an iPhone is kept after its first start, but not with an app of somebody on it', async (t) => {
  for (const app of [false, true]) {
    const { dir, driver, boots } = await fakeMac(t, { hangs: false });
    const data = join(dir, 'Library/Developer/CoreSimulator/Devices/FAKE/data');
    await mkdir(join(data, 'Containers/Bundle/Application', app ? 'ABC' : ''), { recursive: true });
    await writeFile(join(data, 'settings'), 'started');
    const keep = join(dir, 'kept', 'data');
    process.env.OPEN_SIMULATOR_KEEP = keep;
    delete process.env.OPEN_SIMULATOR_STARTED;
    await driver.start();
    await assert.rejects(readdir(keep), /ENOENT/, 'the flow did not start it as the first one');
    process.env.OPEN_SIMULATOR_STARTED = 'FAKE';
    await driver.start();
    if (app) await assert.rejects(readdir(keep), /ENOENT/);
    else assert.equal(await readFile(join(keep, 'settings'), 'utf8'), 'started');
    assert.deepEqual((await boots()).slice(-3), ['simctl bootstatus FAKE -b', 'simctl shutdown FAKE', 'simctl bootstatus FAKE -b'], 'it is off while it is copied');
  }
});

test('a kept iPhone that does not start is erased, and then starts as a new one', async (t) => {
  const { driver, boots } = await fakeMac(t, { hangs: true });
  process.env.OPEN_SIMULATOR_KEPT = 'FAKE';
  await driver.start();
  assert.deepEqual(await boots(), ['simctl bootstatus FAKE -b', 'simctl shutdown FAKE', 'simctl erase FAKE', 'simctl bootstatus FAKE -b']);
});

test('the files of a kept iPhone take the place of those of the new one before it starts', async (t) => {
  const { dir } = await fakeMac(t, { hangs: false });
  const folder = join(dir, 'Library/Developer/CoreSimulator/Devices/FAKE');
  Object.assign(process.env, GITHUB, { GITHUB_ENV: join(dir, 'env'), GITHUB_OUTPUT: join(dir, 'output') });
  const start = (file) => startEarly('iPhone 17', file, { folder: join(dir, 'services-') });
  const said = t.mock.method(console, 'log', () => {});
  const settings = () => readFile(join(folder, 'data/settings'), 'utf8');
  await mkdir(join(folder, 'data'), { recursive: true });
  await writeFile(join(folder, 'data/settings'), 'new');
  await writeFile(join(dir, 'zstd'), '#!/bin/sh\ncat "$2"\n', { mode: 0o755 });

  await start(join(dir, 'missing'));
  assert.equal(said.mock.callCount(), 0);
  assert.equal(await settings(), 'new');
  await writeFile(join(dir, 'broken'), 'no archive');
  await start(join(dir, 'broken'));
  assert.match(said.mock.calls[0].arguments[0], /starts as a new one, because/);
  assert.equal(await settings(), 'new');
  assert.doesNotMatch(await readFile(join(dir, 'env'), 'utf8'), /KEPT/);

  await mkdir(join(dir, 'old/data'), { recursive: true });
  await writeFile(join(dir, 'old/data/settings'), 'kept');
  await promisify(execFile)('tar', ['-cf', join(dir, 'kept.tar'), '-C', join(dir, 'old'), 'data']);
  await start(join(dir, 'kept.tar'));
  assert.equal(await settings(), 'kept');
  assert.deepEqual(await readdir(folder), ['data'], 'nothing is left over');
  assert.match(await readFile(join(dir, 'env'), 'utf8'), /OPEN_SIMULATOR_KEPT=FAKE\nOPEN_SIMULATOR_STARTED=FAKE\n$/);
  await promisify(execFile)(process.execPath, [fileURLToPath(new URL('../src/drivers/ios-start.js', import.meta.url)), 'name', 'iPhone 17,iPhone 16']);
  assert.match(await readFile(join(dir, 'output'), 'utf8'), /^name=open-simulator-iphone-6-macos26-20261215\.1-FAKE\n/);
});
