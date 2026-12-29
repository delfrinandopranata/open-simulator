/** What an Android app keeps in memory, from the picture of its memory that `am dumpheap` writes, in the format "hprof". */

const STRING = 0x01;
const CLASS_NAME = 0x02;
const OBJECTS = [0x0c, 0x1c];
/** How many bytes a value takes, by its type. An address, type 2, takes 4 on Android, whatever the processor. */
const SIZES = { 2: 4, 4: 1, 5: 2, 6: 4, 7: 8, 8: 1, 9: 2, 10: 4, 11: 8 };
/** The bytes after the tag of the entries that only say who holds an object. */
const HOLDERS = { 0xff: 4, 0x01: 8, 0x02: 12, 0x03: 12, 0x04: 8, 0x05: 4, 0x06: 8, 0x07: 4, 0x08: 12, 0x89: 4, 0x8a: 4, 0x8b: 4, 0x8c: 4, 0x8d: 4, 0x8e: 12, 0x90: 4, 0xfe: 8 };

/** Calls `see(kind, position)` for each class, object and list in the memory. */
function walk(data, parts, see) {
  for (const [from, end] of parts) {
    let at = from;
    while (at < end) {
      const kind = data[at++];
      if (HOLDERS[kind]) at += HOLDERS[kind];
      else if (kind === 0x21) {
        see(kind, at);
        at += 16 + data.readUInt32BE(at + 12);
      } else if (kind === 0x22) {
        see(kind, at);
        at += 16 + data.readUInt32BE(at + 8) * 4;
      } else if (kind === 0x23) {
        see(kind, at);
        at += 13 + data.readUInt32BE(at + 8) * SIZES[data[at + 12]];
      } else if (kind === 0xc3) at += 13;
      else if (kind === 0x20) {
        see(kind, at);
        at = readClass(data, at).end;
      } else throw new Error(`Android wrote its memory in a way that is not known here (0x${kind?.toString(16)})`);
    }
  }
}

function readClass(data, start) {
  let at = start + 36;
  const count = () => data.readUInt16BE((at += 2) - 2);
  for (let i = count(); i > 0; i--) at += 3 + SIZES[data[at + 2]];
  for (let i = count(); i > 0; i--) at += 5 + SIZES[data[at + 4]];
  const fields = [];
  for (let i = count(); i > 0; i--, at += 5) fields.push([data.readUInt32BE(at), data[at + 4]]);
  return { id: data.readUInt32BE(start), parent: data.readUInt32BE(start + 8), fields, end: at };
}

/**
 * What is in the memory: the screens that are closed, the views that no screen shows, the number of those that one
 * does, the pictures, and all objects by class with the bytes that they take.
 */
export function readHeap(data) {
  const head = data.indexOf(0) + 1;
  if (!data.subarray(0, head).toString().startsWith('JAVA PROFILE') || data.readUInt32BE(head) !== 4) throw new Error('Android gave no picture of the memory of this app');
  const strings = new Map();
  const names = new Map();
  const parts = [];
  for (let at = head + 12; at + 9 <= data.length; ) {
    const tag = data[at];
    const from = at + 9;
    const end = from + data.readUInt32BE(at + 5);
    if (end > data.length) throw new Error('the picture of the memory of this app is not complete');
    if (tag === STRING) strings.set(data.readUInt32BE(from), [from + 4, end]);
    else if (tag === CLASS_NAME) names.set(data.readUInt32BE(from + 4), data.readUInt32BE(from + 12));
    else if (OBJECTS.includes(tag)) parts.push([from, end]);
    at = end;
  }
  const word = (id) => (strings.has(id) ? data.toString('utf8', ...strings.get(id)) : '');
  const classes = new Map();
  walk(data, parts, (kind, at) => {
    if (kind !== 0x20) return;
    const { id, parent, fields } = readClass(data, at);
    classes.set(id, { parent, fields, name: word(names.get(id)).replaceAll('/', '.') });
  });
  /** Where in an object of this class, or one made from it, the value of a field stands. The fields of the class itself come first. */
  const placeOf = (id, owner, field) => {
    let place = 0;
    for (let it = classes.get(id); it; it = classes.get(it.parent)) {
      for (const [name, type] of it.fields) {
        if (it.name === owner && word(name) === field) return place;
        place += SIZES[type];
      }
    }
    return undefined;
  };
  const known = new Map();
  const about = (id) => {
    if (!known.has(id)) {
      known.set(id, {
        name: classes.get(id)?.name || 'a class without a name',
        destroyed: placeOf(id, 'android.app.Activity', 'mDestroyed'),
        attached: placeOf(id, 'android.view.View', 'mAttachInfo'),
      });
    }
    return known.get(id);
  };
  const result = { bytes: 0, onPage: 0, offPage: 0, screens: {}, parts: {}, pictures: { all: 0 }, objects: {} };
  const add = (list, name) => (list[name] = (list[name] ?? 0) + 1);
  walk(data, parts, (kind, at) => {
    if (kind === 0x20) return;
    if (kind !== 0x21) {
      result.bytes += 16 + data.readUInt32BE(at + 8) * (kind === 0x22 ? 4 : SIZES[data[at + 12]]);
      return;
    }
    const { name, destroyed, attached } = about(data.readUInt32BE(at + 8));
    result.bytes += 8 + data.readUInt32BE(at + 12);
    add(result.objects, name);
    if (name === 'android.graphics.Bitmap') result.pictures.all++;
    if (destroyed !== undefined && data[at + 16 + destroyed]) add(result.screens, name);
    if (attached === undefined) return;
    if (data.readUInt32BE(at + 16 + attached)) result.onPage++;
    else {
      result.offPage++;
      add(result.parts, name);
    }
  });
  return result;
}
