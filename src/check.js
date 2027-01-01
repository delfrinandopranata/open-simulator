/** All checks of a page or a screen that need no settings, for the step and the command `check`. */

import { compareKnown, entryOf } from './findings.js';

/** The order matters: how fast the page showed comes first, and what moves the focus last. The third word is what a page has to have for it. */
const CHECKS = [
  ['assertFast', 'Speed'],
  ['assertNoErrors', 'Errors'],
  ['assertLight', 'Size'],
  ['assertFits', 'Layout'],
  ['assertPictures', 'Pictures'],
  ['assertCleanText', 'Texts'],
  ['assertLabels', 'Names for screen readers'],
  ['assertScreenReader', 'Screen readers'],
  ['assertContrast', 'Contrast'],
  ['assertLinksShow', 'Looks of links'],
  ['assertTapSize', 'Size of buttons'],
  ['assertFields', 'Fields'],
  ['assertCalm', 'Motion'],
  ['assertLinks', 'Links'],
  ['assertSecure', 'Accounts'],
  ['assertNoSecrets', 'Keys'],
  ['assertNoTracking', 'Tracking'],
  ['assertFindable', 'Search engines'],
  ['assertPreview', 'Preview when shared'],
  ['assertPrints', 'Paper'],
  ['assertInstallable', 'Installing', 'manifest'],
  ['assertWorksOffline', 'Without a network', 'worker'],
  ['assertHandlesErrors', 'When the server fails'],
  ['assertKeyboard', 'Keyboard'],
];
export const CHECK_NAMES = CHECKS.map(([action]) => action);
/** How many lines of each check the list shows. The check alone shows all. */
const MAX_LINES = 8;

/** How many pages can be checked at most, and how many the end of the list names. */
export const MOST_PAGES = 100;
const MAX_NAMED = 10;
/** The last line of some checks, which says what to do. */
const ADVICE = /^(Make (the|each|a new)|Give (each|:focus-visible)|Underline the|Start them|Use a <button>|Let Tab) /;
/** How many more of the same there are, which differs from page to page. */
const COUNTED = /, and \d+ more (like it|in these colors)$/;
/** The end of a list that was cut. */
const CUT = /^\.\.\. and (\d+) more/;

const shorten = (action, message) => {
  const lines = message.split('\n');
  const more = lines.length - MAX_LINES;
  return (more > 1 ? [...lines.slice(0, MAX_LINES), `... and ${more} more lines. The step ${action} alone shows them`] : lines).map((line, i) => (i ? `   ${line}` : line)).join('\n');
};

/** Run them all with `run`, which does one step. Those that this device or page does not have are left out and named. */
async function checkPage({ without = [], except }, { run, has, canRun, signal }) {
  const failed = [];
  const passed = [];
  const left = [];
  const since = Date.now(); // so that the checks do not all wait for the same things to come to rest
  for (const [action, topic, needs] of CHECKS) {
    if (without.includes(action)) continue;
    signal?.throwIfAborted();
    if (!canRun(action) || (needs && !(await has(needs)))) {
      left.push(action);
      continue;
    }
    try {
      await run(action, except, since);
      passed.push(action);
    } catch (err) {
      if (signal?.aborted) throw err;
      // The engine or the device cannot do this one, or it is about strangers and the page is for people who signed in.
      if (err.name === 'UsageError' || err.isPrivate) left.push(action);
      else failed.push({ action, topic, message: err.message });
    }
  }
  return { failed, passed, left };
}

/** What a check found: a line for each problem, and what to do about them. A message of one line is the problem itself. */
function linesOf(message) {
  const [summary, ...rest] = message.split('\n');
  const all = rest.length ? rest : [summary];
  return { summary: rest.length ? summary : '', lines: all.filter((line) => !ADVICE.test(line)), advice: all.filter((line) => ADVICE.test(line)) };
}

/** A problem as the list of known ones holds it. */
const problemOf = (action, line) => `${action}: ${entryOf(line.trim().replace(COUNTED, ''))}`;

/** Compare what was found, as [action, line], with the list of known problems. `ran` are the checks that looked, and `isWhole` says whether they saw all pages. */
function sortOut(known, found, { ran, isWhole }) {
  const problems = [...new Set(found.map(([action, line]) => problemOf(action, line)))];
  const { isKnown, gone, notes } = compareKnown(known, problems);
  const passed = problems.filter(isKnown).length;
  return {
    problems,
    isNew: (action, line) => !isKnown(problemOf(action, line)),
    notes: notes({ passed, found: problems.length - passed, gone: isWhole ? gone.filter((line) => ran.includes(line.split(':')[0])) : [] }),
  };
}

const inOrder = (actions) => CHECK_NAMES.filter((name) => actions.has(name));
const listed = (lines) => lines.map((line, i) => `${i + 1}. ${line}`).join('\n');
const endOf = (passed, left) => [passed.length && `passed: ${passed.join(', ')}`, left.length && `not for this page or device: ${left.join(', ')}`].filter(Boolean);

/** Check the page that is open and, with `pages`, as many of its site as this says. `known` is the list of problems to pass over. `links` tells where a page leads, `mapped` what the map of the site names, and `open` goes to a page. */
export async function checkAll({ pages = 1, known, ...step }, { here, links, mapped, open, ...tools }) {
  if (pages === 1) {
    const { failed, passed, left } = await checkPage(step, tools);
    const parts = failed.map((one) => ({ ...one, ...linesOf(one.message) }));
    const { problems, isNew, notes } = sortOut(known, parts.flatMap(({ action, lines }) => lines.map((line) => [action, line])), { ran: [...passed, ...failed.map(({ action }) => action)], isWhole: true });
    const rest = [...notes, ...endOf(passed, left)];
    const said = parts.flatMap(({ action, topic, message, lines, advice }) => {
      const fresh = lines.filter((line) => isNew(action, line));
      if (!fresh.length) return [];
      const shown = fresh.length === lines.length ? message : [`${fresh.length} of ${lines.length} ${fresh.length === 1 ? 'is' : 'are'} new:`, ...fresh, ...advice].join('\n');
      return [`${topic} (${action}): ${shorten(action, shown)}`];
    });
    if (!said.length) return { text: rest.join('\n') };
    const count = said.length === 1 ? '1 check' : `${said.length} checks`;
    throw Object.assign(new Error(`${count} of ${failed.length + passed.length} failed:\n${listed(said)}${rest.length ? `\n${rest.join('\n')}` : ''}`), { problems });
  }

  const start = await here();
  const waiting = [start];
  const queued = new Set(waiting);
  const others = await mapped(); // for pages that no link leads to, so they come last
  const seen = []; // the path of each page that was checked
  const broken = new Map(); // of each check, its lines with the pages that have them
  const [passed, left] = [new Set(), new Set()];
  const lost = [];
  while (seen.length < pages) {
    if (!waiting.length) {
      const next = others.find((page) => !queued.has(page));
      if (!next) break;
      queued.add(next);
      waiting.push(next);
    }
    const address = waiting.shift();
    const { pathname, search } = new URL(address);
    const path = pathname + search;
    if (address !== start || seen.length) {
      try {
        await open(address);
      } catch (err) {
        if (tools.signal?.aborted) throw err;
        lost.push(`${path} did not open: ${err.message.split('\n')[0]}`);
        continue;
      }
      // It can lead on to a page that was checked already, or to another site.
      const now = await here();
      if (now !== address && (queued.has(now) || new URL(now).origin !== new URL(start).origin)) continue;
      queued.add(now);
    }
    seen.push(path);
    // This one watches a page for ten seconds, and the pages of a site move alike.
    const without = [...(step.without ?? []), ...(seen.length > 1 ? ['assertCalm'] : [])];
    const found = await checkPage({ ...step, without }, tools);
    for (const action of found.passed) passed.add(action);
    for (const action of found.left) left.add(action);
    for (const { action, message } of found.failed) {
      const lines = broken.get(action) ?? broken.set(action, new Map()).get(action);
      const { lines: found, advice } = linesOf(message);
      for (const line of [...found, ...advice]) {
        // The same button stands elsewhere on a page with a longer text.
        const key = line.replace(/ at -?\d+,-?\d+/, '').replace(COUNTED, '');
        lines.set(key, new Set([...(lines.get(key) ?? []), path]));
      }
    }
    for (const link of await links()) if (!queued.has(link)) waiting.push(link) && queued.add(link);
  }
  waiting.push(...others.filter((page) => !queued.has(page)));
  if (await here() !== start) await open(start);

  const count = seen.length === 1 ? '1 page' : `${seen.length} pages`;
  const where = `checked ${count}: ${seen.slice(0, MAX_NAMED).join(', ')}${seen.length > MAX_NAMED ? ` and ${seen.length - MAX_NAMED} more` : ''}`;
  const more = waiting.length ? [`${waiting.length} more ${waiting.length === 1 ? 'page was' : 'pages were'} found and not checked`] : [];
  const ran = [...new Set([...passed, ...broken.keys()])];
  const found = [...broken].flatMap(([action, lines]) => [...lines.keys()].filter((line) => !ADVICE.test(line)).map((line) => [action, line]));
  const { problems, isNew, notes } = sortOut(known, found, { ran, isWhole: !waiting.length && !lost.length });
  const isBroken = (action) => found.some(([of, line]) => of === action && isNew(action, line));
  const failing = CHECKS.filter(([action]) => isBroken(action));
  const fine = inOrder(new Set([...passed].filter((name) => !broken.has(name))));
  const rest = [where, ...more, ...notes, ...endOf(fine, inOrder(new Set([...left].filter((name) => !ran.includes(name)))))];
  if (!failing.length && !lost.length) return { text: rest.join('\n') };
  const topics = failing.map(([action, topic]) => {
    // What is on the most pages comes first: one change mends it everywhere. Advice is the same everywhere and goes last.
    const all = [...broken.get(action)];
    const said = all.map(([line]) => line).filter((line) => ADVICE.test(line));
    const advice = said.filter((line) => !said.some((other) => other !== line && other.includes(line)));
    const fresh = all.filter(([line]) => !ADVICE.test(line) && isNew(action, line));
    const lines = fresh.filter(([line]) => !CUT.test(line)).sort(([, one], [, other]) => other.size - one.size);
    const shown = lines.slice(0, MAX_LINES).map(([line, on]) => `   ${line} (${on.size === seen.length && on.size > 1 ? 'every page' : on.size === 1 ? [...on][0] : `${on.size} pages, such as ${[...on][0]}`})`);
    const hidden = fresh.reduce((sum, [line, on]) => sum + Number(CUT.exec(line)?.[1] ?? 0) * on.size, Math.max(lines.length - MAX_LINES, 0));
    return [`${topic} (${action}):`, ...shown, ...(hidden ? [`   ... and ${hidden} more`] : []), ...advice.map((line) => `   ${line}`)].join('\n');
  });
  const failed = failing.length === 1 ? '1 check' : `${failing.length} checks`;
  const text = [`${failed} of ${broken.size + fine.length} failed on ${count}:`, listed([...topics, ...(lost.length ? [`Pages:\n${lost.map((line) => `   ${line}`).join('\n')}`] : [])]), ...rest].join('\n');
  throw Object.assign(new Error(text), { problems });
}
