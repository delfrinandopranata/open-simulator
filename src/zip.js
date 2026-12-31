import { inflateRawSync } from 'node:zlib';

const END = 0x06054b50;
const ENTRY = 0x02014b50;
/** What stands behind the end mark at most: the rest of the record, and a comment. */
const END_SIZE = 22 + 0xffff;

/**
 * The files in a zip archive, such as an Android app, as `{name, size, sum, read}`: `size` is how much it takes in the archive, and `sum` the same for the same content.
 * The size that an archive names can be wrong on purpose, so `most` bytes is all that `read` unpacks.
 */
export function filesInZip(data, most) {
  let end = data.length - 22;
  while (end >= 0 && data.readUInt32LE(end) !== END) end = end > data.length - END_SIZE ? end - 1 : -1;
  if (end < 0) throw new Error('this is no zip archive');
  const files = [];
  let at = data.readUInt32LE(end + 16);
  for (let left = data.readUInt16LE(end + 10); left > 0 && at + 46 <= data.length && data.readUInt32LE(at) === ENTRY; left--) {
    const [method, packed] = [data.readUInt16LE(at + 10), data.readUInt32LE(at + 20)];
    const [nameLength, extra, comment] = [28, 30, 32].map((i) => data.readUInt16LE(at + i));
    const name = data.toString('utf8', at + 46, at + 46 + nameLength);
    const header = data.readUInt32LE(at + 42);
    const read = () => {
      const from = header + 30 + data.readUInt16LE(header + 26) + data.readUInt16LE(header + 28);
      const content = data.subarray(from, from + packed);
      if (method === 0) return content;
      if (method !== 8) throw new Error(`${name} is packed in an unknown way`);
      return inflateRawSync(content, { maxOutputLength: most });
    };
    const sum = `${data.readUInt32LE(at + 16)}-${data.readUInt32LE(at + 24)}`;
    if (!name.endsWith('/')) files.push({ name, size: packed, sum, read });
    at += 46 + nameLength + extra + comment;
  }
  return files;
}
