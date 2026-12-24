import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { parseDevices } from '../src/drivers/android.js';
import { createDriver } from '../src/drivers/index.js';

const savedPath = process.env.PATH;
const savedHome = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT];
let dir;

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
const state = JSON.parse(fs.readFileSync(file));
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(join(dir, 'calls'))}, JSON.stringify(args) + '\\n');
if (args[0] === 'devices') console.log('List of devices attached\\n' + state.devices.map((d) => d.serial + '\\t' + d.state).join('\\n'));
if (args[0] === '-s') {
  const device = state.devices.find((d) => d.serial === args[1]);
  const command = args[3] ?? '';
  let m;
  if (command.includes('qemu')) console.log(device.emulator ? '1' : '');
  else if (command.includes('ro.product.model')) console.log('Fake');
  else if (command.includes('ro.build')) console.log('15');
  else if ((m = command.match(/^settings get global (\\S+)/))) console.log(device.settings[m[1]] ?? 'null');
  else if ((m = command.match(/^settings put global (\\S+) (.*)/))) {
    if (state.failOn === m[1] && m[2] === '0') { console.error('device went away'); process.exit(1); }
    device.settings[m[1]] = m[2].replace(/'/g, '');
  } else if ((m = command.match(/^settings delete global (\\S+)/))) delete device.settings[m[1]];
  else if (command.includes('resolve-activity')) console.log('priority=0\\ncom.example/.Main');
  else if (command === 'dumpsys window displays') console.log(state.displays ?? '');
  else if (command === 'wm size') console.log('Physical size: 1080x2400');
  else if (command.startsWith('dumpsys')) console.log('  topResumedActivity=ActivityRecord{1 u0 ' + state.front + ' t8}');
  else if (command.startsWith('input text')) { console.error('failed near ' + command); process.exit(1); }
  fs.writeFileSync(file, JSON.stringify(state));
}
`,
  );
  await chmod(join(dir, 'adb'), 0o755);
  process.env.PATH = `${dir}:${savedPath}`;
});
afterEach(() => {
  process.env.PATH = savedPath;
  for (const [i, name] of ['ANDROID_HOME', 'ANDROID_SDK_ROOT'].entries()) if (savedHome[i]) process.env[name] = savedHome[i];
});

const original = { window_animation_scale: '1.5', animator_duration_scale: '0.5' };
const setState = (state) => writeFile(join(dir, 'state.json'), JSON.stringify(state));
const settings = async (serial) => JSON.parse(await readFile(join(dir, 'state.json'), 'utf8')).devices.find((d) => d.serial === serial).settings;
const calls = async () => (await readFile(join(dir, 'calls'), 'utf8')).trim().split('\n').map(JSON.parse);
const phones = () => [
  { serial: 'PHONE1', state: 'device', settings: { ...original } },
  { serial: 'emulator-5580', state: 'device', emulator: true, settings: { ...original } },
  { serial: 'PHONE2', state: 'unauthorized', settings: {} },
  { serial: 'PHONE3', state: 'offline', settings: {} },
];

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

test('swipes stay on a screen that is turned sideways', async () => {
  await setState({ devices: phones(), displays: '    init=1080x2400 420dpi cur=2400x1080 app=2400x1017 rng=1080x1017-2400x2337' });
  const driver = await createDriver('android', { serial: 'emulator-5580' });
  await driver.swipe('up');
  assert.ok((await calls()).some((args) => args[3] === 'input swipe 1200 810 1200 270 300'));
  await setState({ devices: phones() });
  assert.deepEqual(await driver.screenSize(), { width: 1080, height: 2400 }, 'without that answer, the upright size is used');
  await driver.stop();
});
