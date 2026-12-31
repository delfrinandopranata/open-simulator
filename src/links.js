/** Links of a page that lead nowhere, for the step `assertLinks`. */
import { CHANGING_ADDRESS, LEAVES, LEAVING_ADDRESS } from './explore.js';

/** How many links of one page are followed, and how many at the same time. */
const MOST_LINKS = 200;
const AT_ONCE = 8;

/** Answers that say that a page is not there. Others, such as 403 or 429, are often only for programs that ask. */
const isGone = (status) => status === 404 || status === 410 || status >= 500;

/** Following it could end the session or change something. */
export const isRisky = ({ address, name }) => {
  const { pathname, search } = new URL(address);
  const words = pathname + search.replace(/[?&=]/g, '/');
  return LEAVES.test(name) || LEAVING_ADDRESS.test(words) || CHANGING_ADDRESS.test(words);
};

/**
 * What is wrong with `links`, each `{address, name, lost}`, where `lost` is a part of the page that it should lead to and
 * that is not there. `ask` resolves to `{status}` or `{error}` for an address, and `isLocal` tells those of this computer.
 */
export async function judgeLinks({ page, links }, { ask, isLocal }) {
  const problems = [];
  const names = new Map(); // of each address, where several links can lead
  let risky = 0;
  for (const { address, name, lost } of links) {
    if (lost !== undefined) problems.push(`"${name}" leads to #${lost}, and nothing on this page has that id`);
    if (lost !== undefined || !/^https?:/.test(address)) continue;
    const place = address.split('#')[0];
    if (place === page.split('#')[0] || names.has(place)) continue;
    if (!isLocal(page) && isLocal(address)) problems.push(`"${name}" leads to ${address}, which only works on the computer of whoever made this page`);
    else if (isRisky({ address, name })) risky++;
    else names.set(place, name);
  }
  const all = [...names];
  const asked = all.slice(0, MOST_LINKS);
  const answers = [];
  const follow = async (from) => {
    for (let i = from.next++; i < asked.length; i = from.next++) answers[i] = await ask(asked[i][0]);
  };
  const turn = { next: 0 };
  await Promise.all(Array.from({ length: AT_ONCE }, () => follow(turn)));
  for (const [i, { status, error }] of answers.entries()) {
    const [address, name] = asked[i];
    if (error) problems.push(`"${name}" leads to ${address}, which does not answer: ${error}`);
    else if (isGone(status)) problems.push(`"${name}" leads to ${address}, which answers ${status}`);
  }
  return { problems: [...new Set(problems)], followed: asked.length, risky, more: all.length - asked.length };
}
