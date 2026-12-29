/**
 * The notifications of iPhone apps. iOS keeps what its list shows in files, one folder for each app, in the form that
 * its own programs save objects in: a flat list, in which one object names another by its number.
 */
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { exec, sleep } from '../exec.js';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (text) => text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, number, name) => (name ? (ENTITIES[name] ?? all) : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(number))));

/** What `plutil -convert xml1` prints, as a value. */
export function parsePlist(xml) {
  const tags = xml.matchAll(/<(dict|array|plist)>|<\/(dict|array|plist)>|<(dict|array|string|data|true|false)\/>|<(key|string|integer|real|date|data)>([^<]*)<\/\4>/g);
  const read = () => {
    const { value: tag, done } = tags.next();
    if (done || tag[2]) return undefined;
    const [, open, , empty, leaf, words] = tag;
    const kind = open ?? empty;
    if (leaf) return leaf === 'integer' || leaf === 'real' ? Number(words) : unescape(words);
    if (kind === 'plist') return read();
    if (empty) return { dict: {}, array: [], true: true, false: false }[kind] ?? '';
    if (kind === 'array') {
      const list = [];
      for (let item = read(); item !== undefined; item = read()) list.push(item);
      return list;
    }
    const dict = {};
    for (let key = read(); key !== undefined; key = read()) dict[key] = read();
    return dict;
  };
  return read();
}

/** The object that an archive holds, with the parts that it names by their numbers in their places. */
export function unarchive({ $objects: objects = [], $top: top = {} } = {}) {
  const resolve = (value) => {
    if (Array.isArray(value)) return value.map(resolve);
    if (typeof value !== 'object') return value === '$null' ? undefined : value;
    if (typeof value.CF$UID === 'number') return resolve(objects[value.CF$UID] ?? '$null');
    const { 'NS.keys': keys, 'NS.objects': items, $class: _, ...others } = value;
    if (keys) return Object.fromEntries(keys.map((key, i) => [resolve(key), resolve(items[i])]));
    return items ? items.map(resolve) : Object.fromEntries(Object.entries(others).map(([key, part]) => [key, resolve(part)]));
  };
  return resolve(top.root ?? '$null');
}

/** What the list of the iPhone holds of an app, the newest first, from its file. */
export function readDelivered(xml) {
  const time = (note) => note.AppNotificationCreationDate?.['NS.time'] ?? 0;
  return (unarchive(parsePlist(xml)) ?? [])
    .sort((a, b) => time(b) - time(a))
    .map((note) => ({ title: note.AppNotificationTitle ?? '', text: note.AppNotificationMessage ?? '', more: note.AppNotificationSubtitle ?? '' }));
}

/** The notifications of an app, from the folder in which the simulator keeps its data. */
export async function notificationsOf(data, app) {
  const folder = join(data, 'Library', 'UserNotifications');
  const read = async (...path) => (await exec('plutil', ['-convert', 'xml1', '-o', '-', join(folder, ...path)])).stdout;
  const exists = (...path) => access(join(folder, ...path)).then(() => true, () => false);
  // Neither file is there before the first notification.
  if (!(await exists('Library.plist'))) return [];
  const own = unarchive(parsePlist(await read('Library.plist')))?.[app];
  return own && (await exists(own, 'DeliveredNotifications.plist')) ? readDelivered(await read(own, 'DeliveredNotifications.plist')) : [];
}

/** How far apart the points are that are asked for a notification, which is at least 60 points high. */
const STEP = 24;
/** A new notification shows at the top of the screen for about 6 seconds. */
const BANNER_TIME = 15_000;
const BANNER_AT = 98;
const PULLS = 3;
/** How often the open list is searched, because it comes in slowly on a busy Mac. */
const LOOKS = 4;

const inOneLine = (text) => text.replace(/\s+/g, ' ').trim();

/** Whether what iOS says about a point is this notification. It reads "DEMO, now, Water the plants, Garden, Ann: the big one". */
export function isNote(label, { title, text }) {
  const said = inOneLine(label ?? '');
  const words = [title, text.slice(0, 40)].map(inOneLine).filter(Boolean);
  return words.length > 0 && words.every((part) => said.includes(part));
}

/**
 * Pull down the list and open a notification, as a person would. A tap there only shows the word "Open", and a swipe
 * to the right opens it. A new one at the top of the screen is left alone until it goes: a tap that comes too late
 * would land in the app. `phone` has the size of the screen, `at`, which says what is at a point, and `swipe`.
 */
export async function openNote(phone, note, { signal } = {}) {
  const { width, height } = await phone.size();
  const middle = Math.round(width / 2);
  const holds = async (y) => isNote((await phone.at({ x: middle, y }))?.AXLabel, note);
  for (const until = Date.now() + BANNER_TIME; (await holds(BANNER_AT)) && Date.now() < until; ) await sleep(300, signal);
  const find = async () => {
    for (let y = height - 54; y > height * 0.15; y -= STEP) if (await holds(y)) return y;
  };
  for (let pull = 0; pull < PULLS; pull++) {
    await phone.swipe({ x: middle, y: 2 }, { x: middle, y: Math.round(height * 0.75) }, 0.3);
    for (let look = 0; look < LOOKS; look++) {
      await sleep(1000, signal);
      const y = await find();
      if (y === undefined) continue;
      await phone.swipe({ x: Math.round(width * 0.15), y }, { x: Math.round(width * 0.95), y }, 0.5);
      for (const until = Date.now() + phone.patience; Date.now() < until; await sleep(300, signal)) if (!(await holds(y))) return;
    }
  }
  await phone.close();
  throw new Error('the app shows this notification, but it could not be opened from the list that opens from the top of the screen');
}
