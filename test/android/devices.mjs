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
    { open: 'sample-rows://list' },
    { type: { text: 'Row 2', into: 'Find a row' } },
    'home',
    { launch: { app, restart: false } },
    see('Find a row'),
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
  if (device === 'foldable') {
    const size = 'dumpsys window displays | grep -oE "cur=[0-9x]+|mCurrentRotation=[A-Z_0-9]+|mUserRotationMode=[A-Z_]+|mUserRotation=[A-Z_0-9]+|mFixedToUserRotation=[a-z]+"';
    const state = `settings list secure | grep device_state_rot; settings list system | grep -i "^accel.*rotat\\|^user_rot"; wm size; ${size}`;
    const steps = [{ install: apk }, { launch: app }, { fold: 'closed' }, { fold: 'half' }, { fold: 'open' }, { rotate: 'landscape' }];
    await look(state);
    for (const step of steps) { const tried = await runFlow(driver, parseFlow([step]), { outDir: `${out}-probe` }); console.log(`STEP ${JSON.stringify(step)} ${tried.ok} ${tried.steps[0].output ?? tried.steps[0].error ?? ''}`); if (!step.install) await look(state); }
    for (const command of ['settings put system user_rotation 0; sleep 1; settings put system user_rotation 1; sleep 4', 'cmd window user-rotation lock 1; sleep 4', 'am force-stop dev.opensimulator.sample; sleep 3', 'cmd window user-rotation lock 0; sleep 3; cmd window user-rotation lock 1; sleep 4']) { await look(command); await look(state); }
    await look('settings put system user_rotation 0; cmd window user-rotation lock 0');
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
