/**
 * Every driver reports the screen as a flat list of
 * `{text, id, role, x, y, width, height}` in the units its own taps use.
 * A driver that can tell also sets `coveredBy` on an element that something else hides, `disabled` on one that
 * ignores taps, `reacts` on one that is made for taps, `names` on a text that only names a field, `states`, a list of words such as "checked", and
 * `aim`, where a tap has to go if not to the middle. An entry with `part`, a list of words, is no element but a part of a
 * page that `inside` can name and `has` can find. `takes` is "text" on a field to type into and "option" on a list to choose
 * from, and on their labels. `opens` stands on a list that the page draws itself. `untied` stands on a label that belongs to no field. `labelled` stands on such a field that has a name of its own,
 * and `hushed` where only screen readers get to know that name. `isNative` stands on an option of a list of the browser's own.
 * `unseen` stands on words that name a field and that nobody sees now, as those that an empty field showed. Only a step that looks for a field finds it by them.
 * `wheels` counts the wheels that an iPhone shows in it, whose words nobody tells.
 * `shutBy` names an open menu that takes all taps from the page, also from this element. `atEnd` stands on a field that lies at the end of its line, however far from its words.
 */
const area = (e) => e.width * e.height;
/** The size with the part that is out of sight. Otherwise the last row of a list, of which little shows, would be the smallest. */
const size = (e) => e.whole ?? area(e);
const isMostlyHidden = (e) => area(e) < size(e) / 2;
// Marks that nobody sees: where a word may break, and which way text runs. iPhones put them around names.
const INVISIBLE = /[\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;
/** Text as it looks. An é can be one sign or two. Prices and dates often hold a space that does not break, and a line break looks like a space too. */
export const seen = (text) => text.normalize().replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
// Android writes "Don’t allow" with a curly apostrophe and pages write "Loading…" and "1 – 2", and nobody types it that way.
export const plain = (text) => seen(text).toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/[‐‑‒–—−]/g, '-');
/** The same without its small pictures, such as the flag before a country. */
export const bare = (text) => plain(text.replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0f]/gu, ''));
const label = (e) => plain(e.text);

/** A pattern for a whole text, in capital letters or not. Throws where it is no regular expression. */
export const wholeText = (pattern) => new RegExp(`^(?:${pattern})$`, 'is');

/** A text as a pattern that fits nothing else. */
export const literally = (text) => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

/** The same step with remembered texts in the place of `${name}`. Names that nobody remembered stay as they are. */
export function recall(value, remembered, field) {
  if (Array.isArray(value)) return value.map((v) => recall(v, remembered, field));
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, recall(v, remembered, k)]));
  if (typeof value !== 'string') return value;
  return value.replace(/\$\{(\w+)\}/g, (as, name) => (remembered.has(name) ? (/^(matches|idMatches)$/.test(field) ? literally(remembered.get(name)) : remembered.get(name)) : as));
}

/** The kinds of elements that a step can ask for, as pages, iPhones and Android call them. A field to press such as "Submit" is an `input` on a page. */
const KINDS = {
  button: (e) => /^(?!radio).*button$|^summary$/i.test(e.role) || (e.role === 'input' && !e.takes && !e.opens && !e.states),
  link: (e) => /^(a|link)$/i.test(e.role),
};
export const ROLES = Object.keys(KINDS);

const hasOwnName = ({ text, id, matches, idMatches }) => Boolean(text || id || matches || idMatches);
const hasName = (selector) => hasOwnName(selector) || Boolean(selector.has);
/** Whether a selector names an element, rather than a position. A control without a name can be the closest one beside words. */
export const isNamed = (selector) => hasName(selector) || Boolean(selector.leftOf || selector.rightOf || (selector.role && ['near', ...PLACES].some((place) => selector[place])));

/** Whether a label holds a text only as a part of a longer number, such as "Row 2" in "Row 29". */
export function cutsNumber(text, words) {
  if (!text || !/^\d|\d$/.test(plain(text)) || !plain(words).includes(plain(text))) return false;
  return !new RegExp(`${/^\d/.test(plain(text)) ? '(?<!\\d)' : ''}${literally(plain(text))}${/\d$/.test(plain(text)) ? '(?!\\d)' : ''}`).test(plain(words));
}

/** How much of a row has to show for a finger to hit it. */
const LOWEST_ROW = 16;
/** At which end of a list only the edge of this row shows, as in Flutter: "top", "bottom", or undefined. It touches a row like it that is far higher. */
export function edgeOf(e, elements) {
  if (!(e.height > 0 && e.height < LOWEST_ROW)) return undefined;
  const alike = elements.filter((o) => o.role === e.role && o.x === e.x && o.width === e.width && o.height > 2 * e.height);
  if (alike.some((o) => Math.abs(o.y - e.y - e.height) <= 1)) return 'top';
  return alike.some((o) => Math.abs(e.y - o.y - o.height) <= 1) ? 'bottom' : undefined;
}

/** What people tap, also as iPhones and Android call it. */
const TAPPED = /button$|^(a|input|textarea|select|link|checkbox|radio|switch|slider)$/i;

/** Where an element lies next to another one, by the upper left corners of both, as in Maestro. */
const BESIDE = {
  above: (e, mark) => e.y < mark.y,
  below: (e, mark) => e.y > mark.y,
  leftOf: (e, mark) => e.x < mark.x,
  rightOf: (e, mark) => e.x > mark.x,
};
/** The words that narrow a selector down to a part of the screen. */
export const PLACES = ['inside', 'has', ...Object.keys(BESIDE)];

/** All elements that fit (with a `field`, "text" or "option", those that take it where there are some), best first: whole text before part of it, whole words before parts of words, uncovered before covered, a control before its tooltip and the text that names it, small before large. */
export function matchElements(elements, { near, nth, ...selector }) {
  if (elements.some((e) => e.part) && !selector.inside && !selector.has) return matchElements(elements.filter((e) => !e.part), { near, nth, ...selector });
  // The first icon beside the words, the second one, and so on.
  if (!hasName(selector) && (selector.leftOf || selector.rightOf)) {
    const closest = distinctMatches(matchInPlace(elements, selector));
    return [closest.at(nth > 0 ? nth - 1 : (nth ?? 0))].filter(Boolean);
  }
  if (nth) {
    const all = distinctMatches(matchElements(elements, selector)).sort((a, b) => a.y - b.y || a.x - b.x);
    return [all.at(nth > 0 ? nth - 1 : nth)].filter(Boolean);
  }
  if (near) {
    const [mark] = matchElements(elements, near);
    return mark ? besideOrBelow(mark, matchElements(elements, selector).filter((e) => e !== mark)).slice(0, 1) : [];
  }
  if (PLACES.some((place) => selector[place])) return matchInPlace(elements, selector);
  const { text, id, exact, matches, idMatches, role, field } = selector;
  if (!field && elements.some((e) => e.unseen)) return matchElements(elements.filter((e) => !e.unseen), selector);
  const forStep = (list) => (field ? (fieldsOf(list, elements, field) ?? list) : list);
  const idPattern = idMatches && wholeText(idMatches);
  const candidates = elements.filter((e) => e.width > 0 && e.height > 0 && (!role || KINDS[role](e)) && (!id || idsOf(e).includes(id)) && (!idPattern || idsOf(e).some((own) => idPattern.test(own))));
  const uncoveredFirst = (a, b) => Boolean(a.coveredBy) - Boolean(b.coveredBy);
  if (!text && !matches) return forStep(candidates.sort(uncoveredFirst));
  const tooltipLast = (a, b) => Boolean(a.tooltip) - Boolean(b.tooltip);
  const nameLast = (a, b) => Boolean(a.names) - Boolean(b.names);
  // A tap on the label of a list only moves the focus there. A tap on the list opens it.
  const opens = (e) => Boolean(e.states?.some((state) => state === 'collapsed' || state === 'expanded'));
  const order = (list) => {
    const labelLast = (a, b) => (list.some(opens) ? (a.role === 'label') - (b.role === 'label') : 0);
    return list.sort((a, b) => uncoveredFirst(a, b) || tooltipLast(a, b) || nameLast(a, b) || labelLast(a, b) || size(a) - size(b) || isMostlyHidden(a) - isMostlyHidden(b));
  };
  if (matches) {
    const pattern = wholeText(matches);
    const itself = plain(matches); // "Total (3)" fits "Total (3)", although the brackets mean something else in a pattern
    return forStep(order(candidates.filter((e) => e.text && (pattern.test(seen(e.text)) || pattern.test(plain(e.text)) || label(e) === itself))));
  }
  if (exact) return forStep(order(candidates.filter((e) => seen(e.text) === seen(text))));
  const want = plain(text);
  const whole = order(candidates.filter((e) => label(e) === want));
  // "Row 2" means "Row 2, Milk" and not "Row 20".
  const inWords = new RegExp(`${/^[\p{L}\p{N}]/u.test(want) ? '(?<![\\p{L}\\p{N}])' : ''}${literally(want)}${/[\p{L}\p{N}]\p{M}*$/u.test(want) ? '(?![\\p{L}\\p{N}\\p{M}])' : ''}`, 'u');
  const part = () => {
    const [words, rest] = [[], []];
    for (const e of order(candidates.filter((other) => label(other).includes(want)))) (inWords.test(label(e)) ? words : rest).push(e);
    return { words, all: [...words, ...rest] };
  };
  // The field "Email address" is meant, and not the link "Email" at the top of the page.
  if (field) {
    const { words, all } = part();
    return fieldsOf(whole, elements, field) ?? fieldsOf(words, elements, field) ?? fieldsOf(all, elements, field) ?? (whole.length ? whole : all);
  }
  return whole.length ? whole : part().all;
}

// How iPhones and Android call what takes text.
const TEXT_FIELD = /^(SearchField|SecureTextField|TextArea|TextField|EditText|(Multi)?AutoCompleteTextView)$/;
const takes = (e, what) => e.takes === what || (what === 'option' && e.opens) || (what === 'text' && TEXT_FIELD.test(e.role));

/** The fields among the matches, or those that the matches stand beside. */
function fieldsOf(matches, elements, what) {
  const fields = matches.filter((e) => takes(e, what));
  if (!fields.length) fields.push(...matches.map((e) => !reacts(e) && e.text && fieldBeside(e, elements, what)).filter(Boolean));
  return fields.length ? fields : undefined;
}

// Hebrew, Arabic and their relatives.
const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

// The input of a box for tags and the knob of a slider are lower than what is drawn around them.
const SHORTEST_ROW = 24;

// The buttons of a text editor take several rows on a phone.
const TOOLBAR_HEIGHT = 240;

/** Where the box around a field begins, as far as what stands close before it on its line tells: the button for less, or tags chosen before. */
function startOf(field, elements) {
  const line = elements.filter((e) => !e.part && e.width > 0 && e.height <= 2 * field.height && center(e).y > field.y && center(e).y < field.y + field.height);
  let start = field.x;
  for (let before; (before = line.find((e) => e.x < start && e.x + e.width <= start + 1 && start - e.x - e.width <= field.height)); ) start = before.x;
  return start;
}

/** The field that words without any tie to it seem to name: after them on the same line, or right below them. A box around both counts too. */
function fieldBeside(words, elements, what) {
  // One box around the words and their field. A label without words is only for screen readers, as in the lists that cmdk draws.
  const all = elements.filter((e) => takes(e, what) && !e.labelled && (e.text || e.role !== 'label') && holds(words, center(e)));
  // Words under an open list belong to a field under it as well, and not to the one to search in that list.
  // The other way round, words in a dialog have nothing to do with the page behind it, which comes first in the list.
  const dialogs = words.coveredBy ? [] : elements.slice(0, elements.indexOf(words)).filter((e) => /dialog$/i.test(e.role) && holds(e, center(words)));
  const isBehind = (e) => Boolean(e.coveredBy) && dialogs.some((dialog) => elements.indexOf(e) < elements.indexOf(dialog) && holds(dialog, center(e)));
  const isApart = (e) => (words.coveredBy ? !e.coveredBy : isBehind(e));
  const within = all.filter((e) => !isBehind(e));
  if (within.length === 1 && !isApart(within[0])) return within[0];
  const leftwards = RIGHT_TO_LEFT.test(words.text);
  let best;
  for (const e of elements) {
    if (!takes(e, what) || e.role === 'label' || (e.labelled && !e.hushed) || isApart(e)) continue;
    const { y } = center(words);
    // The knob of a slider is often lower than the words, and not at their middle.
    const sameLine = (y >= e.y && y <= e.y + e.height) || (e.role === 'slider' && center(e).y >= words.y && center(e).y <= words.y + words.height);
    const gap = sameLine ? (leftwards ? words.x - e.x - e.width : e.x - words.x - words.width) : e.y - words.y - words.height;
    // The knob of a slider can be anywhere on its line.
    const isAlone = () => !elements.some((other) => other !== e && other !== words && !other.part && other.text && other.y < y && other.y + other.height > y && Math.min(words.x, e.x) < other.x && other.x + other.width < Math.max(words.x + words.width, e.x + e.width));
    // A list without any mark can stand between, as the words that it shows.
    const isNext = () => (what !== 'option' && !e.wheels) || !elements.some((b) => b !== e && b !== words && b.text && !b.part && b.y >= words.y + words.height - 1 && b.y + b.height <= e.y + 1 && b.x < words.x + words.width && words.x < b.x + b.width);
    const isClose = sameLine ? gap <= 3 * e.height || ((e.role === 'slider' || e.atEnd) && isAlone()) : gap >= 0 && gap <= Math.max(e.height, SHORTEST_ROW) && startOf(e, elements) < words.x + words.width && words.x < e.x + e.width && isNext();
    // Nobody sees a name for screen readers only, so the words right before such a field name it all the same.
    if (e.hushed && sameLine && !isAlone()) continue;
    // The words can be as wide as the page, so the row counts first, and then where both begin.
    const rank = [sameLine ? 0 : 1, Math.round(gap), Math.abs(leftwards ? e.x + e.width - words.x - words.width : e.x - words.x)];
    const difference = best && rank.map((r, i) => r - best.rank[i]).find(Boolean);
    // Bootstrap lays the frame of a field over that of the words before it.
    if (gap >= (sameLine ? -2 : 0) && isClose && (!best || difference < 0)) best = { e, rank };
  }
  // One below them can belong to something else, but then the one after it is not theirs either.
  if (best?.e.hushed && best.rank[0]) best = undefined;
  return best?.e ?? (within.length === 1 ? within[0] : what === 'text' ? editorBelow(words, elements) : undefined);
}

/** The text editor whose buttons stand between it and the words above, as "Description", then bold, italic and lists, then the text. */
function editorBelow(words, elements) {
  const bottom = words.y + words.height;
  const isUnder = (e, other) => e.x < other.x + other.width && other.x < e.x + e.width;
  const [editor] = elements.filter((e) => takes(e, 'text') && e.role !== 'label' && e.y >= bottom && isUnder(e, words)).sort((a, b) => a.y - b.y);
  // An editor can have a name of its own that says no more than "Rich Text Editor", as in CKEditor.
  if (!editor || /^(input|searchbox|combobox|spinbutton)$/.test(editor.role) || (editor.labelled && editor.role !== 'textbox') || editor.y - bottom > TOOLBAR_HEIGHT) return undefined;
  const between = elements.filter((e) => e !== words && !e.part && /[\p{L}\p{N}]/u.test(e.text) && center(e).y > bottom && center(e).y < editor.y && isUnder(e, editor));
  const controls = between.filter(reacts);
  const isAround = (e) => controls.filter((control) => holds(e, center(control))).length > 1;
  return controls.length > 2 && between.every((e) => reacts(e) || isAround(e)) ? editor : undefined;
}

/** The parts of a page with these words in them, or with this name. */
function partsWith(elements, { text, matches, exact }) {
  const pattern = matches && wholeText(matches);
  const want = text && plain(text);
  const fits = (words) => (pattern ? pattern.test(words) : exact ? seen(words) === seen(text) : plain(words).includes(want));
  return pattern || want ? elements.filter((e) => e.part?.some(fits)) : [];
}

const fitsIn = (outer, e) => outer !== e && !e.part && area(outer) >= area(e) && holds(outer, center(e));

/** Those of `outers` that have what `mark` names in them. One with a name of its own can also say the words itself, as an iPhone does for a whole row. */
function holdersOf(outers, elements, mark, isNamed) {
  const isLoose = mark.text && !mark.exact && !mark.nth && !mark.near;
  let rest = elements;
  for (;;) {
    const found = matchElements(rest, mark);
    const holders = outers.flatMap((outer) => {
      const held = found.filter((e) => (isNamed && e === outer) || fitsIn(outer, e));
      if (!held.length) return [];
      // A part of a page does not tell what lies over it, but what it holds does.
      const coveredBy = outer.part && held.every((e) => e.coveredBy) && held[0].coveredBy;
      return [coveredBy ? { ...outer, coveredBy } : outer];
    });
    if (holders.length || !found.length || !isLoose) return holders;
    // "Milk" alone stands elsewhere, and the row that is meant says "Milk, 2 bottles".
    rest = rest.filter((e) => !found.includes(e));
  }
}

/** The elements that have all of `marks` in them. Without a name to go by, the smallest around each, and not also the list and the page around that. */
function matchHolders(elements, marks, { text, id, exact, matches, idMatches, role }) {
  const own = { text, id, exact, matches, idMatches, role };
  const isNamed = hasOwnName(own) || Boolean(role);
  const seenOnes = elements.filter((e) => !e.unseen);
  let outers = seenOnes.filter((e) => (isNamed ? matchElements([e], own).length : e.width > 0 && e.height > 0));
  for (const mark of marks) outers = holdersOf(outers, seenOnes, mark, isNamed);
  if (isNamed) return outers;
  return distinctMatches(outers.sort((a, b) => area(a) - area(b))).map(({ part, ...e }) => e);
}

/** Those in the wanted part of the screen. Next to something, the closest come first. */
function matchInPlace(elements, { inside, has, above, below, leftOf, rightOf, ...selector }) {
  let some = elements;
  if (has) some = matchHolders(elements, [has].flat(), selector);
  if (inside) {
    const around = [...matchElements(elements, inside), ...partsWith(elements, inside)].sort((a, b) => area(a) - area(b));
    // By its words, a row, a card and the whole list around them can fit. The smallest that holds what is looked for is meant.
    const holder = !inside.id && !inside.idMatches && around.find((outer) => matchElements(some.filter((e) => fitsIn(outer, e)), selector).length);
    some = some.filter((e) => (holder ? [holder] : around).some((outer) => fitsIn(outer, e)));
  }
  const marks = [];
  const isNameless = !hasOwnName(selector) && !has;
  const isOnLine = (e, m) => !holds(e, center(m)) && ((center(e).y >= m.y && center(e).y <= m.y + m.height) || (center(m).y >= e.y && center(m).y <= e.y + e.height));
  if (isNameless) some = some.filter((e) => TAPPED.test(e.role) || (e.states && !e.names) || e.reacts);
  for (const [place, mark] of Object.entries({ above, below, leftOf, rightOf })) {
    if (!mark) continue;
    // The words themselves are meant, and not the row around them, which has the same text.
    const found = matchElements(elements, mark).slice(0, isNameless ? 1 : undefined);
    some = some.filter((e) => found.some((m) => m !== e && BESIDE[place](e, m) && (!isNameless || !/Of$/.test(place) || isOnLine(e, m))));
    marks.push(...found);
  }
  const matches = matchElements(some, selector);
  if (!marks.length) return matches;
  // From edge to edge, because the middle of a wide title is far from the first row below it.
  const gap = (from, size, other, otherSize) => Math.max(other - from - size, from - other - otherSize, 0);
  const distance = (e) => Math.min(...marks.map((m) => Math.hypot(gap(e.x, e.width, m.x, m.width), gap(e.y, e.height, m.y, m.height))));
  return matches.sort((a, b) => Boolean(a.coveredBy) - Boolean(b.coveredBy) || distance(a) - distance(b));
}

/** Those on the same line as `mark` first, then those below it, as in the row or the card that it names. Close before far. */
function besideOrBelow(mark, matches) {
  const from = center(mark);
  const rank = (e) => (e.y < mark.y + mark.height && mark.y < e.y + e.height ? 0 : e.y >= mark.y ? 1 : 2);
  const distance = (e) => Math.hypot(center(e).x - from.x, center(e).y - from.y);
  return matches.sort((a, b) => rank(a) - rank(b) || distance(a) - distance(b));
}

/** A control without a name, so that people and agents find it: by what the code calls it, and where a tap would go. */
export function describeUnnamed({ role, id, ...box }) {
  const { x, y } = center(box);
  return `${role}${id && ` "${id}"`} at ${x},${y}`;
}

export const findElement = (elements, selector) => matchElements(elements, selector)[0];

const holds = (outer, { x, y }) => x >= outer.x && x <= outer.x + outer.width && y >= outer.y && y <= outer.y + outer.height;

/** Matches that are different things on screen. A button and the text inside it are one. */
export function distinctMatches(matches) {
  const distinct = [];
  for (const e of matches) {
    const same = distinct.some((d) => holds(d, center(e)) || holds(e, center(d)));
    if (!same) distinct.push(e);
  }
  return distinct;
}

/** The states of the best match, with those of what lies at the same place, such as a box and its label. */
export function statesOf(matches, { target } = {}) {
  const [best] = forTaps(matches); // not a label that has the same words as its switch and is not tied to it
  const same = matches.filter((e) => holds(e, center(best)) || holds(best, center(e)));
  const states = new Set(same.flatMap((e) => [...(e.states ?? []), ...(e.disabled ? ['disabled'] : [])]));
  if (!states.has('disabled')) states.add('enabled');
  // iOS says it of tabs only, so that a chosen row looks like any other.
  if (!states.has('selected') && target !== 'ios') states.add('not selected');
  return [...states];
}

/** All that a step can call the element. Android ids look like `com.example:id/login`, and the short form counts too. */
const idsOf = ({ id, testId }) => [id, id?.split(':id/')[1], testId].filter(Boolean);

export const center = (e) => ({ x: Math.round(e.x + e.width / 2), y: Math.round(e.y + e.height / 2) });

/** Where a tap on the element goes. */
// How iPhones call what is made for taps.
const CONTROL = /^(Button|CheckBox|Link|MenuItem|PopUpButton|RadioButton|SearchField|SecureTextField|Slider|Switch|TextArea|TextField)$/;
const reacts = (e) => Boolean(e.reacts) || (!e.untied && CONTROL.test(e.role));

/** Of several with the same words, such as the title "Log in" above the button "Log in", those that a tap is meant for. */
export const forTaps = (matches) => (matches.some((e) => reacts(e) && !e.coveredBy) ? matches.filter(reacts) : matches);

export const aimAt = (e) => e.aim ?? center(e);

// Worth listing without a name as well: a button that shows only a picture can be tapped by its position.
const TAPPABLE = /^(a|button|input|textarea|select|link)$/i;

const short = (text) => (text.length > 200 ? `${text.slice(0, 200)}…` : text);

export function formatElements(elements) {
  return elements
    .filter((e) => !e.unseen && (e.text || e.id || e.states || TAPPABLE.test(e.role)) && e.width > 0 && e.height > 0)
    .map((e) => {
      const { x, y } = aimAt(e);
      return `${e.role || 'element'} ${JSON.stringify(short(e.text))}${e.id ? ` id=${e.id}` : ''}${e.testId ? ` testid=${e.testId}` : ''}${e.states ? ` (${e.states.join(', ')})` : ''} @${x},${y}`;
    })
    .join('\n');
}

/** Along one axis: from inside the element, or from further away when the edge of the screen is too close. */
function strokeFrom({ start, length }, screen, forward, share, edge) {
  const [near, far] = [screen * edge, screen * (1 - edge)];
  const clamp = (v) => Math.min(Math.max(v, near), far);
  const from = clamp(start + length * (forward ? 0.15 : 0.85));
  const to = clamp(from + (forward ? 1 : -1) * screen * share);
  const enough = Math.abs(to - from) >= (screen * share) / 2;
  return (enough ? [from, to] : forward ? [near, clamp(near + screen * share)] : [far, clamp(far - screen * share)]).map(Math.round);
}

// Phones take a shorter move for a tap that slipped.
const SHORTEST_SWIPE = 40;

/** Start and end of a swipe that moves the finger in `direction`, over the middle of the screen or over the element `on`.
 * With `on.inside` the finger stays inside it, so that a short list does not skip rows. `floor` is where a keyboard begins:
 * a finger that goes down on it scrolls nothing, and can type a word. */
export function swipePoints({ width, height, floor }, direction, on) {
  if (floor > 0 && floor < height) {
    const [top, bottom] = [height * 0.25, floor * 0.85].map(Math.round);
    const upright = direction === 'up' || direction === 'down';
    // From as high up as without the keyboard, because a list seldom begins at the top. Turned sideways, too little is left for that.
    if (on || !upright || bottom - top < height * 0.2) return swipePoints({ width, height: floor }, direction, on);
    const ends = [top, bottom].map((y) => ({ x: Math.round(width / 2), y }));
    return direction === 'up' ? ends.reverse() : ends;
  }
  if (on?.inside) {
    const sideways = direction === 'left' || direction === 'right';
    // At the height of what was named, and not on something else in the middle of the list.
    const { x, y } = on.at ?? center(on);
    const [start, length, screen] = sideways ? [on.x, on.width, width] : [on.y, on.height, height];
    // Clear of the edges, where phones go back or home. Not further, or nothing is left of a list at the top.
    const edge = screen * (sideways ? 0.1 : 0.04);
    const ends = [0.15, 0.85].map((share) => Math.round(Math.min(Math.max(start + length * share, edge), screen - edge)));
    if (direction === 'left' || direction === 'up') ends.reverse();
    // One row of a list is too low for a finger to scroll, so it only tells where to start.
    if (Math.abs(ends[1] - ends[0]) >= SHORTEST_SWIPE) return ends.map((at) => (sideways ? { x: at, y } : { x, y: at }));
  }
  if (on) {
    const { x, y } = center(on);
    const forward = direction === 'right' || direction === 'down';
    // Sideways, the finger stays clear of the edges, where Android and iOS go back.
    if (direction === 'left' || direction === 'right') return strokeFrom({ start: on.x, length: on.width }, width, forward, 0.7, 0.1).map((at) => ({ x: at, y }));
    return strokeFrom({ start: on.y, length: on.height }, height, forward, 0.5, 0.1).map((at) => ({ x, y: at }));
  }
  const at = (fx, fy) => ({ x: Math.round(width * fx), y: Math.round(height * fy) });
  return {
    up: [at(0.5, 0.75), at(0.5, 0.25)],
    down: [at(0.5, 0.25), at(0.5, 0.75)],
    left: [at(0.85, 0.5), at(0.15, 0.5)],
    right: [at(0.15, 0.5), at(0.85, 0.5)],
  }[direction];
}

// How far the fingers of a pinch stay away from the edges, where phones go back or home or open their messages, and from each other.
const PINCH_EDGE = 0.1;
const PINCH_SHORTEST = 60;

/**
 * Where two fingers start and end to make what lies under them twice as large, or half as large: over the middle of
 * the screen, over the element `on`, or around a point. Both start inside the element, or an app would take them for
 * touches of two things. They move along the way that has more room, unless `axis` says which.
 */
export function pinchPoints({ width, height }, direction, on, axis) {
  const box = on ?? { x: 0, y: 0, width, height };
  const middle = center(box);
  const point = !box.width && !box.height;
  /** The distance of each finger from the middle where they are far apart. */
  const reach = (along) => {
    const [screen, length] = along === 'x' ? [width, box.width] : [height, box.height];
    const room = Math.min(middle[along], screen - middle[along]) - screen * PINCH_EDGE;
    const inside = point ? room : length * 0.4;
    return Math.round(Math.min(room, direction === 'in' ? inside * 2 : inside));
  };
  const along = axis ?? (reach('x') > reach('y') ? 'x' : 'y');
  const wide = reach(along);
  if (wide < PINCH_SHORTEST / 2) throw new Error('there is no room for two fingers here. Zoom on something larger, or further from the edge');
  const pair = (distance) => [-distance, distance].map((d) => ({ ...middle, [along]: middle[along] + d }));
  const [narrow, far] = [pair(Math.round(wide / 2)), pair(wide)];
  return direction === 'in' ? [narrow, far] : [far, narrow];
}
