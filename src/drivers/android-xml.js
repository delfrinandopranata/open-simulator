/** Android keeps the settings of an app as XML in a packed form. This reads it, with what `assertSecure` needs. */

/** Names of settings by the number that Android gives them, because some tools leave the words out. */
const NAMES = {
  0x01010003: 'name', 0x01010006: 'permission', 0x01010007: 'readPermission', 0x01010008: 'writePermission', 0x0101000e: 'enabled', 0x0101000f: 'debuggable',
  0x01010010: 'exported', 0x01010270: 'targetSdkVersion', 0x010104ec: 'usesCleartextTraffic', 0x01010527: 'networkSecurityConfig',
};
const WORDS = 0x0001;
const NUMBERS = 0x0180;
const START = 0x0102;
const END = 0x0103;
const TEXT = 0x0104;

function readWords(data, at) {
  const count = data.readUInt32LE(at + 8);
  const inBytes = data.readUInt32LE(at + 16) & 0x100;
  const from = at + data.readUInt32LE(at + 20);
  return Array.from({ length: count }, (_, i) => {
    let place = from + data.readUInt32LE(at + data.readUInt16LE(at + 2) + i * 4);
    if (!inBytes) {
      let length = data.readUInt16LE(place);
      place += 2;
      if (length & 0x8000) {
        length = ((length & 0x7fff) << 16) | data.readUInt16LE(place);
        place += 2;
      }
      return data.toString('utf16le', place, place + length * 2);
    }
    // First the number of letters, then that of bytes, each in one byte or two.
    place += data[place] & 0x80 ? 2 : 1;
    const long = data[place] & 0x80;
    const length = long ? ((data[place] & 0x7f) << 8) | data[place + 1] : data[place];
    place += long ? 2 : 1;
    return data.toString('utf8', place, place + length);
  });
}

/** The outermost element as `{tag, values, inside, text}`, or nothing if this is no packed XML. */
export function readAndroidXml(data) {
  if (data.length < 8 || data.readUInt32LE(0) !== 0x00080003) return undefined;
  const top = { inside: [] };
  const open = [top];
  let words = [];
  let numbers = [];
  for (let at = 8, size; at + 8 <= data.length; at += size) {
    const kind = data.readUInt16LE(at);
    size = data.readUInt32LE(at + 4);
    if (size < 8) break;
    if (kind === WORDS) words = readWords(data, at);
    else if (kind === NUMBERS) numbers = Array.from({ length: (size - 8) / 4 }, (_, i) => data.readUInt32LE(at + 8 + i * 4));
    else if (kind === START) {
      const values = {};
      const each = data.readUInt16LE(at + 26);
      for (let i = 0, place = at + 16 + data.readUInt16LE(at + 24); i < data.readUInt16LE(at + 28); i++, place += each) {
        const name = data.readUInt32LE(place + 4);
        const type = data[place + 15];
        const value = data.readUInt32LE(place + 16);
        values[NAMES[numbers[name]] ?? words[name]] = type === 0x03 ? words[value] : type === 0x12 ? value !== 0 : type === 0x10 || type === 0x11 ? value : { reference: value };
      }
      const element = { tag: words[data.readUInt32LE(at + 20)], values, inside: [], text: '' };
      open.at(-1).inside.push(element);
      open.push(element);
    } else if (kind === END) open.pop();
    else if (kind === TEXT) open.at(-1).text += words[data.readUInt32LE(at + 16)] ?? '';
  }
  return top.inside[0];
}
