import { createDriver } from '../../src/drivers/index.js';
import { normalizeStep } from '../../src/flow.js';
import { runStep } from '../../src/runner.js';
const d = await createDriver('android', {});
const sh = async (c) => (await d.shell(c, { check: false })).stdout;
const run = (s) => runStep(d, normalizeStep(s));
const SEARCH = 'com.google.android.settings.intelligence';
const until = Date.now() + 9 * 60_000;
let bad = 0;
for (let i = 0; i < 25 && Date.now() < until && bad < 3; i++) {
  const fresh = i > 0;
  if (fresh) await sh(`pm clear ${SEARCH}; am force-stop com.android.settings`);
  await sh('logcat -b all -c');
  let step;
  try {
    for (step of [{ launch: 'com.android.settings' }, { waitFor: { text: 'Network & internet', timeout: 60000 } }, { tap: 'Search settings' }, { waitFor: { id: 'open_search_view_edit_text', timeout: 60000 } }, { type: { text: 'Wrong' } }, { assertVisible: 'Wrong' }, 'clear', { type: { text: 'Battery' } }, { assertVisible: 'Battery' }, { wait: 8000 }, { assertVisible: { id: 'open_search_view_edit_text' } }]) await run(step);
    console.log(`round ${i} fine`);
  } catch (err) {
    bad++;
    console.log(`round ${i} FAILED at ${JSON.stringify(step)}: ${err.message.slice(0, 150)}`);
    console.log((await sh(`logcat -b crash -d | tail -40`)).slice(0, 5000));
    console.log((await sh(`logcat -b events -d | grep -E "am_|wm_|input_|proc" | grep -iE "settings|crash|anr|kill" | tail -60`)).slice(0, 9000));
    console.log((await sh(`logcat -b main,system -d | grep -iE "ActivityManager|ActivityTaskManager|AndroidRuntime|settings.intelligence|PackageManager" | tail -60`)).slice(0, 9000));
  }
}
await d.stop();
