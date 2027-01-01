import { deflateSync } from 'node:zlib';
import { readPicture } from './picture.js';

/**
 * Films as animated PNG files. Every browser and GitHub play them, they need no other program,
 * and what cannot play them shows the first picture.
 */
const SIGNATURE = Buffer.from('\x89PNG\r\n\x1a\n', 'latin1');
/** The longer side of a film. Enough to read a phone's screen, and small enough for a pull request. */
const LONGEST = 800;
const STEP_MS = 1_000;
const LAST_MS = 3_000;

/** The checksum that PNG asks for. Node has it built in only since version 20.15. */
const CRC = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crcOf = (bytes) => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

const chunk = (type, data) => {
  const out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crcOf(out.subarray(4, data.length + 8)), data.length + 8);
  return out;
};

const numbers = (...values) => {
  const out = Buffer.alloc(values.length * 4);
  values.forEach((v, i) => out.writeUInt32BE(v, i * 4));
  return out;
};

const headOf = (width, height) => Buffer.concat([numbers(width, height), Buffer.from([8, 2, 0, 0, 0])]);

/** The lines of a picture, each as its difference to the one above, which packs screens well. */
function pack({ width, height, pixels }) {
  const stride = width * 3;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = y ? 2 : 0;
    for (let i = 0; i < stride; i++) raw[y * (stride + 1) + 1 + i] = pixels[y * stride + i] - (y ? pixels[(y - 1) * stride + i] : 0);
  }
  return deflateSync(raw);
}

/** A picture as `readPicture` returns it, as a PNG file. */
export const pngOf = (picture) => Buffer.concat([SIGNATURE, chunk('IHDR', headOf(picture.width, picture.height)), chunk('IDAT', pack(picture)), chunk('IEND', Buffer.alloc(0))]);

export const blank = (width, height, [r, g, b] = [128, 128, 128]) => {
  const pixels = Buffer.alloc(width * height * 3);
  for (let i = 0; i < pixels.length; i += 3) pixels.set([r, g, b], i);
  return { width, height, pixels };
};

/** Put one picture on another. */
export function paste(onto, picture, left, top) {
  for (let y = 0; y < picture.height; y++) picture.pixels.copy(onto.pixels, ((top + y) * onto.width + left) * 3, y * picture.width * 3, (y + 1) * picture.width * 3);
}

/** The picture in another size, where each new pixel is the average of those that it stands for. */
function resize(from, width, height) {
  if (from.width === width && from.height === height) return from;
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0, at = 0; y < height; y++) {
    const top = Math.floor((y * from.height) / height);
    const bottom = Math.max(top + 1, Math.floor(((y + 1) * from.height) / height));
    for (let x = 0; x < width; x++, at += 3) {
      const left = Math.floor((x * from.width) / width);
      const right = Math.max(left + 1, Math.floor(((x + 1) * from.width) / width));
      let [r, g, b] = [0, 0, 0];
      for (let v = top; v < bottom; v++) {
        for (let i = (v * from.width + left) * 3, end = i + (right - left) * 3; i < end; i += 3) {
          r += from.pixels[i];
          g += from.pixels[i + 1];
          b += from.pixels[i + 2];
        }
      }
      const count = (right - left) * (bottom - top);
      pixels[at] = r / count;
      pixels[at + 1] = g / count;
      pixels[at + 2] = b / count;
    }
  }
  return { width, height, pixels };
}

/** The size of a picture that has to fit into another. It only gets smaller. */
const fitting = ({ width, height }, maxWidth, maxHeight) => {
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
};

/** The whole picture in the middle of a given size. A phone that was turned keeps its film in one size. */
export function fit(picture, width, height) {
  const small = resize(picture, ...fitting(picture, width, height));
  if (small.width === width && small.height === height) return small;
  const out = blank(width, height);
  paste(out, small, (width - small.width) >> 1, (height - small.height) >> 1);
  return out;
}

/** Takes one picture after another and makes a film of them. Only the packed pictures stay in memory. */
export function filmOf() {
  const frames = [];
  let size;
  let last;
  return {
    get length() {
      return frames.length;
    },
    /** Drop all pictures from number `from` on, counted from 0. */
    cut(from) {
      if (from >= frames.length) return;
      frames.length = from;
      last = undefined;
    },
    /** `picture` as `readPicture` returns it. */
    add(picture) {
      size ??= fitting(picture, LONGEST, LONGEST);
      const next = fit(picture, ...size);
      // A step that changed nothing needs no second copy of the screen, only one pixel of it.
      const same = last?.pixels.equals(next.pixels);
      frames.push(same ? { width: 1, height: 1, data: pack({ width: 1, height: 1, pixels: next.pixels.subarray(0, 3) }) } : { width: size[0], height: size[1], data: pack(next) });
      last = next;
    },
    png() {
      let order = 0;
      const parts = frames.flatMap(({ width, height, data }, i) => {
        const ms = i === frames.length - 1 ? LAST_MS : STEP_MS;
        const control = Buffer.concat([numbers(order++, width, height, 0, 0), Buffer.from([ms >> 8, ms & 255, 1000 >> 8, 1000 & 255, 0, 0])]);
        return [chunk('fcTL', control), i ? chunk('fdAT', Buffer.concat([numbers(order++), data])) : chunk('IDAT', data)];
      });
      return Buffer.concat([SIGNATURE, chunk('IHDR', headOf(...size)), chunk('acTL', numbers(frames.length, 0)), ...parts, chunk('IEND', Buffer.alloc(0))]);
    },
  };
}

/** The pictures of a film that `filmOf` made, or the only one of a plain PNG. */
export function framesOf(png, name) {
  const first = readPicture(png, name);
  const frames = [first];
  let size;
  for (let at = 8; at + 12 <= png.length; ) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + length);
    if (type === 'fcTL' && length === 26) size = [data.readUInt32BE(4), data.readUInt32BE(8)];
    if (type === 'fdAT' && size) {
      if (size[0] === 1 && size[1] === 1) frames.push(frames.at(-1));
      else {
        if (size[0] !== first.width || size[1] !== first.height) throw new Error(`${name} is not a film of open-simulator`);
        frames.push(readPicture(Buffer.concat([SIGNATURE, chunk('IHDR', headOf(...size)), chunk('IDAT', data.subarray(4)), chunk('IEND', Buffer.alloc(0))]), name));
      }
    }
    at += 12 + length;
  }
  return frames;
}
