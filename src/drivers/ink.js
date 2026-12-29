/** How far one color of a pixel, from 0 to 255, may be off and still count as the background. */
const SAME = 6;
/** Words leave at least this much of their box empty. On a picture or a gradient, no color covers as much. */
const GROUND = 0.35;
/** From this size on, in pixels, the strokes of a letter are wide enough to show their full color. */
const CLEAR_SIZE = 22;
/** The sizes that WCAG 2.2 calls large, for bold and for other words, in units of the phone. A picture does not tell bold, so in between the words get the benefit of the doubt. */
const LARGE_BOLD = 18.66;

const light = (color) => {
  const [r, g, b] = color.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratioOf = (one, other) => {
  const [a, b] = [light(one), light(other)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
};
const hex = (color) => `#${color.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The color that most of the box has, or nothing if none stands out. */
function groundOf(at, count) {
  const counts = new Map();
  for (let i = 0; i < count; i++) {
    const [r, g, b] = at(i);
    const key = (r << 16) | (g << 8) | b;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const [[key]] = [...counts].sort((a, b) => b[1] - a[1]);
  const ground = [key >> 16, (key >> 8) & 255, key & 255];
  let same = 0;
  for (const [other, n] of counts) if (isNear([other >> 16, (other >> 8) & 255, other & 255], ground)) same += n;
  return same / count >= GROUND ? ground : undefined;
}
const isNear = (a, b) => Math.abs(a[0] - b[0]) <= SAME && Math.abs(a[1] - b[1]) <= SAME && Math.abs(a[2] - b[2]) <= SAME;

/** What stands on the background, piece by piece: letters, dots, icons, lines and frames. */
function piecesOf(at, ground, width, height) {
  const done = new Uint8Array(width * height);
  for (let i = 0; i < done.length; i++) if (isNear(at(i), ground)) done[i] = 1;
  const pieces = [];
  for (let start = 0; start < done.length; start++) {
    if (done[start]) continue;
    done[start] = 1;
    const pixels = [start];
    let [left, top, right, bottom] = [width, height, 0, 0];
    for (let k = 0; k < pixels.length; k++) {
      const x = pixels[k] % width;
      const y = (pixels[k] - x) / width;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const next = ny * width + nx;
          if (done[next]) continue;
          done[next] = 1;
          pixels.push(next);
        }
      }
    }
    pieces.push({ pixels, left, top, right, bottom });
  }
  return pieces;
}

/** How large the letters are, in pixels, from the height of their tallest line. */
function sizeOf(pieces, text) {
  const lines = [];
  for (const { top, bottom } of [...pieces].sort((a, b) => a.top - b.top)) {
    const line = lines.at(-1);
    if (line && top < line.bottom) line.bottom = Math.max(line.bottom, bottom);
    else lines.push({ top, bottom });
  }
  const tallest = Math.max(...lines.map((line) => line.bottom - line.top));
  if (/[^\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Common}]/u.test(text)) return tallest / 0.9;
  return tallest / ((/[bdfhkl]/.test(text) ? 0.74 : /[\p{Lu}\p{N}t]/u.test(text) ? 0.71 : 0.54) + (/[gjpqy]/.test(text) ? 0.21 : 0));
}

/**
 * The color of words and of what lies behind them, read from a picture of the screen, or nothing where that cannot be
 * told, such as on a photo or beside an icon that looks like them. `box` is in pixels. With `isRow`, the words can be of
 * two colors, as in a line of settings with its value, and the paler one counts.
 */
export function readInk({ width: full, height: tall, pixels }, box, text, { isRow = false } = {}) {
  const left = Math.max(0, Math.round(box.x));
  const top = Math.max(0, Math.round(box.y));
  const width = Math.min(full, Math.round(box.x + box.width)) - left;
  const height = Math.min(tall, Math.round(box.y + box.height)) - top;
  if (width < 3 || height < 3) return undefined;
  const at = (i) => {
    const from = ((top + Math.floor(i / width)) * full + left + (i % width)) * 3;
    return [pixels[from], pixels[from + 1], pixels[from + 2]];
  };
  const ground = groundOf(at, width * height);
  if (!ground) return undefined;

  const pieces = piecesOf(at, ground, width, height).filter((e) => {
    const [w, h] = [e.right - e.left, e.bottom - e.top];
    // What reaches the corner of the box lies around a round button, and a long line or a thin frame around a field.
    const inCorner = (e.left === 0 || e.right === width) && (e.top === 0 || e.bottom === height);
    const isLine = w > width / 2 && w > h * 12;
    const isFrame = w > width / 2 && h > height / 2 && e.pixels.length < w * h * 0.12;
    return !inCorner && !isLine && !isFrame;
  });
  if (!pieces.length) return undefined;

  // Letters fade into the background at their edges, so each piece counts by its strongest color.
  for (const piece of pieces) {
    piece.color = piece.pixels.map(at).reduce((best, color) => (distance(color, ground) > distance(best, ground) ? color : best), ground);
    piece.strength = distance(piece.color, ground);
  }
  /** Whether `color` is a fainter shade of `strong` on this background. */
  const isShade = (color, strong) => {
    const way = strong.map((v, i) => v - ground[i]);
    const share = way.reduce((sum, v, i) => sum + v * (color[i] - ground[i]), 0) / way.reduce((sum, v) => sum + v * v, 0);
    return share > 0 && distance(color, ground.map((v, i) => v + way[i] * share)) < 16;
  };
  const groups = [];
  for (const piece of [...pieces].sort((a, b) => b.strength - a.strength)) {
    const group = groups.find(([strong]) => isShade(piece.color, strong.color) && piece.strength > strong.strength * 0.7);
    if (group) group.push(piece);
    else groups.push([piece]);
  }
  const inkOf = (words) => {
    const colors = words.flatMap((piece) => piece.pixels.map(at)).filter((color) => isShade(color, words[0].color)).sort((a, b) => distance(b, ground) - distance(a, ground));
    // Not the very strongest, which can be a single pixel that something else left there.
    const ink = colors[Math.min(colors.length - 1, Math.max(3, Math.floor(colors.length * 0.02)))];
    if (!ink) return undefined;
    // A letter can begin and end within a pixel. That one belongs to it if it has half of the color or more.
    const half = distance(ink, ground) / 2;
    const solid = words.map((piece) => {
      const rows = piece.pixels.filter((i) => distance(at(i), ground) >= half).map((i) => Math.floor(i / width));
      return rows.length ? { top: rows.reduce((a, b) => Math.min(a, b)), bottom: rows.reduce((a, b) => Math.max(a, b)) + 1 } : piece;
    });
    return { ink, ground, size: sizeOf(solid, text) };
  };

  // Words have many pieces and an icon few.
  groups.sort((a, b) => b.length - a.length);
  const [first, ...others] = groups;
  if (!isRow && others[0]?.length === first.length) return undefined;
  // An icon with a name for screen readers has fewer pieces than the name has letters. Some scripts join theirs.
  const letters = /[^\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Common}]/u.test(text) ? 1 : text.match(/[\p{L}\p{N}]/gu)?.length ?? 1;
  if (first.length < Math.min(6, letters / 3)) return undefined;
  const highest = (group) => Math.max(...group.map((piece) => piece.bottom - piece.top));
  const values = isRow ? others.filter((group) => group.length >= 3 && highest(group) > highest(first) / 2) : [];
  const inks = [first, ...values].map(inkOf).filter(Boolean);
  if (!inks.length) return undefined;
  return inks.reduce((a, b) => (ratioOf(b.ink, ground) < ratioOf(a.ink, ground) ? b : a));
}

/**
 * The words that are too pale for their background by WCAG 2.2 (1.4.3, level AA), and how many cannot be judged. Each of
 * `texts` is `{text, box, isRow}`, in pixels of the picture times `scale`, and `unit` is how many pixels make one unit.
 */
export function paleInk(picture, texts, { unit, scale = 1 }) {
  const found = [];
  let unclear = 0;
  for (const { text, box, isRow } of texts) {
    const seen = readInk(picture, { x: box.x * scale, y: box.y * scale, width: box.width * scale, height: box.height * scale }, text, { isRow });
    const ratio = seen && ratioOf(seen.ink, seen.ground);
    const needs = seen && seen.size / unit >= LARGE_BOLD ? 3 : 4.5;
    if (seen && ratio >= needs) continue;
    if (!seen || seen.size < CLEAR_SIZE) {
      unclear++;
      continue;
    }
    // Rounded down, so that 4.499 does not read like enough.
    found.push({ text, ratio: Math.floor(ratio * 100) / 100, needs, words: hex(seen.ink), ground: hex(seen.ground), at: { x: box.x + box.width / 2, y: box.y + box.height / 2 } });
  }
  return { found, unclear };
}
