import assert from 'node:assert/strict';
import test from 'node:test';
import { sentHolds, sentNames } from '../src/sent.js';

const url = 'https://shop.example/api/cart?page=2#top';
const json = (value) => ({ url, body: JSON.stringify(value) });

test('fields that were sent are found among others', () => {
  const cart = json({ items: [{ id: 7, qty: 2 }, { id: 8, note: null }], who: { name: 'Ann' } });
  for (const wanted of [{ items: [{ id: 8 }] }, { items: [{ qty: '2', id: 7 }] }, { who: { name: 'Ann' } }, { page: 2 }, { items: [{ note: null }] }, 'Ann', '"id":7']) {
    assert.ok(sentHolds(cart, wanted), JSON.stringify(wanted));
  }
  for (const wanted of [{ items: [{ id: 8, qty: 2 }] }, { who: 'Ann' }, { who: { name: 'An' } }, { toString: 1 }, { items: [{ note: 'null' }] }, 'Bob']) {
    assert.ok(!sentHolds(cart, wanted), JSON.stringify(wanted));
  }
  assert.deepEqual(sentNames(cart), ['page', 'items', 'who']);
  assert.ok(sentHolds(json([{ id: 1 }, { id: 2 }]), [{ id: 2 }]));
  assert.deepEqual(sentNames(json([1, 2])), ['a list of 2']);
});

test('forms are read as well, and what cannot be read is not', () => {
  const form = { url: 'https://shop.example/', type: 'application/x-www-form-urlencoded', body: 'name=Zo%C3%AB+B&n=1' };
  assert.ok(sentHolds(form, { name: 'Zoë B', n: 1 }));
  assert.ok(sentHolds(form, 'Zoë B'));
  const body = '--x1\r\nContent-Disposition: form-data; name="note"\r\n\r\ntwo\r\nlines\r\n--x1\r\nContent-Disposition: form-data; name="photo"; filename="a.png"\r\nContent-Type: image/png\r\n\r\nPNG\r\n--x1--\r\n';
  const parts = { url: 'https://shop.example/', type: 'multipart/form-data; boundary=x1', body };
  assert.ok(sentHolds(parts, { note: 'two\r\nlines', photo: 'a.png' }));
  assert.deepEqual(sentNames(parts), ['note', 'photo']);
  const other = { url: 'https://shop.example/', body: '\u0000\u0001' };
  assert.ok(!sentHolds(other, { a: 1 }));
  assert.deepEqual(sentNames(other), []);
});
