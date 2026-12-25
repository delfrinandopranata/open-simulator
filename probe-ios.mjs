import { execFileSync as run } from 'node:child_process';
import { IosDriver } from './src/drivers/ios.js';
const d = new IosDriver({});
const t0 = Date.now(); const log = (...a) => console.log(Math.round((Date.now() - t0) / 1000), ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const n = (...a) => log(a.join(' '), JSON.stringify(run('xcrun', ['simctl', 'spawn', d.udid, 'notifyutil', ...a], { timeout: 60000 }).toString()));
const see = async (l) => { const e = await d.elements(); log(l, JSON.stringify(e.map((x) => x.text).filter(Boolean).slice(-9))); return e; };
const tap = async (re) => { const e = (await d.elements()).find((x) => re.test(x.text ?? '')); if (!e) return log('no', re); await d.tap(Math.round(e.x + e.width / 2), Math.round(e.y + e.height / 2)); log('tapped', e.text); await wait(5000); };
const E = 'com.apple.BiometricKit.enrollmentChanged';
try {
  await d.start(); await d.install('Demo.app'); await d.launch('com.example.demo'); await wait(5000);
  n('-g', E); await tap(/^(Unlock|Locked)/); await see('not enrolled'); await tap(/^(Allow|OK)$/); await see('after');
  n('-s', E, '1', '-p', E); n('-g', E); await wait(1000);
  await tap(/^(Unlock|Locked)/); await see('enrolled'); await tap(/^(Allow|OK)$/); await see('allowed');
  n('-p', 'com.apple.BiometricKit_Sim.pearl.match'); await wait(5000); await see('matched');
  await d.launch('com.example.demo'); await wait(4000); await tap(/^(Unlock|Locked)/); await see('asking');
  n('-p', 'com.apple.BiometricKit_Sim.pearl.nomatch'); await wait(5000); await see('no match');
  await tap(/Try .*Again/); n('-p', 'com.apple.BiometricKit_Sim.pearl.nomatch'); await wait(5000); await see('no match 2');
  await tap(/^Cancel/); await see('cancelled');
  await d.launch('com.example.demo'); await wait(4000); await tap(/^(Unlock|Locked)/); n('-p', 'com.apple.BiometricKit_Sim.pearl.match'); await wait(5000); await see('matched again');
  log(run('sh', ['-c', `xcrun simctl spawn ${d.udid} log show --last 3m --style compact --predicate 'subsystem CONTAINS "iometric" OR process == "coreauthd"' | tail -25`]).toString().slice(0, 5000));
} catch (e) { log('FAILED', e.stack); process.exitCode = 1; } finally { await d.stop(); }
