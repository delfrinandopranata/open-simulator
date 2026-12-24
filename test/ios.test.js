import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { IosDriver } from '../src/drivers/ios.js';

const saved = { PATH: process.env.PATH, HOME: process.env.HOME };
let dir;
let app;

/** A stand-in `xcrun` whose app is a real process, and an `axe` whose tap ends it. */
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'os-ios-'));
  app = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']);
  const script = async (name, body) => {
    await writeFile(join(dir, name), `#!${process.execPath}\n${body}`);
    await chmod(join(dir, name), 0o755);
  };
  await script('xcrun', `if (process.argv[3] === 'launch') console.log('com.example.demo: ${app.pid}');
if (process.argv[3] === 'get_app_container') console.log(process.env.FAKE_CONTAINER);`);
  await script('axe', `if (process.argv[2] === 'tap') process.kill(${app.pid}, 'SIGKILL');`);
  await mkdir(join(dir, 'Library/Logs/DiagnosticReports'), { recursive: true });
  process.env.PATH = `${dir}:${saved.PATH}`;
  process.env.HOME = dir;
});
afterEach(() => {
  app.kill('SIGKILL');
  Object.assign(process.env, saved);
});

const crashReport = (pid, said) =>
  writeFile(
    join(dir, `Library/Logs/DiagnosticReports/Demo-${pid}.ips`),
    `{"app_name":"Demo"}\n${JSON.stringify({ pid, exception: { type: 'EXC_BREAKPOINT', signal: 'SIGTRAP' }, asi: { 'libswiftCore.dylib': [said] } }, null, 2)}`,
  );
const newDriver = () => Object.assign(new IosDriver(), { udid: 'FAKE', device: 'Fake iPhone' });

test('a crash of the iOS app is reported once, with the reason of that app only', async () => {
  await crashReport(1, 'Fatal error: another app');
  await crashReport(app.pid, 'Demo/App.swift:9: Fatal error: no user');
  const driver = newDriver();
  await driver.launch('com.example.demo');
  assert.equal(await driver.takeCrash(), undefined);
  await driver.tap(1, 1);
  await new Promise((resolve) => (app.signalCode ? resolve() : app.once('exit', resolve)));
  assert.deepEqual(await driver.takeCrash(), {
    app: 'com.example.demo',
    text: 'Demo/App.swift:9: Fatal error: no user; EXC_BREAKPOINT (SIGTRAP)',
  });
  assert.equal(await driver.takeCrash(), undefined);
});

test('launch fails when the iOS app closes right away', async () => {
  await crashReport(app.pid, 'Fatal error: no server');
  app.kill('SIGKILL');
  await assert.rejects(newDriver().launch('com.example.demo'), /closed right after it opened: Fatal error: no server/);
});

test('a fresh launch empties the folders of that app, and nothing else', async () => {
  const data = join(dir, 'FAKE/data/Containers/Data/Application/A1');
  await mkdir(join(data, 'Documents/notes'), { recursive: true });
  await writeFile(join(data, 'Documents/notes/a.txt'), 'old');
  await writeFile(join(data, '.metadata.plist'), 'kept');
  process.env.FAKE_CONTAINER = data;
  await newDriver().launch('com.example.demo', { fresh: true });
  assert.deepEqual(await readdir(join(data, 'Documents')), []);
  assert.equal(await readFile(join(data, '.metadata.plist'), 'utf8'), 'kept');
  process.env.FAKE_CONTAINER = join(dir, 'Library');
  await assert.rejects(newDriver().launch('com.example.demo', { fresh: true }), /could not find the data/);
  assert.deepEqual(await readdir(join(dir, 'Library')), ['Logs']);
});
