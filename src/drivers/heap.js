/** What an Android app keeps in memory, from the picture of its memory that `am dumpheap` writes, in the format "hprof". */

const STRING = 0x01;
const CLASS_NAME = 0x02;
const OBJECTS = [0x0c, 0x1c];
const OBJECT = 2;
/** How many bytes a value takes, by its type. The address of an object takes 4 on Android, whatever the processor. */
const SIZES = { 2: 4, 4: 1, 5: 2, 6: 4, 7: 8, 8: 1, 9: 2, 10: 4, 11: 8 };
/** The bytes after the tag of the entries that say what is always in use, which begin with the address of that object. */
const HOLDERS = { 0xff: 4, 0x01: 8, 0x02: 12, 0x03: 12, 0x04: 8, 0x05: 4, 0x06: 8, 0x07: 4, 0x08: 12, 0x89: 4, 0x8a: 4, 0x8b: 4, 0x8c: 4, 0x8d: 4, 0x8e: 12, 0x90: 4, 0xfe: 8 };

/** Who holds an object that is in use although no other object holds it. */
const HOLDER_NAMES = { 0x01: 'native code', 0x02: 'code that runs', 0x03: 'code that runs', 0x06: 'a thread', 0x08: 'a thread' };
/** The entries that hold nothing: what is on its way out, and the names of parts of the memory. */
const HOLDS_NOTHING = [0x8a, 0x8b, 0x8c, 0x90, 0xfe];
/** How many of the objects between the holder and what it holds are named. */
const MOST_NAMED = 6;

/** Calls `see(kind, position)` for each class, object and list in the memory. */
function walk(data, parts, see) {
  for (const [from, end] of parts) {
    let at = from;
    while (at < end) {
      const kind = data[at++];
      if (HOLDERS[kind]) {
        see(kind, at);
        at += HOLDERS[kind];
      } else if (kind === 0x21) {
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
  const held = [];
  for (let i = count(); i > 0; i--) {
    if (data[at + 4] === OBJECT) held.push([data.readUInt32BE(at), data.readUInt32BE(at + 5)]);
    at += 5 + SIZES[data[at + 4]];
  }
  const fields = [];
  for (let i = count(); i > 0; i--, at += 5) fields.push([data.readUInt32BE(at), data[at + 4]]);
  return { id: data.readUInt32BE(start), parent: data.readUInt32BE(start + 8), fields, held, end: at };
}

/**
 * What an app still uses: the screens that are closed, the views that no screen shows, the number of those that one
 * does, the pictures, and all objects by class with the bytes that they take. `holders` says for each closed screen
 * who keeps it, such as "Shop.cache > ArrayList.elementData > Cart".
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
  /** Every object by its address, with the number that it has in the lists below. */
  const numbers = new Map();
  const kinds = [];
  const places = [];
  const roots = [];
  walk(data, parts, (kind, at) => {
    const id = data.readUInt32BE(at);
    if (HOLDERS[kind]) {
      if (!HOLDS_NOTHING.includes(kind)) roots.push([id, kind]);
      return;
    }
    if (kind === 0x20) classes.set(id, { ...readClass(data, at), name: word(names.get(id)).replaceAll('/', '.') || 'a class without a name' });
    numbers.set(id, kinds.length);
    kinds.push(kind);
    places.push(at);
  });

  /** What there is to know about the objects of a class: where the values stand, and which of them hold other objects. */
  const known = new Map();
  const about = (id) => {
    if (known.has(id)) return known.get(id);
    const found = { name: classes.get(id)?.name ?? 'a class without a name', holds: [] };
    let place = 16;
    // The fields of the class itself come first, then those of the class that it is made from.
    for (let it = classes.get(id); it; it = classes.get(it.parent)) {
      for (const [name, type] of it.fields) {
        const field = `${it.name}.${word(name)}`;
        if (field === 'android.app.Activity.mDestroyed') found.destroyed = place;
        if (field === 'android.view.View.mAttachInfo') found.attached = place;
        // A weak reference holds nothing.
        if (type === OBJECT && field !== 'java.lang.ref.Reference.referent') found.holds.push([place, name]);
        place += SIZES[type];
      }
    }
    known.set(id, found);
    return found;
  };
  /** Calls `see(address, name of the field)` for all that an object holds. */
  const eachHeld = (n, see) => {
    const at = places[n];
    if (kinds[n] === 0x20) for (const [name, id] of classes.get(data.readUInt32BE(at)).held) see(id, name);
    else if (kinds[n] === 0x21) for (const [place, name] of about(data.readUInt32BE(at + 8)).holds) see(data.readUInt32BE(at + place), name);
    else if (kinds[n] === 0x22) for (let i = 0, count = data.readUInt32BE(at + 8); i < count; i++) see(data.readUInt32BE(at + 16 + i * 4));
  };

  // From what is always in use to all that it holds, the nearest first.
  const from = new Int32Array(kinds.length).fill(-1);
  const queue = [];
  const rootOf = new Map();
  const reach = (n, by) => {
    if (n === undefined || from[n] !== -1) return;
    from[n] = by;
    queue.push(n);
  };
  const ALWAYS = -2;
  for (const id of classes.keys()) reach(numbers.get(id), ALWAYS);
  for (const [id, kind] of roots) {
    const n = numbers.get(id);
    if (n !== undefined && from[n] === -1) rootOf.set(n, HOLDER_NAMES[kind] ?? 'Android');
    reach(n, ALWAYS);
  }
  for (let i = 0; i < queue.length; i++) {
    const n = queue[i];
    eachHeld(n, (id) => {
      if (id) reach(numbers.get(id), n);
    });
  }

  const nameOf = (n) => (kinds[n] === 0x20 ? classes.get(data.readUInt32BE(places[n])).name : kinds[n] === 0x21 ? about(data.readUInt32BE(places[n] + 8)).name : undefined);
  const short = (name) => name.replace(/^.*\./, '');
  const holderOf = (n) => {
    const way = [short(nameOf(n))];
    let at = n;
    for (; from[at] !== ALWAYS; at = from[at]) {
      const by = from[at];
      // A list is held by the field that is named next.
      if (!nameOf(by)) continue;
      // Found again only for the few objects that are named.
      let field;
      const id = data.readUInt32BE(places[at]);
      eachHeld(by, (held, name) => {
        if (held === id && field === undefined) field = word(name);
      });
      way.unshift(`${short(nameOf(by))}.${field}`);
    }
    if (rootOf.has(at)) way.unshift(rootOf.get(at));
    return (way.length > MOST_NAMED ? [...way.slice(0, MOST_NAMED - 3), '...', ...way.slice(-2)] : way).join(' > ');
  };

  const result = { bytes: 0, onPage: 0, offPage: 0, screens: {}, holders: {}, parts: {}, pictures: { all: 0 }, objects: {} };
  const add = (list, name) => (list[name] = (list[name] ?? 0) + 1);
  for (const n of queue) {
    const at = places[n];
    if (kinds[n] === 0x20) continue;
    if (kinds[n] !== 0x21) {
      result.bytes += 16 + data.readUInt32BE(at + 8) * (kinds[n] === 0x22 ? 4 : SIZES[data[at + 12]]);
      continue;
    }
    const { name, destroyed, attached } = about(data.readUInt32BE(at + 8));
    result.bytes += 8 + data.readUInt32BE(at + 12);
    add(result.objects, name);
    if (name === 'android.graphics.Bitmap') result.pictures.all++;
    if (destroyed && data[at + destroyed]) {
      add(result.screens, name);
      result.holders[name] ??= holderOf(n);
    }
    if (!attached) continue;
    if (data.readUInt32BE(at + attached)) result.onPage++;
    else {
      result.offPage++;
      add(result.parts, name);
    }
  }
  return result;
}
