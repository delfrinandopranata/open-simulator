/** Whether a server refuses by itself what its page refuses, for the step `assertServerChecks`. */
import { jsonOf } from './signs-out.js';

/** So many wrong forms at most go to the server. */
export const MOST_WRONG = 20;

const REASONS = {
  empty: 'nothing, although the field is required', mail: 'a text that is no mail address', link: 'a text that is no address', long: 'a longer text than the field takes', short: 'a shorter text than the field takes',
  low: 'less than the smallest value', high: 'more than the largest value', pattern: 'a text that does not fit the pattern of the field', choice: 'a choice that the page does not offer', file: 'a file of a kind that the page does not let people choose', given: 'the wrong value of this step',
};

/** What was wrong, as a person reads it. A password, and a part of what was typed, stay out of it. */
export function sayWrong({ label, kind, value, isSecret }) {
  const shown = isSecret || !value || kind === 'long' || kind === 'short' ? '' : ` ("${value}")`;
  return `"${label}": ${REASONS[kind]}${shown}`;
}

/** What goes out in place of the file that somebody chose. It does nothing where it is opened. */
const KINDS = { 'note.html': 'text/html', 'note.sh': 'application/x-sh' };
const OTHER_FILE = 'open-simulator: this file is of another kind than the page asks for';

const letters = (text) => String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const lastOf = (path) => letters(path.at(-1));

/** All values of JSON with the way to each. */
function valuesIn(data, path = []) {
  if (data === null || typeof data !== 'object') return [{ path, value: data }];
  return Object.entries(data).flatMap(([name, one]) => valuesIn(one, [...path, name]));
}

/** What a request sends, as parts with a name and a value, and how to say it with other values. Nothing if it cannot be read. */
export function readBody(body, contentType = '') {
  if (/x-www-form-urlencoded/i.test(contentType)) {
    const parts = [...new URLSearchParams(String(body))].map(([name, value]) => ({ path: name.split(/[[\].]+/).filter(Boolean), name, value }));
    return { parts, write: (others) => new URLSearchParams(parts.map((part) => [part.name, others.get(part) ?? part.value])).toString() };
  }
  const [, quoted, bare] = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType) ?? [];
  const boundary = quoted ?? bare;
  if (boundary) {
    // Files are bytes, so every byte stays one letter here.
    const pieces = Buffer.from(body).toString('latin1').split(`--${boundary}`);
    const parts = pieces.flatMap((piece, i) => {
      const end = piece.indexOf('\r\n\r\n');
      const head = piece.slice(0, end);
      const name = /\bname="([^"]*)"/i.exec(head)?.[1];
      if (end < 0 || name === undefined) return [];
      const text = Buffer.from(name, 'latin1').toString();
      const filename = /\bfilename="([^"]*)"/i.exec(head)?.[1];
      if (filename !== undefined) return [{ i, head, isFile: true, path: text.split(/[[\].]+/).filter(Boolean), value: Buffer.from(filename, 'latin1').toString(), isMissing: Boolean(filename) && piece.length === end + 6 }];
      return [{ i, head, path: text.split(/[[\].]+/).filter(Boolean), value: Buffer.from(piece.slice(end + 4).replace(/\r\n$/, ''), 'latin1').toString() }];
    });
    /** A browser does not say what is in the files that it sends, so they have to come from the page. */
    const fill = (files) => {
      for (const part of parts.filter(({ isMissing }) => isMissing)) {
        const file = files.find(({ name }) => name === part.value);
        if (!file) continue;
        pieces[part.i] = `${part.head}\r\n\r\n${Buffer.from(file.data, 'base64').toString('latin1')}\r\n`;
        part.isMissing = false;
      }
      return parts.every(({ isMissing }) => !isMissing);
    };
    const write = (others) => {
      const now = [...pieces];
      for (const [{ i, head, isFile }, value] of others) {
        if (isFile) now[i] = `${head.replace(/\bfilename="[^"]*"/i, () => `filename="${value.replace(/["\r\n]/g, '')}"`).replace(/^content-type:.*$/im, () => `Content-Type: ${KINDS[value] ?? 'application/octet-stream'}`)}\r\n\r\n${OTHER_FILE}\r\n`;
        else now[i] = `${head}\r\n\r\n${Buffer.from(value).toString('latin1')}\r\n`;
      }
      return Buffer.from(now.join(`--${boundary}`), 'latin1');
    };
    return { parts, write, fill };
  }
  const data = jsonOf(Buffer.from(body).toString());
  if (!data) return undefined;
  const parts = valuesIn(data).filter(({ path, value }) => path.length && ['string', 'number'].includes(typeof value));
  const write = (others) => {
    const now = structuredClone(data);
    for (const [{ path, value: before }, value] of others) {
      const place = path.slice(0, -1).reduce((at, name) => at[name], now);
      // A number stays a number where the wrong value is one too.
      place[path.at(-1)] = typeof before === 'number' && (value === '' || Number.isFinite(Number(value))) ? (value === '' ? null : Number(value)) : value;
    }
    return JSON.stringify(now);
  };
  return { parts, write };
}

/** The parts of a request that a field fills: by name and value, else by a value that stands there once, else by name alone. */
export function partsFor(field, all) {
  const parts = all.filter((part) => Boolean(part.isFile) === Boolean(field.isFile));
  const own = [field.name, field.id, field.label].map(letters).filter(Boolean);
  const isSame = ({ value }) => String(value).trim() === field.value.trim() || (field.isNumber && String(value).trim() !== '' && Number(value) === Number(field.value));
  const same = parts.filter(isSame);
  // Who chooses a password writes it twice, and a server that finds two different ones refuses them for that.
  if (field.isSecret) return same;
  const named = (all) => all.filter(({ path }) => own.includes(lastOf(path)));
  for (const list of [named(same), same, named(parts)]) if (list.length === 1) return list;
  return [];
}

/** The keys under which an answer tells of mistakes. */
const isComplaint = (name) => /^(\w*errors?|\w*exceptions?|issues|violations|problems)$/i.test(name);
const isVerdict = (name) => /^(ok|success|successful|succeeded|valid|isvalid|is_valid)$/i.test(name);

/** How often JSON says that something is wrong. */
function complaints(data) {
  if (data === null || typeof data !== 'object') return 0;
  return Object.entries(data).reduce((sum, [name, value]) => {
    const isEmpty = !value || (typeof value === 'object' && !Object.keys(value).length);
    const says = (isComplaint(name) && !isEmpty) || (isVerdict(name) && value === false) || (/^(status|result|type)$/i.test(name) && /^(error|fail|failed|failure|invalid)$/i.test(value));
    return sum + (says ? 1 : complaints(value));
  }, 0);
}

/** An answer without what differs each time: the values that were sent, numbers and ids. */
export const gist = (text, values) => {
  let plain = text;
  for (const value of values) if (String(value).length > 1) plain = plain.replaceAll(String(value), '');
  return plain.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, '#').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
};
const wayOf = (location = '') => location.split(/[?#]/)[0].replace(/^https?:\/\/[^/]+/, '').replace(/[0-9a-f]{8}-[0-9a-f-]{27}|\d+/gi, '#');

/** Whether a server took a form as it is, going by its answer alone. */
export const hasTaken = ({ status = 0, text = '' }) => status > 0 && status < 400 && !complaints(jsonOf(text));

/**
 * What the server did with a wrong value, next to its answer to the right one: `refused`, `taken`, `broke` with an error of its own,
 * `busy` because it takes no more for now, or `unclear`.
 */
export function judgeAnswer(wrong, right, { parts, value }) {
  if (wrong.error) return 'unclear';
  if (wrong.status === 429) return 'busy';
  if (wrong.status >= 500) return 'broke';
  if (wrong.status >= 400) return 'refused';
  const isAway = ({ status }) => status >= 300 && status < 400;
  // A form without a script leads on when it was taken, and comes again when it was not.
  if (isAway(wrong) || isAway(right)) return isAway(wrong) && isAway(right) && wayOf(wrong.location) === wayOf(right.location) ? 'taken' : 'refused';
  const [bad, good] = [wrong, right].map(({ text = '' }) => jsonOf(text));
  if (complaints(bad)) return 'refused';
  if (bad && good) {
    const said = (data) => valuesIn(data).filter(({ path }) => parts.some((part) => lastOf(part.path) === lastOf(path))).map((one) => String(one.value));
    // It put the value right, or left it as it was, and says so.
    const now = said(bad);
    if (now.length && !now.includes(value) && said(good).includes(String(parts[0].value))) return 'refused';
    return 'taken';
  }
  const values = [value, ...parts.map((part) => part.value)];
  return gist(wrong.text ?? '', values) === gist(right.text ?? '', values) ? 'taken' : 'unclear';
}

/** Whether two addresses belong to the same site, or both to this computer. */
export function isSameSite(one, other) {
  const [a, b] = [one, other].map((address) => new URL(address).hostname);
  const isHere = (host) => /^(localhost|.+\.localhost|127\..+|\[::1\])$/.test(host);
  const tail = (host) => host.split('.').slice(-2).join('.');
  return a === b || (isHere(a) && isHere(b)) || (!/^[\d.]+$/.test(a) && tail(a) === tail(b));
}
