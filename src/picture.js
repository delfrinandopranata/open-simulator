import { inflateSync } from 'node:zlib';

const SIGNATURE = '\x89PNG\r\n\x1a\n';
/** Numbers per pixel, by the kind of PNG: grey, color, palette, grey and see-through, color and see-through. */
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const MAX_PIXELS = 50_000_000;
/** How far one color of a pixel, from 0 to 255, may be off. Nobody sees that, and the edges of letters can vary as much. */
const SAME_COLOR = 24;

/** Undo what PNG does to each line so that it packs better. Returns the lines without the byte that says how. */
function unfilter(raw, height, stride, step) {
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const from = y * (stride + 1) + 1;
    const to = y * stride;
    for (let i = 0; i < stride; i++) {
      const left = i >= step ? out[to + i - step] : 0;
      const up = y ? out[to + i - stride] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const corner = y && i >= step ? out[to + i - stride - step] : 0;
        const [a, b, c] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      out[to + i] = raw[from + i] + guess;
    }
  }
  return out;
}

/** The size of a PNG and its pixels, three bytes each. `name` is for messages. */
export function readPicture(png, name) {
  const fail = (why) => {
    throw new Error(`${name} ${why}`);
  };
  if (png.toString('latin1', 0, 8) !== SIGNATURE) fail('is not a PNG picture');
  let head;
  let palette;
  const parts = [];
  for (let at = 8; at + 12 <= png.length; ) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') head = data;
    if (type === 'PLTE') palette = data;
    if (type === 'IDAT') parts.push(data);
    at += 12 + length;
  }
  if (head?.length !== 13) fail('is damaged');
  const [width, height, depth, kind, interlaced] = [head.readUInt32BE(0), head.readUInt32BE(4), head[8], head[9], head[12]];
  if (!CHANNELS[kind] || ![8, 16].includes(depth) || interlaced || (kind === 3 && !palette)) fail('is a rare kind of PNG. Use the picture as the report has it');
  if (!width || !height || width * height > MAX_PIXELS) fail('is too large');
  const bytes = depth / 8;
  const step = CHANNELS[kind] * bytes;
  const stride = width * step;
  let raw;
  try {
    raw = inflateSync(Buffer.concat(parts), { maxOutputLength: height * (stride + 1) });
  } catch {
    fail('is damaged');
  }
  if (raw.length !== height * (stride + 1)) fail('is damaged');
  const lines = unfilter(raw, height, stride, step);
  const pixels = Buffer.alloc(width * height * 3);
  const color = kind === 2 || kind === 6;
  for (let i = 0, at = 0; i < pixels.length; i += 3, at += step) {
    for (let c = 0; c < 3; c++) pixels[i + c] = kind === 3 ? palette[lines[at] * 3 + c] : lines[at + (color ? c * bytes : 0)];
  }
  return { width, height, pixels };
}

/** How much of two pictures of one size differs, in percent, and the area that holds all of it. */
export function differences(a, b) {
  let count = 0;
  let [left, top, right, bottom] = [a.width, a.height, 0, 0];
  for (let i = 0, y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++, i += 3) {
      const same = Math.abs(a.pixels[i] - b.pixels[i]) <= SAME_COLOR && Math.abs(a.pixels[i + 1] - b.pixels[i + 1]) <= SAME_COLOR && Math.abs(a.pixels[i + 2] - b.pixels[i + 2]) <= SAME_COLOR;
      if (same) continue;
      count++;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  return { percent: (count / (a.width * a.height)) * 100, area: count ? { left, top, right, bottom } : undefined };
}
