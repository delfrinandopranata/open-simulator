import { createHash } from 'node:crypto';
import { open, readdir, readFile, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { heaviest, sizeOf, sayMost, WORTH_PACKING, WORTH_RESIZING } from './light.js';
import { pictureKind } from './preview.js';
import { filesInZip } from './zip.js';

const PICTURE = /\.(png|jpe?g|webp|gif)$/i;
const MOST = 300 * 1024 * 1024;
/** How much of a picture is read. The size of nearly every JPEG stands in it, also behind the notes of a camera. */
const START = 256 * 1024;

/** The width and height of a picture, or nothing. */
export function dotsOf(data) {
  // Xcode puts a part of its own at the start of a PNG, which moves the size.
  const isXcodes = data.length > 40 && data.toString('latin1', 1, 4) === 'PNG' && data.toString('latin1', 12, 16) === 'CgBI';
  const { width, height } = (isXcodes ? { width: data.readUInt32BE(32), height: data.readUInt32BE(36) } : pictureKind(data)) ?? {};
  return width && height ? [width, height] : undefined;
}
/** A picture that is broken or cut has no size, which is no reason to stop. */
const dotsIfRead = (read) => {
  try {
    return dotsOf(read());
  } catch {
    return undefined;
  }
};

/** Lists of what belongs together, by what `keyOf` gives. */
function grouped(list, keyOf) {
  const groups = new Map();
  for (const one of list) groups.set(keyOf(one), [...(groups.get(keyOf(one)) ?? []), one]);
  return groups;
}

/** What is in the archives of an Android app, with the size that people load. */
export async function weighApk(paths) {
  const files = [];
  for (const path of paths) {
    for (const { name, size, sum, read } of filesInZip(await readFile(path), MOST)) {
      files.push({ address: name, size, content: sum, own: PICTURE.test(name) ? dotsIfRead(read) : undefined });
    }
  }
  return files;
}

/** What is in the folder of an iPhone app, with its size on the phone. */
export async function weighBundle(folder) {
  const files = [];
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath ?? entry.path, entry.name);
    files.push({ address: relative(folder, path), path, size: (await stat(path)).size });
  }
  const bySize = grouped(files, ({ size }) => size);
  for (const file of files) {
    // Only files of one size can be the same, so that most need not be read.
    if (file.size >= WORTH_PACKING && file.size <= MOST && bySize.get(file.size).length > 1) file.content = createHash('sha256').update(await readFile(file.path)).digest('hex');
    if (PICTURE.test(file.address)) {
      const handle = await open(file.path);
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(Math.min(file.size, START)), 0).finally(() => handle.close());
      file.own = dotsIfRead(() => buffer.subarray(0, bytesRead));
    }
    delete file.path;
  }
  return files;
}

/** What makes an app heavier than it has to be, a line for each. `screen` is the width and height in dots. */
export function judgeAppLight({ files, screen }, { max, except = [], clean = (text) => text }) {
  const passes = (line) => except.some((part) => line.includes(part));
  const counted = files.filter((file) => !passes(file.address));
  const total = counted.reduce((sum, { size }) => sum + size, 0);
  const problems = [];
  if (total > max) problems.push(`it has ${sizeOf(total)}, and ${sizeOf(max)} are allowed. The largest files:\n${heaviest(counted, clean)}`);

  // Each language has its own folder, also where nothing differs.
  const same = [...grouped(counted.filter(({ content, size, address }) => content && size >= WORTH_PACKING && !/\.lproj\//.test(address)), ({ content }) => content).values()].filter((group) => group.length > 1);
  const twice = same.map(([first, ...others]) => {
    const spare = others.reduce((sum, { size }) => sum + size, 0);
    const more = others.length > 1 ? ` and in ${others.length - 1} more places` : '';
    return { spare, line: `${clean(first.address)} is also there as ${clean(others[0].address)}${more}. Keeping one of them would save ${sizeOf(spare)}` };
  });
  sayMost(problems, twice, passes, 'that are there more than once');

  const room = screen[0] * screen[1];
  const large = counted.flatMap(({ address, size, own }) => {
    if (!own) return [];
    const dots = own[0] * own[1];
    const spare = size * (1 - room / dots);
    // As for pages, less than twice as wide and high is close enough.
    if (dots < 4 * room || spare < WORTH_RESIZING) return [];
    return [{ spare, line: `${clean(address)} is ${own.join(' x ')}, and the whole screen has ${screen.join(' x ')}. A smaller one would save about ${sizeOf(spare)}, and up to ${sizeOf(4 * (dots - room))} of memory while it shows` }];
  });
  sayMost(problems, large, passes, 'pictures that are too large');
  return { total, count: counted.length, problems };
}
