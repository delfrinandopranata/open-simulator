/** How a page looks when its server sends other data than today: empty lists, long names, values that are missing. For the step `assertCopes`. */
import { untilGone } from './drivers/gone.js';
import { isData, nameOf } from './failures.js';
import { slipsIn } from './slips.js';

/** What the data can be. The last two are not usual: many servers promise that a value is always there, or that a list stays short. */
export const DATA_KINDS = ['empty', 'long', 'one', 'missing', 'many'];
export const USUAL_KINDS = ['empty', 'long', 'one'];
/** How many changed answers are tried at most, each with a page of its own. */
export const MOST_CHANGED = 12;

/** To how many entries `many` lets a list grow, and how long the page may stand still longer than usual for them, in milliseconds. */
export const MANY = 2_000;
const STILL_TIME = 2_000;

/** A real family name of 35 letters, which has no place to break a line. */
export const LONG_NAME = 'Wolfeschlegelsteinhausenbergerdorff';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
/** A name in a path. What stands in place of a name can be an id, such as in { "teas": { "17": {} } }. */
const step = (name) => (/^\d+$|^[0-9a-f-]{16,}$/i.test(name) ? '*' : name);
const join = (path, name) => (path ? `${path}.${name}` : name);

/** Every value of an answer with its path, such as "teas[].name", each entry of a list under the same one. */
function* valuesOf(data, path = '') {
  yield { path, value: data };
  if (Array.isArray(data)) for (const one of data) yield* valuesOf(one, `${path}[]`);
  else if (isObject(data)) for (const [name, one] of Object.entries(data)) yield* valuesOf(one, join(path, step(name)));
}

/** A copy of an answer in which `change` gives a new value for each at this path. */
export function changed(data, path, change, at = '') {
  if (at === path) return change(data);
  if (Array.isArray(data)) return data.map((one) => changed(one, path, change, `${at}[]`));
  if (isObject(data)) return Object.fromEntries(Object.entries(data).map(([name, one]) => [name, changed(one, path, change, join(at, step(name)))]));
  return data;
}

/** What people write, and no address, code or time that a program reads. */
const isWritten = (text) => typeof text === 'string' && /\p{L}{2}/u.test(text) && text.length <= 200 && !/^(https?:|\/|data:|#)|^\S+@\S+$|^\d{4}-\d\d-\d\d|<\w/.test(text);
const plain = (text) => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** Names by which a server sends a list in parts, which then never gets long. */
const PARTS = /^(page|pages|page_?(size|count|number|info|token)|per_?page|limit|offset|skip|take|first|cursor|size|next|next_?(page|cursor|token|url|link)|has_?(more|next|next_?page)|continuation_?token)$/i;

/** Whether the server sends this in parts, by what was asked for and what came. */
export function isInParts({ url, body }, data) {
  let asked = [...new URL(url).searchParams.keys()];
  try {
    const sent = JSON.parse(body);
    asked = [...asked, ...Object.keys(sent), ...Object.keys(sent.variables ?? {})];
  } catch {
    // no JSON was sent
  }
  const counts = [...valuesOf(data)].filter(({ path, value }) => !path.includes('[]') && /count|total/i.test(path) && typeof value === 'number').map(({ value }) => value);
  const longest = Math.max(0, ...[...valuesOf(data)].filter(({ path, value }) => !path.includes('[]') && Array.isArray(value)).map(({ value }) => value.length));
  return asked.some((name) => PARTS.test(name)) || [...valuesOf(data)].some(({ path }) => !path.includes('[]') && PARTS.test(path.split('.').at(-1))) || counts.some((count) => count > longest);
}

/** The list with so many entries, each with an id of its own. */
function grown(list, size) {
  const renew = (one, round) => (isObject(one) ? Object.fromEntries(Object.entries(one).map(([name, value]) => [name, /^(_?id|uuid|guid|key|slug)$/i.test(name) && /^(number|string)$/.test(typeof value) ? (typeof value === 'number' ? value + round * 1_000_003 : `${value}-${round}`) : value])) : one);
  return Array.from({ length: size }, (_, i) => (i < list.length ? list[i] : renew(list[i % list.length], Math.floor(i / list.length))));
}

/** Which paths of an answer to change, and into what. `lines` are what the page shows, since nobody sees the rest. */
export function changesFor(data, kinds, lines) {
  const page = plain(lines.join('\n'));
  const isShown = (value) => (typeof value === 'number' ? page.includes(String(value)) : typeof value === 'string' && plain(value).length > 1 && page.includes(plain(value)));
  const found = new Map();
  for (const { path, value } of valuesOf(data)) {
    const known = found.get(path) ?? { count: 0, isList: false, isText: false, isValue: false, texts: new Set() };
    if (Array.isArray(value)) {
      known.isList ||= value.length > 0;
      known.count = Math.max(known.count, value.length);
    } else if (isShown(value)) {
      known.isValue = true;
      known.isText ||= isWritten(value);
      if (isWritten(value)) known.texts.add(value);
    }
    found.set(path, known);
  }
  const all = [...found];
  /** How much of what the page shows comes from here. */
  const weight = (path) => new Set(all.filter(([other]) => other === path || other.startsWith(`${path}[]`)).flatMap(([, { texts }]) => [...texts])).size;
  return [
    ...(kinds.includes('empty') ? all.filter(([, one]) => one.isList).map(([path, { count }]) => ({ kind: 'empty', path, count, weight: weight(path) })) : []),
    // All texts at once, as each of them can be long.
    ...(kinds.includes('long') && all.some(([, one]) => one.isText) ? [{ kind: 'long', paths: all.filter(([, one]) => one.isText).map(([path]) => path) }] : []),
    ...(kinds.includes('one') ? all.filter(([, one]) => one.isList && one.count > 1).map(([path, { count }]) => ({ kind: 'one', path, count, weight: weight(path) })).filter(({ weight }) => weight) : []),
    ...(kinds.includes('many') ? all.filter(([path, one]) => one.isList && one.count < MANY && !path.includes('[]')).map(([path, { count }]) => ({ kind: 'many', path, count, weight: weight(path) })).filter(({ weight, count }) => weight && weight >= count / 2) : []),
    ...(kinds.includes('missing') ? all.filter(([path, one]) => path && one.isValue).map(([path]) => ({ kind: 'missing', path, weight: weight(path) })) : []),
  ];
}

/** The answer with this number for how many entries there are in all, if that is no less than `least`, since a list that is empty comes with such a number. */
export function withTotal(data, least, total, isCount = false) {
  if (Array.isArray(data)) return data.length === 1 ? [withTotal(data[0], least, total, isCount)] : data;
  if (isObject(data)) return Object.fromEntries(Object.entries(data).map(([name, one]) => [name, withTotal(one, least, total, isCount || /count|total/i.test(name))]));
  return isCount && /^(number|string)$/.test(typeof data) && data !== '' && Number(data) >= least ? (typeof data === 'number' ? total : String(total)) : data;
}

/** How many entries a list has with these. */
const LEFT = new Map([['empty', 0], ['one', 1], ['many', MANY]]);

/** The answer with this change. */
export function changeData(data, { kind, path, paths, count }) {
  if (LEFT.has(kind)) {
    const less = changed(data, path, (value) => (!Array.isArray(value) ? value : kind === 'many' ? grown(value, MANY) : value.slice(0, LEFT.get(kind))));
    return path.includes('[]') ? less : withTotal(less, count, LEFT.get(kind));
  }
  if (kind === 'missing') return changed(data, path, () => null);
  return paths.reduce((all, one) => changed(all, one, (value) => (isWritten(value) ? `${value} ${LONG_NAME}` : value)), data);
}

/** What was changed, in words. */
export const sayChange = ({ kind, path }) => (kind === 'long' ? 'with long texts' : `${{ empty: 'with an empty list', one: 'with one entry', many: `with ${MANY} entries` }[kind] ?? 'without a value'}${path ? ` in ${path}` : ''}`);

const sameLine = (line) => line.replace(/\d+/g, '0');
const NOTHING = /\b(null|undefined|NaN|Invalid Date)\b/;
const isZero = (line) => /(^|\D)0(\D|$)/.test(line);
/** From how much of a page on a list is what the page is about, so that somebody has to learn that it is empty. */
const MAIN_PART = 1 / 3;

/** English words for several, right behind a 1 that stood for another number before, as in "1 items". */
const SEVERAL = /(?<![\d.,:/#-])\b1 (are|were|have|people|children|(?!(?:is|has|was|does|series|species|news)\b)\p{L}+(?<![siu])s)\b/iu;
/** The first line that counts one as if it were several, for a line that was there with another number. */
function countsWrongly(usual, now) {
  const before = new Set(usual);
  const known = new Set(usual.map(sameLine));
  return now.find((line) => !before.has(line) && SEVERAL.test(line) && known.has(sameLine(line)));
}

/** What is wrong with a page that got other data, compared with the page as it usually is. */
export function judgeChange(usual, now, { kind, path, count, weight }) {
  const error = now.errors.find((one) => !usual.errors.includes(one));
  if (kind === 'long') {
    // A program can go by a text, such as the name of a state, so an error is no proof here.
    const keyOf = ({ kind: what, name, side }) => [what, name, side].join('|');
    const known = new Set(usual.misfits.map(keyOf));
    return now.isEmpty || now.loads ? [] : now.misfits.filter((one) => !known.has(keyOf(one))).map((misfit) => ({ misfit }));
  }
  if (now.isEmpty && !usual.isEmpty) return [{ why: 'the page stays empty', error }];
  if (now.loads && !usual.loads) return [{ why: 'the page goes on loading', error }];
  if (error) return [{ why: 'a script of the page breaks', error }];
  const before = new Set(usual.lines);
  const fresh = now.lines.filter((line) => !before.has(line));
  // Here nobody wrote these words in a sentence.
  const text = fresh.find((line) => NOTHING.test(line));
  const [slip] = text ? [{ text, part: NOTHING.exec(text)[0] }] : slipsIn(fresh.map((line) => ({ text: line })));
  if (slip) return [{ why: `the page shows "${slip.part}"`, text: slip.text }];
  if (kind === 'many') return now.still - usual.still > STILL_TIME ? [{ why: `the page stands still for ${(now.still / 1000).toFixed(1)} seconds${now.size > usual.size * 2 ? ` and makes ${now.size} elements` : ''}. Show some at a time, or draw only those on the screen` }] : [];
  if (kind === 'one') {
    const wrong = countsWrongly(usual.lines, now.lines);
    return wrong ? [{ why: `the page counts "${SEVERAL.exec(wrong)[0]}"`, text: wrong }] : [];
  }
  // Settings and names of fields come as lists too, and of those the page does not show each entry.
  if (kind !== 'empty' || path.includes('[]') || count < 2 || weight < count / 2) return [];
  const left = new Set(now.lines.map(sameLine));
  const lost = usual.lines.filter((line) => !left.has(sameLine(line)));
  const says = [...now.seen].some((line) => !usual.seen.has(line)) || now.lines.some((line) => isZero(line) && !before.has(line));
  return lost.length >= usual.lines.length * MAIN_PART && !says && !now.spoke ? [{ why: 'nothing says that there is nothing' }] : [];
}

/** The answers with data that a page got, to give them again with a change. */
export class Answers {
  #waiting = [];
  #all = [];
  /** Whether a list that could grow comes in parts. */
  hasParts = false;

  /** Remember what comes in this tab. */
  listen(tab) {
    tab.on('response', (response) => {
      const request = response.request();
      if (!isData(request) || !response.ok()) return;
      const known = { name: nameOf(request), key: this.#keyOf(request), asked: { url: request.url(), body: request.postData() } };
      this.#waiting.push(response.json().then((data) => this.#all.push({ ...known, data }), () => {})); // another kind of answer
    });
  }

  async read() {
    await Promise.all(this.#waiting);
  }

  /** The same question can be asked with another time in its address. */
  #keyOf(request) {
    const { searchParams } = new URL(request.url());
    return JSON.stringify([nameOf(request), [...searchParams].filter(([, value]) => !/^\d{10,}$/.test(value)), request.postData()]);
  }

  /** All changes to try: first those that every server sends one day, and of these first what the page shows most of. */
  changes(kinds, lines) {
    const each = new Map(this.#all.map((one) => [one.key, one]));
    const all = [...each.values()].flatMap(({ key, name, data, asked }) => {
      const found = changesFor(data, kinds, lines);
      const isParted = found.some(({ kind }) => kind === 'many') && isInParts(asked, data);
      this.hasParts ||= isParted;
      return found.filter(({ kind }) => kind !== 'many' || !isParted).map((change) => ({ ...change, key, name }));
    });
    return DATA_KINDS.flatMap((kind) => all.filter((one) => one.kind === kind).sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0)));
  }

  /** The answers that bring most of the texts which the page shows. What an app asks for at its start, such as its settings, brings few. */
  shown(lines) {
    const page = plain(lines.join('\n'));
    const all = this.#all.map((one) => ({ ...one, count: new Set([...valuesOf(one.data)].map(({ value }) => value).filter((value) => isWritten(value) && page.includes(plain(value)))).size }));
    const most = Math.max(...all.map(({ count }) => count));
    return all.filter(({ count }) => count && count > most / 2);
  }

  /** Hold these answers back in this tab until `release` is called. `heldAt` says since when one waits. */
  async hold(tab, held) {
    const keys = new Set(held.map(({ key }) => key));
    const gate = {};
    const opened = new Promise((resolve) => (gate.release = resolve));
    await tab.route('**/*', untilGone(async (route) => {
      const request = route.request();
      if (isData(request) && keys.has(this.#keyOf(request))) {
        gate.heldAt ??= Date.now();
        await opened;
      }
      return route.fallback();
    }));
    return gate;
  }

  /** Give this tab the changed answer. */
  async replace(tab, change) {
    const bodies = new Map([[change.key, JSON.stringify(changeData(this.#all.findLast(({ key }) => key === change.key).data, change))]]);
    // Some servers tell in another answer how many there are.
    if (LEFT.has(change.kind) && !change.path.includes('[]')) {
      for (const { key, data } of this.#all) {
        const less = JSON.stringify(withTotal(data, change.count, LEFT.get(change.kind)));
        if (key !== change.key && less !== JSON.stringify(data)) bodies.set(key, less);
      }
    }
    await tab.route('**/*', untilGone(async (route) => {
      const request = route.request();
      const body = isData(request) && bodies.get(this.#keyOf(request));
      if (!body) return route.fallback();
      const origin = (await request.headerValue('origin')) ?? '*';
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': origin, ...(origin !== '*' && { 'access-control-allow-credentials': 'true' }) }, body });
    }));
  }
}

/** Runs in the page before its scripts: notes the longest time in which it could do nothing else, for `stoodStill`. */
export function watchPauses() {
  let last = performance.now();
  let longest = 0;
  const look = () => {
    longest = Math.max(longest, performance.now() - last);
    last = performance.now();
  };
  setInterval(look, 50);
  Object.defineProperty(globalThis, '__stoodStill', { value: () => { look(); return { still: Math.round(longest), size: document.querySelectorAll('*').length }; } });
}
