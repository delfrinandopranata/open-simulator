import { inflateSync } from 'node:zlib';

const SIGNATURE = '\x89PNG\r\n\x1a\n';
/** Numbers per pixel, by the kind of PNG: grey, color, palette, grey and see-through, color and see-through. */
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const MAX_PIXELS = 50_000_000;
/** How far one color of a pixel, from 0 to 255, may be off. Nobody sees that, and the edges of letters can vary as much. */
const SAME_COLOR = 24;
/** The color over a part that a comparison leaves out. A saved picture keeps it, so it is one that hardly any screen has. */
const LEFT_OUT = [250, 3, 247];
/** How differences are drawn: the color, and the width of the frame in pixels. */
const CHANGED = [214, 0, 28];
const FRAME = 4;
const isLeftOut = ({ pixels }, i) => pixels[i] === LEFT_OUT[0] && pixels[i + 1] === LEFT_OUT[1] && pixels[i + 2] === LEFT_OUT[2];
const isSameColor = (a, b, i) => Math.abs(a.pixels[i] - b.pixels[i]) <= SAME_COLOR && Math.abs(a.pixels[i + 1] - b.pixels[i + 1]) <= SAME_COLOR && Math.abs(a.pixels[i + 2] - b.pixels[i + 2]) <= SAME_COLOR;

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

/** A part of a picture, as a picture of its own. `box` is in its pixels, and may reach over its edges. */
export function cutOut(picture, box) {
  const [left, top] = [Math.max(0, Math.floor(box.x)), Math.max(0, Math.floor(box.y))];
  const width = Math.max(1, Math.min(picture.width - left, Math.round(box.width)));
  const height = Math.max(1, Math.min(picture.height - top, Math.round(box.height)));
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) picture.pixels.copy(pixels, y * width * 3, ((top + y) * picture.width + left) * 3, ((top + y) * picture.width + left + width) * 3);
  return { width, height, pixels };
}

/** The same picture with white to the right of it and below, up to this size. */
export function enlarged(picture, width, height) {
  const pixels = Buffer.alloc(width * height * 3, 255);
  for (let y = 0; y < picture.height; y++) picture.pixels.copy(pixels, y * width * 3, y * picture.width * 3, (y + 1) * picture.width * 3);
  return { width, height, pixels };
}

/** Color the parts of a picture that a comparison leaves out. `boxes` are in its pixels, and may reach over its edges. */
export function leaveOut(picture, boxes) {
  for (const { x, y, width, height } of boxes) {
    const [left, right] = [Math.max(0, Math.floor(x)), Math.min(picture.width, Math.ceil(x + width))];
    for (let row = Math.max(0, Math.floor(y)); row < Math.min(picture.height, Math.ceil(y + height)); row++) {
      for (let column = left; column < right; column++) picture.pixels.set(LEFT_OUT, (row * picture.width + column) * 3);
    }
  }
}

/** The second picture, pale, with what differs from the first in red and a frame around all of it. */
export function markDifferences(a, b, { except = false } = {}) {
  const pixels = Buffer.alloc(b.pixels.length);
  for (let i = 0; i < pixels.length; i += 3) {
    const out = except && (isLeftOut(a, i) || isLeftOut(b, i));
    const grey = out ? 200 : 215 + Math.round((b.pixels[i] * 0.3 + b.pixels[i + 1] * 0.59 + b.pixels[i + 2] * 0.11) * 0.157);
    pixels.set(out || isSameColor(a, b, i) ? [grey, grey, grey] : CHANGED, i);
  }
  const { area } = differences(a, b, { except });
  if (area) {
    const [left, top] = [Math.max(0, area.left - FRAME * 2), Math.max(0, area.top - FRAME * 2)];
    const [right, bottom] = [Math.min(b.width, area.right + FRAME * 2), Math.min(b.height, area.bottom + FRAME * 2)];
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        if (y >= top + FRAME && y < bottom - FRAME && x === left + FRAME) x = Math.max(x, right - FRAME);
        pixels.set(CHANGED, (y * b.width + x) * 3);
      }
    }
  }
  return { width: b.width, height: b.height, pixels };
}

/**
 * How much of two pictures of one size differs, in percent, and the area that holds all of it.
 * With `except`, what `leaveOut` colored in one of them is the same.
 */
export function differences(a, b, { except = false } = {}) {
  let count = 0;
  let [left, top, right, bottom] = [a.width, a.height, 0, 0];
  for (let i = 0, y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++, i += 3) {
      if (isSameColor(a, b, i) || (except && (isLeftOut(a, i) || isLeftOut(b, i)))) continue;
      count++;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  return { percent: (count / (a.width * a.height)) * 100, area: count ? { left, top, right, bottom } : undefined };
}
