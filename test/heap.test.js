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
  const described = Object.entries(classes).map(([name, { parent, fields = [], held = [] }]) =>
    all(u1(0x20), u4(idOf(name)), u4(0), u4(parent ? idOf(parent) : 0), ...Array(5).fill(u4(0)), u4(8), u2(0), u2(1 + held.length), u4(word('count')), u1(LONG), Buffer.alloc(8), ...held.flatMap(([field, id]) => [u4(word(field)), u1(OBJECT), u4(id)]), u2(fields.length), ...fields.flatMap(([field, type]) => [u4(word(field)), u1(type)])));
  let last = 0x100;
  /** Each returns its address, and stands in the memory from then on. */
  const written = [];
  const write = (make) => { const id = (last += 8); written.push(make(id)); return id; };
  const object = (name, ...values) => write((id) => all(u1(0x21), u4(id), u4(0), u4(idOf(name)), u4(all(...values).length), ...values));
  const bytes = (n) => write((id) => all(u1(0x23), u4(id), u4(0), u4(n), u1(BYTE), Buffer.alloc(n, 0x21)));
  const list = (...ids) => write((id) => all(u1(0x22), u4(id), u4(0), u4(ids.length), u4(0), ...ids.map(u4)));
  const root = (kind, id, more = 0) => written.push(all(u1(kind), u4(id), Buffer.alloc(more)));
  fill({ object, bytes, list, root });
  written.unshift(all(u1(0xfe), u4(65), u4(word('app'))));
  // Objects can stand before their class.
  const objects = [record(0x1c, Buffer.concat(written)), record(0x1c, all(...described)), record(0x2c, Buffer.alloc(0))];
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
  'java.lang.ref.Reference': { parent: 'java.lang.Object', fields: [['referent', OBJECT]] },
  'java.lang.ref.WeakReference': { parent: 'java.lang.ref.Reference' },
};
const NATIVE = 0x01, THREAD = 0x08, LEAVING = 0x8a;
const cart = (object, destroyed, items = 0) => object('com.example.Cart', Buffer.alloc(8), u4(items), u1(1), u1(destroyed));
const view = (object, attached) => object('com.example.Badge', u4(1), u4(attached));

test('closed screens, views that nobody sees and pictures are found in the memory of an Android app', () => {
  const found = readHeap(heap(CLASSES, ({ object, bytes, list, root }) => {
    const text = bytes(1000);
    root(THREAD, list(cart(object, 0), view(object, 0), view(object, text), object('android.graphics.Bitmap')), 8);
    root(NATIVE, object('com.example.News', u4(list(0, cart(object, 1, text), cart(object, 1)))), 4);
    // Nobody needs these any more, or only for as long as others do.
    cart(object, 1);
    root(LEAVING, cart(object, 1));
    root(THREAD, object('java.lang.ref.WeakReference', u4(cart(object, 1))), 8);
  }));
  assert.deepEqual(found, {
    bytes: 3 * (8 + 14) + 2 * 16 + 8 + 1016 + (16 + 16) + (16 + 12) + 12 + 12, onPage: 1, offPage: 1,
    screens: { 'com.example.Cart': 2 }, holders: { 'com.example.Cart': 'native code > News.text > Cart' }, parts: { 'com.example.Badge': 1 }, pictures: { all: 1 },
    objects: { 'com.example.Cart': 3, 'com.example.Badge': 2, 'android.graphics.Bitmap': 1, 'com.example.News': 1, 'java.lang.ref.WeakReference': 1 },
  });
});

test('who keeps a closed screen is named from the class that does, and a long way is cut', () => {
  const holders = (deep) => {
    let kept;
    const fill = ({ object, list }) => {
      kept = cart(object, 1);
      for (let i = 0; i < deep; i++) kept = object('com.example.News', u4(kept));
      kept = list(kept);
    };
    heap(CLASSES, fill);
    return readHeap(heap({ ...CLASSES, 'com.example.Shop': { parent: 'java.lang.Object', held: [['kept', kept]] } }, fill)).holders['com.example.Cart'];
  };
  assert.equal(holders(0), 'Shop.kept > Cart');
  assert.equal(holders(1), 'Shop.kept > News.text > Cart');
  assert.equal(holders(9), 'Shop.kept > News.text > News.text > ... > News.text > Cart');
});

test('what grows each time is a leak, and what an app keeps once is none', () => {
  const samples = [1, 2, 3, 4].map((n) => readHeap(heap(CLASSES, ({ object, bytes, list, root }) => {
    const each = (make) => Array.from({ length: n }, make);
    root(THREAD, list(cart(object, 1), ...each(() => view(object, 0)), ...each(() => object('com.example.News', u4(bytes(60_000))))), 8);
  })));
  const { screens, nodes, parts, bytes, objects, pictures, longer } = leaksIn(samples);
  assert.deepEqual({ screens, nodes, parts, pictures, longer }, { screens: [], nodes: 1, parts: [{ name: 'com.example.Badge', more: 1 }], pictures: 0, longer: 0 });
  assert.ok(bytes > 60_000 && bytes < 60_100);
  assert.deepEqual(objects.map(({ name }) => name), ['com.example.Badge', 'com.example.News']);
});

test('a file that is no picture of memory, or half of one, is an error', () => {
  const whole = heap(CLASSES, ({ bytes }) => bytes(1000));
  assert.throws(() => readHeap(Buffer.from('nothing\0at all here')), /Android gave no picture of the memory/);
  assert.throws(() => readHeap(Buffer.alloc(0)), /Android gave no picture of the memory/);
  assert.throws(() => readHeap(whole.subarray(0, whole.length - 200)), /not complete/);
});

test('the memory of a large app is read in seconds', () => {
  const whole = heap(CLASSES, ({ object, list, root }) => {
    let kept = 0;
    for (let i = 0; i < 200_000; i++) kept = object('com.example.News', u4(kept));
    root(THREAD, list(kept), 8);
  });
  const started = Date.now();
  assert.equal(readHeap(whole).objects['com.example.News'], 200_000);
  assert.ok(Date.now() - started < 5_000, `took ${Date.now() - started} ms`);
});
