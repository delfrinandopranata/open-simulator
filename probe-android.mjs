import { createDriver } from './src/drivers/index.js';
const d = await createDriver('android', {});
const t0 = Date.now(); const log = (...a) => console.log(Math.round((Date.now() - t0) / 1000), ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const APP = 'dev.opensimulator.sample';
const sh = async (c) => { const r = await d.shell(c).catch((e) => ({ stdout: 'ERR ' + e.message })); log('$', c, '=>', r.stdout.trim().slice(0, 700)); return r.stdout; };
const see = async (l) => { const e = await d.elements().catch((x) => (log('see failed', x.message), [])); log(l, JSON.stringify(e.filter((x) => x.text || x.id).map((x) => `${x.text}|${x.id?.split('/').pop()}|${x.x},${x.y}`).slice(0, 30))); return e; };
const tap = async (re) => { const e = (await d.elements()).find((x) => re.test(x.text ?? '')); if (!e) return false; await d.tap(Math.round(e.x + e.width / 2), Math.round(e.y + e.height / 2)); log('tapped', e.text); return true; };
const finger = async (n = 1) => { const r = await d.adb(['emu', 'finger', 'touch', String(n)], { check: false }); await wait(400); await d.adb(['emu', 'finger', 'remove'], { check: false }); return r.stdout.trim(); };
try {
  await d.install(process.argv[2], { grant: true });
  await sh('dumpsys fingerprint | head -30'); await sh('cmd fingerprint help'); await sh('id; getprop ro.build.type; getprop ro.build.version.sdk');
  await sh('pm list features | grep -i -E "finger|face|biom"');
  await sh('locksettings set-pin 1234');
  await sh('am start -W -a android.settings.FINGERPRINT_ENROLL');
  for (let i = 0; i < 22; i++) {
    await wait(1200);
    const e = await see(`enroll ${i}`); const all = e.map((x) => x.text).join(' ');
    if (/PIN/i.test(all) && e.some((x) => /password_entry|lockPassword/i.test(x.id ?? ''))) { await sh('input text 1234; input keyevent 66'); continue; }
    if (await tap(/^(done)$/i)) break;
    if (/sensor|lift|touch|finger/i.test(all) && !e.some((x) => /^(i agree|agree|more|next|start|continue)$/i.test(x.text ?? ''))) { log('finger', await finger()); continue; }
    if (!(await tap(/^(i agree|agree|more|next|start|continue)$/i))) log('nothing to tap');
  }
  await sh('dumpsys fingerprint | grep -i -E "count|enroll" | head');
  await d.launch(APP); await wait(3000); await see('app'); await tap(/^Unlock/); await wait(3000); await see('asking');
  log('wrong finger', await finger(2)); await wait(2000); await see('after wrong');
  log('right finger', await finger(1)); await wait(3000); await see('after right');
  await tap(/^(Unlock|Locked)/); await wait(3000); await see('asking'); await tap(/^Use password/); await wait(1500); await see('password');
} catch (e) { log('FAILED', e.stack); process.exitCode = 1; } finally { await d.stop(); }
