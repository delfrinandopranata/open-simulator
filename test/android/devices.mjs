// Tests an app of our own on a device that is no phone. Usage: node test/android/devices.mjs <watch|tv|foldable|car|desktop> <app.apk> [report folder]
import assert from 'node:assert/strict';
import { createDriver } from '../../src/drivers/index.js';
import { checkRequest, parseFlow } from '../../src/flow.js';
import { runFlow } from '../../src/runner.js';

const [device, apk, out = `android-${process.argv[2]}`] = process.argv.slice(2);
const app = 'dev.opensimulator.sample';
const TIMEOUT = 60_000;
const see = (text) => ({ waitFor: { text, timeout: TIMEOUT } });
const FLOWS = {
  watch: [
    { install: apk },
    { launch: app },
    see('Newsletter'),
    { tap: 'Newsletter' },
    { assertVisible: { text: 'Newsletter', state: 'checked' } },
    'screenshot',
    { key: 'crown' },
    see('Recents'),
    { launch: app },
    see('Zoom: none'),
    { launch: 'com.google.android.apps.wearable.settings' },
    see('Connectivity'),
    { scrollTo: 'Apps & notifications' },
    { tap: 'Apps & notifications' },
    { assertNotVisible: 'Gestures' },
    'back',
    see('Gestures'),
  ],
  foldable: [
    { install: apk },
    { launch: app },
    see('Zoom: none'),
    { type: { text: 'Ann', into: 'Your name' } },
    'screenshot',
    { fold: 'closed' },
    see('Screen: upright'),
    { tap: 'Newsletter' },
    { assertVisible: { text: 'Newsletter', state: 'checked' } },
    { zoom: { direction: 'in', x: 800, y: 1212 } },
    see('Zoom: in, right'),
    { zoom: { direction: 'out', x: 280, y: 1212 } },
    see('Zoom: out, left'),
    'screenshot',
    { fold: 'half' },
    { fold: 'open' },
    { zoom: 'in' },
    see('Zoom: in'),
    { rotate: 'landscape' },
    see('Screen: sideways'),
  ],
  car: [
    { install: apk },
    { launch: { app, fresh: true, permissions: { camera: 'deny' } } },
    see('Camera: not allowed'),
    { tap: 'Newsletter' },
    { assertVisible: { text: 'Newsletter', state: 'checked' } },
    { type: { text: 'Ann', into: 'Your name', reveal: true } },
    'screenshot',
    'home',
    { launch: { app, restart: false } },
    see('Your name'),
  ],
  desktop: [
    { install: apk },
    { launch: app },
    see('Zoom: none'),
    { tap: 'Newsletter' },
    { assertVisible: { text: 'Newsletter', state: 'checked' } },
    { type: { text: 'Ann', into: 'Your name', reveal: true } },
    'screenshot',
  ],
  tv: [
    { install: apk },
    { launch: app },
    see('Playing: nothing'),
    { key: 'down' },
    { key: 'right' },
    { key: 'ok' },
    see('Playing: Films'),
    { tap: 'Music' },
    see('Playing: Music'),
    'screenshot',
  ],
};

const driver = await createDriver('android', { device });
try {
  console.log(`Ready: ${driver.device}`);
  // PROBE
  const look = async (command) => { const { stdout, stderr } = await driver.shell(command, { check: false }); console.log(`PROBE ${command}\n${(stdout + stderr).slice(0, 1800)}`); };
  if (device === 'car') {
    for (const command of ['am get-current-user', 'pm list users', 'ls -d /storage/emulated/*', 'mkdir -p /storage/emulated/10/Pictures/x; echo $?; ls /storage/emulated/10', 'content query --user 10 --uri content://media/external/file --projection _id | head -3', 'content query --uri content://media/external/file --projection _id | head -3']) await look(command);
  }
  if (device === 'foldable') {
    const size = 'dumpsys window displays | grep -oE "cur=[0-9x]+|mCurrentRotation=[A-Z_0-9]+|mUserRotationMode=[A-Z_]+|mUserRotation=[A-Z_0-9]+|mFixedToUserRotation=[a-z]+"';
    for (const command of ['settings list secure | grep -i rotat; settings list system | grep -i rotat', size, 'settings put system accelerometer_rotation 0; settings put system user_rotation 1; sleep 4', size, 'settings list secure | grep -i rotat; settings list system | grep -i rotat', 'cmd window user-rotation lock 1; sleep 4', size, 'cmd window user-rotation lock 0; sleep 4; cmd window fixed-to-user-rotation enabled; cmd window user-rotation lock 1; sleep 4', size, 'cmd window user-rotation lock 0; cmd window fixed-to-user-rotation default; settings put system user_rotation 0']) await look(command);
  }
  // PROBE END
  const flow = parseFlow(FLOWS[device]);
  checkRequest({ target: 'android', device, steps: flow.steps });
  const report = await runFlow(driver, flow, { outDir: out, onStep: (e) => console.log(`${e.ok ? 'ok    ' : 'FAILED'} ${e.action} ${e.error ?? e.output ?? ''}`) });
  console.log(`Started in ${Math.round(driver.timings.bootMs / 1000)}s`);
  assert.ok(report.ok, `failed. On screen: ${report.finalElements}`);
  const explored = await runFlow(driver, parseFlow([{ launch: app }, { explore: { screens: 3, time: '60s' } }]), { outDir: `${out}-explore` });
  const found = explored.steps.at(-1);
  console.log(found.error ?? found.output);
  assert.match(found.error ?? found.output, /Explored \d+ screens? with [1-9]\d* taps?/);
} finally {
  await driver.stop();
}
