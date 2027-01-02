/** What a phone writes into a photo, and what is left of it after an upload, for the steps `assertHidesPlace` and `assertUpright`. */

/** The observatory in Greenwich, which is nobody's home. The seconds differ from photo to photo, so that it is not taken for an older one. */
const [LATITUDE, LONGITUDE] = [[51, 28], [0, 0]];

/** Thousandths of a second that cannot be made a smaller fraction, since a program that writes the place again could do that. */
function thousandths(random) {
  let value = 20_001 + Math.floor(random() * 29_000);
  while (value % 2 === 0 || value % 5 === 0) value += 1;
  return value;
}

const isJpeg = (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8;

/** The Exif part of a JPEG, as the camera of a phone writes it, with this place in it. `up` says how to turn the picture: 1 is as it is, 6 a quarter to the right. */
function exifOf(seconds, up) {
  const PLACE_AT = 38;
  const VALUES_AT = PLACE_AT + 2 + 5 * 12 + 4;
  const tiff = Buffer.alloc(VALUES_AT + 48);
  let at = 0;
  const two = (value) => { at = tiff.writeUInt16BE(value, at); };
  const four = (value) => { at = tiff.writeUInt32BE(value, at); };
  const entry = (tag, type, count, write) => {
    two(tag);
    two(type);
    four(count);
    const end = at + 4;
    write();
    at = end;
  };
  tiff.write('MM', 0, 'latin1');
  at = 2;
  two(42);
  four(8);
  two(2);
  entry(0x0112, 3, 1, () => two(up));
  entry(0x8825, 4, 1, () => four(PLACE_AT));
  four(0);
  two(5);
  entry(0, 1, 4, () => tiff.set([2, 3, 0, 0], at));
  entry(1, 2, 2, () => tiff.write('N', at, 'latin1'));
  entry(2, 5, 3, () => four(VALUES_AT));
  entry(3, 2, 2, () => tiff.write('E', at, 'latin1'));
  entry(4, 5, 3, () => four(VALUES_AT + 24));
  four(0);
  for (const [i, [degrees, minutes]] of [LATITUDE, LONGITUDE].entries()) for (const value of [degrees, 1, minutes, 1, seconds[i], 1000]) four(value);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(tiff.length + 8, 2);
  return Buffer.concat([head, Buffer.from('Exif\0\0', 'latin1'), tiff]);
}

/** A JPEG without the Exif parts that it has. */
function withoutExif(bytes) {
  const kept = [bytes.subarray(0, 2)];
  let at = 2;
  while (at + 4 < bytes.length && bytes[at] === 0xff && bytes[at + 1] >= 0xe0 && bytes[at + 1] <= 0xef) {
    const end = at + 2 + bytes.readUInt16BE(at + 2);
    if (bytes[at + 1] !== 0xe1) kept.push(bytes.subarray(at, end));
    at = end;
  }
  return Buffer.concat([...kept, bytes.subarray(at)]);
}

/** The photo with a place in it, and that place. Nothing if it is no JPEG. */
export function withPlace(photo, { up = 1, random = Math.random } = {}) {
  if (!isJpeg(photo)) return undefined;
  const seconds = [thousandths(random), thousandths(random)];
  const plain = withoutExif(photo);
  return { photo: Buffer.concat([plain.subarray(0, 2), exifOf(seconds, up), plain.subarray(2)]), seconds };
}

/** Whether these bytes hold the place, in either order of bytes, as JPEG, WebP, AVIF and PNG keep it. */
export function holdsPlace(bytes, seconds) {
  const fraction = (value, write) => {
    const part = Buffer.alloc(8);
    part[write](value, 0);
    part[write](1000, 4);
    return part;
  };
  return ['writeUInt32BE', 'writeUInt32LE'].some((write) => seconds.every((value) => bytes.includes(fraction(value, write))));
}

export const photoPlace = (seconds) => [LATITUDE, LONGITUDE].map(([degrees, minutes], i) => (degrees + minutes / 60 + seconds[i] / 3_600_000).toFixed(5)).join(', ');

const IS_PICTURE = /\.(jpe?g|png|webp|avif|heic|gif)$/i;
const MAY_HOLD_ONE = /(upload|file|image|photo|picture|media|avatar|attachment|asset|blob)/i;
/** Asking for such an address could change something. */
const CHANGES = /(delete|remove|logout|signout|sign-out|log-out|revoke)/i;

/** `URL.parse` of newer versions of Node. */
const addressOf = (text, base) => (URL.canParse(text, base) ? new URL(text, base) : undefined);

/** The addresses in a text of JSON that could lead to a picture. */
export function placesIn(json, base) {
  const found = [];
  const walk = (value) => {
    if (typeof value === 'string') {
      if (value.length > 2000 || !/^(https?:\/\/|\/)\S+$/.test(value)) return;
      const url = addressOf(value, base);
      if (url && !CHANGES.test(url.pathname) && (IS_PICTURE.test(url.pathname) || MAY_HOLD_ONE.test(url.pathname))) found.push(url.href);
    } else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  try {
    walk(JSON.parse(json));
  } catch {
    return []; // no JSON
  }
  return [...new Set(found)];
}

/** An address, and the one of the original where a server makes smaller pictures of it, such as `/_next/image?url=/uploads/1.jpg&w=640`. */
export function withOriginal(address) {
  const url = addressOf(address);
  if (!url || !/^https?:$/.test(url.protocol)) return [];
  const inner = [...url.searchParams.values()].filter((value) => /^(https?:\/\/|\/)\S+$/.test(value)).map((value) => addressOf(value, url.href)?.href).filter(Boolean);
  return [url.href, ...inner.filter((one) => !CHANGES.test(one))];
}
