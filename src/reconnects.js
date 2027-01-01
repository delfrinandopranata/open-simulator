/** What a page says over a live connection, for the step `assertReconnects`. */

/** The fields by which messages name what they are. */
const NAMES = ['type', 'event', 'action', 'op', 'method', 'command', 'cmd', 'kind'];
/** These keep a connection awake, and belong to no start. */
const AWAKE = /^(ping|pong|heartbeat|keep-?alive|ack|\d*)$/i;

/** What a message is, such as "subscribe" for `{"type": "subscribe", "room": 7}`. Empty if it only keeps the connection awake. */
export function kindOf(data) {
  if (typeof data !== 'string') return '';
  // Socket.IO puts numbers before its JSON.
  const text = data.trim().replace(/^\d{1,6}(?=[[{])/, '');
  let name;
  try {
    const value = JSON.parse(text);
    if (Array.isArray(value)) name = value.find((part) => typeof part === 'string');
    else if (value && typeof value === 'object') name = NAMES.map((field) => value[field]).find((v) => ['string', 'number'].includes(typeof v)) ?? Object.keys(value).sort().join(', ');
    else name = String(value);
  } catch {
    name = text.split(/[\s:|]/)[0];
  }
  name = String(name ?? '').slice(0, 60);
  return AWAKE.test(name) ? '' : name;
}

const kinds = (links) => new Set(links.flatMap((link) => link.sent.map(kindOf)).filter(Boolean));

/** What the page said on its first connections, and no longer on the new ones. Something else there, such as "resume", counts for all of it. */
export function unsaid(first, now) {
  const before = kinds(first);
  const after = kinds(now);
  if ([...after].some((kind) => !before.has(kind))) return [];
  return [...before].filter((kind) => !after.has(kind));
}

/** Where the page holds more connections than before, as `{place, before, now}`. */
export function moreThanBefore(first, now) {
  const count = (links) => {
    const places = new Map();
    for (const { url } of links) places.set(withoutQuery(url), (places.get(withoutQuery(url)) ?? 0) + 1);
    return places;
  };
  const before = count(first);
  return [...count(now)].filter(([place, times]) => times > (before.get(place) ?? times)).map(([place, times]) => ({ place, before: before.get(place), now: times }));
}

/** The address without what changes with every connection, such as a session. */
export const withoutQuery = (url) => url.split(/[?#]/)[0];
