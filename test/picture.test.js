import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { pngOf } from '../src/film.js';
import { cutOut, differences, enlarged, leaveOut, markDifferences, readPicture } from '../src/picture.js';

const chunk = (type, data) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, data, Buffer.alloc(4)]);
};

/** A PNG whose lines use each of the five filters in turn. `lines` holds the bytes of each line. */
function draw(lines, { width, depth = 8, kind, palette, interlaced = 0 }) {
  const step = lines[0].length / width;
  const raw = lines.flatMap((line, y) => {
    const filter = y % 5;
    const at = (row, i) => (row >= 0 && i >= 0 ? lines[row][i] : 0);
    return [
      filter,
      ...line.map((value, i) => {
        const [left, up, corner] = [at(y, i - step), at(y - 1, i), at(y - 1, i - step)];
        const nearest = [left, up, corner].reduce((best, v) => (Math.abs(left + up - corner - v) < Math.abs(left + up - corner - best) ? v : best));
        return (value - [0, left, up, (left + up) >> 1, nearest][filter]) & 255;
      }),
    ];
  });
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(lines.length, 4);
  head.set([depth, kind, 0, 0, interlaced], 8);
  const packed = deflateSync(Buffer.from(raw));
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', head),
    ...(palette ? [chunk('PLTE', Buffer.from(palette))] : []),
    chunk('IDAT', packed.subarray(0, 9)),
    chunk('IDAT', packed.subarray(9)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const noise = (count, seed) => Array.from({ length: count }, (_, i) => (seed * 71 + i * i * 37 + i * 11) & 255);
const pixelsOf = (png) => [...readPicture(png, 'a.png').pixels];

test('every common kind of PNG gives the same colors', () => {
  const width = 7;
  const colors = Array.from({ length: 11 }, (_, y) => noise(width * 3, y));
  const add = (line, size, extra) => line.flatMap((v, i) => (i % size === size - 1 ? [v, ...extra] : [v]));
  assert.deepEqual(pixelsOf(draw(colors, { width, kind: 2 })), colors.flat());
  assert.deepEqual(pixelsOf(draw(colors.map((line) => add(line, 3, [255])), { width, kind: 6 })), colors.flat());
  assert.deepEqual(pixelsOf(draw(colors.map((line) => add(line, 1, [9])), { width, kind: 2, depth: 16 })), colors.flat());
  const greys = Array.from({ length: 11 }, (_, y) => noise(width, y));
  const triple = greys.flat().flatMap((v) => [v, v, v]);
  assert.deepEqual(pixelsOf(draw(greys, { width, kind: 0 })), triple);
  assert.deepEqual(pixelsOf(draw(greys.map((line) => add(line, 1, [255])), { width, kind: 4 })), triple);
  const palette = noise(768, 3);
  assert.deepEqual(pixelsOf(draw(greys, { width, kind: 3, palette })), greys.flat().flatMap((v) => palette.slice(v * 3, v * 3 + 3)));
});

test('a file that cannot be compared says why', async () => {
  const lines = [[1, 2, 3]];
  const refused = (png, why) => assert.throws(() => readPicture(png, 'a.png'), why);
  refused(Buffer.from('GIF89a and more'), /a\.png is not a PNG picture/);
  refused(draw(lines, { width: 1, kind: 2, interlaced: 1 }), /rare kind of PNG/);
  refused(draw(lines, { width: 1, kind: 2 }).subarray(0, 50), /is damaged/);
  const huge = draw(lines, { width: 1, kind: 2 });
  huge.writeUInt32BE(1e6, 16);
  huge.writeUInt32BE(1e6, 20);
  refused(huge, /is too large/);
  assert.equal(readPicture(await readFile('test/fixtures/photo.png'), 'photo.png').width, 320);
});

test('only what a person could see counts as different', () => {
  const picture = (change = {}) => ({ width: 10, height: 10, pixels: Buffer.from(Array.from({ length: 300 }, (_, i) => change[i] ?? 100)) });
  assert.deepEqual(differences(picture(), picture({ 5: 110, 7: 80 })), { percent: 0, area: undefined });
  assert.deepEqual(differences(picture(), picture({ [(2 * 10 + 3) * 3]: 200, [(4 * 10 + 6) * 3 + 2]: 0 })), { percent: 2, area: { left: 3, top: 2, right: 7, bottom: 5 } });
});

const plainPicture = (width, height, color = [255, 255, 255]) => ({ width, height, pixels: Buffer.from(Array.from({ length: width * height }, () => color).flat()) });
const at = ({ width, pixels }, x, y) => [...pixels.subarray((y * width + x) * 3, (y * width + x) * 3 + 3)];

test('a part that was left out in one of two pictures does not count, also after it was saved', () => {
  const [old, now] = [plainPicture(20, 10), plainPicture(20, 10)];
  now.pixels.fill(0, (2 * 20 + 3) * 3, (2 * 20 + 9) * 3);
  assert.equal(differences(old, now, { except: true }).percent, 3);
  leaveOut(old, [{ x: 2.5, y: 1.2, width: 4, height: 2 }]);
  const saved = readPicture(pngOf(old), 'saved.png');
  assert.deepEqual(saved.pixels, old.pixels);
  assert.deepEqual(differences(saved, now, { except: true }), { percent: 1, area: { left: 7, top: 2, right: 9, bottom: 3 } });
  assert.ok(differences(saved, now).percent > 1, 'without except the box is a difference like any other');
  leaveOut(now, [{ x: 7, y: -5, width: 100, height: 100 }]);
  assert.equal(differences(saved, now, { except: true }).percent, 0);
});

test('what changed is red in a frame on the pale picture, and nothing else is', () => {
  const [old, now] = [plainPicture(60, 60), plainPicture(60, 60)];
  now.pixels.fill(0, (30 * 60 + 30) * 3, (30 * 60 + 31) * 3);
  const marked = markDifferences(old, now);
  const red = [214, 0, 28];
  assert.deepEqual(at(marked, 30, 30), red);
  assert.deepEqual(at(marked, 22, 22), red);
  assert.deepEqual(at(marked, 38, 30), red);
  assert.deepEqual(at(marked, 27, 30), [255, 255, 255]);
  assert.deepEqual(at(marked, 21, 30), [255, 255, 255]);
  assert.ok(!markDifferences(old, old).pixels.includes(214));
});

test('a part is cut out at the edge of the picture, and a picture grows without moving', () => {
  const picture = plainPicture(10, 8, [0, 0, 0]);
  picture.pixels.fill(255, (3 * 10 + 4) * 3, (3 * 10 + 5) * 3);
  const part = cutOut(picture, { x: 3.4, y: 2.2, width: 100, height: 3 });
  assert.deepEqual([part.width, part.height], [7, 3]);
  assert.deepEqual([at(part, 1, 1), at(part, 0, 1), at(part, 1, 2)], [[255, 255, 255], [0, 0, 0], [0, 0, 0]]);
  const large = enlarged(part, 9, 4);
  assert.deepEqual([at(large, 1, 1), at(large, 0, 0), at(large, 8, 0), at(large, 0, 3)], [[255, 255, 255], [0, 0, 0], [255, 255, 255], [255, 255, 255]]);
});
