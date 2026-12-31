import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import { dotsOf, judgeAppLight, weighApk, weighBundle } from '../src/app-light.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const dir = await mkdtemp(join(tmpdir(), 'open-simulator-test-'));
after(() => rm(dir, { recursive: true, force: true }));
const screen = [1080, 2400];
const judge = (files, more = {}) => judgeAppLight({ files, screen }, more).problems;
const [stock, other] = [randomBytes(20_000), randomBytes(20_000)].map((bytes) => new Uint8Array(bytes));

test('a file that is in an app twice is found, but not a small one or one for each language', () => {
  const same = (address, size = 20_000, content = 'a') => ({ address, size, content });
  assert.deepEqual(judge([same('a.bin'), same('old/a.bin'), same('b.bin', 20_000, 'b')]), ['a.bin is also there as old/a.bin. Keeping one of them would save 20 KB']);
  assert.deepEqual(judge([same('a.bin'), same('b.bin'), same('c.bin'), same('d.bin')]), ['a.bin is also there as b.bin and in 2 more places. Keeping one of them would save 60 KB']);
  assert.deepEqual(judge([same('a.bin', 9_000), same('b.bin', 9_000), same('de.lproj/M.nib'), same('en.lproj/M.nib'), { address: 'x', size: 50_000 }, { address: 'y', size: 50_000 }]), []);
  assert.deepEqual(judge([same('a.bin'), same('old/a.bin')], { except: ['old/'] }), []);
  const many = Array.from({ length: 7 }, (_, i) => [same(`${i}.bin`, 20_000 + i * 1_000, `c${i}`), same(`${i}-2.bin`, 20_000 + i * 1_000, `c${i}`)]).flat();
  assert.deepEqual([judge(many)[0], judge(many).at(-1)], ['6.bin is also there as 6-2.bin. Keeping one of them would save 26 KB', '... and 2 more that are there more than once']);
});

test('a picture with far more dots than the screen is found', () => {
  const picture = (own, size = 2_000_000) => ({ address: 'res/sea.jpg', size, own });
  assert.deepEqual(judge([picture([6000, 4000])]), ['res/sea.jpg is 6000 x 4000, and the whole screen has 1080 x 2400. A smaller one would save about 1.8 MB, and up to 85.6 MB of memory while it shows']);
  assert.deepEqual(judge([picture([4000, 2500]), picture([6000, 4000], 40_000), picture(undefined)]), []);
});

test('only a size that is given limits an app', () => {
  const files = [{ address: 'lib/a.so', size: 90_000_000 }, { address: 'b.dex', size: 5_000_000 }];
  assert.deepEqual(judge(files), []);
  assert.deepEqual(judge(files, { max: 50_000_000 }), ['it has 95.0 MB, and 50.0 MB are allowed. The largest files:\n90.0 MB lib/a.so\n5.0 MB b.dex']);
  assert.deepEqual(judge(files, { max: 50_000_000, except: ['lib/'] }), []);
});

test('the files of an Android app and an iPhone app are weighed', async () => {
  const wall = join(dir, 'wall.png');
  execFileSync(process.execPath, [fileURLToPath(new URL('android/heavy-picture.mjs', import.meta.url)), wall]);
  const picture = await readFile(wall);
  const parts = { 'classes.dex': strToU8('dex '.repeat(9_000)), 'assets/a.bin': stock, 'assets/old/a.bin': stock, 'assets/c.bin': other, 'assets/broken.png': strToU8('\x89PNG') };
  const apk = join(dir, 'app.apk');
  await writeFile(apk, zipSync({ ...parts, 'res/wall.png': [new Uint8Array(picture), { level: 0 }] }));
  const files = await weighApk([apk]);
  assert.ok(files.find(({ address }) => address === 'classes.dex').size < 1_000, 'as people load it');
  const found = [/^assets\/a\.bin is also there as assets\/old\/a\.bin\. /, /^res\/wall\.png is 6000 x 6000, .* save about 4\.2 MB, and up to 133\.6 MB of memory/];
  const problems = judge(files);
  assert.equal(problems.length, 2);
  found.forEach((line, i) => assert.match(problems[i], line));

  const app = join(dir, 'Demo.app');
  for (const [name, data] of Object.entries({ ...parts, 'res/wall.png': picture })) {
    await mkdir(join(app, name, '..'), { recursive: true });
    await writeFile(join(app, name), data);
  }
  const weighed = await weighBundle(app);
  assert.equal(weighed.find(({ address }) => address === 'classes.dex').size, 36_000);
  const order = judge(weighed);
  assert.equal(order.length, 2);
  assert.match(order[0], /^assets\/(old\/)?a\.bin is also there as assets\/(old\/)?a\.bin\. /);
  assert.match(order[1], found[1]);

  const run = (step, appWeight) => runStep({ target: 'android', appWeight }, normalizeStep(step));
  await assert.rejects(run('assertLight', async () => ({ files, screen })), /^Error: the app is heavier than it has to be:\nassets\/a\.bin is also/);
  assert.match((await run({ assertLight: { except: ['a.bin', 'wall.png'] } }, async () => ({ files, screen }))).text, /^\d+ KB in 3 files$/);
});

test('the size of a picture is read also after Xcode packed it', () => {
  const packed = Buffer.alloc(48);
  packed.write('\x89PNG\r\n\x1a\n', 0, 'latin1');
  packed.write('CgBI', 12, 'latin1');
  packed.write('IHDR', 28, 'latin1');
  packed.writeUInt32BE(1200, 32);
  packed.writeUInt32BE(800, 36);
  assert.deepEqual(dotsOf(packed), [1200, 800]);
  assert.equal(dotsOf(Buffer.from('no picture')), undefined);
});
