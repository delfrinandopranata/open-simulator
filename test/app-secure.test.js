import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judgeAndroidApp, judgeIosApp } from '../src/app-secure.js';
import { readAndroidXml } from '../src/drivers/android-xml.js';

const u2 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u4 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const all = (...parts) => Buffer.concat(parts.flat(Infinity));
const NUMBERS = { name: 0x01010003, permission: 0x01010006, readPermission: 0x01010007, debuggable: 0x0101000f, exported: 0x01010010, targetSdkVersion: 0x01010270, usesCleartextTraffic: 0x010104ec, networkSecurityConfig: 0x01010527 };

/** Packs `[tag, values, ...inside]` as Android's tools do, with the words in two bytes a letter or in UTF-8. A text stands for itself. */
function pack(element, { utf8 = false, nameless = false } = {}) {
  // Names with a number come first, in the order of their numbers in the list beside the words.
  const words = Object.keys(NUMBERS);
  const word = (text) => { if (!words.includes(text)) words.push(text); return words.indexOf(text); };
  const chunk = (kind, head, ...body) => { const rest = all(body); return all(u2(kind), u2(head), u4(8 + rest.length), rest); };
  const NONE = 0xffffffff;
  const value = (v) => (typeof v === 'boolean' ? [u4(NONE), u2(8), Buffer.from([0, 0x12]), u4(v ? NONE : 0)] : typeof v === 'number' ? [u4(NONE), u2(8), Buffer.from([0, 0x10]), u4(v)] : typeof v === 'object' ? [u4(NONE), u2(8), Buffer.from([0, 1]), u4(v.reference)] : [u4(word(v)), u2(8), Buffer.from([0, 3]), u4(word(v))]);
  const write = (part) => {
    if (typeof part === 'string') return chunk(0x0104, 16, u4(1), u4(NONE), u4(word(part)), u2(8), Buffer.from([0, 3]), u4(word(part)));
    const [tag, values = {}, ...inside] = part;
    const list = Object.entries(values);
    return all(
      chunk(0x0102, 16, u4(1), u4(NONE), u4(NONE), u4(word(tag)), u2(20), u2(20), u2(list.length), u2(0), u2(0), u2(0), list.map(([name, v]) => [u4(NONE), u4(word(name)), value(v)])),
      inside.map(write),
      chunk(0x0103, 16, u4(1), u4(NONE), u4(NONE), u4(word(tag))),
    );
  };
  const body = write(element);
  const packed = words.map((text, i) => {
    const shown = nameless && i < Object.keys(NUMBERS).length ? '' : text;
    const bytes = Buffer.from(shown);
    const long = (n) => (n > 127 ? Buffer.from([0x80 | (n >> 8), n & 255]) : Buffer.from([n]));
    return utf8 ? all(long(shown.length), long(bytes.length), bytes, Buffer.alloc(1)) : all(u2(shown.length), Buffer.from(shown, 'utf16le'), u2(0));
  });
  let at = 0;
  const places = packed.map((text) => u4((at += text.length) - text.length));
  const pool = chunk(0x0001, 28, u4(words.length), u4(0), u4(utf8 ? 0x100 : 0), u4(28 + words.length * 4), u4(0), places, packed);
  const rest = all(pool, chunk(0x0180, 8, Object.values(NUMBERS).map(u4)), chunk(0x0100, 16, u4(1), u4(NONE), u4(NONE), u4(NONE)), body);
  return all(u2(3), u2(8), u4(8 + rest.length), rest);
}
const manifest = (values, parts = [], sdk = 34) => ['manifest', { package: 'com.example' }, ['uses-sdk', { targetSdkVersion: sdk }], ['application', values, ...parts]];
const file = (address, xml, more) => ({ address, text: pack(xml).toString('latin1'), ...more });
const judge = async (xml, { debugKey = false, config } = {}) => judgeAndroidApp([{ address: 'classes.dex', text: 'dex' }, file('AndroidManifest.xml', xml, { debugKey }), file('AndroidManifest.xml', ['manifest', { split: 'config.xxhdpi' }, ['application']]), ...(config ? [file('res/x.xml', ['menu']), file('res/a1.xml', config)] : []), { address: 'assets/plain.xml', text: '<a/>' }]);
const lines = async (...given) => (await judge(...given)).problems.map((line) => line.split(/, so that|\. (?:Set|Put|Leave)/)[0]);
const filter = (...names) => ['intent-filter', {}, ...names.map((name) => ['action', { name }])];

test('packed settings of Android are read in both kinds of letters, also without the names', () => {
  const long = `com.example.${'é'.repeat(150)}`;
  for (const how of [{}, { utf8: true }, { nameless: true }]) {
    const xml = readAndroidXml(pack(manifest({ debuggable: true, networkSecurityConfig: { reference: 0x7f01 } }, [['service', { name: long, exported: false }], ['x', {}, 'words']]), how));
    assert.deepEqual([xml.tag, xml.inside[0].values], ['manifest', { targetSdkVersion: 34 }]);
    assert.deepEqual(xml.inside[1].values, { debuggable: true, networkSecurityConfig: { reference: 0x7f01 } });
    assert.deepEqual(xml.inside[1].inside.map(({ values, text }) => [values, text]), [[{ name: long, exported: false }, ''], [{}, 'words']]);
  }
  assert.equal(readAndroidXml(Buffer.from('<manifest/>')), undefined);
  assert.equal(readAndroidXml(Buffer.alloc(0)), undefined);
});

test('an Android app that talks without encryption is found, but not a build for development', async () => {
  assert.deepEqual(await judge(manifest({})), { problems: [], note: undefined });
  assert.deepEqual(await lines(manifest({ usesCleartextTraffic: true })), ['the app may send data without encryption to anywhere (android:usesCleartextTraffic)']);
  assert.deepEqual(await lines(manifest({}, [], 27)), ['the app may send data without encryption to anywhere (targetSdkVersion 27)']);
  assert.deepEqual(await lines(manifest({ usesCleartextTraffic: false }, [], 27)), []);
  const open = manifest({ usesCleartextTraffic: true, debuggable: true });
  const { problems, note } = await judge(open, { debugKey: true });
  assert.deepEqual(problems, []);
  assert.match(note, /^this is a build for development/);
  assert.deepEqual(await lines(open), ['the app is signed for people and can still be debugged (android:debuggable)']);
});

test('the file for connections counts instead, and addresses of the own computer are fine', async () => {
  const app = manifest({ usesCleartextTraffic: true, networkSecurityConfig: { reference: 1 } });
  const config = (...parts) => ({ config: ['network-security-config', {}, ...parts] });
  const to = (...names) => ['domain-config', { cleartextTrafficPermitted: 'true' }, ...names.map((name) => ['domain', { includeSubdomains: 'true' }, name])];
  const user = ['trust-anchors', {}, ['certificates', { src: 'system' }], ['certificates', { src: 'user' }]];
  assert.deepEqual(await lines(app, config(to('10.0.2.2', 'localhost', '192.168.1.5'), ['debug-overrides', {}, user])), []);
  assert.deepEqual(await lines(app, config(to('localhost', 'tea.example'), ['base-config', { cleartextTrafficPermitted: true }, user])), [
    'the app may send data without encryption to tea.example (cleartextTrafficPermitted)',
    'the app may send data without encryption to anywhere (cleartextTrafficPermitted)',
    'the app trusts certificates that somebody added to the phone, on the way to anywhere (certificates src="user")',
  ]);
});

test('parts of an Android app that every other app can use are found, and those that have to be open are not', async () => {
  const parts = [
    ['activity', { name: 'Main', exported: true }, filter('android.intent.action.MAIN')], ['activity', { name: '.Admin', exported: true }], ['activity', { name: 'Inner' }],
    ['service', { name: 'Sync', exported: true }], ['service', { name: 'Tile', exported: true, permission: 'android.permission.BIND_QUICK_SETTINGS_TILE' }], ['service', { name: 'Player', exported: true }, filter('android.media.browse.MediaBrowserService')],
    ['provider', { name: 'Notes', exported: true }], ['provider', { name: 'Orders', exported: true, readPermission: 'com.example.READ' }], ['provider', { name: 'Files', exported: false }],
  ];
  assert.deepEqual(await lines(manifest({}, parts)), [
    'every app on the phone can open the screen com.example.Admin (android:exported), also past a sign-in before it',
    'every app on the phone can start Sync, which works in the background (android:exported)',
    'every app on the phone can read and change what Notes gives out (android:exported)',
    'every app on the phone can change what Orders gives out (android:exported)',
  ]);
  assert.deepEqual(await lines(manifest({ permission: 'com.example.ALL' }, parts)), []);
  // Before Android 12, a part with a filter was open unless it said something else.
  const old = [['service', { name: 'Sync' }, filter('com.example.SYNC')]];
  assert.deepEqual(await lines(manifest({}, old, 30)), ['every app on the phone can start Sync, which works in the background (android:exported)']);
  assert.deepEqual(await lines(manifest({}, old)), []);
  await assert.rejects(judgeAndroidApp([]), /no AndroidManifest\.xml/);
});

test('an iPhone app that talks without encryption is found', () => {
  const found = (transport) => judgeIosApp(transport).problems.map((line) => line.split(', so that')[0]);
  assert.deepEqual(found(), []);
  assert.deepEqual(found({ NSAllowsArbitraryLoads: true }), ['the app may send data without encryption to anywhere (NSAllowsArbitraryLoads)']);
  assert.deepEqual(found({ NSAllowsArbitraryLoads: true, NSAllowsLocalNetworking: true }), []);
  assert.deepEqual(found({ NSExceptionDomains: { localhost: { NSExceptionAllowsInsecureHTTPLoads: true }, 'tea.example': { NSExceptionAllowsInsecureHTTPLoads: true }, 'safe.example': { NSIncludesSubdomains: true } } }), ['the app may send data without encryption to tea.example (NSExceptionAllowsInsecureHTTPLoads)']);
});
