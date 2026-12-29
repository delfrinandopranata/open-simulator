import { createHmac } from 'node:crypto';
import { sleep } from './exec.js';

/** The codes of authenticator apps, as RFC 6238 describes them. */
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const HASHES = { SHA1: 'sha1', SHA256: 'sha256', SHA512: 'sha512' };

/**
 * The key that a site shows when somebody sets up an authenticator app: letters and digits, often in groups of four,
 * or the whole address in the QR code. No message repeats it.
 */
export function readKey(text) {
  let key = text.trim();
  let settings = new URLSearchParams();
  if (/^otpauth:/i.test(key)) {
    if (!/^otpauth:\/\/totp\//i.test(key)) throw new Error('the address of this key is not for codes that change with the time. It has to begin with otpauth://totp/');
    settings = new URLSearchParams(key.split('?')[1]);
    key = settings.get('secret') ?? '';
  }
  const letters = key.toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '');
  if (!/^[A-Z2-7]{8,}$/.test(letters)) throw new Error('this is no key of an authenticator app. It has letters and the digits 2 to 7, as the site shows them beside its QR code');
  const bits = [...letters].map((letter) => LETTERS.indexOf(letter).toString(2).padStart(5, '0')).join('');
  const bytes = Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)));
  const hash = HASHES[(settings.get('algorithm') ?? 'SHA1').toUpperCase().replace('-', '')];
  const digits = Number(settings.get('digits') ?? 6);
  const period = Number(settings.get('period') ?? 30);
  if (!hash || !(digits >= 6 && digits <= 8) || !(Number.isInteger(period) && period >= 10 && period <= 300)) throw new Error('the address of this key asks for codes that no usual authenticator app makes');
  return { bytes, hash, digits, period };
}

export function codeAt({ bytes, hash, digits, period }, time) {
  const count = Buffer.alloc(8);
  count.writeBigUInt64BE(BigInt(Math.floor(time / 1000 / period)));
  const sum = createHmac(hash, bytes).update(count).digest();
  const at = sum.at(-1) & 15;
  return String((sum.readUInt32BE(at) & 0x7fffffff) % 10 ** digits).padStart(digits, '0');
}

/** The last code of each key that was typed. Many servers take each only once. */
const typed = new Map();

/** A code that is good for some more seconds and was not typed before. Waits for the next one if need be. */
export async function freshCode(key, { spare = 5_000, signal, now = Date.now } = {}) {
  const long = key.period * 1000;
  const name = key.bytes.toString('hex');
  const started = now();
  let time = started;
  if (long - (time % long) < Math.min(spare, long / 2)) time += long - (time % long);
  const turn = Math.max(Math.floor(time / long), (typed.get(name) ?? -1) + 1);
  typed.set(name, turn);
  const wait = turn * long - started;
  if (wait > 0) await sleep(wait, signal);
  return { code: codeAt(key, Math.max(turn * long, started)), waited: Math.max(0, wait) };
}
