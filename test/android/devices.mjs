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
    'screenshot',
    { open: 'sample-choices://form' },
    { select: { text: 'Size', option: 'Large' } },
    see('Large'),
    'home',
    { launch: { app, restart: false } },
    see('Large'),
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
  if (device === 'foldable') {
    const look = async (command) => { const { stdout, stderr } = await driver.shell(command, { check: false }); console.log(`PROBE ${command.slice(0, 150)}\n${(stdout + stderr).trim().slice(0, 2500)}`); };
    const state = 'echo "lock $(settings get secure device_state_rotation_lock) accel $(settings get system accelerometer_rotation) user $(settings get system user_rotation)"; dumpsys window displays | grep -oE "cur=[0-9x]+|mUserRotationMode=[A-Z_]+|mUserRotation=[A-Z_0-9]+" | tr "\\n" " "';
    const who = 'dumpsys settings | grep -E "accelerometer_rotation|device_state_rotation" | tail -25; dumpsys window | grep -iE "rotat" | head -40';
    for (const fold of ['closed', 'half', 'open']) { await driver.fold(fold); await look(state); }
    await look(who);
    await look(`settings put system accelerometer_rotation 0; settings put system user_rotation 1; for i in 1 2 3 4 5 6 7 8; do ${state}; echo; sleep 0.3; done`);
    await look(who);
    await look(`settings put system accelerometer_rotation 0; sleep 2; ${state}`);
    await look(`cmd window fixed-to-user-rotation enabled; sleep 3; ${state}`);
    await look(`settings put system user_rotation 0; sleep 3; ${state}`);
    await look(`settings put system user_rotation 1; sleep 3; ${state}`);
    await driver.fold('closed'); await look(state);
    await driver.fold('open'); await look(state);
    await look(`cmd window fixed-to-user-rotation default; settings put system user_rotation 0; settings put system accelerometer_rotation 1; sleep 3; ${state}`);
  }
  // PROBE END
  const flow = parseFlow(FLOWS[device]);
  checkRequest({ target: 'android', device, steps: flow.steps });
  const report = await runFlow(driver, flow, { outDir: out, onStep: (e) => console.log(`${e.ok ? 'ok    ' : 'FAILED'} ${e.action} ${e.error ?? e.output ?? ''}`) });
  console.log(`Started in ${Math.round(driver.timings.bootMs / 1000)}s`);
  if (device === 'foldable') assert.equal(report.steps.find((step) => step.action === 'rotate')?.output, undefined, 'the screen turned');
  assert.ok(report.ok, `failed. On screen: ${report.finalElements}`);
  const explored = await runFlow(driver, parseFlow([{ launch: app }, { explore: { screens: 3, time: '60s' } }]), { outDir: `${out}-explore` });
  const found = explored.steps.at(-1);
  console.log(found.error ?? found.output);
  assert.match(found.error ?? found.output, /Explored \d+ screens? with [1-9]\d* taps?/);
} finally {
  await driver.stop();
}
