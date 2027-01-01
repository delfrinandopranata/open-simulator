import assert from 'node:assert/strict';
import { test } from 'node:test';
import { baseUrlOf, movedTo } from '../src/base-url.js';
import { parseFlow } from '../src/flow.js';

const moved = (base, text) => movedTo(baseUrlOf(base), parseFlow(text).steps);

test('every address at the site of the flow moves, and no other', () => {
  const { from, steps } = moved('https://preview.example.com/', `
- request: { url: 'http://localhost:3000/api/reset', method: POST }
- open: localhost:3000/cart?a=1#top
- open: http://localhost:3000
- open: http://localhost:30001/other
- open: https://pay.example.com/?back=http://localhost:3000
- mock: { address: 'http://localhost:3000/api', status: 500 }
- mock: { address: /api/cart, status: 500 }
- socket: { address: 'ws://localhost:3000/live', send: Hi }
- cookie: { name: a, value: b, address: 'http://localhost:3000' }
- assertAddress: localhost:3000/thanks
- assertAddress: /localhost:3000
- type: http://localhost:3000
- open: '\${link}'
`);
  assert.equal(from, 'http://localhost:3000');
  assert.deepEqual(steps.map((step) => step.url ?? step.address ?? step.text), [
    'https://preview.example.com/api/reset',
    'https://preview.example.com/cart?a=1#top',
    'https://preview.example.com/',
    'http://localhost:30001/other',
    'https://pay.example.com/?back=http://localhost:3000',
    'https://preview.example.com/api',
    '/api/cart',
    'wss://preview.example.com/live',
    'https://preview.example.com',
    'preview.example.com/thanks',
    '/localhost:3000',
    'http://localhost:3000',
    '\${link}',
  ]);
});

test('a flow for one site also runs on another, with a path or on another port', () => {
  assert.equal(moved('https://ada.github.io/shop', '- open: example.com/cart').steps[0].url, 'https://ada.github.io/shop/cart');
  assert.equal(moved('localhost:4000', '- open: https://example.com/cart').steps[0].url, 'http://localhost:4000/cart');
  assert.equal(moved('https://b.com', '- open: https://example.com.evil.com\n- open: https://example.com').steps[1].url, 'https://example.com', 'only the site that comes first');
});

test('what cannot be moved is refused, so that nothing passes on the wrong site', () => {
  assert.throws(() => moved('https://b.com', '- wait: 1'), /opens none/);
  assert.throws(() => moved('https://b.com', '- open: package.json'), /opens package\.json/);
  assert.throws(() => moved('https://b.com', "- open: '\${link}'"), /opens \$\{link\}/);
  for (const [base, reason] of [['nonsense', /takes the address/], ['ftp://a.com', /takes the address/], ['https://a.com?x=1', /without \?/], ['https://u:p@a.com', /no password/]]) assert.throws(() => baseUrlOf(base), reason);
});
