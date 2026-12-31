const KB = 1_000;
const MB = 1_000 * KB;
/** What a page may load, in bytes: about what Lighthouse still calls good. */
export const MAX_WEIGHT = 3 * MB;
/** From where it pays to mention a file, in bytes: text that travels as it is, and what a smaller picture would save. */
export const WORTH_PACKING = 10 * KB;
export const WORTH_RESIZING = 50 * KB;
/** Screens show up to this many dots for each pixel of a page, so a sharp picture is this much larger than its place. */
const SHARP = 2;
const MAX_FILES = 5;
const MAX_LINES = 5;

const UNIT = { kb: KB, mb: MB };
/** Bytes from words such as "2MB" or "500 KB", or nothing. */
export function bytesOf(size) {
  if (Number.isInteger(size) && size >= KB) return size; // already read
  const [, count, unit] = /^(\d+(?:\.\d+)?)\s*(kb|mb)$/i.exec(size) ?? [];
  return count && Number(count) > 0 ? Math.round(Number(count) * UNIT[unit.toLowerCase()]) : undefined;
}

export const sizeOf = (bytes) => (bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : bytes < KB ? 'less than 1 KB' : `${Math.round(bytes / KB)} KB`);

/** The largest files, a line for each. */
export function heaviest(files, clean) {
  const shown = files.toSorted((a, b) => b.size - a.size).slice(0, MAX_FILES).map(({ address, size }) => `${sizeOf(size)} ${clean(address)}`);
  const rest = files.length - shown.length;
  return `${shown.join('\n')}${rest ? `\n... and ${rest} more` : ''}`;
}

/** Adds the lines that save most to `problems`, and how many more there are. */
export function sayMost(problems, found, passes, more) {
  const lines = found.toSorted((a, b) => b.spare - a.spare).map(({ line }) => line).filter((line) => !passes(line));
  problems.push(...lines.slice(0, MAX_LINES), ...(lines.length > MAX_LINES ? [`... and ${lines.length - MAX_LINES} more ${more}`] : []));
}

const isText = (type) => /^text\/|javascript|json|xml|wasm/i.test(type);

/**
 * What makes a page heavier than it has to be, a line for each. `files` are what it loaded, with their size on the way, and
 * `pictures` what it shows, with their own size and that of their place in dots.
 */
export function judgeLight({ files, pictures }, { max = MAX_WEIGHT, except = [], isLocal, clean = (text) => text }) {
  const passes = (line) => except.some((part) => line.includes(part));
  const counted = files.filter((file) => !passes(file.address));
  const total = counted.reduce((sum, { size }) => sum + size, 0);
  const bySize = counted.toSorted((a, b) => b.size - a.size);
  const problems = [];
  if (total > max) problems.push(`it loads ${sizeOf(total)}, and ${sizeOf(max)} are allowed. The largest files:\n${heaviest(counted, clean)}`);

  // Servers for development send everything as it is, and the real one does not have to.
  const unpacked = bySize.filter(({ address, type, packed, size }) => !packed && isText(type) && size >= WORTH_PACKING && !isLocal(address));
  const raw = new Map(unpacked.map(({ address, size }) => [`${clean(address)} travels without compression, ${sizeOf(size)}. Let the server send it with gzip or Brotli`, size]));
  sayMost(problems, [...raw].map(([line, spare]) => ({ line, spare })), passes, 'without compression');

  // One picture can stand in several places, and has to be large enough for the largest.
  const places = new Map();
  for (const picture of pictures) {
    const known = places.get(picture.address);
    if (!known || known.shown[0] * known.shown[1] < picture.shown[0] * picture.shown[1]) places.set(picture.address, picture);
  }
  const large = counted.flatMap(({ address, size, type }) => {
    const picture = places.get(address);
    places.delete(address);
    if (!picture || /svg/.test(type)) return []; // a drawing has no size of its own
    const needed = picture.shown.map((side) => side * Math.max(SHARP, picture.dots));
    const spare = size * (1 - (needed[0] * needed[1]) / (picture.own[0] * picture.own[1]));
    // Less than twice as wide and high is close enough: servers keep a few sizes only.
    if (spare < WORTH_RESIZING || picture.own[0] * picture.own[1] < 4 * needed[0] * needed[1]) return [];
    return [{ spare, line: `${clean(address)} is ${picture.own.join(' x ')} and shows at ${picture.shown.map(Math.round).join(' x ')}. A smaller one would save about ${sizeOf(spare)}` }];
  });
  sayMost(problems, large, passes, 'pictures that are too large');
  return { total, count: counted.length, problems };
}
