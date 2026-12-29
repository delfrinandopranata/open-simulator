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
  // Network
  const server = createServer((req, res) => res.setHeader('connection', 'close').end(Buffer.alloc(Number(req.url.slice(1)) || 1)));
  await new Promise((done) => server.listen(0, '0.0.0.0', done));
  const { port } = server.address();
  const speed = async (name) => { console.log(`-- ${name}`); await run('for i in $(seq 40); do nc -w 2 10.0.2.2 '+port+' < /dev/null > /dev/null 2>&1 && break; sleep 1; done; echo ready after $i; dumpsys connectivity | grep -m1 "Active default"; ip route get 10.0.2.2; svc wifi help > /dev/null 2>&1; cmd wifi status | head -2'); return run(`for n in 1 1 1 300000; do a=$(date +%s%N); c=$(printf "GET /$n HTTP/1.0\r\n\r\n" | nc -w 40 10.0.2.2 ${port} | wc -c); b=$(date +%s%N); echo "$c bytes in $(( (b - a) / 1000000 )) ms"; done`); };
  await run('dumpsys connectivity | grep -m1 "Active default"; dumpsys connectivity | grep -oE "NetworkAgentInfo\\{[^}]{0,200}|Transports: [A-Z]+" | head -4');
  await speed('usual');
  await emu('network', 'speed', 'edge'); await emu('network', 'delay', 'edge'); await emu('network', 'status'); await speed('edge over wifi');
  await run('svc wifi disable; sleep 6; dumpsys connectivity | grep -oE "Transports: [A-Z]+" | head -3'); await speed('edge over mobile');
  await emu('network', 'speed', 'full'); await emu('network', 'delay', 'none'); await speed('full over mobile');
  await emu('network', 'speed', '1400'); await emu('network', 'delay', '150:150'); await speed('1400 kbit over mobile');
  await run('svc wifi enable; sleep 8; dumpsys connectivity | grep -oE "Transports: [A-Z]+" | head -3'); await speed('1400 kbit over wifi');
  await emu('network', 'speed', 'full'); await emu('network', 'delay', 'none');
  await run('svc wifi enable; sleep 20; dumpsys wifi | grep -m3 -i "wi-fi is\\|mWifiInfo"; dumpsys connectivity | grep -oE "Transports: [A-Z]+" | head -3'); await speed('full over wifi again');
  server.close();
} finally { await driver.stop(); }
