import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { IosDriver } from '../src/drivers/ios.js';
import { UNNEEDED } from '../src/drivers/ios-start.js';

/** A Mac with one iPhone, which hangs while its services are off if `hangs` is set. */
async function fakeMac(t, { hangs }) {
  const dir = await mkdtemp(join(tmpdir(), 'os-mac-'));
  const list = { devices: { 'com.apple.CoreSimulator.SimRuntime.iOS-26-5': [{ name: 'iPhone 17', udid: 'FAKE', state: 'Shutdown', isAvailable: true }] } };
  const program = async (name, body) => {
    await writeFile(join(dir, name), `#!${process.execPath}\nconst fs = require('node:fs');\nconst args = process.argv.slice(2).join(' ');\nfs.appendFileSync(${JSON.stringify(join(dir, 'calls'))}, args + '\\n');\n${body}`);
    await chmod(join(dir, name), 0o755);
  };
  await program(
    'xcrun',
    `if (args.includes('list devices')) console.log(${JSON.stringify(JSON.stringify(list))});
if (args.includes('bootstatus') && ${hangs} && fs.existsSync(${JSON.stringify(join(dir, 'services-FAKE/disabled.plist'))})) setTimeout(() => {}, 60_000);`,
  );
  const frame = { x: 0, y: 0, width: 100, height: 100 };
  await program('axe', `if (args.includes('describe-ui')) console.log(${JSON.stringify(JSON.stringify([{ AXLabel: 'Home', frame, children: [{ AXLabel: 'Maps', frame }] }]))});`);
  const saved = { PATH: process.env.PATH, RUNNER_ENVIRONMENT: process.env.RUNNER_ENVIRONMENT };
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.assign(process.env, { PATH: `${dir}:${saved.PATH}`, RUNNER_ENVIRONMENT: 'github-hosted' });
  Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' });
  t.after(() => {
    Object.defineProperty(process, 'platform', platform);
    for (const [name, value] of Object.entries(saved)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  });
  return {
    driver: new IosDriver({ servicesFolder: join(dir, 'services-'), quietTimeout: hangs ? 1_000 : 30_000 }),
    boots: async () => (await readFile(join(dir, 'calls'), 'utf8')).split('\n').filter((call) => /bootstatus|shutdown/.test(call)),
  };
}

test('an iPhone that hangs without its services is started again with them', async (t) => {
  const { driver, boots } = await fakeMac(t, { hangs: true });
  await driver.start();
  assert.deepEqual(await boots(), ['simctl bootstatus FAKE -b', 'simctl shutdown FAKE', 'simctl bootstatus FAKE -b']);
  assert.ok(driver.timings.failedStartMs >= 1_000);
});

test('an iPhone that starts without its services starts once', async (t) => {
  const { driver, boots } = await fakeMac(t, { hangs: false });
  await driver.start();
  assert.deepEqual(await boots(), ['simctl bootstatus FAKE -b']);
  assert.equal(driver.timings.failedStartMs, undefined);
});

test('the services stay on that apps freeze without, or that iOS cannot start without', () => {
  for (const name of ['assistantd', 'biomed', 'dmd', 'sleepd', 'diagnosticd']) assert.ok(!UNNEEDED.includes(`com.apple.${name}`), name);
});
