import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { IosDriver } from '../src/drivers/ios.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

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
  await script('sqlite3', `require('node:fs').appendFileSync(process.env.HOME + '/calls.txt', 'sqlite3 ' + process.argv.slice(4).join(' ') + '\\n');`);
  await script('plutil', `const [, , , key, , file] = process.argv;
if (key === 'xml1') {
  const from = process.argv[6] === '-' ? 0 : process.argv[6];
  if (from === 0 || require('node:fs').existsSync(from)) process.stdout.write(require('node:fs').readFileSync(from));
  process.exit();
}
const old = file.startsWith('/there');
console.log({ CFBundleIdentifier: 'com.example.demo', CFBundleShortVersionString: old ? '1.9' : file.match(/[\\d.]*\\d(?=\\.app)/)?.[0] ?? '1', CFBundleVersion: old ? '4' : '5' }[key]);`);
  await script('xcrun', `require('node:fs').appendFileSync(process.env.HOME + '/calls.txt', process.argv.slice(3).join(' ') + '\\n');
if (process.argv[3] === 'launch') {
  console.log('com.example.demo: ${app.pid}');
  const errors = process.argv.find((a) => a.startsWith('--stderr=')).slice(9);
  require('node:fs').writeFileSync(process.env.HOME + '/Library/Developer/CoreSimulator/Devices/FAKE/data' + errors, process.env.FAKE_ERRORS ?? '');
}
if (process.argv[3] === 'location') require('node:fs').writeFileSync(process.env.HOME + '/location', process.argv.slice(4).join(' '));
if (process.argv[3] === 'spawn' && process.argv[5] === 'log') console.log(process.env.FAKE_LOG);
if (process.argv[3] === 'push') require('node:fs').writeFileSync(process.env.HOME + '/push.json', require('node:fs').readFileSync(0));
if (process.argv[3] === 'ui' && process.argv.length === 6) console.log(process.argv[5] === 'appearance' ? 'light' : 'medium');
if (process.argv[3] === 'get_app_container') console.log((process.argv[6] === 'data' && process.env.FAKE_DATA) || (process.env.FAKE_CONTAINER ?? ''));
if (process.argv[5] === 'defaults') {
  // iOS writes to disk only after it was asked a second time.
  const { appendFileSync, readFileSync, writeFileSync } = require('node:fs');
  const [file, asked] = [process.argv[7], process.env.HOME + '/asked.txt'];
  appendFileSync(asked, file + '\\n');
  if (process.env.FAKE_DATA) console.log('<key>starts</key>2');
  if (process.env.FAKE_DATA && readFileSync(asked, 'utf8').split(file + '\\n').length > 2) writeFileSync(file + '.plist', '<key>starts</key>2\\n');
}
if (process.argv[3] === 'install' && process.env.FAKE_DATA) require('node:fs').copyFileSync(process.env.FAKE_DATA + '/Library/Preferences/com.example.demo.plist', process.env.HOME + '/kept.txt');`);
  await script('axe', `if (process.argv[2] === 'tap') process.kill(${app.pid}, 'SIGKILL');`);
  await mkdir(join(dir, 'Library/Logs/DiagnosticReports'), { recursive: true });
  await mkdir(join(dir, 'Library/Developer/CoreSimulator/Devices/FAKE/data/tmp'), { recursive: true });
  process.env.PATH = `${dir}:${saved.PATH}`;
  process.env.HOME = dir;
});
afterEach(() => {
  app.kill('SIGKILL');
  Object.assign(process.env, saved);
  for (const name of ['FAKE_ERRORS', 'FAKE_LOG', 'FAKE_CONTAINER', 'FAKE_DATA']) delete process.env[name];
});

const crashReport = (pid, said) =>
  writeFile(
    join(dir, `Library/Logs/DiagnosticReports/Demo-${pid}.ips`),
    `{"app_name":"Demo"}\n${JSON.stringify({ pid, exception: { type: 'EXC_BREAKPOINT', signal: 'SIGTRAP' }, asi: { 'libswiftCore.dylib': [said] } }, null, 2)}`,
  );
const newDriver = () => Object.assign(new IosDriver(), { udid: 'FAKE', device: 'Fake iPhone' });

test('the location goes to the simulator, latitude first', async () => {
  await newDriver().setLocation(-6.2, 106.8);
  assert.equal(await readFile(join(dir, 'location'), 'utf8'), 'FAKE set -6.2,106.8');
});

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

test('an app that iOS ends in the background did not crash', async () => {
  const closed = async (home) => {
    const driver = Object.assign(newDriver(), { crashPatience: 0 });
    await driver.launch('com.example.demo');
    if (home) await driver.home();
    return driver;
  };
  const [behind, inFront] = [await closed(true), await closed(false)];
  app.kill('SIGKILL');
  await new Promise((resolve) => app.once('exit', resolve));
  assert.equal(await behind.takeCrash(), undefined);
  assert.match((await inFront.takeCrash()).text, /left no crash report/);
});

test('an app that comes back is not ended, and its last words still count', async () => {
  const launches = async () => (await readFile(join(dir, 'calls.txt'), 'utf8')).split('\n').filter((line) => line.startsWith('launch') || line.startsWith('--'));
  process.env.FAKE_ERRORS = 'Demo/App.swift:29: Fatal error: on purpose\n';
  const driver = newDriver();
  await driver.launch('com.example.demo');
  assert.match((await launches())[0], /--terminate-running-process/);
  await driver.home();
  process.env.FAKE_ERRORS = '';
  await driver.launch('com.example.demo', { restart: false });
  assert.doesNotMatch((await launches())[1], /--terminate-running-process/);
  await driver.background(1);
  assert.doesNotMatch((await launches())[2], /--terminate-running-process/);
  await driver.tap(1, 1);
  await new Promise((resolve) => (app.signalCode ? resolve() : app.once('exit', resolve)));
  assert.equal((await driver.takeCrash()).text, 'Demo/App.swift:29: Fatal error: on purpose');
  await driver.stop();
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
  assert.deepEqual((await readdir(join(dir, 'Library'))).sort(), ['Developer', 'Logs']);
});

test('assertNoSecrets looks into the files of the app that the flow opened', async () => {
  const folder = join(dir, 'Demo.app');
  await mkdir(folder);
  await writeFile(join(folder, 'main.jsbundle'), 'const DB="postgres://shop:V3ry-l0ng@db.shop.example/main"');
  process.env.FAKE_CONTAINER = folder;
  const driver = newDriver();
  await assert.rejects(runStep(driver, { action: 'assertNoSecrets' }), /has not opened an app yet/);
  await driver.launch('com.example.demo');
  await assert.rejects(runStep(driver, { action: 'assertNoSecrets' }), /^Error: the app gives a secret key to everybody who has it:\na database password in DB, postgres:\/\/\.\.\., from main\.jsbundle\n/);
  driver.screenSize = async () => ({ width: 402, height: 874 });
  assert.deepEqual((await driver.appWeight()).screen, [1206, 2622]);
  await writeFile(join(folder, 'copy.jsbundle'), '//'.repeat(9_000));
  await writeFile(join(folder, 'main.jsbundle'), '//'.repeat(9_000));
  await assert.rejects(runStep(driver, normalizeStep('assertLight')), /^Error: the app is heavier than it has to be:\n(copy|main)\.jsbundle is also there as (copy|main)\.jsbundle\. Keeping one of them would save 18 KB$/);
});

test('the last words of the app are used before macOS writes a crash report', async () => {
  process.env.FAKE_ERRORS = 'noise\nDemo/App.swift:29: Fatal error: on purpose\n';
  const driver = newDriver();
  await driver.launch('com.example.demo');
  await driver.tap(1, 1);
  await new Promise((resolve) => (app.signalCode ? resolve() : app.once('exit', resolve)));
  assert.equal((await driver.takeCrash()).text, 'Demo/App.swift:29: Fatal error: on purpose');
  await driver.stop();
});

test('logs leaves out what the frameworks of Apple write', async () => {
  process.env.FAKE_LOG = ['Timestamp Ty Process', 't Df Demo[1:2] (Foundation) greeted', 't Df Demo[1:2] [com.apple.UIKit:EventDispatch] noise', 't Df Demo[1:2] [com.example.demo:cart] added'].join('\n');
  const driver = newDriver();
  await assert.rejects(driver.logs(), /needs an app that this flow launched/);
  await driver.launch('com.example.demo');
  assert.deepEqual((await driver.logs()).split('\n').map((line) => line.split(' ').at(-1)), ['greeted', 'added']);
  await driver.stop();
});

test('errors that an iPhone app only wrote to the log fail assertNoErrors, once', async () => {
  const driver = newDriver();
  const check = () => runStep(driver, normalizeStep('assertNoErrors'));
  await assert.rejects(check(), /has not opened an app yet\. Put this step after launch/);
  process.env.FAKE_LOG = 'Timestamp Ty Process';
  await driver.launch('com.example.demo');
  await check();
  process.env.FAKE_LOG += '\n2026-12-29 16:50:36.000 E  Demo[1:2] (Demo) no tea left';
  await assert.rejects(check(), { message: 'the app had an error:\nno tea left' });
  await check();
  assert.ok((await readFile(join(dir, 'calls.txt'), 'utf8')).includes(`(processIdentifier == ${app.pid}) AND (senderImagePath`));
  await driver.stop();
});

test('assertSecure reads the settings of an iPhone app', async () => {
  const driver = newDriver();
  await assert.rejects(driver.insecure(), /has not opened an app yet/);
  await driver.launch('com.example.demo');
  await assert.rejects(driver.insecure(), /com\.example\.demo is not installed/);
  process.env.FAKE_CONTAINER = '/apps/Demo.app';
  // An app that does not have the setting.
  const plutil = (body) => writeFile(join(dir, 'plutil'), `#!${process.execPath}\n${body}`);
  await plutil('process.exit(1)');
  assert.deepEqual(await runStep(driver, normalizeStep('assertSecure')), {});
  await plutil(`if (process.argv.slice(2).join(' ') === '-extract NSAppTransportSecurity json -o - /apps/Demo.app/Info.plist') console.log('{"NSAllowsArbitraryLoads":true}')`);
  await assert.rejects(runStep(driver, normalizeStep('assertSecure')), /^Error: the app is not as safe as it could be:\nthe app may send data without encryption to anywhere \(NSAllowsArbitraryLoads\)/);
  assert.deepEqual(await runStep(driver, normalizeStep({ assertSecure: { except: 'NSAllows' } })), { text: 'passed over 1 for except' });
  await driver.stop();
});

test('an iOS app gets its permissions only when the flow asks for that', async () => {
  const calls = () => readFile(join(dir, 'calls.txt'), 'utf8');
  assert.equal(await newDriver().install('Demo.app'), 'com.example.demo');
  assert.equal(await calls(), 'install FAKE Demo.app\n');
  await newDriver().install('Demo.app', { grant: true });
  assert.match(await calls(), /grant contacts com.example.demo/);
  assert.match(await calls(), /install FAKE Demo.app\n(privacy FAKE grant (?!all)[a-z-]+ com.example.demo\n)+sqlite3 /);
  assert.match(await calls(), /Devices\/FAKE\/data\/Library\/TCC\/TCC.db UPDATE access SET auth_version = 2 WHERE service = 'kTCCServicePhotos' AND client = 'com.example.demo'\n$/);
});

test('an iOS app is updated only by a version that is higher', async () => {
  const install = async (path, driver = newDriver()) => (await runStep(driver, normalizeStep({ install: { path, update: true } }))).text;
  await assert.rejects(install('Demo1.10.app'), /com\.example\.demo is not on the simulator\. Install the older version first/);
  process.env.FAKE_CONTAINER = '/there/Demo.app';
  assert.equal(await install('Demo1.10.app'), 'updated com.example.demo from version 1.9 (4) to 1.10 (5)');
  assert.match(await readFile(join(dir, 'calls.txt'), 'utf8'), /terminate FAKE com\.example\.demo\n(get_app_container .*\n|spawn FAKE defaults .*\n)*install FAKE Demo1\.10\.app\n$/);
  assert.equal(await install('Demo1.9.app'), 'updated com.example.demo from version 1.9 (4) to 1.9 (5)', 'a higher build is enough');
  await assert.rejects(install('Demo1.8.app'), /version 1\.8 \(5\) of com\.example\.demo is not higher than 1\.9 \(4\)/);
});

test('an update of an iOS app waits until what the app saved is on disk', async () => {
  process.env.FAKE_CONTAINER = '/there/Demo.app';
  process.env.FAKE_DATA = join(dir, 'data');
  await mkdir(join(dir, 'data/Library/Preferences'), { recursive: true });
  for (const name of ['com.example.demo', 'shared']) await writeFile(join(dir, `data/Library/Preferences/${name}.plist`), '<key>starts</key>1\n');
  await newDriver().install('Demo1.10.app', { update: true });
  assert.equal(await readFile(join(dir, 'kept.txt'), 'utf8'), '<key>starts</key>2\n');
  assert.equal(await readFile(join(dir, 'data/Library/Preferences/shared.plist'), 'utf8'), '<key>starts</key>2\n', 'also what stands in another file');
});

test('an iOS app starts with the answers that the flow gives', async () => {
  const driver = newDriver();
  assert.deepEqual(await driver.launch('com.example.demo', { permissions: { location: 'deny', photos: 'allow', siri: 'ask', camera: 'allow' } }), ['camera']);
  const calls = (await readFile(join(dir, 'calls.txt'), 'utf8')).split('\n').map((line) => line.split(' --')[0]);
  assert.deepEqual(calls.slice(0, 4), ['privacy FAKE revoke location com.example.demo', 'privacy FAKE grant photos com.example.demo', 'privacy FAKE grant photos-add com.example.demo', 'privacy FAKE reset siri com.example.demo']);
  assert.match(calls[4], /^sqlite3 .*kTCCServicePhotos/);
  assert.equal(calls.filter((call) => !call.startsWith('get_app_container'))[5], 'launch');
  await driver.stop();
});

test('an iPhone goes back to its own appearance and text size at the end', async () => {
  const driver = newDriver();
  await driver.appearance('dark');
  await driver.textSize('largest');
  await driver.textSize('normal');
  await driver.stop();
  const calls = (await readFile(join(dir, 'calls.txt'), 'utf8')).trim().split('\n');
  assert.deepEqual(calls, [
    'ui FAKE appearance',
    'ui FAKE appearance dark',
    'ui FAKE content_size',
    'ui FAKE content_size accessibility-extra-extra-extra-large',
    'ui FAKE content_size large',
    'ui FAKE appearance light',
    'ui FAKE content_size medium',
  ]);
});

test('a push notification goes to the app launched last, with its data', async () => {
  const driver = newDriver();
  const sent = async () => JSON.parse(await readFile(join(dir, 'push.json'), 'utf8'));
  await assert.rejects(driver.push({ body: 'Hi' }), /push needs app/);
  await driver.push({ body: 'Hi', app: 'com.example.other' });
  assert.deepEqual(await sent(), { aps: { alert: { body: 'Hi' }, sound: 'default' } });
  await driver.launch('com.example.demo');
  await driver.push({ title: 'Order', body: 'On its way', data: { order: 7 } });
  assert.deepEqual(await sent(), { order: 7, aps: { alert: { title: 'Order', body: 'On its way' }, sound: 'default' } });
  assert.match(await readFile(join(dir, 'calls.txt'), 'utf8'), /^push FAKE com.example.other -\n(.*\n)*push FAKE com.example.demo -\n$/);
  await driver.stop();
});

test('a push after home waits until the app is left, or iOS would give it to the app instead of showing it', async () => {
  // A busy Mac: the app is still there at the first two looks.
  const looks = join(dir, 'looks.txt');
  await writeFile(
    join(dir, 'axe'),
    `#!/bin/sh
[ "$1" = describe-ui ] || exit 0
echo look >> '${looks}'
[ "$(grep -c look '${looks}')" -gt 2 ] && name=' ' || name=Demo
[ -f "$HOME/push.json" ] && echo sent >> '${looks}'
echo "[{\\"type\\":\\"Application\\",\\"AXLabel\\":\\"$name\\",\\"frame\\":{\\"x\\":0,\\"y\\":0,\\"width\\":402,\\"height\\":874},\\"children\\":[]}]"
`,
    { mode: 0o755 },
  );
  const driver = Object.assign(newDriver(), { quick: false });
  await driver.launch('com.example.demo');
  await rm(looks, { force: true });
  await driver.push({ body: 'in front' });
  await assert.rejects(readFile(looks), /ENOENT/, 'nothing to wait for while the app is used');
  await rm(join(dir, 'push.json'));
  await driver.home();
  await driver.push({ body: 'Hi' });
  assert.equal(await readFile(looks, 'utf8'), 'look\nlook\nlook\n');
  assert.equal(JSON.parse(await readFile(join(dir, 'push.json'), 'utf8')).aps.alert.body, 'Hi');
});
