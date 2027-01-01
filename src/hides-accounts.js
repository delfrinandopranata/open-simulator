import { randomInt } from 'node:crypto';

/** What a form tells about who has an account, for the step `assertHidesAccounts`. */

const LETTERS = 'bcdfghjklmnpqrstvwxz';
/** A name that nobody has: a mail address at example.com, which takes no mail, or as many letters as the known name. */
export function strangerLike(known) {
  const letters = (count) => Array.from({ length: count }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  const name = known.split('@')[0];
  return `${letters(Math.min(Math.max(name.length, 10), 30))}${known.includes('@') ? '@example.com' : ''}`;
}

/**
 * A text without the name that was typed, in the ways in which it travels, and without numbers, which differ from time to time. Names such as
 * "admin" also stand in addresses, so `names` holds the known one each time.
 */
export function withoutName(text, names) {
  let plain = text;
  for (const one of new Set(names.flatMap((name) => [name, encodeURIComponent(name), encodeURIComponent(name).replaceAll('%40', '@'), name.toLowerCase(), name.split('@')[0]]).filter((part) => part.length > 2))) plain = plain.replaceAll(one, '…');
  return plain.replace(/\d+/g, '0');
}

/** The single values of an answer, each with the way to it, such as `error.code "no_user"`. */
function valuesOf(body, names) {
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return body.length < 300 && !/^\s*</.test(body) && body.trim() ? [`"${withoutName(body.trim(), names)}"`] : [];
  }
  const found = [];
  const walk = (value, path) => {
    if (found.length > 200) return;
    if (value && typeof value === 'object') for (const [key, inner] of Object.entries(value)) walk(inner, Array.isArray(value) ? path : [...path, key]);
    else found.push(`${path.length ? `${withoutName(path.join('.'), names)}: ` : ''}${typeof value === 'string' ? withoutName(JSON.stringify(value), names) : typeof value === 'number' ? 'a number' : value}`);
  };
  walk(data, []);
  return found;
}

/** What one try shows, as lines that are the same for two tries where nothing tells them apart. `answers` are those of the site itself. */
export function signsOf({ names, lines, address, answers }) {
  const place = new URL(address);
  const signs = new Map();
  for (const line of lines) signs.set(`line ${withoutName(line, names)}`, { kind: 'line', text: withoutName(line, names) });
  const path = withoutName(decodeURI(place.pathname) + place.search + place.hash, names);
  signs.set(`place ${path}`, { kind: 'place', text: path });
  for (const { method, url, status, body, leadsTo } of answers) {
    const short = `${method} ${withoutName(new URL(url).pathname, names)}`;
    signs.set(`asked ${short}`, { kind: 'asked', text: short });
    signs.set(`status ${short} ${status}`, { kind: 'status', text: String(status), short });
    if (leadsTo) signs.set(`leads ${short} ${withoutName(leadsTo, names)}`, { kind: 'status', text: `a way to ${withoutName(leadsTo, names)}`, short });
    for (const value of valuesOf(body, names)) signs.set(`value ${short} ${value}`, { kind: 'value', text: value, short });
  }
  return signs;
}

/** What each try with one kind of name shows and no try with the other. */
export function onlyIn(tries, others) {
  const [first = [], ...rest] = tries;
  return [...first].filter(([key]) => rest.every((signs) => signs.has(key)) && others.every((signs) => !signs.has(key))).map(([, sign]) => sign);
}

/** How long an answer for somebody with an account may take longer or shorter than for a stranger, in milliseconds. Less is hard to measure over the internet. */
const TELLING_TIME = 40;
/** Whether the times of both never meet and lie clearly apart: what each takes in the middle, or nothing. */
export function tellingTimes(known, strange) {
  if (!known.length || !strange.length) return undefined;
  const middle = (times) => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];
  const [fast, slow] = middle(known) < middle(strange) ? [known, strange] : [strange, known];
  const isApart = Math.max(...fast) < Math.min(...slow) && middle(slow) - middle(fast) >= TELLING_TIME && middle(slow) >= middle(fast) * 1.5;
  return isApart ? { known: Math.round(middle(known)), strange: Math.round(middle(strange)) } : undefined;
}
