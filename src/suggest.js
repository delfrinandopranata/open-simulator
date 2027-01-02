/** The steps that fit what is on a page, for the step and the command `suggest`. */

const MOST_HEADS = 4;
const MOST_DIALOGS = 3;
const MOST_SUMS = 3;
const MOST_HOVERS = 3;
const MOST_EXPANDS = 3;
const MOST_MENUS = 3;
const MOST_RANGES = 2;
const MOST_SWITCHES = 2;

/** The first letters of what a field suggests, which bring the same suggestion again. */
export const lettersToType = (suggestion = '') => suggestion.match(/[\p{L}\p{N}]{3}/u)?.[0];

/** A word of one entry that few others hold, so that a search for it has something to leave out. */
export function wordToFind(lists) {
  const [longest] = [...lists].sort((a, b) => b.entries.length - a.entries.length);
  const entries = longest?.entries.map(({ text }) => text) ?? [];
  if (entries.length < 2) return undefined;
  const words = (text) => text.match(/\p{L}{4,}/gu) ?? [];
  for (const entry of entries) {
    const word = words(entry).find((one) => entries.filter((other) => other.toLowerCase().includes(one.toLowerCase())).length <= entries.length / 2);
    if (word) return word;
  }
  return undefined;
}

/** The first filter whose name stands in some entries of the longest list, and not in all of them. */
export function filterToTry(filters = [], lists = []) {
  const [longest] = [...lists].sort((a, b) => b.entries.length - a.entries.length);
  const entries = longest?.entries.map(({ text }) => text.toLowerCase()) ?? [];
  const wordsOf = (text) => ` ${text.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ') ?? ''} `;
  return filters.find(({ name }) => {
    const word = wordsOf(name);
    if (!word.trim() || entries.includes(name.toLowerCase())) return false; // that is the entry itself
    const some = entries.filter((text) => wordsOf(text).includes(word)).length;
    return some > 1 && some < entries.length;
  });
}

/** What to try with what is here, each with a few words on what it is about. What sends something comes last. */
export function stepsFor({ search, typing, next, filters, heads, sorted = [], dialogs, forms, links, area, hasAgo, hasSpoken, hasDates, hasData, hasJumps, hasRight, hasBars, hasTrackers, hasStorage, hasScroll, hasFonts, hasContacts, hasCopied, hasTraps, hasServed, hasModules, hasDrawn, isPhone, hasNotch, lists, cards = [], sums = [], picks = [], hovers = [], expands = [], menus = [], exports: file, slides, tabs, limits, hasPeople, hasListeners, decimals, writes, shows, pastes, fills, selectAll, switches = [], stepper, counts, ranges = [], consent, language }) {
  const word = search && wordToFind(lists);
  const filter = filterToTry(filters, lists);
  /** What changes a text on the page when it is tapped. */
  const changes = stepper ?? expands[0] ?? tabs ?? dialogs[0] ?? area;
  return [
    // The question about cookies lies over the rest.
    consent && { step: { assertConsent: consent }, about: `the question about cookies that "${consent.text}" refuses` },
    word && { step: { assertSearch: { text: word, into: search.name ?? { id: search.id } } }, about: `the search field "${search.name ?? search.id}"` },
    ...heads.slice(0, MOST_HEADS).map((text) => ({ step: { assertSorts: { text, exact: true } }, about: `the column "${text}"`, ...(!sorted.includes(text) && { isGuess: true }) })),
    next && { step: { assertPages: { text: next, exact: true } }, about: `the list behind "${next}"` },
    filter && { step: { assertFilters: { steps: [filter.list ? { select: { text: filter.list, option: filter.name } } : { tap: { text: filter.name, exact: true } }], shows: filter.name } }, about: `the filter "${filter.name}"`, isGuess: true },
    file && { step: { assertExports: { text: file, exact: true } }, about: `the file behind "${file}"` },
    ...sums.slice(0, MOST_SUMS).map((sum) => ({ step: { assertAddsUp: sum }, about: `the sum "${sum.text}"`, isGuess: true })),
    links[0] && { step: { assertBack: [{ tap: { text: links[0], exact: true } }] }, about: `the way back from "${links[0]}"` },
    (cards[0] ?? links[0]) && { step: { assertNewTab: { text: cards[0] ?? links[0], exact: true } }, about: `"${cards[0] ?? links[0]}" in a new tab` },
    (area ?? links[0]) && { step: { assertArrives: { text: area ?? links[0], exact: true } }, about: `the page that "${area ?? links[0]}" leads to` },
    (area ?? links[0]) && { step: { assertNewVersion: [{ tap: { text: area ?? links[0], exact: true } }] }, about: `"${area ?? links[0]}" in a tab from before a release` },
    hasJumps && { step: 'assertJumps', about: 'the links to parts of the page' },
    hasSpoken && { step: 'assertVoiceControl', about: 'the buttons for people who steer with their voice' },
    hasRight && { step: 'assertRightToLeft', about: 'the page from right to left' },
    hasBars && { step: 'assertBars', about: 'the bars that stay in their place' },
    hasDrawn && { step: 'assertHighContrast', about: 'the page in a contrast theme of Windows' },
    isPhone && { step: 'assertFullHeight', about: 'the page under the address bar of a phone' },
    isPhone && hasNotch && { step: 'assertNotch', about: 'the page under the camera and the home bar of a phone' },
    hasScroll && { step: 'assertScrollbars', about: 'the page beside scrollbars as on Windows' },
    hasFonts && { step: 'assertFonts', about: 'the page without its fonts' },
    hasContacts && { step: 'assertContacts', about: 'the phone numbers and mail addresses' },
    hasCopied && { step: 'assertSelectable', about: 'the numbers and codes that people copy' },
    hasTraps && { step: 'assertScrolls', about: 'the way past maps, frames and boxes' },
    hasServed && { step: 'assertHydrates', about: 'the page while its scripts are late' },
    hasModules && { step: 'assertOldBrowser', about: 'the page in older browsers' },
    hasStorage && { step: 'assertWorksWithoutStorage', about: 'the page without storage' },
    changes && { step: { assertBrowserTranslates: [{ tap: { text: changes, exact: true } }] }, about: `"${changes}" while the browser translates the page` },
    hasTrackers && { step: 'assertAdBlocker', about: 'the page without its trackers' },
    ...dialogs.slice(0, MOST_DIALOGS).map((text) => ({ step: { assertDialog: { text, exact: true } }, about: `the dialog behind "${text}"` })),
    ...menus.slice(0, MOST_MENUS).map((text) => ({ step: { assertMenu: { text, exact: true } }, about: `the menu behind "${text}"` })),
    slides && { step: { assertSlides: { text: slides, exact: true } }, about: `the carousel that "${slides}" turns` },
    tabs && { step: { assertTabs: { text: tabs, exact: true } }, about: `the tab "${tabs}"` },
    ...expands.slice(0, MOST_EXPANDS).map((text) => ({ step: { assertExpands: { text, exact: true } }, about: `what opens at "${text}"` })),
    selectAll && { step: { assertSelectsAll: selectAll }, about: 'the box that ticks all entries' },
    ...ranges.slice(0, MOST_RANGES).map((text) => ({ step: { assertRange: { text, exact: true } }, about: `the slider "${text}"` })),
    stepper && { step: { assertStepper: { text: stepper, exact: true, least: 1 } }, about: `the amount that "${stepper}" makes larger` },
    counts && { step: 'assertCountdown', about: 'the countdown' },
    ...switches.slice(0, MOST_SWITCHES).map((text) => ({ step: { assertSwitch: { text, exact: true } }, about: `the switch "${text}"` })),
    ...picks.map(({ into, text }) => ({ step: { assertPicks: { text, into } }, about: `the suggestions in "${into.id ?? into}"` })),
    ...hovers.slice(0, MOST_HOVERS).map((text) => ({ step: { assertHover: { text, exact: true } }, about: `what comes up at "${text}"`, isGuess: true })),
    hasData && { step: 'assertAsksOnce', about: 'how often it asks for data' },
    hasData && { step: 'assertLoading', about: 'what it says while data is on the way' },
    hasData && { step: 'assertCopes', about: 'other data than today' },
    hasData && { step: 'assertHandlesErrors', about: 'a server that fails' },
    hasAgo && { step: 'assertWrongClock', about: 'how long ago something was, on a device with a wrong clock' },
    hasDates && { step: 'assertSameDay', about: 'the dates' },
    typing && { step: 'assertTyping', about: 'the text fields' },
    limits && { step: 'assertLimits', about: 'the longest texts that fields take' },
    hasListeners && { step: 'assertNoSnooping', about: 'who gets what is typed before it is sent' },
    hasPeople && { step: 'assertNames', about: 'the fields for names and mail addresses' },
    decimals && { step: { assertDecimals: { text: decimals, exact: true } }, about: `amounts in "${decimals}"` },
    writes && { step: { assertComposes: { text: writes, exact: true } }, about: `Japanese in "${writes}"` },
    shows && { step: 'assertShowsPassword', about: 'the button that shows the password' },
    pastes && { step: 'assertPastes', about: 'the fields that people paste into' },
    fills && { step: 'assertAutofills', about: 'what the browser fills in' },
    ...[...new Set(forms)].map((text) => ({ step: { assertEnter: { text, exact: true } }, about: `the Enter key in the form that "${text}" sends` })),
    ...[...new Set(forms)].map((text) => ({ step: { assertExplains: { text, exact: true } }, about: `the form that "${text}" sends, while it is empty` })),
    language && { step: { assertKeepsLanguage: [{ tap: { text: language, exact: true } }] }, about: `the choice of "${language}"`, isGuess: true },
  ].filter(Boolean);
}

/** The steps that `suggest` tries, for its `without`. */
export const SUGGESTED = ['assertConsent', 'assertSearch', 'assertSorts', 'assertPages', 'assertFilters', 'assertExports', 'assertAddsUp', 'assertBack', 'assertNewTab', 'assertArrives', 'assertNewVersion', 'assertJumps', 'assertVoiceControl', 'assertRightToLeft', 'assertBars', 'assertHighContrast', 'assertFullHeight', 'assertNotch', 'assertAdBlocker', 'assertScrollbars', 'assertFonts', 'assertContacts', 'assertSelectable', 'assertScrolls', 'assertHydrates', 'assertOldBrowser', 'assertWorksWithoutStorage', 'assertBrowserTranslates', 'assertDialog', 'assertMenu', 'assertSlides', 'assertTabs', 'assertExpands', 'assertSelectsAll', 'assertRange', 'assertStepper', 'assertCountdown', 'assertSwitch', 'assertPicks', 'assertHover', 'assertAsksOnce', 'assertLoading', 'assertCopes', 'assertHandlesErrors', 'assertWrongClock', 'assertSameDay', 'assertTyping', 'assertLimits', 'assertNoSnooping', 'assertNames', 'assertDecimals', 'assertComposes', 'assertShowsPassword', 'assertPastes', 'assertAutofills', 'assertEnter', 'assertExplains', 'assertKeepsLanguage'];
/** Those that other browsers cannot do. */
const CHROMIUM_ONLY = ['assertComposes', 'assertHighContrast', 'assertNewTab', 'assertNotch', 'assertScrollbars', 'assertScrolls'];
export const SUGGESTED_FILE = 'suggested.yaml';

/** What says that a step does not fit this page after all, and not that something is broken. */
const NO_FIT = /did not change the language|so Enter can send nothing either|so there is nowhere to press Enter|leads to no other page, since|not on screen|no text on the page changes with these steps|takes no text after a tap|matches \d+ elements|no text field to (type|paste) into|no text field here with a counter|no field here that a browser fills in|nothing comes up when the pointer|nothing opens after a tap|no other slide shows after a tap|so this is no carousel|no download started within|reads no other|no menu opens after a tap|opens a dialog and no menu|no menu opens on this one|is no tab: nothing|the page shows the same after a tap on|the tap leads to another page|nothing is suggested when|the suggestions for "|is not the head of a column|fewer than three different values|no list changes after|was not found again|the search does not find|no field belongs to|the page took the form|covered by|steps lead nowhere|is no box to tick|no entry with a box to tick|nothing changes at|so it is no switch|leads to no other page, so there is nothing|sends a form, so people|no field here for a name|no empty field here for a name|has no room for an amount|no amount beside|no button that shows the password|so this is no button for an amount|no countdown on the page|none counts down/;
/** A tap on the head of a column can also open a menu, so only a head with aria-sort says that it sorts. */
const NO_ORDER = /nothing moves after a tap on it/;
/** A button with a word of the entries can also do something else than filter by it. Then most entries do not hold it. */
const NO_FILTER = /no list on the page changes|As most entries do not hold it/;
/** A title is not what was looked for, and a button that is a picture can go without a tooltip. */
const NO_TIP = /stands only in a title attribute/;
/** What a step says that passed because there was nothing for it. */
const NOTHING_TO_DO = /keep Enter for themselves|so there is nothing to scroll|could catch the finger or the wheel|that people would copy|loads no script, so nothing|sends an empty page that scripts fill|is a page of its own, which browsers|asks for no data|brings no fonts of its own|that a contrast theme could hide|nothing here goes by the height of a phone|asks for nothing that ad blockers stop|asks for nothing that the browser keeps|asks browsers not to translate it|load no further part of the app|kept all further parts|no bar stays in its place|holds no (list and no )?text/;
const MAX_LINES = 6;

const nameOf = (step) => (typeof step === 'string' ? step : Object.keys(step)[0]);
/** What a step has to find on the page first, for the `scrollTo` before it. */
function placeOf(step) {
  const what = typeof step === 'string' ? {} : Object.values(step)[0];
  const first = Array.isArray(what) ? what[0] : what.steps?.[0];
  if (first) return placeOf(first);
  const { into, text, exact } = what;
  if (into) return typeof into === 'string' ? { text: into } : into;
  return text && { text, ...(exact && { exact }) };
}
/** What looks at each request as it starts, so one that was held back says as much. */
const HEARD_ANYWAY = new Set(['assertNoSnooping']);

/** A step in one line, as a flow can hold it. */
const written = (step) => (typeof step === 'string' ? step : `${nameOf(step)}: ${JSON.stringify(Object.values(step)[0])}`);

/**
 * Look at the page that is open, and try each step that fits it on the page as it is when it is opened anew.
 * `look` tells what is there, `open` goes to an address, `reach` scrolls to what is further down and tells
 * whether it had to, `run` does one step and `heldBack` counts the requests that were stopped.
 */
export async function suggestSteps({ without = [] }, { address, engine = 'chromium', look, open, reach, run, heldBack, signal }) {
  await open(address);
  const steps = stepsFor(await look()).filter(({ step }) => !without.includes(nameOf(step)) && (engine === 'chromium' || !CHROMIUM_ONLY.includes(nameOf(step))));
  const good = [];
  const bad = [];
  const held = [];
  for (const [i, one] of steps.entries()) {
    signal?.throwIfAborted();
    if (i) await open(address);
    const place = placeOf(one.step);
    if (place && (await reach?.(place))) one.lead = [{ scrollTo: place }];
    const before = heldBack();
    let error;
    let text;
    try {
      ({ text } = (await run(one.step)) ?? {});
    } catch (err) {
      if (signal?.aborted || err.name === 'UsageError') throw err;
      error = err.message;
    }
    // Without the answer of the server, nobody knows what the page would have done.
    if (heldBack() > before && !HEARD_ANYWAY.has(nameOf(one.step))) held.push(one);
    else if (error === undefined) NOTHING_TO_DO.test(text) || good.push(one);
    else if (!NO_FIT.test(error.split('\n')[0]) && !(one.isGuess && (NO_ORDER.test(error) || NO_FILTER.test(error) || NO_TIP.test(error)))) bad.push({ ...one, error });
  }
  await open(address);
  if (!good.length && !bad.length) return { text: held.length ? sayHeld(held).join('\n') : 'nothing here that these steps could try. Open a page with a list, a form, a search or a dialog first' };
  const parts = bad.map(({ about, error }, i) => {
    const all = error.split('\n');
    const shown = all.length > MAX_LINES + 1 ? [...all.slice(0, MAX_LINES), `... and ${all.length - MAX_LINES} more lines`] : all;
    return `${i + 1}. ${about}: ${shown.join('\n   ')}`;
  });
  const works = good.length ? ['these work:', ...good.map(({ step }) => `- ${written(step)}`)] : [];
  const flow = { failing: bad.length, count: good.length + bad.length, steps: [...good, ...bad].flatMap(({ step, lead = [] }) => [...opening(address), ...lead, step]) };
  const rest = [...works, ...sayHeld(held)];
  if (!bad.length) return { text: rest.join('\n'), flow };
  throw Object.assign(new Error([`${bad.length} of ${good.length + bad.length} ${bad.length === 1 ? 'does' : 'do'} not work:`, ...parts, ...rest].join('\n')), { flow });
}

/** The steps that bring a page back as it was. A browser that is on an address with a # already loads nothing. */
export const opening = (address) => [{ open: address }, ...(address.includes('#') ? ['reload'] : [])];

const sayHeld = (held) => (held.length ? ['not tried to the end, because it would send something to the server. To let it, set send: true:', ...held.map(({ step }) => `- ${written(step)}`)] : []);
