import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, before, test } from 'node:test';
import { movedTo } from '../src/base-url.js';
import { createDriver } from '../src/drivers/index.js';
import { parseFlow } from '../src/flow.js';
import { findCodes, hardToScan, readCode } from '../src/qr.js';
import { runFlow } from '../src/runner.js';

/** What each code holds, its size and its rows, made with the package qrcode: each row is a number with one bit for each small square. */
const CODES = {
  ticket: ['https://example.com/tickets/7', 29, '8tsvpb 4ibmm9 6hfgpp 6gfxb1 6gbnml 4j8w8x 8tz2pr 6cjk 5o0k6d 69j2eb 61oezh 1yvy0 2zpxlt 28hi77 2gunf5 1o6p6o 269boh 1q050n 8bks55 5aaa8 8o6ebe ulnh 8u4eoh 4ihrf6 6gnm60 6gm14u 6h140j 4itluw 8u1861'],
  key: ['otpauth://totp/Shop:ada?secret=JBSWY3DPEHPK3PXP&issuer=Shop', 33, '3x3dzzz 20lydz5 2vgrasd 2vo1un1 2vbhkrh 20i4cw1 3xbl6yn 10xs0 3vsox4a tjvtlb f6d82m 1qyfjry jlivg8 3l9cinh 2kh96xy 1mn4h0s 2mkla4w 1mc5npf 27tpwbq 3j1vmpw 2t1anbu 3rx3etf 293q1hu 2f0hzx3 2mkgws3 f0bh5 3xa5wt6 206jk7r 2vo3unn 2vnyt6i 2viezm0 20nlkz0 3xblxe2'],
  letters: ['HELLO 42', 21, '18nzz mvr5 wswt wtb1 wnrx muyp 18prz 1s0 4qoc frku b0eo fhc8 yt8v 4p4 18r7i mw2d wr8n wtk4 wpb7 mu92 18m8m'],
  kanji: ['漢字とかな 123', 25, 'jw9z3 a7hhd ekl0d ejza5 eklst a5u81 jvfy7 1hc0 8di73 cb6cb ja7v4 4edme dzria 86w8h eylbw 7up7z dbf1v 1fyv jvom6 a6m1q elblp ejr34 elaa1 a7r9y jusgj'],
};
const rowsOf = (name) => {
  const [, size, rows] = CODES[name];
  return rows.split(' ').map((row) => [...row].reduce((sum, letter) => sum * 36n + BigInt(parseInt(letter, 36)), 0n).toString(2).padStart(size, '0'));
};
/** The code as a drawing. `free` is how many small squares around it are light. */
const draw = (name, { width = 200, free = 4, dark = '#000', light = '#fff', over = '' } = {}) => {
  const rows = rowsOf(name);
  const all = rows.length + 2 * free;
  const path = rows.flatMap((row, y) => [...row].map((bit, x) => (bit === '1' ? `M${x + free} ${y + free}h1v1h-1z` : ''))).join('');
  return `<svg width="${width}" height="${width}" viewBox="0 0 ${all} ${all}" shape-rendering="crispEdges"><path fill="${light}" d="M0 0h${all}v${all}H0z"/><path fill="${dark}" d="${path}"/>${over}</svg>`;
};
const logo = (side) => `<rect x="${18.5 - side / 2}" y="${18.5 - side / 2}" width="${side}" height="${side}" fill="#c00"/>`;
const PAGES = {
  good: draw('ticket'),
  kanji: draw('kanji', { width: 150 }),
  blue: draw('letters', { dark: '#0a3d91', light: '#ffe' }),
  logo: draw('ticket', { over: logo(5) }),
  covered: draw('ticket', { over: logo(15) }),
  night: draw('ticket', { dark: '#fff', light: '#111' }),
  edge: `<div style="background:#123;padding:30px">${draw('ticket', { free: 0 })}</div>`,
  pale: draw('ticket', { dark: '#aaa' }),
  fine: draw('ticket', { width: 60 }),
  key: draw('key'),
  none: '<p>Your ticket</p>',
  later: `<div hidden>${draw('ticket')}</div><script>setTimeout(() => { document.querySelector('div').hidden = false; }, 700);</script>`,
};

let driver;
let dir;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'qr-test-'));
  for (const [name, body] of Object.entries(PAGES)) await writeFile(join(dir, `${name}.html`), `<!doctype html><html lang="en"><meta charset="utf-8"><title>Ticket</title><meta name="viewport" content="width=device-width"><h1>Ticket</h1>${body}</html>`);
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  await rm(dir, { recursive: true, force: true });
});
const run = async (name, value, ...more) => {
  const { steps } = await runFlow(driver, parseFlow({ steps: [{ open: pathToFileURL(join(dir, `${name}.html`)).href }, { assertQr: { timeout: 1500, ...value } }, ...more] }), { outDir: join(dir, 'out') });
  return steps;
};

test('assertQr reads codes that a phone can scan', async () => {
  for (const [name, text] of [['good', 'https://example.com/tickets/'], ['kanji', '漢字とかな 123'], ['blue', 'HELLO 42'], ['logo', 'tickets/7'], ['later', 'tickets/7']]) {
    const [, { error, output }] = await run(name, { text });
    assert.equal(error, undefined, name);
    assert.match(JSON.stringify(output), /the QR code holds/, name);
  }
});

test('assertQr finds codes that are hard to scan, hold something else or are none', async () => {
  for (const [name, why] of [['night', /light on dark/], ['edge', /nothing is free around it/], ['pale', /contrast is only 2\.\d:1/], ['fine', /only 1\.6 points wide/], ['covered', /cannot be read/], ['none', /no QR code shows/]]) {
    const [, { error }] = await run(name, {});
    assert.match(error ?? '', why, name);
  }
  assert.match((await run('good', { text: 'https://example.org/' }))[1].error, /holds "https:\/\/example\.com\/tickets\/7", and not "https:\/\/example\.org\/"/);
});

test('assertQr remembers what a code holds, and keeps the key of an authenticator app out of the report', async () => {
  const [, , { error }] = await run('good', { as: 'ticket' }, { assertQr: { text: '${ticket}', timeout: 1000 } });
  assert.equal(error, undefined);
  const [, { output }] = await run('key', {});
  assert.match(JSON.stringify(output), /the QR code holds/);
  assert.doesNotMatch(JSON.stringify(output), /JBSWY3DPEHPK3PXP/);
});

test('a damaged code is repaired up to its limit', () => {
  const rows = rowsOf('letters');
  const withWrong = (count) => readCode((x, y) => (rows[y][x] === '1') !== (x >= 21 - 2 && y >= 9 && y < 9 + count), 21);
  assert.deepEqual(withWrong(0), { text: 'HELLO 42', version: 1, used: 0 });
  assert.equal(withWrong(12).text, 'HELLO 42');
  assert.ok(withWrong(12).used > 0.2);
  const noise = (x, y) => (rows[y][x] === '1') !== (x > 8 && y > 8 && (x * 7 + y * 3) % 2 === 0);
  assert.equal(readCode(noise, 21), undefined, 'nothing is made up');
});

test('a picture without codes has none, and two codes are both found', () => {
  const white = { width: 300, height: 200, pixels: Buffer.alloc(300 * 200 * 3, 255) };
  assert.deepEqual(findCodes(white), []);
  for (const [name, left] of [['letters', 20], ['ticket', 150]]) {
    for (const [y, row] of rowsOf(name).entries()) for (const [x, bit] of [...row].entries()) if (bit === '1') for (let i = 0; i < 16; i++) white.pixels.fill(0, ((20 + y * 4 + (i >> 2)) * 300 + left + x * 4 + (i & 3)) * 3, ((20 + y * 4 + (i >> 2)) * 300 + left + x * 4 + (i & 3)) * 3 + 3);
  }
  const codes = findCodes(white);
  assert.deepEqual(codes.map(({ text }) => text).sort(), ['HELLO 42', 'https://example.com/tickets/7']);
  for (const code of codes) assert.deepEqual(hardToScan(code, 1), []);
  assert.equal(hardToScan(codes[0], 3).length, 1, 'too fine on a screen with three pixels for a point');
});

test('assertQr takes a text, a name or nothing', () => {
  assert.doesNotThrow(() => parseFlow({ steps: ['assertQr', { assertQr: 'tickets' }, { assertQr: { as: 'ticket' } }] }));
  assert.throws(() => parseFlow({ steps: [{ assertQr: { as: 'my ticket' } }] }), /as must be a name/);
  assert.throws(() => parseFlow({ steps: [{ assertQr: { text: ' ' } }] }), /takes what the code holds/);
});

test('with --base-url, the code and the page of a photo belong to the other site too', () => {
  const { steps } = parseFlow({ steps: [{ open: 'http://localhost:3000' }, { assertQr: 'http://localhost:3000/tickets/' }, { assertQr: 'Hello' }, { assertUpright: { text: 'Photo', page: 'http://localhost:3000/me' } }] });
  const moved = movedTo('https://preview.example.com', steps).steps;
  assert.deepEqual(moved.slice(1).map(({ text, page }) => page ?? text), ['https://preview.example.com/tickets/', 'Hello', 'https://preview.example.com/me']);
});
