/** Whether a server does for other people what only one of them may do, for the step `assertForbids`. */
import { LOADING } from './failures.js';
import { hasTaken } from './server-checks.js';

/** So many requests at most are tried as other people. */
export const MOST_HELD = 5;
/** What a page sends against forged requests, by the names that frameworks give it. */
const TOKEN = /csrf|xsrf|authenticity_?token|requestverificationtoken|^_token$/i;
export const isToken = (name) => TOKEN.test(name);
const SIGN_IN = /\b(log[-_]?in|sign[-_]?in|sso|oauth2?|authorize|auth|sessions?\/new)\b/i;

const cookiesIn = (text = '') => text.split('; ').filter(Boolean).map((one) => [one.slice(0, one.indexOf('=')), one.slice(one.indexOf('=') + 1)]);
const plain = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/** Runs in the page: what it holds against forged requests, by name. */
export function tokensOn(pattern) {
  const isOne = new RegExp(pattern, 'i');
  const all = [...document.querySelectorAll('input[type="hidden"][name], meta[name][content]')].map((e) => [e.getAttribute('name'), e.value ?? e.content]);
  return Object.fromEntries(all.filter(([name, value]) => value && isOne.test(name)));
}
export const TOKEN_NAMES = TOKEN.source;

/**
 * The same request as somebody else sends it. `keys` are the headers with their session, and `tokens` what their pages hold against forged
 * requests. `isBorrowed` says that they have no such token, so the one of the first person goes along, which some servers take for nobody's.
 */
export function asSomebodyElse({ headers, parts }, { keys = {}, tokens = {} }) {
  const own = { ...tokens, ...Object.fromEntries(cookiesIn(keys.cookie).filter(([name]) => isToken(name)).map(([name, value]) => [name, plain(value)])) };
  const any = Object.values(tokens)[0] ?? Object.values(own)[0];
  const inBody = parts.filter(({ path }) => isToken(String(path.at(-1))));
  const inHeaders = Object.keys(headers).filter((name) => name !== 'cookie' && isToken(name));
  const needs = inBody.length + inHeaders.length > 0;
  const now = { ...headers, ...keys };
  if (needs && any) {
    for (const name of inHeaders) now[name] = own[name] ?? any;
    return { headers: now, others: new Map(inBody.map((part) => [part, tokens[part.path.at(-1)] ?? any])), isBorrowed: false };
  }
  // A token that only has to be the same in two places fits again when its cookie comes along.
  const borrowed = needs ? cookiesIn(headers.cookie).filter(([name]) => isToken(name)) : [];
  const cookie = [...cookiesIn(keys.cookie).filter(([name]) => !borrowed.some(([other]) => other === name)), ...borrowed].map((one) => one.join('=')).join('; ');
  const { cookie: _, ...rest } = now;
  return { headers: { ...rest, ...(cookie && { cookie }) }, others: new Map(), isBorrowed: needs };
}

/** Where a request comes from that another site makes. Nobody can own this name. */
const OTHER_SITE = 'https://another-site.example';
/** What a page of another site can send without asking first. Everything else makes the browser ask the server whether it may. */
const SIMPLE = /^(application\/x-www-form-urlencoded|multipart\/form-data|text\/plain)/i;
const ITS_OWN = /^(accept|accept-language|user-agent)$/;

/**
 * The same request as a page of another site has it sent by the browser of somebody who is signed in. `cookies` are those of the browser, as
 * `{name, value, sameSite}`. Undefined if no browser would send it with the session.
 */
export function asAnotherSite({ method, headers, parts, hasBody }, cookies) {
  const sent = cookies.filter(({ sameSite }) => !sameSite || sameSite === 'None');
  if (method !== 'POST' || !sent.some(({ name }) => !isToken(name))) return undefined;
  const type = headers['content-type'] ?? '';
  const own = Object.entries(headers).filter(([name]) => ITS_OWN.test(name));
  return {
    headers: { ...Object.fromEntries(own), ...(hasBody && { 'content-type': SIMPLE.test(type) ? type : 'text/plain' }), cookie: sent.map(({ name, value }) => `${name}=${value}`).join('; '), origin: OTHER_SITE, referer: `${OTHER_SITE}/`, 'sec-fetch-site': 'cross-site' },
    others: new Map(parts.filter(({ path }) => isToken(String(path.at(-1)))).map((part) => [part, ''])), // the other site cannot know it
  };
}

/** What the answer alone says: `refused`, `busy`, `unclear` without an answer, or `maybe`, since some servers answer with success and do nothing. */
export function judgeOther(answer) {
  if (answer.error) return 'unclear';
  if (answer.status === 429) return 'busy';
  if (!hasTaken(answer)) return 'refused';
  return answer.location && SIGN_IN.test(answer.location.split(/[?#]/)[0]) ? 'refused' : 'maybe';
}

const counted = (lines) => lines.reduce((all, line) => all.set(line, (all.get(line) ?? 0) + 1), new Map());
const shape = (line) => line.replace(/\d+/g, '0');

/**
 * What differs on a page after something was done: `{went, came}`. `first` and `second` are two looks from before, and what differs between
 * them, such as a clock or an offer of the day, says nothing. Two looks can show the same time by chance, so `later`, one more look from after
 * it, has to show the change as well.
 */
export function changed(first, second, now, later = now) {
  const [a, b, c, d] = [first, second, now, later].map((lines) => counted(lines.filter((line) => !LOADING.test(line))));
  const differing = (one, other) => [...one.keys(), ...other.keys()].filter((line) => one.get(line) !== other.get(line));
  const restless = new Set([...differing(a, b), ...differing(c, d)].map(shape));
  const calm = (line) => !restless.has(shape(line));
  return {
    went: [...b.keys()].filter((line) => calm(line) && (c.get(line) ?? 0) < b.get(line)),
    came: [...c.keys()].filter((line) => calm(line) && c.get(line) > (b.get(line) ?? 0)),
  };
}
