/** Who gets what people type before they send it, for the step `assertNoSnooping`. */

import { createHash, randomInt } from 'node:crypto';
import { brotliDecompressSync, gunzipSync, inflateRawSync, inflateSync } from 'node:zlib';
import { kindOf } from './names.js';

const LETTERS = 'abcdefghijkmnopqrstuvwxyz';
const letters = (count) => Array.from({ length: count }, () => LETTERS[randomInt(LETTERS.length)]).join('');
/** What to type, made up anew each time, so that nothing else on the page can hold it. */
const MADE_UP = {
  mail: () => `${letters(10)}@example.com`,
  password: () => `Q7!${letters(12)}`,
  name: () => `A${letters(10)}`,
  text: () => `Hello ${letters(10)}`,
};
/** What a field for a search or an address sends on, it mostly sends to a service that answers with suggestions. */
const ASKS = /search|find|such|cari|buscar|recherche|address|street|city|town|adresse|straße|ort\b|alamat|dirección|calle|ville|postal|zip/i;
const SECRET = /password|passwort|kata sandi|contraseña|mot de passe|senha|wachtwoord/i;

/** What to type into a field, as `{kind, text}`, or undefined for one that is left alone. */
export function madeUpFor(field) {
  if (field.before || field.isEditor) return undefined;
  const names = field.names.join(' ');
  let kind;
  if (field.type === 'password' || SECRET.test(names)) kind = 'password';
  else if (field.isNumber || field.type === 'search' || field.type === 'url' || ASKS.test(`${names} ${field.fills.join(' ')}`)) return undefined;
  else {
    const person = kindOf(field)?.kind;
    kind = person === 'mail' ? 'mail' : person ? 'name' : 'text';
  }
  const text = MADE_UP[kind]();
  return field.limit && field.limit < text.length ? undefined : { kind, text };
}

const HASHES = { md5: 'MD5', sha1: 'SHA-1', sha256: 'SHA-256', sha512: 'SHA-512' };

/** The forms in which a text can travel: as it is, and as the hashes by which trackers know people. */
function shapesOf({ kind, text }) {
  const plain = kind === 'text' ? text.split(' ').at(-1) : text;
  const shapes = [{ how: '', signs: [plain] }];
  for (const [name, how] of Object.entries(HASHES)) {
    const signs = [...new Set([text, text.toLowerCase()])].flatMap((one) => {
      const hash = createHash(name).update(one).digest();
      return [hash.toString('hex'), hash.toString('base64').replace(/=+$/, ''), hash.toString('base64url')];
    });
    shapes.push({ how, signs });
  }
  return shapes;
}

const MOST_BYTES = 4_000_000;
const MOST_PARTS = 200;
const MOST_STARTS = 20;

/** All ways to read what was sent: as it is, without the signs of an address, and unpacked. */
function readings(data, depth = 0) {
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data ?? '');
  if (!bytes.length || bytes.length > MOST_BYTES) return [];
  const open = (unpack, from = 0) => {
    try {
      return readings(unpack(bytes.subarray(from), { maxOutputLength: MOST_BYTES }), depth + 1);
    } catch {
      return []; // it is packed in another way, or not at all
    }
  };
  const packed = bytes[0] === 0x1f && bytes[1] === 0x8b ? open(gunzipSync) : bytes[0] === 0x78 ? open(inflateSync) : [];
  if (packed.length) return packed;
  const text = bytes.toString('utf8');
  /** What is packed behind something that is not, as in the parts of a form or an envelope of Sentry. */
  const inside = () => {
    const starts = [];
    for (let at = 1; at < bytes.length - 2 && starts.length < MOST_STARTS; at++) {
      if (bytes[at] === 0x78 && [0x01, 0x5e, 0x9c, 0xda].includes(bytes[at + 1])) starts.push([inflateSync, at]);
      if (bytes[at] === 0x1f && bytes[at + 1] === 0x8b && bytes[at + 2] === 8) starts.push([gunzipSync, at]);
    }
    return starts.flatMap(([unpack, at]) => open(unpack, at));
  };
  // These two say nowhere that they are what they are.
  const all = text.includes('\ufffd') ? [...open(brotliDecompressSync), ...open(inflateRawSync), ...inside(), text] : [text];
  const add = (one) => one !== all.at(-1) && all.push(one);
  for (let i = 0; i < 2; i++) add(all.at(-1).replace(/(?:%[0-9a-f]{2})+/gi, (signs) => Buffer.from(signs.replaceAll('%', ''), 'hex').toString('utf8')));
  add(all.at(-1).replace(/\\u([0-9a-f]{4})/gi, (_, code) => String.fromCharCode(Number.parseInt(code, 16))));
  if (depth < 3) for (const part of (all.at(-1).match(/[A-Za-z0-9+/_-]{16,}/g) ?? []).slice(0, MOST_PARTS)) {
    const inner = Buffer.from(part, 'base64');
    // Hardly any other word gives a readable text or something packed.
    if ((inner[0] === 0x1f && inner[1] === 0x8b) || inner[0] === 0x78) all.push(...readings(inner, depth + 1));
    else if (/^[\x20-\x7e\s]{8,}$/.test(inner.toString('latin1', 0, 60))) all.push(...readings(inner, depth + 1));
  }
  return all;
}

/** Which of the texts that were `typed` are in this, each with how: `''` for as it is, or the name of a hash. */
export function typedIn(data, typed) {
  const all = readings(data).map((text) => [text, text.toLowerCase()]);
  if (!all.length) return [];
  return typed.flatMap((one, i) => {
    one.shapes ??= shapesOf(one);
    const shape = one.shapes.find(({ signs }) => signs.some((sign) => all.some(([text, small]) => text.includes(sign) || small.includes(sign.toLowerCase()))));
    return shape ? [{ i, how: shape.how }] : [];
  });
}
