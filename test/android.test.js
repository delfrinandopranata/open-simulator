import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http2';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { AndroidDriver, asBuilt, canScrollAt, findUnnamed, installPackages, keyboardTop, largestScreen, windowSize, parseCrashes, parseDevices, parseStart, parseUiAutomator, readNodes, readNotifications, readyTime, smallOnScreen, startWith, touchedWindow, wayClear } from '../src/drivers/android.js';
import { findElement } from '../src/elements.js';
import { checkRequest, normalizeStep } from '../src/flow.js';
import { zip } from './helpers/zip.js';
import { androidProfile, androidSystem } from '../src/targets.js';
import { runStep } from '../src/runner.js';
import { createDriver } from '../src/drivers/index.js';

const savedPath = process.env.PATH;
const savedHome = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT];
let dir;
let running;

/** Put a stand-in `adb` on PATH. Its devices live in state.json, and it logs each call. */
beforeEach(async () => {
  delete process.env.ANDROID_HOME;
  delete process.env.ANDROID_SDK_ROOT;
  dir = await mkdtemp(join(tmpdir(), 'os-adb-'));
  await writeFile(
    join(dir, 'adb'),
    `#!${process.execPath}
const fs = require('node:fs');
const file = ${JSON.stringify(join(dir, 'state.json'))};
const before = fs.readFileSync(file, 'utf8');
const state = JSON.parse(before);
// The driver asks several things at once: none may read a file that is half written, or undo what another one changed.
const save = () => {
  if (JSON.stringify(state) === before) return;
  fs.writeFileSync(file + process.pid, JSON.stringify(state));
  fs.renameSync(file + process.pid, file);
};
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(join(dir, 'calls'))}, JSON.stringify(args) + '\\n');
if (args[0] === 'devices') console.log('List of devices attached\\n' + state.devices.map((d) => d.serial + '\\t' + d.state).join('\\n'));
if (args[0] === '-s') {
  const device = state.devices.find((d) => d.serial === args[1]);
  const command = args[3] ?? '';
  if (args[2] === 'wait-for-device') process.exit(state.gone ? 1 : 0);
  if (state.offline) {
    state.offline--;
    save();
    console.error('adb: device offline');
    process.exit(1);
  }
  let m;
  if (command.includes('qemu')) console.log(device.emulator ? '1' : '');
  else if (command.includes('ro.product.model')) console.log('Fake');
  else if (command.includes('ro.build.version.sdk')) console.log(state.sdk ?? '35');
  else if (command.includes('ro.build')) console.log('15');
  else if (command === 'getprop persist.sys.timezone') console.log(device.settings.zone ?? '');
  else if ((m = command.match(/^cmd alarm set-timezone '?([^']*)/))) device.settings.zone = m[1];
  else if ((m = command.match(/^cmd locale set-app-locales .* --locales '?([^']*)/))) device.settings.language = m[1];
  else if (command.startsWith('cmd locale get-app-locales')) console.log('Locales for com.example for user 0 are [' + (device.settings.language ?? '') + ']');
  else if ((m = command.match(/^settings get global (\\S+)/))) console.log(device.settings[m[1]] ?? 'null');
  else if ((m = command.match(/^settings put global (\\S+) (.*)/))) {
    if (state.failOn === m[1] && m[2] === '0') { console.error('device went away'); process.exit(1); }
    device.settings[m[1]] = m[2].replace(/'/g, '');
  } else if ((m = command.match(/^settings delete global (\\S+)/))) delete device.settings[m[1]];
  else if ((m = command.match(/^cmd connectivity airplane-mode (.*)/))) device.settings.airplane_mode_on = m[1] === 'enable' ? '1' : '0';
  else if (command === 'dumpsys connectivity') console.log('Active default network: ' + (device.settings.airplane_mode_on === '1' ? 'none' : '100'));
  else if ((m = command.match(/^cmd uimode night ?(.*)/))) {
    if (m[1]) device.settings.night = m[1];
    console.log('Night mode: ' + (device.settings.night ?? 'no'));
  } else if ((m = command.match(/^settings get system (\\S+)/))) console.log(device.settings[m[1]] ?? 'null');
  else if ((m = command.match(/^settings put system (\\S+) (.*)/))) device.settings[m[1]] = m[2].replace(/'/g, '');
  else if ((m = command.match(/^settings delete system (\\S+)/))) delete device.settings[m[1]];
  else if (command.startsWith('logcat -b crash')) console.log(state.crashes ?? '');
  else if (command === 'date +%s') console.log(state.now ?? '');
  else if (command.startsWith('logcat -d -v threadtime')) console.log(state.log ?? '');
  else if (command.startsWith('logcat')) console.log('--------- beginning of main\\nI/App     : ' + command);
  else if (command.startsWith('am dumpheap') && !state.heap) console.error('java.lang.SecurityException: Process not debuggable: ProcessRecord'), process.exit(255);
  else if (command.startsWith('pidof')) console.log(state.pid ?? '');
  else if (command.startsWith('dumpsys package')) console.log(state.package ?? '');
  else if (command.startsWith('pm clear')) console.log(state.clear ?? 'Success');
  else if (command.startsWith('pm list')) console.log(Object.entries({ 'com.other': [7, 'o'], ...state.apps }).map(([app, [version, place]]) => 'package:/data/app/~~' + place + '==/' + app + '-x==/base.apk=' + app + ' versionCode:' + version).join('\\n'));
  else if (args[3] === 'finger' && state.finger) {
    if (args[4] === 'touch') state.finger.touched.push(args[5]);
    if (args[4] === 'touch' && state.finger.page === 'Touch the sensor') state.finger.page = 'DONE';
    if (args[4] === 'touch' && args[5] === '1') state.finger.asking = false;
    console.log('OK');
  } else if (state.finger && command.startsWith('locksettings')) {
    state.finger.pin = command;
    console.log("Pin set to '1234'");
  } else if (state.finger && command.includes('FINGERPRINT_ENROLL')) state.finger.page = 'PIN';
  else if (state.finger && command.startsWith('input text 1234')) state.finger.page = 'I AGREE';
  else if (state.finger && command.startsWith('input tap')) (state.finger.count = state.finger.page === 'DONE' ? 1 : 0), (state.finger.page = 'Touch the sensor');
  else if (state.finger && command.startsWith('uiautomator')) console.log('<hierarchy><node text="' + state.finger.page + '" resource-id="' + (state.finger.page === 'PIN' ? 'com.android.settings:id/password_entry' : '') + '" class="android.widget.Button" bounds="[0,0][100,50]" /></hierarchy>');
  else if (state.finger && command === 'dumpsys fingerprint') console.log('{"prints":[{"id":0,"count":' + state.finger.count + '}]}\\nCurrent operation: ' + (state.finger.asking ? '{[17] FingerprintAuthenticationClient}' : 'null'));
  else if (args[2] === 'emu') console.log(state.emu ?? 'OK');
  else if (args[2] === 'install') {
    const [, version, refused] = args.at(-1).match(/(\\d*)(-other)?\\.apk$/);
    if (refused) console.error('adb: failed to install ' + args.at(-1) + ': Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: Existing package com.example signatures do not match newer version; ignoring!]'), process.exit(1);
    if (Number(version || 1) < (state.apps?.['com.example']?.[0] ?? 0)) console.error('adb: failed to install: Failure [INSTALL_FAILED_VERSION_DOWNGRADE: Downgrade detected]'), process.exit(1);
    state.apps = { ...state.apps, 'com.example': [Number(version || 1), process.pid] };
  }
  else if (command.startsWith('am start')) {
    if (state.unresolved) console.log('Error: Activity not started, unable to resolve Intent { act=android.intent.action.VIEW }'), (process.exitCode = 1);
    else console.log('Status: ok\\nActivity: com.example/.Main');
    if (state.crashOnStart) state.crashes = state.crashOnStart;
  }
  else if (command === 'am get-current-user') console.log(state.user ?? 0);
  else if (command.includes('resolve-activity')) console.log('priority=0\\n' + (command.includes('HOME') ? 'car.home/.Home' : 'com.example/.Main'));
  else if (command === 'dumpsys window displays') console.log(state.displays ?? '');
  else if (command === 'dumpsys window windows') console.log(state.windows ?? '');
  else if (command.includes('CLOSE_SYSTEM_DIALOGS')) delete state.windows;
  else if (command.startsWith('dumpsys notification')) console.log(state.notes ?? '');
  else if (command.startsWith('cmd statusbar')) state.shade = command.includes('expand');
  else if (state.shade && command === 'dumpsys window') console.log('  mCurrentFocus=Window{1 u0 NotificationShade}');
  else if (state.shade && command.startsWith('uiautomator')) console.log(state.shown);
  else if (state.shade && command.startsWith('input tap')) (state.tapped = command), (state.shade = false);
  else if (command === 'wm size') console.log('Physical size: 1080x2400');
  else if (args[2] === 'pull' && state.heap && !state.broken) fs.writeFileSync(args[4], Buffer.concat([Buffer.from('JAVA PROFILE 1.0.3\\0'), Buffer.from([0, 0, 0, 4]), Buffer.alloc(8)]));
  else if (args[2] === 'pull' && state.broken) {
    state.broken--;
    save();
    fs.writeFileSync(args[4], 'PK');
    console.log('[  1%] ' + args[3]);
    process.exit(1);
  }
  else if (args[2] === 'pull') fs.copyFileSync(state.archives[args[3]], args[4]);
  else if (command.startsWith('pm path')) console.log(Object.keys(state.archives ?? {}).map((p) => 'package:' + p).join('\\n'));
  else if (args[2] === 'push') state.pushed = args[4];
  else if (command.startsWith('content call')) state.scanned = state.pushed;
  else if (command.startsWith('content query')) console.log(state.scanned && command.includes("_data='" + state.scanned + "'") ? 'Row: 0 _id=31' : 'No result found.');
  else if ((m = command.match(/app_process .* Clipboard (.*)/)) && !state.locked) {
    const typed = fs.readFileSync(0, 'utf8');
    if (m[1] === 'read') console.log(Buffer.from(state.clipboard ?? '').toString('base64'));
    else if (m[1] === 'write') state.clipboard = typed;
    else state.pasted = typed;
    console.log('done');
  } else if (command === 'dumpsys input_method') console.log(state.typing ? '  mServedInputConnection=' + (state.typing.busy-- > 0 ? 'null' : 'RemoteInputConnectionImpl{}') : '');
  else if (state.typing && command.startsWith('input text')) state.typing.sent = command;
  else if (command.startsWith('dumpsys')) console.log('  topResumedActivity=ActivityRecord{1 u0 ' + state.front + ' t8}');
  else if (command.startsWith('uiautomator')) console.log('<hierarchy><node text="' + (state.field ?? '') + '" class="android.widget.EditText" bounds="[0,0][100,50]" /></hierarchy>');
  else if (command.includes('input keycombination')) state.field = state.selected ? '' : state.field;
  else if (command.startsWith('input text')) { console.error('failed near ' + command); process.exit(1); }
  save();
}
`,
  );
  await chmod(join(dir, 'adb'), 0o755);
  process.env.PATH = `${dir}:${savedPath}`;
});
afterEach(async () => {
  await running?.stop();
  running = undefined;
  process.env.PATH = savedPath;
  for (const [i, name] of ['ANDROID_HOME', 'ANDROID_SDK_ROOT'].entries()) if (savedHome[i]) process.env[name] = savedHome[i];
});

const original = { window_animation_scale: '1.5', animator_duration_scale: '0.5' };
const setState = (state) => writeFile(join(dir, 'state.json'), JSON.stringify(state));
const getState = async () => JSON.parse(await readFile(join(dir, 'state.json'), 'utf8'));
const settings = async (serial) => JSON.parse(await readFile(join(dir, 'state.json'), 'utf8')).devices.find((d) => d.serial === serial).settings;
const calls = async () => (await readFile(join(dir, 'calls'), 'utf8').catch(() => '')).split('\n').filter(Boolean).map((line) => JSON.parse(line));
const phones = () => [
  { serial: 'PHONE1', state: 'device', settings: { ...original } },
  { serial: 'emulator-5580', state: 'device', emulator: true, settings: { ...original } },
  { serial: 'PHONE2', state: 'unauthorized', settings: {} },
  { serial: 'PHONE3', state: 'offline', settings: {} },
];

test('watches and TVs get the system that Google makes for them', () => {
  const system = (device, api, arch) => androidSystem(androidProfile(device), api, arch).image.replace('system-images;android-', '');
  assert.equal(system('pixel_7'), '35;google_apis;x86_64');
  assert.equal(system('Pixel Tablet', 34, 'arm64'), '34;google_apis;arm64-v8a');
  assert.equal(system('watch'), '36;android-wear-signed;x86_64');
  assert.equal(system('wearos-small-round', '34'), '34;android-wear;x86_64');
  assert.equal(system('TV'), '36;google-tv;x86_64');
  assert.equal(system('tv-4k', 34), '34;google-tv;x86');
  assert.equal(system('car'), '36.1;android-automotive;x86_64');
  assert.equal(system('automotive-portrait', '33'), '33;android-automotive;x86_64');
  assert.equal(system('desktop'), '34;android-desktop;x86_64');
  assert.equal(system('headset'), '34;google-xr;x86_64');
  checkRequest({ target: 'android', device: 'car', api: 36.1 });
  assert.throws(() => checkRequest({ target: 'android', device: 'watch', api: 35 }), /a watch has no system for api 35\. Use 33, 34, 36/);
  assert.throws(() => new AndroidDriver({ device: 'tv', api: 35 }), /a TV has no system for api 35/);
});

test('fold waits until the app is on the other screen, and says when a device does not fold', async () => {
  const driver = new AndroidDriver({ device: 'foldable' });
  assert.equal(driver.profile, 'pixel_9_pro_fold');
  let looks = 0;
  const calls = [];
  const names = { 1: 'CLOSED', 2: 'HALF_OPENED', 3: 'OPENED' };
  let posture = '3';
  driver.adb = async (args) => {
    calls.push(args.join(' '));
    looks = 0;
    posture = args[2];
    return { code: 0, stdout: 'OK\n', stderr: '' };
  };
  driver.shell = async (command) => {
    if (command.includes('print-states')) return { stdout: Object.values(names).map((name) => `DeviceState{name='${name}'}`).join('\n') };
    if (command.includes('device_state state')) return { stdout: `Committed state: DeviceState{name='${++looks > 1 ? names[posture] : 'OPENED'}'}` };
    return { stdout: posture === '1' && looks > 2 ? 'cur=1080x2424' : 'cur=2076x2152' };
  };
  await driver.fold('closed');
  assert.deepEqual(calls, ['emu posture 1']);
  assert.equal(looks, 4, 'the size came later, and stayed');
  driver.shell = async () => ({ stdout: "DeviceState{identifier=0, name='DEFAULT'}" });
  await assert.rejects(driver.fold('closed'), /this device does not fold\. Use the device "foldable"/);
});

test('launch opens the screen that an app has for a TV there, and the usual one on a phone', async () => {
  const opened = async (features, screens) => {
    const driver = new AndroidDriver();
    let started;
    driver.shell = async (command) => {
      if (command === 'pm list features') return { stdout: `feature:android.hardware.faketouch\n${features}\n` };
      const kind = command.includes('resolve-activity') && /category\.(\w+)/.exec(command)?.[1];
      if (kind) return { stdout: screens[kind] ? `priority=0\n${screens[kind]}\n` : 'No activity found\n' };
      if (!command.startsWith('am start')) return { stdout: '', stderr: '' };
      started = command;
      throw new Error('enough');
    };
    await assert.rejects(driver.launch('tea'), /enough|has no launcher screen/);
    return /tea\/\.\w+/.exec(started)?.[0];
  };
  const both = { LAUNCHER: 'tea/.Phone', LEANBACK_LAUNCHER: 'tea/.Tv' };
  assert.equal(await opened('', both), 'tea/.Phone');
  assert.equal(await opened('feature:android.software.leanback', both), 'tea/.Tv');
  assert.equal(await opened('feature:android.software.leanback', { LAUNCHER: 'tea/.Phone' }), 'tea/.Phone');
  assert.equal(await opened('', { LEANBACK_LAUNCHER: 'tea/.Tv' }), 'tea/.Tv');
  assert.equal(await opened('feature:android.hardware.type.watch', {}), undefined);
});

test('an app is opened again when a second home screen covers it, as in a car', async () => {
  for (const home of ['car.launcher/.CarLauncher', 'com.android.car.mapsplaceholder/.Maps']) await coveredBy(home);
});
async function coveredBy(home) {
  const driver = new AndroidDriver();
  driver.homeApp = 'com.android.settings';
  let starts = 0;
  driver.shell = async (command) => {
    if (command.includes('query-activities')) return { stdout: '2 activities found:\n  Activity #0:\n    priority=0 preferredOrder=0\n    car.launcher/.CarLauncher\n  Activity #1:\n    com.android.settings/.FallbackHome\n' };
    if (command.includes('resolve-activity')) return { stdout: 'priority=0\ntea/.Main\n' };
    if (command.startsWith('am start')) starts += 1;
    if (command.startsWith('dumpsys activity')) return { stdout: `topResumedActivity=ActivityRecord{1 u10 ${starts > 1 ? 'tea/.Main' : home} t1}` };
    return { code: 0, stdout: '', stderr: '' };
  };
  await driver.launch('tea');
  assert.equal(starts, 2);
}

test('an emulator that hangs while it starts is started again, on another port and empty', async () => {
  const nextPort = async (taken) => 5554 + 2 * taken.size;
  const tries = [];
  const failing = (...errors) => async (port, until, isAgain) => {
    tries.push([port, isAgain]);
    if (errors.length) throw Object.assign(new Error('no'), errors.shift());
    return port;
  };
  const deadline = Date.now() + 60_000;
  assert.equal(await startWith(failing({ portTaken: true }, { isStuck: true }), { deadline, limit: 10, nextPort }), 5558);
  assert.deepEqual(tries.splice(0), [[5554, false], [5556, false], [5558, true]]);
  await assert.rejects(startWith(failing({ isStuck: true }), { deadline: Date.now() - 1, nextPort }), /no/);
  await assert.rejects(startWith(failing({}), { deadline, nextPort }), /no/);
  assert.equal(tries.length, 2, 'neither without time left, nor after another failure');
});

test('on a headset, the screen is the window of the app, and the system is its home', async () => {
  const windows = (...list) => list.map(([title, frame], i) => `  Window #${i} Window{5d97a${i} u0 ${title}}:\n    mDisplayId=0 rootTaskId=1\n    Frames: parent=[0,0][1280,1280] display=[0,0][1280,1280] frame=${frame} last=[0,0][9,9] insetsChanged=false`).join('\n');
  const room = 'com.android.systemui.xrhomeenv/com.android.systemui.xrhomeenv.MainActivity';
  const dump = windows(['StatusBar', '[0,0][1280,48]'], ['tea/tea.Main', '[0,48][2048,1328]'], [room, '[0,48][1900,1300]']);
  assert.deepEqual(windowSize(dump), { width: 2048, height: 1328 });
  assert.equal(windowSize(windows([room, '[0,48][2048,1328]'])), undefined);

  const driver = new AndroidDriver({ device: 'headset' });
  let starts = 0;
  driver.shell = async (command) => {
    if (command === 'dumpsys window windows') return { stdout: dump };
    if (command.includes('resolve-activity')) return { stdout: 'priority=0\ntea/.Main\n' };
    if (command.startsWith('am start')) starts += 1;
    if (command.startsWith('dumpsys activity')) return { stdout: `topResumedActivity=ActivityRecord{1 u0 ${starts > 1 ? 'tea/.Main' : 'com.android.systemui/.xr.wm.SysUiVisibilityBarrier'} t1}` };
    return { code: 0, stdout: '', stderr: '' };
  };
  assert.deepEqual(await driver.screenSize(), { width: 2048, height: 1328 });
  await driver.launch('tea');
  assert.equal(starts, 2);
  const swiped = [];
  driver.shell = async (command) => (command.startsWith('input swipe') && swiped.push(command), { code: 0, stdout: dump, stderr: '' });
  await driver.swipe('up');
  assert.match(swiped[0], /^input swipe 1024 \d+ 1024 \d+ 1200$/);
  await assert.rejects(driver.zoom('in'), /zoom does not work on a headset/);
  await assert.rejects(driver.pale(), /colors cannot be measured on a headset/);
  assert.deepEqual([driver.patience, new AndroidDriver().patience], [30_000, undefined]);
  assert.equal(driver.graphics().gpu, process.platform === 'linux' ? 'lavapipe' : 'host');
  assert.deepEqual(new AndroidDriver().graphics(), { gpu: 'swiftshader_indirect' });
});

test('assertNoSecrets looks into every archive of the app that the flow opened', async () => {
  const archives = {};
  for (const [name, files] of Object.entries({ base: [['classes.dex', 'one\0urlpostgres://shop:V3ry-l0ng@db.shop.example/main\0two', true]], split: [['assets/a.json', '{}', false]] })) {
    archives[`/data/app/~~x==/com.example-1/${name}.apk`] = join(dir, `${name}.apk`);
    await writeFile(join(dir, `${name}.apk`), zip(files));
  }
  await setState({ devices: phones(), front: 'com.example/.Main', archives });
  const driver = new AndroidDriver();
  driver.serial = 'emulator-5580';
  await assert.rejects(runStep(driver, { action: 'assertNoSecrets' }), /has not opened an app yet/);
  await driver.launch('com.example');
  await assert.rejects(runStep(driver, { action: 'assertNoSecrets' }), (err) => {
    assert.match(err.message, /^the app gives a secret key to everybody who has it:\na database password, postgres:\/\/\.\.\., from classes\.dex\n/);
    assert.doesNotMatch(err.message, /V3ry/);
    return true;
  });
  assert.equal((await runStep(driver, { action: 'assertNoSecrets', except: ['classes.dex'] })).text, 'looked at 2 files; passed over 1 for except');
  driver.screenSize = async () => ({ width: 1080, height: 2400 });
  assert.equal((await runStep(driver, normalizeStep('assertLight'))).text, 'less than 1 KB in 2 files');
  await setState({ devices: phones(), front: 'com.example/.Main' });
  await assert.rejects(runStep(driver, { action: 'assertNoSecrets' }), /com\.example is not installed/);
});

test('a copy of the app that breaks off is made again, and named when it never succeeds', async () => {
  const there = '/data/app/com.example-1/base.apk';
  await writeFile(join(dir, 'base.apk'), zip([['assets/a.json', '{}', false]]));
  const state = { devices: phones(), front: 'com.example/.Main', archives: { [there]: join(dir, 'base.apk') } };
  const driver = new AndroidDriver();
  driver.serial = 'emulator-5580';
  await setState({ ...state, broken: 2 });
  await driver.launch('com.example');
  assert.equal((await runStep(driver, { action: 'assertNoSecrets' })).text, 'looked at 1 file');
  await setState({ ...state, broken: 3 });
  await assert.rejects(runStep(driver, { action: 'assertNoSecrets' }), { message: `${there} could not be copied from the device in 3 tries: [  1%] ${there}` });
});

test('assertNoLeak names what an Android app keeps each time, and says why it cannot look', async () => {
  const driver = new AndroidDriver();
  let round = 0;
  let sample;
  Object.assign(driver, { back: async () => round++, memory: async () => ({ since: '7', bytes: 1000, onPage: 5, offPage: 0, screens: {}, parts: {}, pictures: { all: 0 }, objects: {}, ...sample(round) }) });
  const check = async () => (await runStep(driver, normalizeStep({ assertNoLeak: { steps: ['back'], times: 3 } }))).text;
  sample = () => ({ screens: { 'com.example.Cart': 1 } });
  assert.equal(await check(), 'nothing stays in memory after 3 times', 'what stays once is no leak');
  sample = (n) => ({ onPage: 5 + n, bytes: n * 90_000 });
  assert.equal(await check(), 'nothing stays in memory after 3 times. The screen itself gets longer, by 1 view each time');
  sample = (n) => ({ screens: { 'com.example.Cart': n, 'com.example.Tea': 2 * n }, holders: { 'com.example.Tea': 'Shop.kept > Tea' }, offPage: n, parts: { 'android.widget.TextView': n }, pictures: { all: n }, bytes: n * 90_000, objects: { 'com.example.News': n, 'java.lang.String': 9 * n } });
  await assert.rejects(check(), { message: 'the app keeps more in memory each time, in all of 3 times:\n3 screens that are closed: 2 x com.example.Tea, 1 x com.example.Cart\n   kept by Shop.kept > Tea\n1 view that no screen shows: 1 x android.widget.TextView\n1 picture\n90 kB of data, with 1 x com.example.News\nLet go of it when the screen closes, for example in onDestroy, and take it out of static fields, lists, caches and listeners' });
  sample = (n) => ({ since: String(n) });
  await assert.rejects(check(), /the app was started again during these steps/);
});

test('the memory of an Android app is read from a file on the phone, which goes away again', async () => {
  const driver = await onEmulator({ front: 'com.example/.Main', pid: '77', heap: true });
  await assert.rejects(driver.memory(), /has not opened an app yet/);
  await driver.launch('com.example');
  assert.deepEqual((({ since, bytes }) => ({ since, bytes }))(await driver.memory()), { since: '77', bytes: 0 });
  const said = (await calls()).map((args) => args.slice(2).join(' '));
  const file = said.find((line) => line.includes('am dumpheap')).match(/am dumpheap -g 77 (\S+)/)[1];
  assert.ok(said.some((line) => line === `shell rm -f ${file}`));
  await change({ broken: 2 });
  assert.equal((await driver.memory()).bytes, 0, 'a copy that breaks off is made again');
  await change({ broken: 3 });
  await assert.rejects(driver.memory(), /^Error: Android did not show the memory of com\.example: \S+\.hprof could not be copied from the device in 3 tries: \[ {2}1%\] \S+\.hprof\. Before that it said: nothing$/);
  await change({ heap: false });
  await assert.rejects(driver.memory(), /^UsageError: a real phone shows what com\.example keeps in memory only if the app is a build for development/);
  await change({ pid: '' });
  await assert.rejects(driver.memory(), /com\.example is not running/);
});

test('assertFast tells how long an Android app took to start', async () => {
  const asked = 'I/ActivityTaskManager: START u0 {act=android.intent.action.MAIN flg=0x10000000 cmp=tea/.Main} with LAUNCH_SINGLE_TOP from uid 2000 (BAL_ALLOW_PERMISSION) result code=0';
  const drawn = (time, app = 'tea') => `I/ActivityTaskManager: Fully drawn ${app}/.Main: ${time}`;
  let output;
  let log = '';
  const driver = new AndroidDriver();
  driver.shell = async (command) => {
    if (command.includes('resolve-activity')) return { stdout: 'priority=0\ntea/.Main\n' };
    if (command.startsWith('am start')) return { code: 0, stdout: output, stderr: '' };
    if (command.startsWith('logcat -d -v tag')) return { stdout: log };
    return { code: 0, stdout: command.startsWith('dumpsys activity') ? 'topResumedActivity=ActivityRecord{1 u0 tea/.Main t1}' : '', stderr: '' };
  };
  const started = async (kind, ms, status = 'ok') => {
    output = `Starting: Intent { cmp=tea/.Main }\nStatus: ${status}\nLaunchState: ${kind}\nActivity: tea/.Main\n${status === 'ok' ? `TotalTime: ${ms}\n` : ''}WaitTime: ${ms + 9}\nComplete\n`;
    await driver.launch('tea');
  };
  const fast = async (params) => (await runStep(driver, { action: 'assertFast', ...params })).text;

  await started('COLD', 812);
  assert.equal(await fast(), 'a cold start: its first screen shows after 0.8s');
  await assert.rejects(fast({ within: 500 }), /^Error: the app does not start fast enough: its first screen shows after 0\.8s, and 0\.5s are allowed for a cold start$/);
  await started('WARM', 2400);
  await assert.rejects(fast(), /after 2\.4s, and 2\.0s are allowed for a warm start/);
  await fast({ within: 3000 });
  await started('HOT', 1600);
  await assert.rejects(fast(), /1\.5s are allowed for a hot start/);
  await started('COLD', 12_000, 'timeout');
  await assert.rejects(fast(), /after 12\.0s, and 5\.0s/);

  // What the app said in an earlier start, or another app says, does not count.
  await started('COLD', 812);
  log = [asked, drawn('+9s1ms'), asked, drawn('+8s1ms', 'milk')].join('\n');
  assert.equal(await fast(), 'a cold start: its first screen shows after 0.8s');
  log += `\n${drawn('+6s54ms')}`;
  await assert.rejects(fast(), /shows after 0\.8s and it says that it is ready after 6\.1s, and 5\.0s are allowed/);
  assert.equal(readyTime(`${asked}\n${drawn('+354ms')}`, 'tea'), 354);
  assert.equal(readyTime(`${asked}\n${drawn('+1m2s3ms')}`, 'tea'), 62_003);
  assert.equal(readyTime(`${asked}\n${drawn('+2m5ms')}`, 'tea'), 120_005);

  // Android 9 does not say which kind it was, and an app that is on the screen already does not start.
  assert.deepEqual(parseStart('Status: ok\nActivity: tea/.Main\nThisTime: 700\nTotalTime: 900\n'), { app: 'tea', kind: undefined, shown: 900 });
  await started('UNKNOWN (0)', 0);
  await assert.rejects(fast(), /no start to measure.*restart: true/);
});

test('in a car, the app of the driver is meant, who is not the first user', async () => {
  const used = async (user) => {
    await writeFile(join(dir, 'calls'), '');
    await setState({ devices: phones(), user, front: 'com.example/.Main' });
    const driver = await createDriver('android', { serial: 'emulator-5580' });
    await driver.launch('com.example', { fresh: true }).catch(() => {});
    if (user !== '0') assert.equal(driver.homeApp, 'car.home');
    if (user !== '0') await assert.rejects(driver.addMedia('a.png'), /photos cannot be added in a car/);
    await driver.stop();
    return (await calls()).flat().filter((arg) => /^pm clear|resolve-activity/.test(arg));
  };
  assert.ok((await used('0')).every((command) => !command.includes('--user')));
  const inCar = await used('10');
  assert.ok(inCar.some((command) => command.startsWith('pm clear --user 10 ')));
  assert.ok(inCar.every((command) => command.includes(' --user 10 ')));
});

test('the screen of a device that was folded is held, and turns with rotate alone', async () => {
  const driver = new AndroidDriver({ device: 'foldable' });
  let held = false;
  let turn = '0';
  let resetAt = Infinity;
  driver.adb = async () => ({ code: 0, stdout: 'OK', stderr: '' });
  driver.shell = async (command) => {
    // Android notes the screen as it is while it still turns.
    if (Date.now() >= resetAt) [turn, resetAt] = ['0', Infinity];
    if (command === 'cmd window fixed-to-user-rotation enabled') held = true;
    if (command.includes('device_state')) return { stdout: "DeviceState{name='HALF_OPENED'} DeviceState{name='OPENED'}" };
    if (command.includes('user_rotation')) [turn, resetAt] = [command.at(-1), resetAt === Infinity && command.startsWith('settings') ? 0 : Infinity];
    return { stdout: command === 'wm size' ? 'Physical size: 2076x2152' : held && turn === '1' ? 'cur=2152x2076' : 'cur=2076x2152', stderr: '' };
  };
  await driver.fold('open');
  assert.equal(await driver.rotate('landscape'), true);
  assert.deepEqual([held, turn], [true, '1']);
});

test('a call rings, is answered and ends, and says when the device takes none', async () => {
  const driver = new AndroidDriver();
  const sent = [];
  let state = 0;
  let phone = true;
  driver.adb = async (args) => {
    sent.push(args.join(' '));
    if (phone) state = { call: 1, accept: 2, cancel: 0 }[args[2]];
    return { code: 0, stdout: phone ? 'OK' : 'KO: no modem', stderr: '' };
  };
  driver.shell = async () => ({ stdout: `    mCallState=${state}\n` });
  await assert.rejects(driver.call('answer'), /nobody is calling\. Put call: ring before call: answer/);
  await driver.call('ring', '+15551234567');
  await assert.rejects(driver.call('ring', '1234'), /there is a call already/);
  await driver.call('answer');
  await driver.call('end');
  assert.deepEqual(sent, ['emu gsm call +15551234567', 'emu gsm accept +15551234567', 'emu gsm cancel +15551234567']);
  phone = false;
  await assert.rejects(driver.call('ring', '1234'), /could not call, which works on emulators only: KO: no modem/);
});

test('a borrowed device tells the truth about its battery again', async () => {
  await setState({ devices: phones() });
  const driver = await createDriver('android', { serial: 'emulator-5580' });
  await driver.battery(5, { saver: true });
  await driver.stop();
  const said = (await calls()).flat().filter((arg) => /battery|set-mode/.test(arg));
  assert.deepEqual(said, ['dumpsys battery unplug; dumpsys battery set status 3; dumpsys battery set level 5', 'cmd power set-mode 1', 'cmd power set-mode 0; dumpsys battery reset']);
});

test('device states are read', () => {
  const list = parseDevices('List of devices attached\nA\tdevice\nB\tunauthorized\nC       offline transport_id:1\n\n');
  assert.deepEqual(list.map((d) => d.state), ['device', 'unauthorized', 'offline']);
});

test('connected devices are left alone by default', async () => {
  await setState({ devices: phones() });
  await assert.rejects(createDriver('android'));
  assert.ok((await calls()).every((args) => args[0] !== '-s'), 'no command went to a connected device');
});

test('a real phone needs its serial and a yes', async () => {
  await setState({ devices: phones() });
  await assert.rejects(createDriver('android', { serial: 'PHONE1' }), /real device.*--allow-physical/);
  assert.deepEqual(await settings('PHONE1'), original);
  await assert.rejects(createDriver('android', { serial: 'PHONE2', allowPhysical: true }), /not authorized/);
  await assert.rejects(createDriver('android', { serial: 'PHONE3', allowPhysical: true }), /is offline/);
  await assert.rejects(createDriver('android', { serial: 'NOPE' }), /Connected: PHONE1 \(device\)/);
});

for (const options of [{ serial: 'PHONE1', allowPhysical: true }, { serial: 'emulator-5580' }]) {
  test(`${options.serial} gets its own settings back and keeps running`, async () => {
    await setState({ devices: phones() });
    const driver = await createDriver('android', options);
    assert.equal((await settings(options.serial)).window_animation_scale, '0');
    await driver.stop();
    await driver.stop();
    assert.deepEqual(await settings(options.serial), original);
    assert.ok((await calls()).every((args) => !args.includes('kill')));
  });
}

test('settings come back when the start fails halfway', async () => {
  await setState({ devices: phones(), failOn: 'animator_duration_scale' });
  await assert.rejects(createDriver('android', { serial: 'emulator-5580' }), /device went away/);
  assert.deepEqual(await settings('emulator-5580'), original);
});

test('cancelling while the device is being prepared puts the settings back', async () => {
  await setState({ devices: phones() });
  const controller = new AbortController();
  const started = createDriver('android', { serial: 'emulator-5580' }, { signal: controller.signal });
  while (!(await calls().catch(() => [])).some((args) => args[3]?.includes('put global'))) await new Promise((r) => setTimeout(r, 5));
  controller.abort();
  await assert.rejects(started, /cancelled/);
  assert.deepEqual(await settings('emulator-5580'), original);
});

test('launch checks that the app itself is in front', async () => {
  await setState({ devices: phones(), front: 'com.example/.Main' });
  const driver = await createDriver('android', { serial: 'emulator-5580' });
  await driver.launch('com.example');
  const state = JSON.parse(await readFile(join(dir, 'state.json'), 'utf8'));
  await setState({ ...state, front: 'com.other/.Screen' });
  await assert.rejects(driver.launch('com.example'), /did not come to the front; com.other is there/);
  await driver.stop();
});

test('a failed text input does not repeat the text', async () => {
  await setState({ devices: phones() });
  const driver = await createDriver('android', { serial: 'emulator-5580' });
  await assert.rejects(driver.type('synthetic value'), (e) => !/synthetic/.test(e.message));
  await driver.stop();
});

test('emptying a field tells when nothing was emptied', async () => {
  for (const selected of [true, false]) {
    await setState({ devices: phones(), field: 'Ada', selected });
    const driver = await createDriver('android', { serial: 'emulator-5580' });
    assert.equal(await driver.clear(), selected);
    await driver.stop();
  }
});

test('swipes stay on a screen that is turned sideways, and above the keyboard', async () => {
  await setState({ devices: phones(), displays: '    init=1080x2400 420dpi cur=2400x1080 app=2400x1017 rng=1080x1017-2400x2337' });
  const driver = await createDriver('android', { serial: 'emulator-5580' });
  await driver.swipe('up');
  assert.ok((await calls()).some((args) => args[3] === 'input swipe 1200 810 1200 270 300'));
  const keyboard = 'InsetsSource id=3 type=ime frame=[0,1500][1080,2400] visibleFrame=[0,1500][1080,2400] visible=true flags= sideHint=BOTTOM';
  await setState({ devices: phones(), displays: `init=1080x2400 420dpi cur=1080x2400 app=1080x2337\n${keyboard}` });
  await driver.swipe('up');
  assert.ok((await calls()).some((args) => args[3] === 'input swipe 540 1275 540 600 300'), 'above the keyboard');
  await setState({ devices: phones() });
  assert.deepEqual(await driver.screenSize(), { width: 1080, height: 2400 }, 'without that answer, the upright size is used');
  await driver.stop();
});

test('Android says whether a list can scroll', () => {
  const screen = (list) => readNodes(`<hierarchy><node text="" bounds="[0,0][1080,2400]"><node text="" ${list} /></node></hierarchy>`);
  const long = screen('scrollable="true" bounds="[0,600][1080,2400]"');
  assert.equal(canScrollAt(long), true);
  assert.equal(canScrollAt(long, { x: 500, y: 300 }), false, 'above the list');
  assert.equal(canScrollAt(screen('scrollable="false" bounds="[0,600][1080,2400]"')), false);
  assert.equal(canScrollAt([]), false, 'nothing was read yet');
});

test('what is missing while the keyboard is open says so', async () => {
  const keyboard = (visible) => `InsetsSource id=3 type=ime frame=[0,1500][1080,2400] visible=${visible} flags= sideHint=BOTTOM`;
  const miss = async (displays) => {
    await setState({ devices: phones(), displays: `init=1080x2400 420dpi cur=1080x2400\n${displays}` });
    const driver = await createDriver('android', { serial: 'emulator-5580' });
    const error = await runStep(driver, { action: 'assertVisible', text: 'Nowhere', timeout: 0 }).then(() => '', (err) => err.message);
    await driver.stop();
    return error;
  };
  assert.match(await miss(keyboard(true)), /"Nowhere" not on screen after 0s\. The keyboard is open and takes a part of the screen\. A `back` step closes it\. Visible: /);
  assert.match(await miss(keyboard(false)), /"Nowhere" not on screen after 0s\. Visible: /);
});

const JAVA_CRASH = `--------- beginning of crash
12-24 21:08:38.123  1234  1256 E AndroidRuntime: FATAL EXCEPTION: main
12-24 21:08:38.123  1234  1256 E AndroidRuntime: Process: com.example, PID: 1234
12-24 21:08:38.123  1234  1256 E AndroidRuntime: java.lang.RuntimeException: Unable to start activity
12-24 21:08:38.123  1234  1256 E AndroidRuntime: \tat android.app.ActivityThread.performLaunchActivity(ActivityThread.java:4048)
${Array.from({ length: 20 }, (_, i) => `12-24 21:08:38.123  1234  1256 E AndroidRuntime: \tat android.os.Frame.f${i}(Frame.java:${i})`).join('\n')}
12-24 21:08:38.123  1234  1256 E AndroidRuntime: Caused by: java.lang.IllegalStateException: no cart
12-24 21:08:38.123  1234  1256 E AndroidRuntime: \tat com.example.Main.onCreate(Main.java:12)`;
const NATIVE_CRASH = `12-24 21:09:00.000  1300  1300 F DEBUG   : *** *** *** *** *** ***
12-24 21:09:00.000  1300  1300 F DEBUG   : Build fingerprint: 'google/sdk'
12-24 21:09:00.000  1300  1300 F DEBUG   : pid: 1290, tid: 1290, name: example  >>> com.example:game <<<
12-24 21:09:00.000  1300  1300 F DEBUG   : signal 11 (SIGSEGV), code 1 (SEGV_MAPERR), fault addr 0x0
12-24 21:09:00.000  1300  1300 F DEBUG   :       #00 pc 0001  /data/app/lib/libgame.so (draw+4)`;

const onEmulator = async (state = {}) => {
  await setState({ devices: phones(), ...state });
  const driver = await createDriver('android', { serial: 'emulator-5580' });
  running = driver;
  return driver;
};
const change = async (state) => setState({ ...JSON.parse(await readFile(join(dir, 'state.json'), 'utf8')), ...state });
const sent = async (text) => (await calls()).some((args) => args.join(' ').includes(text));

test('a crash log gives the app, the error and its last cause', () => {
  const [java, native, ...rest] = parseCrashes(`${JAVA_CRASH}\n${NATIVE_CRASH}\n`);
  assert.equal(rest.length, 0);
  assert.deepEqual([java.app, java.pid, native.app, native.pid], ['com.example', '1234', 'com.example:game', '1290']);
  assert.match(java.text, /^java\.lang\.RuntimeException: Unable/);
  assert.match(java.text, /\.\.\.\nCaused by: java\.lang\.IllegalStateException: no cart\nat com\.example\.Main\.onCreate\(Main\.java:12\)$/);
  assert.doesNotMatch(java.text, /f19/);
  assert.match(native.text, /^signal 11 .*\n#00 pc 0001 .*libgame/);
  assert.deepEqual(parseCrashes(''), []);
});

test('only new crashes of apps that the flow opened count, and each once', async () => {
  const driver = await onEmulator({ front: 'com.example/.Main', crashes: JAVA_CRASH });
  await driver.launch('com.example');
  assert.equal(await driver.takeCrash(), undefined, 'a crash from before the start is old');
  await change({ crashes: `${JAVA_CRASH}\n${NATIVE_CRASH.replaceAll('com.example:game', 'com.other')}` });
  assert.equal(await driver.takeCrash(), undefined, 'another app');
  await change({ crashes: `${JAVA_CRASH}\n${NATIVE_CRASH}` });
  assert.equal((await driver.takeCrash()).app, 'com.example:game');
  assert.equal(await driver.takeCrash(), undefined);
});

test('an app that crashes while it starts is not started again and again', async () => {
  const driver = await onEmulator({ front: 'com.launcher/.Home', crashOnStart: JAVA_CRASH });
  await assert.rejects(driver.launch('com.example'), /did not come to the front/);
  assert.equal((await calls()).filter((args) => args[3]?.startsWith('am start')).length, 1);
  assert.equal((await driver.takeCrash()).app, 'com.example');
});

test('logs come from the app, also after it closed', async () => {
  const driver = await onEmulator({ front: 'com.example/.Main', pid: '77 78' });
  await assert.rejects(driver.logs(), /has not opened an app/);
  await driver.launch('com.example');
  await change({ pid: '' });
  assert.match(await driver.logs(), /^I\/App +: logcat .*--pid=77 /);
  await assert.rejects(driver.logs('com.other'), /com\.other is not running/);
});

test('errors that the app only wrote to the log fail assertNoErrors, once', async () => {
  const line = (time, pid, text) => `         ${time}.250  ${pid}  ${pid} E ReactNativeJS: ${text}`;
  const driver = await onEmulator({ front: 'com.example/.Main', pid: '77', log: line(90, 77, 'from the flow before'), now: 100 });
  const check = (step = 'assertNoErrors') => runStep(driver, normalizeStep(step));
  await assert.rejects(check(), /has not opened an app yet\. Put this step after launch/);
  await driver.launch('com.example');
  await check();
  await change({ log: [line(90, 77, 'from the flow before'), line(101, 77, 'no stock'), line(102, 12, 'of another app'), line(103, 77, 'no stock'), line(104, 77, 'analytics is off')].join('\n') });
  await assert.rejects(check(), { message: 'the app had 2 errors:\nno stock\nanalytics is off' });
  await check();
  await change({ log: line(105, 77, 'analytics is off') });
  await check({ assertNoErrors: { except: 'analytics' } });
});

test('an app is updated, and what a phone would refuse as an update is an error', async () => {
  const driver = await onEmulator({ front: 'com.example/.Main' });
  const install = async (path, update = true) => (await runStep(driver, normalizeStep({ install: { path, update } }))).text;
  await assert.rejects(install('a1.apk'), /com\.example was not on the device\. Install the older version first/);
  assert.equal(await install('a9.apk'), 'updated com.example from version 1 to 9');
  assert.equal(await install('a10.apk', false), 'updated com.example from version 9 to 10');
  assert.equal(driver.opened, 'com.example', 'also an app that was there before is the one that is tested');
  assert.equal(await install('a10.apk', false), 'installed com.example', 'the same version once more');
  await assert.rejects(install('a10.apk'), /versionCode of com\.example is 10, not higher than the 10/);
  await assert.rejects(install('a2.apk'), /a newer version of this app is on the device already/);
  await assert.rejects(install('a11-other.apk'), /com\.example is on the device already, signed with another key.*Sign both versions with the same key$/);
});

test('an app can keep its permission prompts, start clean and open its own links', async () => {
  const driver = await onEmulator({ front: 'com.example/.Main' });
  assert.equal(await driver.install('a.apk', { grant: false }), 'com.example');
  assert.ok(!(await sent(' -g ')));
  await driver.install('a.apk');
  assert.ok(await sent('install -r -t -g a.apk'));
  await driver.launch('com.example', { fresh: true });
  assert.ok(await sent("pm clear 'com.example'"));
  await driver.open('https://example.com/a', { app: 'com.example' });
  assert.ok(await sent("-d 'https://example.com/a' -p 'com.example'"));
  await change({ unresolved: true, clear: 'Failed' });
  await assert.rejects(driver.open('nope://a'), /no app here opens this link/);
  await assert.rejects(driver.launch('com.example', { fresh: true }), /could not clear the data of com\.example: Failed/);
});

test('an app starts with the answers that the flow gives, for what its manifest names', async () => {
  const ids = ['CAMERA', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'ACCESS_BACKGROUND_LOCATION', 'READ_MEDIA_IMAGES: restricted=true', 'READ_EXTERNAL_STORAGE', 'INTERNET'];
  const driver = await onEmulator({ front: 'com.example/.Main', package: `Packages:\n  Package [com.example] (1a2b):\n    requested permissions:\n${ids.map((id) => `      android.permission.${id}`).join('\n')}\n    install permissions:\n      android.permission.READ_SMS: granted=true\n` });
  const permissions = { all: 'deny', location: 'allow', photos: 'ask', sms: 'allow', siri: 'allow' };
  assert.deepEqual(await driver.launch('com.example', { permissions }), ['sms', 'siri']);
  const commands = (await calls()).map((args) => args.at(-1));
  const pm = commands.find((command) => command.startsWith('pm revoke'));
  assert.deepEqual(pm.replaceAll("'com.example' android.permission.", '').split(' && '), [
    'pm revoke CAMERA', 'pm set-permission-flags CAMERA user-set user-fixed',
    'pm grant ACCESS_COARSE_LOCATION', 'pm clear-permission-flags ACCESS_COARSE_LOCATION user-set user-fixed',
    'pm grant ACCESS_FINE_LOCATION', 'pm clear-permission-flags ACCESS_FINE_LOCATION user-set user-fixed',
    'pm revoke READ_MEDIA_IMAGES', 'pm clear-permission-flags READ_MEDIA_IMAGES user-set user-fixed',
  ]);
  assert.ok(commands.indexOf("am force-stop 'com.example'") < commands.indexOf(pm));
  assert.ok(commands.indexOf(pm) < commands.findIndex((command) => command.startsWith('am start')));
});

test('an app comes back as it was left, or starts again', async () => {
  const driver = await onEmulator({ front: 'com.example/.Main' });
  await driver.launch('com.example');
  await driver.launch('com.example', { restart: false });
  assert.ok(!(await sent('am force-stop')));
  assert.ok(!(await calls()).some((args) => args.at(-1).includes('--activity-clear-task')));
  await driver.launch('com.example', { restart: true });
  assert.ok(await sent("am force-stop 'com.example'"));
  assert.ok((await calls()).some((args) => args.at(-1).startsWith('am start') && args.at(-1).includes('--activity-clear-task')), 'a screen of another app would stay on top');
});

test('the note that an app keeps stopping is gone before the next app starts', async () => {
  const driver = await onEmulator({ front: 'com.example/.Main' });
  await driver.launch('com.example');
  const commands = (await calls()).map((args) => args.at(-1));
  const close = commands.findIndex((command) => command.includes('CLOSE_SYSTEM_DIALOGS'));
  assert.ok(close >= 0 && close < commands.findIndex((command) => command.startsWith('am start')));
});

test('an app is left for a while, and Android can end it meanwhile', async () => {
  const driver = await onEmulator({ front: 'com.example/.Main', pid: 77 });
  await driver.launch('com.example');
  await driver.background(1);
  assert.ok(await sent('input keyevent 3'));
  assert.ok(!(await sent('am kill')) && !(await sent('am force-stop')));
  const shell = driver.shell;
  driver.shell = async (command, ...rest) => {
    if (command.startsWith('am kill')) await change({ pid: '' });
    return shell.call(driver, command, ...rest);
  };
  await driver.background(1, { ended: true });
  assert.ok(await sent("am kill 'com.example'"));
  assert.ok(!(await sent('am force-stop')), 'that would also throw away what the app saved');
  driver.homeApp = 'com.example';
  await assert.rejects(driver.background(1), /no app is in front that could be left, but com\.example\. Put a launch step first/);
});

test('the location and text messages go to the emulator, and a refusal is told', async () => {
  const device = { serial: 'emulator-5580', state: 'device', emulator: true, settings: {} };
  await setState({ devices: [device] });
  const driver = (running = await createDriver('android', { serial: 'emulator-5580' }));
  await driver.setLocation(-6.2, 106.8);
  assert.match(await readFile(join(dir, 'calls'), 'utf8'), /"emu","geo","fix","106.8","-6.2"/);
  await driver.sms('Your code is 7', '5551234');
  assert.match(await readFile(join(dir, 'calls'), 'utf8'), /"emu","sms","send","5551234","Your code is 7"/);
  await setState({ devices: [device], emu: 'KO: bad argument' });
  await assert.rejects(driver.setLocation(1, 2), /works on emulators only: KO: bad argument/);
  await assert.rejects(driver.sms('a', '1'), /works on emulators only: KO: bad argument/);
});

test('turning a borrowed device puts its rotation back', async () => {
  const mine = { accelerometer_rotation: '1' };
  await setState({ devices: [{ serial: 'emulator-5580', state: 'device', emulator: true, settings: { ...mine } }], displays: 'cur=2400x1080' });
  const driver = await createDriver('android', { serial: 'emulator-5580' });
  assert.equal(await driver.rotate('landscape'), true);
  const { accelerometer_rotation, user_rotation } = await settings('emulator-5580');
  assert.deepEqual([accelerometer_rotation, user_rotation], ['0', '1']);
  await driver.stop();
  assert.deepEqual(await settings('emulator-5580'), mine);
});

test('a connection that drops for a moment loses no step, and one that stays away is said once', async () => {
  await setState({ devices: phones() });
  const driver = (running = await createDriver('android', { serial: 'emulator-5580' }));
  const change = async (more) => setState({ ...JSON.parse(await readFile(join(dir, 'state.json'), 'utf8')), ...more });
  const count = async (what) => (await calls()).filter((c) => c.includes(what)).length;

  await change({ offline: 1 });
  await driver.tap(10, 20);
  assert.equal(await count('input tap 10 20'), 2, 'sent again');
  assert.equal(await count('wait-for-device'), 1);

  await change({ offline: 1 });
  await driver.shell('getprop ro.product.model', { check: false });
  assert.equal(await count('wait-for-device'), 2, 'also where a failure is allowed');

  await change({ offline: 1_000, gone: true });
  await assert.rejects(driver.tap(10, 20), /connection to emulator-5580 was lost, and did not come back/);
  await assert.rejects(driver.tap(10, 20), /device offline/);
  assert.equal(await count('wait-for-device'), 3, 'no second wait');
  await change({ offline: 0, gone: false });
});

test('a borrowed device that went offline comes back online', async () => {
  const device = { serial: 'emulator-5580', state: 'device', emulator: true, settings: { airplane_mode_on: '0' } };
  await setState({ devices: [device, { ...device, serial: '192.168.1.5:5555' }] });
  const driver = await createDriver('android', { serial: 'emulator-5580' });
  await driver.network('offline');
  assert.equal((await settings('emulator-5580')).airplane_mode_on, '1');
  await driver.stop();
  assert.equal((await settings('emulator-5580')).airplane_mode_on, '0');
  const far = (running = await createDriver('android', { serial: '192.168.1.5:5555' }));
  await assert.rejects(far.network('offline'), /connected over the network/);
});

test('the status bar of a borrowed device is set once for pictures, and goes back', async () => {
  const device = { serial: 'emulator-5580', state: 'device', emulator: true, settings: { sysui_demo_allowed: '0' } };
  await setState({ devices: [device] });
  const driver = await createDriver('android', { serial: 'emulator-5580' });
  await driver.steadyStatusBar();
  await driver.steadyStatusBar();
  const demo = async () => (await calls()).map((args) => args.at(-1)).filter((command) => command.includes('systemui.demo'));
  assert.equal((await demo()).filter((command) => command.endsWith('command enter')).length, 1);
  assert.ok((await demo()).some((command) => command.endsWith('clock -e hhmm 0941')));
  await driver.stop();
  assert.ok((await demo()).at(-1).endsWith('command exit'));
  assert.equal((await settings('emulator-5580')).sysui_demo_allowed, '0');
});

test('dark mode on a borrowed device goes back to what it was', async () => {
  await setState({ devices: [{ serial: 'emulator-5580', state: 'device', emulator: true, settings: { night: 'auto' } }] });
  const driver = await createDriver('android', { serial: 'emulator-5580' });
  await driver.appearance('dark');
  assert.equal((await settings('emulator-5580')).night, 'yes');
  await driver.appearance('light');
  assert.equal((await settings('emulator-5580')).night, 'no');
  await driver.stop();
  assert.equal((await settings('emulator-5580')).night, 'auto');
});

test('large text on a borrowed device goes back to what it was', async () => {
  await setState({ devices: [{ serial: 'emulator-5580', state: 'device', emulator: true, settings: { font_scale: '1.15' } }] });
  const driver = await createDriver('android', { serial: 'emulator-5580' });
  await driver.textSize('largest');
  assert.equal((await settings('emulator-5580')).font_scale, '2.0');
  await driver.stop();
  assert.equal((await settings('emulator-5580')).font_scale, '1.15');
});

test('an app opens in another language and time zone, and a borrowed device gets its own back', async () => {
  const own = { zone: 'Europe/Paris', language: 'fr-FR', auto_time_zone: '1' };
  await setState({ devices: [{ serial: 'emulator-5580', state: 'device', emulator: true, settings: { ...own } }], front: 'com.example/.Main' });
  const driver = await createDriver('android', { serial: 'emulator-5580' });
  await driver.setLanguage('id-ID');
  await driver.setTimezone('Asia/Jakarta');
  await driver.launch('com.example');
  const { zone, language, auto_time_zone } = await settings('emulator-5580');
  assert.deepEqual({ zone, language, auto_time_zone }, { zone: 'Asia/Jakarta', language: 'id-ID', auto_time_zone: '0' });
  await driver.stop();
  const after = await settings('emulator-5580');
  assert.deepEqual({ zone: after.zone, language: after.language, auto_time_zone: after.auto_time_zone }, own);
});

test('an Android without a language for each app says so', async () => {
  await setState({ devices: [{ serial: 'emulator-5580', state: 'device', emulator: true, settings: {} }], sdk: '30' });
  const driver = (running = await createDriver('android', { serial: 'emulator-5580' }));
  await assert.rejects(driver.setLanguage('id-ID'), /needs Android 13 \(api 33\) or newer; this is api 30/);
});

/** The fingers in a `TouchEvent`. */
function readTouches(message) {
  const touches = [];
  for (let at = 0; at < message.length; ) {
    assert.equal(message[at], 0x0a);
    const end = at + 2 + message[at + 1];
    const values = {};
    for (at += 2; at < end; ) {
      const field = message[at++] >> 3;
      let value = 0;
      for (let shift = 0; ; shift += 7) {
        value += (message[at] & 127) << shift;
        if (message[at++] < 128) break;
      }
      values[field] = value;
    }
    touches.push({ x: values[1], y: values[2], finger: values[3], pressure: values[4] });
  }
  return touches;
}

/** The clipboard service of an emulator, with a token, and the file that says where it is. */
async function withClipboard(t, serial, content = '') {
  const state = { content, seen: [], touched: [] };
  const server = createServer();
  server.on('stream', (stream, headers) => {
    if (headers.authorization !== 'Bearer right=') return stream.respond({ ':status': 200, 'grpc-status': '16', 'grpc-message': 'no token' }, { endStream: true });
    const parts = [];
    stream.on('data', (part) => parts.push(part));
    stream.on('end', () => {
      const message = Buffer.concat(parts);
      assert.equal(message.readUInt32BE(1), message.length - 5);
      const reply = [];
      if (headers[':path'].endsWith('/sendTouch')) state.touched.push(Object.assign(readTouches(message.subarray(5)), { time: Date.now() }));
      else if (headers[':path'].endsWith('/setClipboard')) {
        const long = message.length > 5 + 2 + 127;
        if (message.length > 5) assert.equal(long ? (message[6] & 127) + (message[7] << 7) : message[6], message.length - (long ? 8 : 7));
        state.content = message.subarray(long ? 8 : 7).toString();
        state.seen.push(state.content);
      } else if (state.content) reply.push(10, Buffer.byteLength(state.content), ...Buffer.from(state.content));
      stream.respond({ ':status': 200, 'content-type': 'application/grpc' }, { waitForTrailers: true });
      stream.on('wantTrailers', () => stream.sendTrailers({ 'grpc-status': '0' }));
      stream.end(Buffer.from([0, 0, 0, 0, reply.length, ...reply]));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const saved = process.env.XDG_RUNTIME_DIR;
  process.env.XDG_RUNTIME_DIR = dir;
  t.after(() => {
    server.close();
    if (saved === undefined) delete process.env.XDG_RUNTIME_DIR;
    else process.env.XDG_RUNTIME_DIR = saved;
  });
  await mkdir(join(dir, 'avd/running'), { recursive: true });
  const describe = (pid, port, token) => writeFile(join(dir, `avd/running/pid_${pid}.ini`), `port.serial=${port}\ngrpc.port=${server.address().port}\ngrpc.token=${token}\n`);
  await describe(1, 5999, 'wrong');
  await describe(2, serial.split('-')[1], 'right=');
  return state;
}

test('text that an English keyboard lacks is pasted, and the clipboard gets its content back', async (t) => {
  await setState({ devices: phones() });
  running = await createDriver('android', { serial: 'emulator-5580' });
  const clipboard = await withClipboard(t, 'emulator-5580', 'mine');
  await running.type('Zoë 中文 🎉');
  assert.deepEqual(clipboard.seen, ['Zoë 中文 🎉', 'mine']);
  const long = `${'x'.repeat(300)}é`;
  await running.type(long);
  assert.deepEqual(clipboard.seen.slice(2), [long, 'mine']);
  const pastes = (await calls()).filter((args) => args[3] === 'input keyevent 279');
  assert.equal(pastes.length, 2);
  assert.ok(!JSON.stringify(await calls()).includes('Zo'), 'the text is in no command');
});

test('what an app copied is read from the clipboard of the emulator', async (t) => {
  await setState({ devices: phones() });
  running = await createDriver('android', { serial: 'emulator-5580' });
  const clipboard = await withClipboard(t, 'emulator-5580');
  assert.equal(await running.copied(), '');
  clipboard.content = 'SAVE20 für Zoë';
  assert.equal(await running.copied(), 'SAVE20 für Zoë');
  await running.copy('中文 9');
  assert.equal(clipboard.content, '中文 9');
});

test('a real phone, which has no clipboard service of an emulator, gets any text through a helper on it', async () => {
  await setState({ devices: phones() });
  running = await createDriver('android', { serial: 'PHONE1', allowPhysical: true });
  await running.type('Zoë 中文 🎉');
  assert.equal((await getState()).pasted, 'Zoë 中文 🎉');
  assert.equal(await running.copied(), '');
  await running.copy('SAVE20 für Zoë');
  assert.equal(await running.copied(), 'SAVE20 für Zoë');
  assert.ok(!JSON.stringify(await calls()).includes('Zo'), 'the text is in no command');
  assert.equal((await calls()).filter((args) => args[2] === 'push').length, 1);
});

test('a phone that keeps its clipboard from adb says so, without the text', async () => {
  await setState({ devices: phones(), locked: true });
  running = await createDriver('android', { serial: 'PHONE1', allowPhysical: true });
  for (const use of [() => running.type('secret é'), () => running.copy('secret'), () => running.copied()]) {
    await assert.rejects(use(), { message: 'this Android does not let adb use its clipboard' });
  }
});

// Android 16 puts the values deeper than the versions before.
const NOTES = `Current Notification Manager state:
  Notification List:
    NotificationRecord(0x07e91aa7: pkg=com.example user=UserHandle{0} id=7 tag=null importance=4 key=0|com.example|7|null|10216: Notification(channel=reminders vis=PRIVATE))
      uid=10216 userId=0
            tickerText=null
            extras={
                android.title=String (Water the plants)
                android.reduced.images=Boolean (true)
                android.text=SpannableString (Ann (2): the "big" one = first
and a second line)
                android.appInfo=ApplicationInfo (ApplicationInfo{82e7afd com.example})
            }
    NotificationRecord(0x05baf56d: pkg=android user=UserHandle{-1} id=26 tag=null importance=2 key=-1|android|26|null|1000: Notification(channel=DEVELOPER vis=PUBLIC))
      extras={
          android.title=String (USB debugging connected)
          android.text=String (Tap to disable USB debugging.)
      }
    NotificationRecord(0x0302ba43: pkg=com.example user=UserHandle{0} id=1 tag=null importance=2 key=0|com.example|1|null|10216: Notification(channel=reminders flags=GROUP_SUMMARY))
      extras={
          android.reduced.images=Boolean (true)
      }
  mSoundNotificationKey=null
  Archive:
    NotificationRecord(0x1: pkg=com.example)
          android.title=String (An old one)
      }
`;

test('what an app shows in its notifications is read from Android', () => {
  assert.deepEqual(readNotifications(NOTES, 'com.example'), [{ title: 'Water the plants', text: 'Ann (2): the "big" one = first\nand a second line', more: '' }]);
  assert.deepEqual(readNotifications(NOTES).map((note) => note.title), ['Water the plants', 'USB debugging connected']);
  assert.deepEqual(readNotifications('', 'com.example'), []);
});

test('a step waits for a notification of the app, and opens it from the list', async () => {
  const shown = '<hierarchy><node text="Water the plants" class="android.widget.TextView" bounds="[100,600][500,700]" /></hierarchy>';
  await setState({ devices: phones(), apps: ['com.example'], front: 'com.example/.Main', notes: NOTES, shown });
  running = await createDriver('android', { serial: 'emulator-5580' });
  await running.launch('com.example');
  const step = (action, text, more) => runStep(running, { action, text, timeout: 0, ...more });
  await step('assertNotified', 'the "big" one');
  await assert.rejects(step('assertNotified', 'USB debugging'), /no notification with "USB debugging" after 0s: the app shows "Water the plants: Ann/);
  await step('assertNotified', 'USB debugging', { app: 'android' });
  await step('openNotification', 'the "big" one');
  assert.equal((await getState()).tapped, 'input tap 300 650');
  await setState({ ...(await getState()), shown: '<hierarchy><node text="Other" class="android.widget.TextView" bounds="[0,0][9,9]" /></hierarchy>' });
  await assert.rejects(step('openNotification', 'Water'), /it is not in the list that opens from the top/);
  assert.equal((await getState()).shade, false, 'the list is closed again');
  await setState({ ...(await getState()), notes: '', package: '      android.permission.POST_NOTIFICATIONS: granted=false, flags=[]' });
  await assert.rejects(step('assertNotified', 'Water'), /com\.example may not show any: nobody has allowed it to/);
  await setState({ ...(await getState()), package: '' });
  await assert.rejects(step('assertNotified', 'Water'), /the app shows none/);
});

test("Android's note about a copied text is closed before it takes a tap", async () => {
  // As Android 13 lists it, above the open keyboard.
  const windows = `WINDOW MANAGER WINDOWS (dumpsys window windows)
  Window #1 Window{a1 u0 InputMethod}:
    touchable region=SkRegion((0,1517,1080,2400))
  Window #2 Window{324653 u0 ClipboardOverlay}:
    mViewVisibility=0x0 mHaveFrame=true mObscured=false
    touchable region=SkRegion((42,1248,274,1348)(21,1348,579,1501))
  Window #3 Window{b2 u0 com.example/.Main}:
    touchable region=SkRegion((0,0,1080,2400))`;
  await setState({ devices: phones(), windows });
  running = await createDriver('android', { serial: 'emulator-5580' });
  const under = { x: 0, y: 1295, width: 1080, height: 131 };
  assert.equal(await running.coverOf({ x: 600, y: 1295, width: 400, height: 131 }), undefined);
  assert.equal(await running.coverOf(under), "Android's note about the copied text");
  assert.equal(await running.uncover(under), true);
  assert.equal(await running.coverOf(under), undefined);
});

test('a photo goes into a folder of its own, is made the newest, and is waited for', async () => {
  await setState({ devices: phones() });
  running = await createDriver('android', { serial: 'emulator-5580' });
  await running.addMedia("my photos/a 'b'.png");
  const path = '/storage/emulated/0/Pictures/open-simulator/a__b_.png';
  const sent = (await calls()).map((args) => args.slice(2).join(' '));
  assert.ok(sent.indexOf(`push my photos/a 'b'.png ${path}`) >= 0);
  assert.ok(sent.indexOf(`shell touch ${path}`) > sent.indexOf(`push my photos/a 'b'.png ${path}`));
});

test('a fingerprint is set up in the settings of Android, and touches the sensor when an app asks', async () => {
  const finger = { count: 0, touched: [], asking: true };
  await setState({ devices: [{ serial: 'emulator-5580', state: 'device', emulator: true, settings: {} }], finger });
  const driver = await createDriver('android', { serial: 'emulator-5580' });
  const now = async () => JSON.parse(await readFile(join(dir, 'state.json'), 'utf8')).finger;
  await driver.biometrics('enrolled');
  assert.equal((await now()).count, 1);
  assert.match((await now()).pin, /set-pin 1234/);
  await setState({ ...JSON.parse(await readFile(join(dir, 'state.json'), 'utf8')), finger: { count: 1, touched: [], asking: true } });
  await driver.biometrics('enrolled');
  await driver.biometrics('noMatch');
  await driver.biometrics('match');
  assert.deepEqual((await now()).touched, ['2', '1'], 'nothing is set up twice');
  await driver.stop();
  assert.match((await now()).pin, /clear --old 1234/, 'a borrowed emulator loses the PIN again');
});

test('a real phone keeps its own PIN', async () => {
  await setState({ devices: [{ serial: 'emulator-5580', state: 'device', emulator: true, settings: {} }], emu: 'KO: not an emulator' });
  const driver = await createDriver('android', { serial: 'emulator-5580' });
  await assert.rejects(driver.biometrics('enrolled'), /works on emulators only/);
  await driver.stop();
  assert.doesNotMatch(await readFile(join(dir, 'calls'), 'utf8'), /set-pin/);
});

test('two fingers go to the emulator itself, on the screen as it is built, and leave it again', async (t) => {
  await setState({ devices: phones() });
  running = await createDriver('android', { serial: 'emulator-5580' });
  await assert.rejects(running.zoom('in'), /zoom needs an emulator that open-simulator started/);
  const { touched } = await withClipboard(t, 'emulator-5580');
  const { width, height } = await running.screenSize();
  await running.zoom('in');
  assert.ok((await calls()).some((args) => args.includes('settings put secure stylus_handwriting_enabled 0')), 'or the keyboard offers to try a stylus and takes all typing');
  const gap = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y);
  assert.deepEqual(touched[0].map((touch) => touch.finger), [0, 1]);
  assert.ok(gap(touched.at(-1)) > 1.9 * gap(touched[0]));
  assert.ok(touched.flat().every(({ x, y }) => x > 0 && x < width && y > 0 && y < height));
  assert.deepEqual(touched.at(-1).map((touch) => touch.pressure), [0, 0]);
  assert.ok(touched.slice(0, -1).flat().every((touch) => touch.pressure === 1));
  // An app that was busy for half a second gets the moves of that time as one. It still has to see the fingers move apart.
  const seen = touched.filter(({ time }, i) => !(touched[i + 1]?.time - time < 500));
  assert.ok(seen.length > 1 && gap(seen.at(-1)) > 1.3 * gap(seen[0]), `${seen.map(gap)}`);
});

test('two fingers on a folded phone are counted on its inner screen, as the emulator does', async (t) => {
  await setState({ devices: phones() });
  running = await createDriver('android', { serial: 'emulator-5580' });
  const { touched } = await withClipboard(t, 'emulator-5580');
  const screen = await running.screenSize();
  const shell = running.shell.bind(running);
  const info = (id, width, height) => `  DisplayDeviceInfo{"Screen ${id}": uniqueId="local:${id}", ${width} x ${height}, modeId 1}\n`;
  running.shell = async (command, ...rest) => (command === 'dumpsys display' ? { stdout: info(1, screen.width, screen.height) + info(0, screen.width * 2, screen.height * 3) } : shell(command, ...rest));
  await running.zoom('in');
  const middle = ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const { x, y } = middle(touched[0]);
  assert.ok(Math.abs(x - screen.width) <= 2 && Math.abs(y - screen.height * 1.5) <= 3, `${x},${y}`);
  assert.deepEqual(largestScreen(''), undefined);
});

test('a point on a turned screen is found on the screen as it is built', () => {
  const wide = { width: 2400, height: 1080 };
  assert.deepEqual(asBuilt({ x: 100, y: 200 }, { width: 1080, height: 2400 }, 0), { x: 100, y: 200 });
  assert.deepEqual(asBuilt({ x: 100, y: 200 }, wide, 1), { x: 879, y: 100 });
  assert.deepEqual(asBuilt({ x: 100, y: 200 }, wide, 270), { x: 200, y: 2299 });
});

test('the states of controls, also of a switch beside its words', () => {
  const node = (attributes, inside = '') => `<node class="a.View" bounds="[0,0][50,20]" ${attributes}>${inside}</node>`;
  const xml = [
    node('text="Newsletter" checkable="true" checked="true" clickable="true"'),
    node('text="" clickable="true"', node('text="Alerts"') + node('text="" checkable="true" checked="false"')),
    node('text="" checkable="true" checked="true" clickable="true"', node('text="Dark mode"')),
    node('text="" clickable="true"', node('text="Two"') + node('checkable="true"') + node('checkable="true"')),
    node('text="" clickable="true" scrollable="true"', node('text="Beside"') + node('checkable="true"')),
    node('text="Day" selected="true" clickable="true"') + node('text="Send" enabled="false" clickable="true"') + node('text="Plain"'),
  ].join('');
  const states = Object.fromEntries(parseUiAutomator(node('text=""', xml)).filter((e) => e.text).map((e) => [e.text, e.states]));
  assert.deepEqual(states, { Newsletter: ['checked'], Alerts: ['not checked'], 'Dark mode': ['checked'], Two: undefined, Beside: undefined, Day: ['selected'], Send: ['disabled'], Plain: undefined });
});

test('a switch on the line of free words tells their state, as in React Native, unless it could belong to others', () => {
  const node = (type, text, [x, y, right, bottom], more = '') => `<node class="android.widget.${type}" text="${text}" bounds="[${x},${y}][${right},${bottom}]" ${more} />`;
  const box = (x, y, more = '') => node('Switch', '', [x, y, x + 122, y + 71], `checkable="true" checked="true" clickable="true" ${more}`);
  // The first line is what a phone with React Native 0.88 showed.
  const page = [
    node('TextView', 'Wi-Fi', [42, 336, 123, 387]) + box(916, 326),
    node('TextView', 'Volume', [42, 397, 1038, 448]),
    node('TextView', 'Two', [42, 536, 123, 587]) + box(500, 526) + box(916, 526),
    node('TextView', 'Name', [42, 736, 123, 787]) + node('TextView', 'Sync', [500, 736, 600, 787]) + box(916, 726),
    node('TextView', 'Total', [42, 936, 123, 987]) + box(916, 926, 'content-desc="Offers"'),
  ].join('');
  const elements = parseUiAutomator(`<hierarchy><node class="android.view.ViewGroup" text="" bounds="[0,0][1080,2400]">${page}</node></hierarchy>`);
  const states = Object.fromEntries(elements.filter((e) => e.role === 'TextView').map((e) => [e.text, e.states]));
  assert.deepEqual(states, { 'Wi-Fi': ['checked'], Volume: undefined, Two: undefined, Name: undefined, Sync: ['checked'], Total: undefined });
  // Words with a state are still words: the box beside "Name" is the switch, and not "Sync".
  assert.equal(findElement(elements, { rightOf: { text: 'Name' } }).role, 'Switch');
});

test('controls that TalkBack could not name are those that Android marks', () => {
  const node = (attributes, inside = '') => `<node ${attributes} bounds="[10,20][50,80]">${inside}</node>`;
  const found = findUnnamed(`<hierarchy>${[
    node('NAF="true" text="" resource-id="a:id/cart" class="android.widget.ImageButton"'),
    node('text="" resource-id="a:id/buy" class="android.view.ViewGroup"', node('text="Buy" class="android.widget.TextView"')),
    node('NAF="true" text="" resource-id="a:id/mail" class="android.widget.EditText"'),
    '<node NAF="true" resource-id="a:id/gone" class="android.widget.Button" bounds="[0,0][0,0]" />',
  ].join('')}</hierarchy>`);
  assert.deepEqual(found.map((e) => [e.role, e.id, e.x, e.width]), [['ImageButton', 'a:id/cart', 10, 40]]);
});

test('what a finger hardly hits in an app, in the units of Android', () => {
  const node = (name, [x, y, right, bottom], more = 'clickable="true"', inside = '') => `<node text="${name}" resource-id="" class="android.widget.${name === 'Mail' ? 'EditText' : 'Button'}" bounds="[${x},${y}][${right},${bottom}]" ${more}>${inside}</node>`;
  const small = (inside, options) => smallOnScreen(readNodes(`<hierarchy>${inside}</hierarchy>`), { density: 320, ...options }).map((e) => [e.text, e.width, e.height, e.near?.text]);
  // Two pixels are one dp here.
  const [less, more] = [node('Less', [0, 0, 30, 30]), node('More', [32, 0, 62, 30])];
  assert.deepEqual(small(less + more), [['Less', 15, 15, 'More'], ['More', 15, 15, 'Less']]);
  assert.deepEqual(small(less + node('More', [100, 0, 130, 30])), []); // enough room between them
  assert.deepEqual(small(less + node('More', [32, 0, 62, 30], 'clickable="true" enabled="false"')), []);
  assert.deepEqual(small(less + more, { isHidden: (n) => n.text === 'More' }), []);
  assert.deepEqual(small(node('Buy', [0, 0, 90, 90]) + node('Mail', [0, 200, 400, 280], ''), { min: 48 }), [['Buy', 45, 45, undefined], ['Mail', 200, 40, undefined]]);
  // A row does something else than the button that removes it, but the same as its check box.
  assert.deepEqual(small(node('Row', [0, 0, 600, 100], 'clickable="true"', node('Remove', [560, 40, 590, 70]))), [['Remove', 15, 15, 'Row']]);
  assert.deepEqual(small(node('Row', [0, 0, 600, 100], 'clickable="true"', node('Done', [560, 40, 590, 70], 'checkable="true" clickable="true"'))), []);
  // As in the settings of most apps, where the row takes the tap and the switch only shows the state.
  assert.deepEqual(small(node('Alerts', [0, 0, 300, 30], 'clickable="true"', node('', [260, 0, 300, 30], 'checkable="true" clickable="false"')) + node('Next', [0, 32, 300, 130])), [['Alerts', 150, 15, 'Next']]);
  // The list cuts off what lies at its edge.
  assert.deepEqual(small(node('', [0, 0, 600, 400], 'scrollable="true"', node('Half', [0, 380, 600, 400]) + node('Whole', [10, 100, 590, 130])), { min: 24 }), [['Whole', 290, 15, undefined]]);
  assert.deepEqual(small(`<node class="android.webkit.WebView" bounds="[0,0][600,400]">${less}${more}</node>`), []);
});

test('a row under a bar that stays in place is covered, and a finger on its neighbour moves it clear', () => {
  const node = (text, [x, y, right, bottom], inside = '', more = '') => `<node text="${text}" class="android.widget.TextView" content-desc="" bounds="[${x},${y}][${right},${bottom}]" ${more}>${inside}</node>`;
  const tap = 'clickable="true"';
  const row = (n, y) => node(`Row ${n}`, [0, y, 1080, y + 150], '', tap);
  // As a Pixel 7 with Android 15 lists a page with a list, a round button and a bar.
  const list = node('', [0, 360, 1080, 2400], [row(9, 1560), row(10, 1710), row(11, 1860), row(12, 2010), row(13, 2160), node('Just words', [0, 2310, 1080, 2400])].join(''), 'scrollable="true"');
  const bar = node('', [0, 2080, 1080, 2400], node('Home', [0, 2080, 360, 2400], '', tap) + node('Cart', [360, 2080, 720, 2400], '', tap), tap);
  const back = node('Map', [0, 0, 1080, 2400], '', tap);
  const xml = `<hierarchy>${node('', [0, 0, 1080, 2400], back + list + node('Add', [390, 1740, 690, 1900], '', tap) + bar)}</hierarchy>`;
  const elements = parseUiAutomator(xml);
  const covers = Object.fromEntries(elements.filter((e) => e.text).map((e) => [e.text, e.coveredBy]));
  assert.deepEqual(covers, { Map: undefined, 'Row 9': undefined, 'Row 10': 'TextView "Add"', 'Row 11': undefined, 'Row 12': 'TextView "Cart"', 'Row 13': 'TextView "Cart"', 'Just words': undefined, Add: undefined, Home: undefined, Cart: undefined });
  const way = (text) => wayClear(xml, elements.find((e) => e.text === text), 2400);
  assert.deepEqual(way('Row 12'), [{ x: 540, y: 1935 }, { x: 540, y: 1497 }]);
  assert.equal(way('Cart'), undefined);
  assert.deepEqual(wayClear(xml, elements.find((e) => e.text === 'Row 11'), 2400, 1700), [{ x: 540, y: 1635 }, { x: 540, y: 1047 }], 'not on the keys');
});

test('a text with quotes in it is read as it is', () => {
  // Android writes such a value between single quotes, and does not escape the double ones.
  const [found, field] = parseUiAutomator(`<hierarchy><node index="0" text='No results for "it&apos;s &lt;milk&gt;"' class="android.widget.TextView" enabled="true" bounds="[0,0][500,50]" /><node index="1" text='say enabled="false"' class="android.widget.EditText" enabled="true" bounds="[0,60][500,110]" /></hierarchy>`);
  assert.equal(found.text, 'No results for "it\'s <milk>"');
  assert.deepEqual([field.text, field.states], ['say enabled="false"', undefined]);
});

test('a link under a bar of its own web page is covered', () => {
  const node = (text, role, [x, y, right, bottom], inside = '', more = '') => `<node text="${text}" class="android.${role}" content-desc="" bounds="[${x},${y}][${right},${bottom}]" ${more}>${inside}</node>`;
  const tap = 'clickable="true"';
  const row = (n, y) => node('', 'view.View', [147, y, 1042, y + 137], node(`Row ${n}`, 'view.View', [147, y, 300, y + 61], '', tap));
  const below = (n) => node(`Row ${n}`, 'view.View', [0, 0, 0, 0], '', tap);
  // As Android 15 lists a page with fixed bars at the top and at the bottom.
  const list = node('', 'widget.ListView', [42, 40, 1042, 2400], row(1, 40) + row(2, 989) + row(9, 2039) + row(10, 2170) + row(11, 2302) + below(12) + below(13));
  const bar = (name, y) => node('', 'view.View', [0, y, 1080, y + 159], node(name, 'widget.Button', [0, y, 540, y + 159], '', tap));
  const page = (inside) => `<hierarchy>${node('', 'webkit.WebView', [0, 0, 1080, 2400], node('Shop', 'webkit.WebView', [0, 0, 1080, 2400], inside), 'scrollable="true"')}</hierarchy>`;
  for (const inside of [bar('Menu', 0) + list + bar('Home', 2241), bar('Home', 2241) + bar('Menu', 0) + list]) {
    const elements = parseUiAutomator(page(inside));
    const covered = Object.fromEntries(elements.filter((e) => e.coveredBy).map((e) => [e.text, e.coveredBy]));
    assert.deepEqual(covered, { 'Row 1': 'Button "Menu"', 'Row 11': 'Button "Home"' });
    assert.deepEqual(wayClear(page(inside), elements.find((e) => e.text === 'Row 11'), 2400), [{ x: 224, y: 2201 }, { x: 224, y: 1781 }]);
  }
});

test('the place of the keyboard comes from the windows of Android 15', () => {
  const bar = 'InsetsSource id=406f0001 type=navigationBars frame=[0,2337][1080,2400] visible=true flags=SUPPRESS_SCRIM sideHint=BOTTOM';
  assert.equal(keyboardTop(`  InsetsSource id=3 type=ime frame=[0,1517][1080,2400] visibleFrame=[0,1517][1080,2400] visible=true flags= sideHint=BOTTOM\n  ${bar}`), 1517);
  assert.equal(keyboardTop(`  InsetsSource id=3 type=ime frame=[0,0][0,0] visible=false flags= sideHint=NONE\n  ${bar}`), undefined);
});

test('typed text keeps its percent signs, waits for a slow field, and tells when no field took it', async () => {
  const sent = async () => JSON.parse(await readFile(join(dir, 'state.json'), 'utf8')).typing.sent;
  await setState({ devices: phones(), typing: { busy: 2 } });
  running = await createDriver('android', { serial: 'emulator-5580' });
  assert.equal(await running.type('100%sure, 5 %d %%s'), undefined);
  // Android's own command writes a space for each %s.
  assert.equal(await sent(), "input text '100%' && input text 'sure,%s5%s%d%s%%' && input text 's'");
  await setState({ devices: phones(), typing: { busy: 1000 } });
  assert.equal(await running.type('lost'), 'no text field was selected, so only the app itself got the keys');
  assert.equal(await sent(), "input text 'lost'", 'a game listens to keys without a field');
});

test('a back right after another one waits until the screen rests, or what closes would take it', async () => {
  const phone = new AndroidDriver();
  const sent = [];
  const answer = async (command) => {
    if (!command.startsWith('push')) sent.push(/uiautomator/.test(command) ? 'look' : command);
    return { stdout: '<hierarchy></hierarchy>' };
  };
  Object.assign(phone, { shell: answer, adb: (args) => answer(args.join(' ')) });
  await phone.back();
  await phone.back();
  assert.deepEqual(sent, ['input keyevent 4', 'look', 'input keyevent 4']);
});

test('a download of the Android SDK that breaks off is tried again, and a wrong package is not', async () => {
  const file = join(dir, 'sdkmanager');
  const manager = async (message, failures) => {
    await writeFile(join(dir, 'tries'), '');
    await writeFile(file, `#!${process.execPath}
const fs = require('node:fs');
fs.appendFileSync(${JSON.stringify(join(dir, 'tries'))}, process.argv.slice(2).join(' ') + '\\n');
if (fs.readFileSync(${JSON.stringify(join(dir, 'tries'))}, 'utf8').trim().split('\\n').length <= ${failures}) {
  console.error(${JSON.stringify(message)});
  process.exit(1);
}
`);
    await chmod(file, 0o755);
  };
  const tries = async () => (await readFile(join(dir, 'tries'), 'utf8')).trim().split('\n');
  const broken = 'Warning: An error occurred while preparing SDK package Android Emulator: Premature EOF.';
  await manager(broken, 2);
  await installPackages(file, ['emulator', 'platform-tools'], { pause: 1 });
  assert.deepEqual(await tries(), Array(3).fill('--install emulator platform-tools'));
  await manager(broken, 9);
  await assert.rejects(installPackages(file, ['emulator'], { pause: 1 }), /Premature EOF/);
  assert.equal((await tries()).length, 3);
  await manager('Warning: Failed to find package nothing', 9);
  await assert.rejects(installPackages(file, ['nothing'], { pause: 1 }), /Failed to find package/);
  assert.equal((await tries()).length, 1);
});

test('a tap on a question about a permission waits until touches reach it, and goes where it is then', async () => {
  const dump = (window) => `INPUT MANAGER (dumpsys input)\n  FocusedDisplayId: 0\n  FocusedWindows:\n    displayId=0, name='d2f1a0c ${window}'\n  TouchStates: <no displays touched>\n`;
  assert.equal(touchedWindow(dump('tea/tea.Main')), 'tea/tea.Main');
  assert.equal(touchedWindow('  FocusedWindows: <none>\n'), undefined);
  const phoneWith = async (app, windows, tops = [1500]) => {
    const driver = new AndroidDriver();
    const asked = [];
    driver.adb = async (args, { binary } = {}) => {
      const command = args.at(-1);
      let stdout = '';
      if (command.startsWith('uiautomator dump')) stdout = `<hierarchy rotation="0"><node index="0" text="Don't allow" resource-id="" class="android.widget.Button" package="${app}" content-desc="" clickable="true" enabled="true" bounds="[100,${tops[0]}][980,${tops[0] + 104}]" /></hierarchy>`, tops.length > 1 && tops.shift();
      else if (command === 'dumpsys input') asked.push('look'), (stdout = windows.length > 1 ? windows.shift() : windows[0]);
      else if (command.startsWith('input tap')) asked.push(command.replace('input ', ''));
      return { code: 0, stdout: binary ? Buffer.from(stdout) : stdout, stderr: '' };
    };
    const [button] = await driver.elements();
    await driver.tap(button.x + button.width / 2, button.y + button.height / 2);
    return asked;
  };
  const question = 'com.google.android.permissioncontroller';
  assert.deepEqual(await phoneWith(question, [dump('tea/tea.Main'), dump(`${question}/com.android.Grant`)]), ['look', 'look', 'tap 540 1552']);
  for (const chooser of ['com.google.android.providers.media.module', 'com.android.documentsui', 'com.android.intentresolver']) {
    assert.deepEqual(await phoneWith(chooser, [dump('tea/tea.Main'), dump(`${chooser}/.Main`)]), ['look', 'look', 'tap 540 1552'], chooser);
  }
  assert.deepEqual(await phoneWith(question, ['']), ['look', 'tap 540 1552'], 'an Android version that does not say');
  assert.deepEqual(await phoneWith('tea', [dump('other/.Main')]), ['tap 540 1552'], 'an app of its own');
  assert.deepEqual(await phoneWith(question, [dump(`${question}/com.android.Grant`)], [1994, 1500]), ['look', 'tap 540 1552'], 'listed near the bottom before it stands in its place');
  assert.deepEqual(await phoneWith('tea', [dump('tea/.Main')], [1994, 1500]), ['tap 540 2046'], 'only questions are looked at twice');
});
