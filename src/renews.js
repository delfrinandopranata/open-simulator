/** Whether a page gets a new session by itself when the short-lived key of the old one is over, for the step `assertRenews`. */

const RENEWS = /(?<![a-z])(refresh|renew|reissue)(?![a-z])|refresh[-_]?(token|session)|(token|session)s?[-_]?(refresh|renew)/i;
const GRANT = /grant_type["']?\s{0,5}[=:]\s{0,5}["']?refresh_token/i;

/** Whether a page asks with this for a new session, such as POST /auth/refresh or an OAuth request with grant_type=refresh_token. */
export function isRenewal({ url, method, body }) {
  const { pathname, search } = new URL(url);
  return RENEWS.test(pathname) || (method !== 'GET' && (GRANT.test(search) || GRANT.test((body ?? '').slice(0, 5_000))));
}

/** How often a page may ask for the same and be refused before nobody can call it a second try. */
export const ENDLESS = 5;

/**
 * What goes wrong when the key of a session is over, as lines. `refused` holds the names of what was answered with 401, `renewals` those of
 * the requests for a new session, and `failed` the status of one that the server refused.
 */
export function judgeRenewal({ refused, renewals, failed, before, after, moved }, { say, isSame }) {
  const names = [...new Set(refused)];
  const problems = [];
  const often = names.map((name) => ({ name, count: refused.filter((one) => one === name).length })).find(({ count }) => count >= ENDLESS);
  if (often) problems.push(`the page asks for ${say(often.name)} ${often.count} times without a pause while it is refused. Ask once more at most, and only with a new key`);
  if (!renewals.length) problems.push(`the page does not ask for a new session after the server answered ${say(names[0])} with 401. If people have to sign in again each time here, use assertExpires in place of this step`);
  else if (failed) problems.push(`the server answers ${failed} to ${say(renewals[0])}, with which the page asks for a new session`);
  if (renewals.length > 1) problems.push(`the page asks ${renewals.length} times for a new session with ${say(renewals[0])}, where once is enough. A server that gives out a new key for each of them takes the second for a theft and signs people out. Keep the first request in a variable, and let all others wait for it`);
  if (moved) problems.push(`people land on ${say(moved)}`);
  else {
    const there = new Set(after.map(isSame));
    const lost = [...new Set(before.filter((line) => !there.has(isSame(line))))];
    if (lost.length) problems.push(`${lost.slice(0, 3).map(say).join(', ')}${lost.length > 3 ? ` and ${lost.length - 3} more` : ''} ${lost.length === 1 ? 'is' : 'are'} missing afterwards${renewals.length ? '. Ask again for what was refused, once the new key is there' : ''}`);
  }
  return problems;
}
