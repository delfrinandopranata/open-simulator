// Tests an app of our own on a device that is no phone. Usage: node test/android/devices.mjs <watch|tv|foldable> <app.apk> [report folder]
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
    { scrollTo: 'Find me' },
    'screenshot',
    { key: 'crown' },
    see('Recents'),
    { launch: app },
    see('Zoom: none'),
    { launch: 'com.google.android.apps.wearable.settings' },
    see('Connectivity'),
    { tap: 'Display' },
    { assertNotVisible: 'Connectivity' },
    'back',
    see('Connectivity'),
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
    { zoom: 'in' },
    see('Zoom: in'),
    'screenshot',
    { fold: 'half' },
    { fold: 'open' },
    { zoom: 'out' },
    see('Zoom: out'),
    { rotate: 'landscape' },
    see('Screen: sideways'),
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
    const short = (text) => ({ waitFor: { text, timeout: 8000 } });
    const touches = async () => (await driver.shell('dumpsys input | grep -E "^ +[0-9]+: virtio_input_multi|MT_POSITION_X|AssociatedDisplay|Viewport INTERNAL"')).stdout.split('\n').map((line) => line.trim().replace(/.*(ABS_MT_POSITION_X=\d+), (ABS_MT_POSITION_Y=\d+).*/, '$1 $2')).join(' ; ');
    for (const steps of [
      [{ install: apk }, { launch: app }, { zoom: 'out' }, short('Zoom: out')],
      [{ zoom: 'in' }, short('Zoom: in')],
      [{ fold: 'closed' }, { zoom: 'in' }, short('Zoom: in')],
      [{ zoom: 'out' }, short('Zoom: out')],
      [{ fold: 'open' }, { zoom: 'out' }, short('Zoom: out')],
      [{ zoom: 'in' }, short('Zoom: in')],
      [{ fold: 'half' }, { wait: 5000 }, { zoom: 'out' }, short('Zoom: out')],
      [{ fold: 'open' }, { wait: 5000 }, { zoom: 'in' }, short('Zoom: in')],
      [{ zoom: { direction: 'out', x: 1038, y: 1960 } }, short('Zoom: out')],
      [{ rotate: 'landscape' }, { zoom: 'in' }, short('Zoom: in')],
      [{ rotate: 'portrait' }, { zoom: 'out' }, short('Zoom: out')],
    ]) {
      const tried = await runFlow(driver, parseFlow(steps), { outDir: `${out}-probe` });
      console.log(`TRY ${JSON.stringify(steps.slice(0, -1))} ${tried.ok} ${tried.steps.at(-1).error?.slice(0, 300) ?? ''}\n  ${await touches()}`);
    }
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
