import { createServer } from 'node:http';
import { createDriver } from '../../src/drivers/index.js';
const driver = await createDriver('android', {});
const run = async (command, keep = 1500) => { const { stdout, stderr } = await driver.shell(command, { check: false }); console.log(`$ ${command}\n${(stdout + stderr).trim().slice(0, keep)}`); };
const emu = async (...args) => { const { stdout, stderr } = await driver.adb(['emu', ...args], { check: false }); console.log(`> emu ${args.join(' ')}: ${(stdout + stderr).trim()}`); };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const screen = async (name) => {
  await run('dumpsys activity activities | grep -m1 topResumed; dumpsys telephony.registry | grep -m2 mCallState');
  const { stdout } = await driver.adb(['exec-out', 'uiautomator dump /dev/tty'], { check: false });
  console.log(`# ${name}: ${[...stdout.matchAll(/text="([^"]*)"[^>]*?package="([^"]*)" content-desc="([^"]*)"/g)].filter((m) => m[1] || m[3]).slice(0, 25).map((m) => `${m[2].split('.').pop()}:${m[1] || m[3]}`).join(' | ')}`);
};
try {
  await driver.install(process.argv[2]);
  await driver.launch('dev.opensimulator.sample');
  await screen('app');
  // Calls
  await emu('gsm', 'call', '15551234567'); await sleep(4000); await screen('ringing');
  await emu('gsm', 'list');
  await emu('gsm', 'accept', '15551234567'); await sleep(3000); await screen('accepted');
  await emu('gsm', 'cancel', '15551234567'); await sleep(3000); await screen('ended');
  await driver.launch('dev.opensimulator.sample');
  await emu('gsm', 'call', '15551234567'); await sleep(3000);
  await run('input keyevent KEYCODE_CALL'); await sleep(3000); await screen('answered by key');
  await run('input keyevent KEYCODE_ENDCALL'); await sleep(3000); await screen('hung up by key');
  await emu('gsm', 'call', '15551234567'); await sleep(3000);
  await run('input keyevent KEYCODE_ENDCALL'); await sleep(2000); await screen('refused by key');
  // Battery
  await run('dumpsys battery');
  await run('dumpsys battery unplug; dumpsys battery set level 5; sleep 4; dumpsys battery | grep -E "level|powered|status"; settings get global low_power; dumpsys power | grep -iE "mBatteryLevel|low.?power" | head -12'); await screen('battery 5');
  await run('settings put global low_power 1; sleep 2; dumpsys power | grep -iE "mBatterySaver|lowPowerMode|Full" | head; settings get global low_power');
  await run('cmd power set-mode 1; sleep 2; dumpsys power | grep -iE "Saver.*(enabled|state)" | head -20');
  await run('cmd power set-mode 0; dumpsys battery reset; sleep 1; dumpsys battery | grep -E "level|powered"');
  // Network
  const server = createServer((req, res) => res.end(Buffer.alloc(Number(req.url.slice(1)) || 1)));
  await new Promise((done) => server.listen(0, '0.0.0.0', done));
  const { port } = server.address();
  const speed = (name) => { console.log(`-- ${name}`); return run(`which curl; for n in 1 1 300000; do curl -s -m 60 -o /dev/null -w "%{size_download} bytes in %{time_total}s\\n" http://10.0.2.2:${port}/$n; done`); };
  await run('dumpsys connectivity | grep -m1 "Active default"; dumpsys connectivity | grep -oE "NetworkAgentInfo\\{[^}]{0,200}|Transports: [A-Z]+" | head -4');
  await speed('usual');
  await emu('network', 'speed', 'edge'); await emu('network', 'delay', 'edge'); await emu('network', 'status'); await speed('edge over wifi');
  await run('svc wifi disable; sleep 6; dumpsys connectivity | grep -oE "Transports: [A-Z]+" | head -3'); await speed('edge over mobile');
  await emu('network', 'speed', 'full'); await emu('network', 'delay', 'none'); await speed('full over mobile');
  await emu('network', 'speed', '1400'); await emu('network', 'delay', '150:150'); await speed('1400 kbit over mobile');
  await run('svc wifi enable; sleep 8; dumpsys connectivity | grep -oE "Transports: [A-Z]+" | head -3'); await speed('1400 kbit over wifi');
  server.close();
} finally { await driver.stop(); }
