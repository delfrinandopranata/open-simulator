/** Reads QR codes from a picture of the screen, and tells what makes them hard to scan, for the step `assertQr`. After ISO/IEC 18004. */

/** How many bytes of each block repair it, and how many blocks there are, by version, for the levels L, M, Q and H. */
const REPAIRS = [
  [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  [13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
];
const BLOCKS = [
  [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
];
/** The level that the two bits of the format stand for. */
const LEVELS = [1, 0, 3, 2];
const LETTERS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

/** Powers of 2 and their logarithms in the field that the code calculates in. */
const POWERS = new Uint8Array(512);
const LOGS = new Uint8Array(256);
for (let i = 0, value = 1; i < 255; i++) {
  POWERS[i] = value;
  POWERS[i + 255] = value;
  LOGS[value] = i;
  value = (value << 1) ^ (value & 0x80 ? 0x11d : 0);
}
const times = (a, b) => (a && b ? POWERS[LOGS[a] + LOGS[b]] : 0);
const inverse = (a) => POWERS[255 - LOGS[a]];
/** The value of a polynomial whose first number is the constant one. */
const valueAt = (polynomial, x) => polynomial.reduceRight((sum, one) => times(sum, x) ^ one, 0);

/** Repairs a block in place. Resolves to how many bytes were wrong, or nothing if they are too many. */
function repair(block, repairs) {
  const checks = Array.from({ length: repairs }, (_, i) => block.reduce((sum, one) => times(sum, POWERS[i]) ^ one, 0));
  if (checks.every((one) => !one)) return 0;
  let places = [1];
  let before = [1];
  let count = 0;
  let gap = 1;
  let last = 1;
  for (let i = 0; i < repairs; i++) {
    let off = checks[i];
    for (let k = 1; k <= count; k++) off ^= times(places[k] ?? 0, checks[i - k]);
    if (!off) {
      gap += 1;
      continue;
    }
    const factor = times(off, inverse(last));
    const next = Array.from({ length: Math.max(places.length, before.length + gap) }, (_, k) => (places[k] ?? 0) ^ times(factor, before[k - gap] ?? 0));
    if (2 * count <= i) {
      count = i + 1 - count;
      before = places;
      last = off;
      gap = 1;
    } else gap += 1;
    places = next;
  }
  if (count * 2 > repairs) return undefined;
  const sizes = Array.from({ length: repairs }, (_, i) => places.reduce((sum, one, k) => (k <= i ? sum ^ times(one, checks[i - k]) : sum), 0));
  let found = 0;
  for (let at = 0; at < block.length; at++) {
    const power = block.length - 1 - at;
    const x = POWERS[(255 - power) % 255];
    if (valueAt(places, x)) continue;
    const slope = places.reduce((sum, one, k) => (k % 2 ? sum ^ times(one, POWERS[((k - 1) * LOGS[x]) % 255]) : sum), 0);
    if (!slope) return undefined;
    block[at] ^= times(POWERS[power % 255], times(valueAt(sizes, x), inverse(slope)));
    found += 1;
  }
  return found === count ? count : undefined;
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** All rows of 15 bits that can stand for a level and a mask. */
const FORMATS = Array.from({ length: 32 }, (_, data) => {
  let rest = data;
  for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
  return ((data << 10) | rest) ^ 0x5412;
});
const bitsIn = (value) => value.toString(2).replaceAll('0', '').length;

function formatOf(isDark, size) {
  const read = (place) => Array.from({ length: 15 }, (_, i) => place(i)).reduce((sum, [x, y], i) => sum | (isDark(x, y) << i), 0);
  const both = [
    read((i) => (i < 6 ? [8, i] : i === 6 ? [8, 7] : i === 7 ? [8, 8] : i === 8 ? [7, 8] : [14 - i, 8])),
    read((i) => (i < 8 ? [size - 1 - i, 8] : [8, size - 15 + i])),
  ];
  const best = FORMATS.map((format, data) => ({ data, off: Math.min(...both.map((one) => bitsIn(one ^ format))) })).sort((a, b) => a.off - b.off)[0];
  return best.off <= 3 ? { level: LEVELS[best.data >> 3], mask: best.data & 7 } : undefined;
}

/** Whether a place belongs to the pattern and not to the data. */
function patternOf(version, size) {
  const count = version === 1 ? 0 : Math.floor(version / 7) + 2;
  const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  const centers = count ? [6, ...Array.from({ length: count - 1 }, (_, i) => size - 7 - step * (count - 2 - i))] : [];
  const isCorner = (x, y) => (x < 9 && y < 9) || (x >= size - 8 && y < 9) || (x < 9 && y >= size - 8);
  const small = centers.flatMap((x) => centers.map((y) => [x, y])).filter(([x, y]) => !(x === 6 && y === 6) && !(x === 6 && y === size - 7) && !(x === size - 7 && y === 6));
  return (x, y) => isCorner(x, y) || x === 6 || y === 6
    || (version >= 7 && ((x >= size - 11 && y < 6) || (y >= size - 11 && x < 6)))
    || small.some(([a, b]) => Math.abs(a - x) <= 2 && Math.abs(b - y) <= 2);
}

/** The bytes in the order in which they stand in the code. */
function bytesIn(isDark, size, version, mask) {
  const isPattern = patternOf(version, size);
  const bits = [];
  for (let right = size - 1, isUp = true; right > 0; right -= 2, isUp = !isUp) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const y = isUp ? size - 1 - i : i;
      for (const x of [right, right - 1]) if (!isPattern(x, y)) bits.push(isDark(x, y) !== MASKS[mask](x, y));
    }
  }
  return Array.from({ length: Math.floor(bits.length / 8) }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((sum, bit) => sum * 2 + Number(bit), 0));
}

/** The text in the repaired bytes. */
function textOf(data, version) {
  let at = 0;
  const left = () => data.length * 8 - at;
  const take = (count) => {
    let value = 0;
    for (let i = 0; i < count; i++, at++) value = value * 2 + ((data[at >> 3] >> (7 - (at & 7))) & 1);
    return value;
  };
  const size = version < 10 ? 0 : version < 27 ? 1 : 2;
  let text = '';
  let charset = 'utf-8';
  let bytes = [];
  // A letter of several bytes can go on in the next part.
  const flush = () => {
    if (bytes.length) text += new TextDecoder(charset).decode(Uint8Array.from(bytes));
    bytes = [];
  };
  while (left() >= 4) {
    const mode = take(4);
    if (!mode) break;
    if (mode !== 4) flush();
    if (mode === 1) {
      for (let count = take([10, 12, 14][size]); count > 0; count -= 3) text += String(take([4, 7, 10][Math.min(count, 3) - 1])).padStart(Math.min(count, 3), '0');
    } else if (mode === 2) {
      for (let count = take([9, 11, 13][size]); count > 0; count -= 2) {
        const value = take(count > 1 ? 11 : 6);
        text += count > 1 ? LETTERS[Math.floor(value / 45)] + LETTERS[value % 45] : LETTERS[value];
      }
    } else if (mode === 4) {
      for (let count = take([8, 16, 16][size]); count > 0; count--) bytes.push(take(8));
    } else if (mode === 8) {
      const letters = [];
      for (let count = take([8, 10, 12][size]); count > 0; count--) {
        const value = take(13);
        const both = Math.floor(value / 0xc0) * 256 + (value % 0xc0);
        const code = both + (both < 0x1f00 ? 0x8140 : 0xc140);
        letters.push(code >> 8, code & 255);
      }
      text += new TextDecoder('shift_jis').decode(Uint8Array.from(letters));
    } else if (mode === 7) {
      const first = take(8);
      const number = first < 128 ? first : first < 192 ? (first & 63) * 256 + take(8) : (first & 31) * 65536 + take(16);
      charset = { 1: 'latin1', 3: 'latin1', 20: 'shift_jis', 26: 'utf-8' }[number] ?? 'utf-8';
    } else if (mode === 3) take(16);
    else if (mode === 9) take(8);
    else if (mode !== 5) return undefined;
    if (left() < 0 || text.includes('undefined')) return undefined;
  }
  flush();
  return text;
}

/** What the code holds, from a function that tells whether a place in it is dark. Nothing if it cannot be read. `used` is how much of what it can repair was needed, up to 1. */
export function readCode(isDark, size) {
  const version = (size - 17) / 4;
  const format = formatOf(isDark, size);
  if (!Number.isInteger(version) || version < 1 || version > 40 || !format) return undefined;
  const all = bytesIn(isDark, size, version, format.mask);
  const repairs = REPAIRS[format.level][version - 1];
  const count = BLOCKS[format.level][version - 1];
  const short = Math.floor(all.length / count);
  const isLong = (i) => i >= count - (all.length % count);
  const blocks = Array.from({ length: count }, () => []);
  let at = 0;
  for (let i = 0; i <= short - repairs; i++) for (let b = 0; b < count; b++) if (i < short - repairs || isLong(b)) blocks[b].push(all[at++]);
  for (let i = 0; i < repairs; i++) for (let b = 0; b < count; b++) blocks[b].push(all[at++]);
  const wrong = blocks.map((block) => repair(block, repairs));
  if (wrong.includes(undefined)) return undefined;
  const text = textOf(blocks.flatMap((block) => block.slice(0, -repairs)), version);
  return text === undefined ? undefined : { text, version, used: Math.max(...wrong) / Math.floor(repairs / 2) };
}

/** The brightness of each pixel, from 0 to 255. */
function greyOf({ width, height, pixels }) {
  const grey = new Uint8Array(width * height);
  for (let i = 0; i < grey.length; i++) grey[i] = (pixels[i * 3] * 77 + pixels[i * 3 + 1] * 150 + pixels[i * 3 + 2] * 29) >> 8;
  return grey;
}

/**
 * The middles of the three large squares that each code has, as 1, 1, 3, 1 and 1 dark and light parts in a row. With `isLoose` the first and the last may be
 * longer, as where a code without a free edge lies on something dark.
 */
function squaresIn(isDarkAt, width, height, isLoose) {
  const found = [];
  /** The width of one part, if the lengths fit. */
  const unitOf = (runs) => {
    if (isLoose) {
      const inner = (runs[1] + runs[2] + runs[3]) / 5;
      return inner >= 1 && Math.abs(runs[2] - 3 * inner) <= 0.8 * inner && Math.abs(runs[1] - runs[3]) <= 0.6 * inner && Math.min(runs[0], runs[4]) >= 0.6 * inner ? inner : undefined;
    }
    const unit = (runs[0] + runs[1] + runs[2] + runs[3] + runs[4]) / 7;
    return unit >= 1 && runs.every((run, i) => Math.abs(run - (i === 2 ? 3 : 1) * unit) <= (i === 2 ? 1.2 : 0.6) * unit + 0.5) ? unit : undefined;
  };
  /** The same from the middle outward, along a line. */
  const across = (x, y, dx, dy, most) => {
    const runs = [0, 0, 0, 0, 0];
    const walk = (sign, parts) => {
      let i = sign > 0 ? 0 : 1;
      for (const part of parts) {
        for (; runs[part] <= most; i++) {
          const [px, py] = [x + dx * i * sign, y + dy * i * sign];
          if (px < 0 || py < 0 || px >= width || py >= height || isDarkAt(px, py) !== (part % 2 === 0)) break;
          runs[part] += 1;
        }
      }
      return i;
    };
    const after = walk(1, [2, 3, 4]);
    const before = runs[2];
    walk(-1, [2, 1, 0]);
    const unit = unitOf(runs);
    return unit && { unit, off: (before - 1 - (runs[2] - before)) / 2, after };
  };
  for (let y = 0; y < height; y++) {
    let runs = [];
    let start = 0;
    for (let x = 1; x <= width; x++) {
      if (x < width && isDarkAt(x, y) === isDarkAt(x - 1, y)) continue;
      runs.push(x - start);
      start = x;
      if (runs.length > 5) runs = runs.slice(-5);
      if (runs.length < 5 || !isDarkAt(x - 1, y) || !unitOf(runs)) continue;
      const middle = Math.floor(x - runs[4] - runs[3] - runs[2] / 2);
      if (found.some((one) => Math.abs(one.x - middle) < one.unit * 2 && Math.abs(one.y - y) < one.unit * 2)) continue;
      const down = across(middle, y, 0, 1, runs[2] * 3);
      if (!down) continue;
      const centerY = Math.round(y + down.off);
      const side = across(middle, centerY, 1, 0, runs[2] * 3);
      if (!side || Math.abs(side.unit - down.unit) > 0.3 * down.unit + 0.5) continue;
      found.push({ x: middle + side.off + 0.5, y: y + down.off + 0.5, unit: (side.unit + down.unit) / 2 });
    }
  }
  return found;
}

/** Threes of squares that can be one code, as its top left, top right and bottom left corner. */
function threesOf(squares) {
  const threes = [];
  for (const corner of squares) {
    for (const right of squares) {
      if (right === corner || Math.abs(right.unit - corner.unit) > 0.25 * corner.unit + 0.4) continue;
      const [ax, ay] = [right.x - corner.x, right.y - corner.y];
      const long = Math.hypot(ax, ay);
      for (const below of squares) {
        if (below === corner || below === right || Math.abs(below.unit - corner.unit) > 0.25 * corner.unit + 0.4) continue;
        const [bx, by] = [below.x - corner.x, below.y - corner.y];
        // The third one stands a quarter to the right of the second.
        if (Math.hypot(bx + ay, by - ax) < 0.08 * long) threes.push({ corner, right, below, long });
      }
    }
  }
  return threes.sort((a, b) => a.long - b.long);
}

const MOST_SQUARES = 60;
/** How bright a pixel may be to count as dark. Codes can be pale, or in two colors. */
const LIMITS = [128, 190, 70, 225];

/** How bright a grey looks, as the contrast of texts is measured. */
const lightOf = (grey) => (grey <= 10 ? grey / 255 / 12.92 : ((grey / 255 + 0.055) / 1.055) ** 2.4);

/**
 * All QR codes in this picture, as `{text, x, y, unit, size, isInverted, contrast, margin, used}`, in its pixels: `unit` is the width of one small square, `margin`
 * how many of them are free around it, up to 4. One that looks like a code but cannot be read has no `text`.
 */
export function findCodes(picture) {
  const { width, height } = picture;
  const grey = greyOf(picture);
  const codes = [];
  const unread = [];
  for (const isLoose of [false, true]) {
    if (codes.length) break;
    for (const [limit, isInverted] of LIMITS.flatMap((one) => [[one, false], [one, true]])) {
      const isDarkAt = (x, y) => (grey[y * width + x] < limit) !== isInverted;
      const squares = squaresIn(isDarkAt, width, height, isLoose).slice(0, MOST_SQUARES);
      const taken = new Set();
      for (const { corner, right, below, long } of threesOf(squares)) {
        if ([corner, right, below].some((one) => taken.has(one))) continue;
        const middle = { x: (right.x + below.x) / 2, y: (right.y + below.y) / 2 };
        const isKnown = (one) => Math.hypot(one.x - middle.x, one.y - middle.y) < long / 4;
        if (codes.some(isKnown)) continue;
        const unit = (corner.unit + right.unit + below.unit) / 3;
        const near = Math.round((long / unit + 7 - 17) / 4) * 4 + 17;
        let code;
        for (const size of [near, near - 4, near + 4, near - 8, near + 8]) {
          if (size < 21 || size > 177) continue;
          const place = (x, y) => {
            const [a, b] = [(x - 3) / (size - 7), (y - 3) / (size - 7)];
            return [Math.floor(corner.x + a * (right.x - corner.x) + b * (below.x - corner.x)), Math.floor(corner.y + a * (right.y - corner.y) + b * (below.y - corner.y))];
          };
          const isInside = (x, y) => x >= 0 && y >= 0 && x < width && y < height;
          if (![[0, 0], [size - 1, 0], [0, size - 1], [size - 1, size - 1]].every(([x, y]) => isInside(...place(x, y)))) continue;
          const read = readCode((x, y) => isDarkAt(...place(x, y)), size);
          if (!read) continue;
          const sums = { true: [0, 0], false: [0, 0] };
          for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            const [px, py] = place(x, y);
            const sum = sums[grey[py * width + px] < limit];
            sum[0] += lightOf(grey[py * width + px]);
            sum[1] += 1;
          }
          let margin = 0;
          for (; margin < 4; margin++) {
            const ring = Array.from({ length: size + 2 * margin + 2 }, (_, i) => i - margin - 1).flatMap((i) => [[i, -margin - 1], [i, size + margin], [-margin - 1, i], [size + margin, i]]);
            const isFree = ([x, y]) => {
              // A square that ends a pixel behind the edge is still there.
              const [px, py] = place(x, y).map((at, i) => Math.min(Math.max(at, 0), (i ? height : width) - 1));
              return Math.abs(px - place(x, y)[0]) <= 1 && Math.abs(py - place(x, y)[1]) <= 1 && !isDarkAt(px, py);
            };
            if (!ring.every(isFree)) break;
          }
          code = { ...read, ...middle, unit: long / (size - 7), size, isInverted, contrast: (sums.false[0] / sums.false[1] + 0.05) / (sums.true[0] / sums.true[1] + 0.05), margin };
          break;
        }
        if (code) {
          codes.push(code);
          for (const one of [corner, right, below]) taken.add(one);
        } else if (!isLoose && !unread.some(isKnown)) unread.push({ ...middle, unit, isInverted });
      }
    }
  }
  return [...codes, ...unread.filter((one) => !codes.some((code) => Math.hypot(one.x - code.x, one.y - code.y) < (code.size * code.unit) / 2))];
}

/** What a phone needs: small squares this wide in points of the screen, this contrast, and this many free squares around the code. */
export const LEAST = { unit: 2, contrast: 3, margin: 2 };

/** What makes this code hard to scan. `scale` is how many pixels a point of the screen has. */
export function hardToScan({ unit, contrast, margin, isInverted, used }, scale) {
  const lines = [];
  if (isInverted) lines.push('it is light on dark, which many scanners do not read. Put it dark on a light area, also in the dark design');
  if (margin < LEAST.margin) lines.push(`${margin ? 'only 1 small square is' : 'nothing is'} free around it. Scanners find it by its light edge, which should be 4 small squares wide`);
  if (contrast < LEAST.contrast) lines.push(`its contrast is only ${contrast.toFixed(1)}:1`);
  if (unit / scale < LEAST.unit) lines.push(`its small squares are only ${(unit / scale).toFixed(1)} points wide, too fine for a camera. Draw it larger, or put less into it`);
  if (used > 0.9) lines.push('what lies over it, such as a logo, uses up all that the code can repair, so a reflection or a scratch makes it unreadable. Make the logo smaller, or take level H');
  return lines;
}
