import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readHeap } from '../src/drivers/heap.js';
import { leaksIn } from '../src/drivers/memory.js';

const u1 = (n) => Buffer.from([n]);
const u2 = (n) => Buffer.from([n >> 8, n & 255]);
const u4 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const all = (...parts) => Buffer.concat(parts);
const OBJECT = 2, TRUTH = 4, LONG = 11, BYTE = 8;

/** A picture of memory as Android writes it, with these classes and what `fill` puts into it. */
function heap(classes, fill) {
  const words = [];
  const word = (text) => { if (!words.includes(text)) words.push(text); return 0x9000_0000 + words.indexOf(text); };
  const idOf = (name) => 0x7000_0000 + Object.keys(classes).indexOf(name);
  const record = (tag, body) => all(u1(tag), u4(0), u4(body.length), body);
  const names = Object.keys(classes).map((name, i) => record(0x02, all(u4(i + 1), u4(idOf(name)), u4(0), u4(word(name)))));
  const described = Object.entries(classes).map(([name, { parent, fields = [] }]) =>
    all(u1(0x20), u4(idOf(name)), u4(0), u4(parent ? idOf(parent) : 0), ...Array(5).fill(u4(0)), u4(8), u2(0), u2(1), u4(word('count')), u1(LONG), Buffer.alloc(8), u2(fields.length), ...fields.flatMap(([field, type]) => [u4(word(field)), u1(type)])));
  const object = (name, ...values) => all(u1(0x21), u4(5), u4(0), u4(idOf(name)), u4(all(...values).length), ...values);
  const bytes = (n) => all(u1(0x23), u4(6), u4(0), u4(n), u1(BYTE), Buffer.alloc(n, 0x21));
  const list = (n) => all(u1(0x22), u4(7), u4(0), u4(n), u4(0), Buffer.alloc(n * 4, 0x20));
  const held = all(u1(0xfe), u4(65), u4(word('app')), u1(0x01), u4(5), u4(9), u1(0x89), u4(5), u1(0x08), u4(5), u4(1), u4(1), u1(0x05), u4(5));
  // Objects can stand before their class.
  const objects = [record(0x1c, all(held, ...fill({ object, bytes, list }))), record(0x1c, all(...described)), record(0x2c, Buffer.alloc(0))];
  const strings = words.map((text, i) => record(0x01, all(u4(0x9000_0000 + i), Buffer.from(text))));
  return all(Buffer.from('JAVA PROFILE 1.0.3\0'), u4(4), u4(0), u4(0), ...strings, ...names, ...objects);
}
const CLASSES = {
  'java.lang.Object': {},
  'android.app.Activity': { parent: 'java.lang.Object', fields: [['mCalled', TRUTH], ['mDestroyed', TRUTH]] },
  'com.example.Cart': { parent: 'android.app.Activity', fields: [['mDestroyed', LONG], ['items', OBJECT]] },
  'android.view.View': { parent: 'java.lang.Object', fields: [['mID', 10], ['mAttachInfo', OBJECT]] },
  'com.example.Badge': { parent: 'android.view.View' },
  'android.graphics.Bitmap': { parent: 'java.lang.Object' },
  'com.example.News': { parent: 'java.lang.Object', fields: [['text', OBJECT]] },
};
const cart = (object, destroyed) => object('com.example.Cart', Buffer.alloc(8), u4(0), u1(1), u1(destroyed));
const view = (object, attached) => object('com.example.Badge', u4(1), u4(attached));

test('closed screens, views that nobody sees and pictures are found in the memory of an Android app', () => {
  const found = readHeap(heap(CLASSES, ({ object, bytes, list }) => [cart(object, 0), cart(object, 1), cart(object, 1), view(object, 0), view(object, 77), object('android.graphics.Bitmap'), bytes(1000), list(3), object('com.example.News', u4(6))]));
  assert.deepEqual(found, {
    bytes: 3 * (8 + 14) + 2 * 16 + 8 + 1016 + 28 + 12, onPage: 1, offPage: 1,
    screens: { 'com.example.Cart': 2 }, parts: { 'com.example.Badge': 1 }, pictures: { all: 1 },
    objects: { 'com.example.Cart': 3, 'com.example.Badge': 2, 'android.graphics.Bitmap': 1, 'com.example.News': 1 },
  });
});

test('what grows each time is a leak, and what an app keeps once is none', () => {
  const samples = [1, 2, 3, 4].map((n) => readHeap(heap(CLASSES, ({ object, bytes }) => [cart(object, 1), ...Array(n).fill(view(object, 0)), ...Array(n).fill(bytes(60_000)), ...Array(n).fill(object('com.example.News', u4(6)))])));
  const { screens, nodes, parts, bytes, objects, pictures, longer } = leaksIn(samples);
  assert.deepEqual({ screens, nodes, parts, pictures, longer }, { screens: [], nodes: 1, parts: [{ name: 'com.example.Badge', more: 1 }], pictures: 0, longer: 0 });
  assert.ok(bytes > 60_000 && bytes < 60_100);
  assert.deepEqual(objects.map(({ name }) => name), ['com.example.Badge', 'com.example.News']);
});

test('a file that is no picture of memory, or half of one, is an error', () => {
  const whole = heap(CLASSES, ({ bytes }) => [bytes(1000)]);
  assert.throws(() => readHeap(Buffer.from('nothing\0at all here')), /Android gave no picture of the memory/);
  assert.throws(() => readHeap(Buffer.alloc(0)), /Android gave no picture of the memory/);
  assert.throws(() => readHeap(whole.subarray(0, whole.length - 200)), /not complete/);
});
