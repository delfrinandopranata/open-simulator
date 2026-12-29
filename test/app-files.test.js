import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { filesOfApk, filesOfBundle } from '../src/app-files.js';
import { filesInZip } from '../src/zip.js';
import { zip } from './helpers/zip.js';

const all = async (files) => {
  const list = [];
  for await (const file of files) list.push(file);
  return list;
};

test('an archive gives its files, packed or not, and no more than allowed', () => {
  const data = zip([['a.txt', 'plain', false], ['dir/', '', false], ['dir/b.txt', 'x'.repeat(5_000), true]], 'a comment');
  const [a, b, ...more] = filesInZip(data, 10_000);
  assert.deepEqual([a.name, String(a.read()), b.name, b.read().length, more], ['a.txt', 'plain', 'dir/b.txt', 5_000, []]);
  assert.throws(() => filesInZip(data, 1_000)[1].read());
  assert.throws(() => filesInZip(Buffer.from('<html>'), 10), /no zip archive/);
  assert.throws(() => filesInZip(Buffer.alloc(200_000), 10), /no zip archive/);
});

test('the files of an app are read without its pictures', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'os-files-'));
  await writeFile(join(dir, 'base.apk'), zip([['classes.dex', 'one\0two', true], ['res/icon.png', 'png', false], ['META-INF/CERT.RSA', 'x', false]]));
  await writeFile(join(dir, 'split.apk'), zip([['lib/x86_64/libapp.so', 'three', false]]));
  assert.deepEqual((await all(filesOfApk([join(dir, 'base.apk'), join(dir, 'split.apk')]))).map((f) => [f.address, f.text]), [['classes.dex', 'one\0two'], ['lib/x86_64/libapp.so', 'three']]);
  await mkdir(join(dir, 'Demo.app/Frameworks'), { recursive: true });
  await writeFile(join(dir, 'Demo.app/Demo'), 'program');
  await writeFile(join(dir, 'Demo.app/Assets.car'), 'pictures');
  await writeFile(join(dir, 'Demo.app/Frameworks/App'), 'dart');
  assert.deepEqual((await all(filesOfBundle(join(dir, 'Demo.app')))).map((f) => [f.address, f.text]).sort(), [['Demo', 'program'], ['Frameworks/App', 'dart']]);
});
