import { isLocal, toAddress } from './drivers/address.js';
import { sentHolds } from './sent.js';

const USUAL_TIMEOUT = 30_000;
const MOST_BYTES = 5 * 1024 * 1024;
const MOST_SHOWN = 200;

/** Names of headers and values that open an account. An author does not. */
export const IS_KEY = /authori[sz]|auth(?!or)|cookie|key|token|secret|password/i;
export const keysOf = (headers = {}) => Object.entries(headers).filter(([name]) => IS_KEY.test(name)).map(([, value]) => String(value));

/** The part of an answer that a path such as `items.0.id` names. */
export function partOf(text, path) {
  let part;
  try {
    part = JSON.parse(text);
  } catch {
    throw new Error(`the answer is no JSON, so there is no "${path}" in it: ${short(text)}`);
  }
  const names = path.split('.');
  for (const [i, name] of names.entries()) {
    const isThere = part !== null && typeof part === 'object' && Object.hasOwn(part, name);
    if (!isThere) {
      const where = i ? `"${names.slice(0, i).join('.')}"` : 'the answer';
      const there = part !== null && typeof part === 'object' ? Object.keys(part) : [];
      throw new Error(`${where} has no "${name}"${there.length ? `. It has ${there.slice(0, 10).join(', ')}` : ''}`);
    }
    part = part[name];
  }
  if (part === null || part === '') throw new Error(`"${path}" in the answer is empty`);
  return typeof part === 'object' ? JSON.stringify(part) : String(part);
}

const short = (text) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > MOST_SHOWN ? `${line.slice(0, MOST_SHOWN)}…` : line || 'nothing';
};

async function readAll(response) {
  const parts = [];
  let size = 0;
  for await (const part of response.body ?? []) {
    size += part.length;
    if (size > MOST_BYTES) throw new Error(`the answer is larger than ${MOST_BYTES / 1024 / 1024} MB`);
    parts.push(part);
  }
  return Buffer.concat(parts).toString();
}

/** Ask a server from this computer, and not from the page. Returns `{status, text}`, or says what is wrong with the answer. */
export async function request({ url, method, headers = {}, body, status: expected, contains, timeout = USUAL_TIMEOUT }, { token, signal } = {}) {
  if (!/^https?:\/\/|^[^/?#]*[.:]|^localhost/i.test(url)) throw new Error(`request needs the whole address, such as http://localhost:3000${/^\//.test(url) ? url : '/api/reset'}`);
  const address = toAddress(String(url));
  if (!/^https?:/i.test(address)) throw new Error('request needs the address of a server, such as http://localhost:3000/api/reset');
  const all = new Headers(Object.entries(headers).map(([name, value]) => [name, String(value)]));
  if (token && !all.has('authorization')) all.set('authorization', `Bearer ${token}`);
  const isText = body === undefined || typeof body === 'string';
  if (!isText && !all.has('content-type')) all.set('content-type', 'application/json');
  const how = method ?? (body === undefined ? 'GET' : 'POST');
  const late = AbortSignal.timeout(timeout);
  try {
    const response = await fetch(address, { method: how, headers: all, body: isText ? body : JSON.stringify(body), signal: signal ? AbortSignal.any([signal, late]) : late });
    const text = await readAll(response);
    const { status } = response;
    if (expected ? status !== expected : !response.ok) throw new Error(`the server answered ${status}${expected ? ` instead of ${expected}` : ''}: ${short(text)}`);
    if (contains !== undefined && !sentHolds({ url: '', body: text }, contains)) throw new Error(`the answer does not hold ${typeof contains === 'string' ? `"${contains}"` : JSON.stringify(contains)}: ${short(text)}`);
    return { status, text };
  } catch (err) {
    if (late.aborted && !signal?.aborted) throw new Error(`no answer after ${timeout / 1000}s`, { cause: err });
    const code = err.cause?.code ?? err.cause?.errors?.[0]?.code;
    if (code === 'ECONNREFUSED') throw new Error(`nothing answers at ${new URL(address).host}.${isLocal(address) ? ' Start your app first, and check its port' : ''}`, { cause: err });
    if (err.message === 'fetch failed') throw new Error(`the request did not get through: ${err.cause?.message ?? code}`, { cause: err });
    throw err;
  }
}
