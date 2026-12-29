// Tests an app of our own on a device that is no phone. Usage: node test/android/devices.mjs <watch|tv|foldable|car|desktop|headset> <app.apk> [report folder]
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
    // Two screens of one app beside each other, each in a window of its own.
    { launch: 'com.android.settings' },
    see('Airplane mode'),
    { assertVisible: 'Notifications' },
    { tap: 'Notifications' },
    { assertNotVisible: { text: 'Airplane mode', timeout: TIMEOUT } },
    { assertVisible: 'Battery' },
    'screenshot',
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
  headset: [
    { install: apk },
    { launch: app },
    see('Zoom: none'),
    { tap: 'Newsletter' },
    { assertVisible: { text: 'Newsletter', state: 'checked' } },
    { type: { text: 'Ann', into: 'Your name' } },
    see('Ann'),
    'screenshot',
    // The window is wider than the picture has pixels.
    { tap: { x: 1700, y: 1064 } },
    { assertNotVisible: { text: 'Place: unknown', timeout: TIMEOUT } },
    'home',
    { launch: { app, restart: false } },
    see('Ann'),
    { open: 'sample-rows://list' },
    { scrollTo: 'Row 25' },
    { tap: 'Row 25' },
    see('Chosen: Row 25'),
    { launch: 'com.android.settings' },
    see('Network & internet'),
    // At the right edge of the window, further than the picture has pixels.
    { waitFor: { id: 'android:id/switch_widget', timeout: TIMEOUT } },
    // Settings has two lists beside each other here, and the middle is on the right one.
    { swipe: 'up' },
    { assertNotVisible: 'Add VPN profile' },
    { tap: 'Notifications' },
    { assertNotVisible: { text: 'Airplane mode', timeout: TIMEOUT } },
    { scrollTo: { text: 'System', in: { id: 'com.android.settings:id/main_content_scrollable_container' } } },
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
