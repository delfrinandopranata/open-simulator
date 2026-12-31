/** What keeps a page out of search engines, for the step `assertFindable`. */
import { fieldsOf, isBehindSignIn, LEFT_OVER, tagsIn, tidy } from './preview.js';

const ROBOT = 'googlebot';
/** How many maps of a site are looked at. */
const MOST_MAPS = 3;

/** The groups of a robots.txt, each `{agents, rules}`, and the maps that it names. */
export function readRobots(text) {
  const groups = [];
  const maps = [];
  let group;
  for (const line of text.replace(/^\uFEFF/, '').split(/\r\n?|\n/)) {
    const [, name, value] = /^\s*([a-z-]+)\s*:([^#]*)/i.exec(line) ?? [];
    const what = name?.toLowerCase();
    if (what === 'user-agent') {
      if (!group || group.rules.length) groups.push((group = { agents: [], rules: [] }));
      group.agents.push(value.trim().toLowerCase());
    } else if (what === 'sitemap') maps.push(line.slice(line.indexOf(':') + 1).trim());
    else if (group && (what === 'allow' || what === 'disallow')) group.rules.push({ allows: what === 'allow', path: value.trim() });
  }
  return { groups, maps };
}

const decoded = (text) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/** Whether a path begins like this one, in which `*` stands for anything and `$` for the end. */
function fits(path, pattern) {
  const ends = pattern.endsWith('$');
  const [first, ...rest] = decoded(ends ? pattern.slice(0, -1) : pattern).split('*');
  if (!path.startsWith(first)) return false;
  let at = first.length;
  const last = ends ? rest.pop() : undefined;
  for (const part of rest) {
    const next = path.indexOf(part, at);
    if (next < 0) return false;
    at = next + part.length;
  }
  if (!ends) return true;
  return last === undefined ? at === path.length : path.length - last.length >= at && path.endsWith(last);
}

/** The rule that forbids this path to Google, if one does: the longest that fits counts, and `Allow` wins a tie. */
export function forbiddenBy({ groups }, path) {
  const own = groups.filter(({ agents }) => agents.includes(ROBOT));
  const rules = (own.length ? own : groups.filter(({ agents }) => agents.includes('*'))).flatMap((group) => group.rules);
  const here = decoded(path);
  const [first] = rules.filter((rule) => rule.path && fits(here, rule.path)).sort((a, b) => b.path.length - a.path.length || b.allows - a.allows);
  return first && !first.allows ? `Disallow: ${first.path}` : undefined;
}

const HIDES = /(^|[\s,:])(noindex|none)($|[\s,])/i;
/** A header can be meant for one robot only, as in "otherbot: noindex". */
const headerHides = (header = '') => {
  let forUs = true;
  return header.split(/[,\n]/).some((part) => {
    const [, robot] = /^\s*([\w-]+)\s*:/.exec(part) ?? [];
    if (robot && !/^(unavailable_after|max-)/i.test(robot)) forUs = robot.toLowerCase() === ROBOT;
    return forUs && HIDES.test(part);
  });
};

/** What a page tells search engines, in this text of it. */
function signsOf(html) {
  const signs = { mains: [], hides: undefined, title: undefined };
  for (const { name, inside, text } of tagsIn(html)) {
    if (name === 'title') signs.title ??= tidy(text);
    const fields = ['meta', 'link'].includes(name) ? fieldsOf(inside) : {};
    if (name === 'meta' && ['robots', ROBOT].includes(fields.name?.toLowerCase()) && HIDES.test(fields.content ?? '')) signs.hides ??= `<meta name="${fields.name}" content="${fields.content}">`;
    if (name === 'link' && fields.rel?.toLowerCase().split(' ').includes('canonical') && fields.href) signs.mains.push(fields.href);
  }
  return signs;
}

/**
 * What keeps a page out of search engines, a line for each. `html` is what the server sends and `written` what the page says
 * once its scripts have run, which Google looks at too. `ask` resolves to `{status, error}` for an address.
 */
export async function judgeFindable({ page, status, leadsTo, html, written, header, robots }, { ask, isLocal }) {
  const isPrivate = isBehindSignIn({ status, leadsTo });
  if (leadsTo) return { isPrivate, problems: [`the page leads somebody who is not signed in to ${leadsTo}, so search engines see only that one`] };
  if (status !== 200) return { isPrivate, problems: [`the page answers ${status} to somebody who is not signed in, so search engines leave it out`] };
  const problems = [];
  const here = new URL(page);
  const sent = signsOf(html);
  const later = signsOf(written);
  if (sent.hides) problems.push(`the page asks not to be listed, with ${sent.hides}`);
  else if (later.hides) problems.push(`a script of the page asks not to list it, with ${later.hides}`);
  if (headerHides(header)) problems.push(`the server asks not to list the page, with the header X-Robots-Tag: ${header.replace(/\s+/g, ' ')}`);

  if (robots.error || robots.status >= 500) problems.push(`robots.txt ${robots.error ? `does not answer: ${robots.error}` : `answers ${robots.status}`}, and Google stays away from the whole site then`);
  const rules = readRobots(robots.status === 200 ? robots.text : '');
  const rule = forbiddenBy(rules, here.pathname + here.search);
  if (rule) problems.push(`robots.txt keeps Google away from this page, with "${rule}"`);

  const mains = new Set();
  for (const main of new Set([...sent.mains, ...later.mains])) {
    if (URL.canParse(main, page)) mains.add(new URL(main, page).href);
    else problems.push(`the main address "${main.slice(0, 80)}" of the page is no address. Write <link rel="canonical" href="${here.origin}${here.pathname}">`);
  }
  if (mains.size > 1) problems.push(`the page names several main addresses, and search engines pass over all: ${[...mains].join(', ')}`);
  else if (mains.size) {
    const main = new URL([...mains][0]);
    const path = ({ pathname }) => decoded(pathname).replace(/\/$/, '');
    if (isLocal(main.href) && !isLocal(page)) problems.push(`the page names ${main.href} as its main address, which only works on the computer of whoever made it`);
    // A page that is still being made names the address where it will be.
    else if (path(main) !== path(here) || (!isLocal(page) && main.host !== here.host)) problems.push(`the page names ${main.href} as its main address, so search engines list that one and not this`);
  }

  const title = later.title || sent.title;
  if (!title) problems.push('there is no title to show in the results. Add <title>...</title>');
  else if (LEFT_OVER.test(title)) problems.push(`the title is still "${title}", which the tool that began this project wrote`);

  for (const map of new Set(rules.maps.slice(0, MOST_MAPS))) {
    if (!URL.canParse(map)) problems.push(`the map of the site in robots.txt needs its full address, and is "${map.slice(0, 80)}"`);
    else if (isLocal(map) && !isLocal(page)) problems.push(`robots.txt names ${map} as the map of the site, which only works on the computer of whoever made it`);
    else {
      const { pathname, search } = new URL(map);
      const { status, error } = await ask(isLocal(page) ? new URL(pathname + search, page).href : map);
      if (error || status !== 200) problems.push(`the map of the site ${map}, which robots.txt names, ${error ? `does not answer: ${error}` : `answers ${status}`}`);
    }
  }
  return { problems, title };
}
