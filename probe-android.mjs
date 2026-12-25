import { createDriver } from './src/drivers/index.js';
import { runStep } from './src/runner.js';
import { normalizeStep } from './src/flow.js';
import { writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const apk = process.argv[2], kind = process.argv[3];
const d = await createDriver('android', {});
const APP = 'dev.opensimulator.sample';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = async (c) => (await d.shell(c, { check: false })).stdout.trim();
const run = async (s) => { try { const r = await runStep(d, normalizeStep(s)); console.log('STEP', JSON.stringify(s), r.text ?? 'ok'); } catch (e) { console.log('STEP', JSON.stringify(s), 'ERR', e.message.slice(0, 200)); } };
const state = async (n) => {
  console.log(`== ${n} FOCUS`, (await sh('dumpsys window | grep -E "mCurrentFocus|mFocusedApp|mInTouchMode|mInputMethodTarget"')).replace(/\s+/g, ' '));
  console.log(`== ${n} IME`, (await sh('dumpsys input_method | grep -E "mInputShown|mShowRequested|mServedView|mCurMethodId|isStylus" | head -8')).replace(/\s+/g, ' '));
  console.log(`== ${n} TOUCH`, (await sh('dumpsys input | grep -iE "TouchStates|down=|Pointer ids|FocusedWindow|Slot|TouchStatesByDisplay|MotionEvent\\(|deviceId=[0-9-]+, source" | head -40')).replace(/\s+/g, ' ').slice(0, 2500));
  writeFileSync('s.png', await d.screenshot()); execFileSync('convert', ['s.png', '-resize', '270x', '-quality', '45', 's.jpg']);
  readFileSync('s.jpg').toString('base64').match(/.{1,900}/g).forEach((l) => console.log(`IMG ${n} ${l}`));
};
await run({ install: apk }); await run({ launch: APP }); await wait(3000);
if (kind === 'two') { await run({ zoom: { direction: 'in', x: 300, y: 900 } }); await run({ zoom: { direction: 'out', x: 800, y: 900 } }); }
if (kind === 'one') { const { openEmulator } = await import('./src/drivers/android-emulator.js'); const e = await openEmulator(d.serial); await e.touch([{ x: 540, y: 300 }]); await wait(50); await e.lift([{ x: 540, y: 300 }]); console.log('one finger'); }
await wait(1500); await state('1after');
await run({ tap: 'Your name' }); await run({ type: { text: 'Wrong', reveal: true } }); await wait(1500); await state('2typed');
await run('clear'); await wait(500); await state('3cleared');
await run({ type: { text: 'Ada L', reveal: true } }); await wait(1500); await state('4typed');
console.log('LOG', (await sh('logcat -d -t 400 | grep -iE "InputDispatcher|InputReader|InputMethod|Latin|stylus|focus" | tail -40')).slice(0, 6000));
await d.stop();
