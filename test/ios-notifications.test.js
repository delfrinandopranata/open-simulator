import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { isNote, notificationsOf, openNote, parsePlist } from '../src/drivers/ios-notifications.js';

/** An archive as iOS 26 writes it and `plutil` prints it, with only the fields that matter. */
const uid = (n) => `<dict><key>CF$UID</key><integer>${n}</integer></dict>`;
const archive = (...objects) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>$archiver</key><string>NSKeyedArchiver</string><key>$objects</key><array><string>$null</string>${objects.join('')}</array>
<key>$top</key><dict><key>root</key>${uid(1)}</dict><key>$version</key><integer>100000</integer></dict></plist>`;
const dict = (keys, values) => `<dict><key>$class</key>${uid(0)}<key>NS.keys</key><array>${keys.map(uid).join('')}</array><key>NS.objects</key><array>${values.map(uid).join('')}</array></dict>`;
const string = (text) => `<string>${text}</string>`;
const KEYS = ['AppNotificationTitle', 'AppNotificationMessage', 'AppNotificationSubtitle', 'AppNotificationCreationDate', 'IsHighlight'].map(string);
const DELIVERED = archive(
  `<dict><key>$class</key>${uid(0)}<key>NS.objects</key><array>${uid(2)}${uid(3)}</array></dict>`,
  dict([4, 5, 6, 7, 8], [9, 10, 11, 12, 16]),
  dict([4, 5, 7], [13, 14, 15]),
  ...KEYS,
  ...['Water the plants', 'Ann &amp; Bob: the "big" one &lt;3 &#10;today', 'Garden'].map(string),
  '<dict><key>NS.time</key><real>820248298.063433</real></dict>',
  ...['Tea', 'It is ready'].map(string),
  '<dict><key>NS.time</key><real>820248299.5</real></dict>',
  '<false/>',
);
const LIBRARY = archive(dict([2, 3], [4, 5]), ...['com.example.demo', 'com.example.quiet', 'AAAA', 'BBBB'].map(string));

test('the notifications of an iPhone app are read from what the simulator keeps, the newest first', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'os-notes-'));
  const saved = process.env.PATH;
  t.after(() => ((process.env.PATH = saved), rm(dir, { recursive: true, force: true })));
  await writeFile(join(dir, 'plutil'), '#!/bin/sh\nfor file; do :; done\ncat "$file"\n');
  await chmod(join(dir, 'plutil'), 0o755);
  process.env.PATH = `${dir}:${saved}`;
  assert.deepEqual(await notificationsOf(dir, 'com.example.demo'), [], 'before the first one, there are no files');
  const folder = join(dir, 'Library', 'UserNotifications');
  for (const name of ['AAAA', 'BBBB']) await mkdir(join(folder, name), { recursive: true });
  await writeFile(join(folder, 'Library.plist'), LIBRARY);
  await writeFile(join(folder, 'AAAA', 'DeliveredNotifications.plist'), DELIVERED);
  assert.deepEqual(await notificationsOf(dir, 'com.example.demo'), [
    { title: 'Tea', text: 'It is ready', more: '' },
    { title: 'Water the plants', text: 'Ann & Bob: the "big" one <3 \ntoday', more: 'Garden' },
  ]);
  assert.deepEqual(await notificationsOf(dir, 'com.example.quiet'), []);
  assert.deepEqual(await notificationsOf(dir, 'com.example.other'), []);
  await writeFile(join(folder, 'AAAA', 'DeliveredNotifications.plist'), archive().replace(uid(1), uid(0)));
  assert.deepEqual(await notificationsOf(dir, 'com.example.demo'), [], 'all were opened');
});

test('a property list is read with empty and nested parts', () => {
  assert.deepEqual(parsePlist('<plist version="1.0"><dict><key>a</key><array><dict/><array/><true/><string/><integer>-3</integer></array><key>b</key><string></string></dict></plist>'), { a: [{}, [], true, '', -3], b: '' });
});

test('a notification is known by its title and the start of its text', () => {
  const note = { title: 'Tea', text: 'It is\nready', more: '' };
  assert.ok(isNote('DEMO, 2 minutes ago, Tea, It is ready', note));
  assert.ok(!isNote('DEMO, now, Tea, It is late', note));
  assert.ok(!isNote(undefined, note));
  assert.ok(!isNote('DEMO, now', { title: '', text: '', more: '' }));
});

/** A phone on which a new notification shows for `banner` looks, and whose list opens with the pull number `opensAt`. */
function fakePhone({ banner = 0, opensAt = 1 } = {}) {
  const phone = { done: [], pulls: 0, opened: false, patience: 1000 };
  return Object.assign(phone, {
    size: async () => ({ width: 402, height: 874 }),
    at: async ({ y }) => {
      if (y < 130) return banner-- > 0 ? { AXLabel: 'DEMO, now, Tea, It is ready' } : { AXLabel: 'Back' };
      if (phone.pulls < opensAt || phone.opened) return { AXLabel: 'Tea' };
      return y > 640 && y < 710 ? { AXLabel: 'DEMO, now, Tea, It is ready' } : undefined;
    },
    swipe: async (from, to) => {
      phone.done.push([from, to]);
      if (from.x === to.x) phone.pulls++;
      else phone.opened = true;
    },
    close: async () => phone.done.push('closed'),
  });
}
const TEA = { title: 'Tea', text: 'It is ready', more: '' };

test('a notification is opened from the list with a swipe to the right, once the new one at the top is gone', async () => {
  const phone = fakePhone({ banner: 2 });
  await openNote(phone, TEA);
  assert.equal(phone.done.length, 2);
  const [[top], [from, to]] = phone.done;
  assert.equal(top.y, 2);
  assert.ok(from.y === to.y && from.y > 640 && from.y < 710 && to.x - from.x > 300, JSON.stringify([from, to]));
});

test('a list that never shows the notification is closed, and the step says so', async () => {
  const phone = fakePhone({ opensAt: 99 });
  await assert.rejects(openNote(phone, TEA), /could not be opened from the list/);
  assert.equal(phone.done.at(-1), 'closed');
});
