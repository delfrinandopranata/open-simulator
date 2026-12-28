/** What axe does not say of an iPhone app, although a person knows it: what a filled field is called, and which state words and controls have. */
import { center } from '../elements.js';

const DOTS = /^[•●]+.?$/;
/** A password field shows the last letter for a moment. */
const isSame = (value, other) => value === other || (DOTS.test(value) && DOTS.test(other) && value.length === other.length);
const isNear = (a, b) => Math.abs(a - b) <= 1;

/**
 * Remembers what empty fields showed. iOS gives such a hint as the value of the field, or as its name where it takes several lines, so it is gone once something is
 * typed, and the next step would take another field, such as "Nickname" for "Name".
 */
export class FieldHints {
  #known = [];

  /** The hint of the field with this number among `fields`, if it still holds what was typed into it. */
  of(fields, index) {
    return this.#entryOf(fields, index)?.hint;
  }

  #entryOf(fields, index) {
    const fits = (entry, { AXLabel, AXValue, frame }) => !AXLabel && frame && isSame(String(AXValue ?? ''), entry.value) && isNear(frame.x, entry.x) && isNear(frame.width, entry.width);
    // Two fields can hold the same. Then the order tells which is which.
    return this.#known.find((entry) => fits(entry, fields[index]) && (entry.index === index || fields.filter((field) => fits(entry, field)).length === 1));
  }

  /** After typing: the fields before and after it, and the number of the one that took the text. */
  learn(before, after, index) {
    const [old, now] = [before[index], after[index]];
    if (!now?.frame || now.AXLabel || before.length !== after.length) return;
    const entry = this.#entryOf(before, index);
    const hint = entry?.hint ?? String(old.AXValue || old.AXLabel || '');
    this.#known = this.#known.filter((other) => other !== entry);
    if (hint && !DOTS.test(hint)) this.#known.push({ hint, value: String(now.AXValue ?? ''), index, x: now.frame.x, width: now.frame.width });
  }

  forget() {
    this.#known = [];
  }
}

const ROLES = /^(checkbox|radio button|switch)$/;
const STATES = { checked: 'checked', unchecked: 'not checked', mixed: 'partly checked', expanded: 'expanded', collapsed: 'collapsed' };

/** React Native tells the state of what an app draws itself in words, such as "checkbox, unchecked". */
export function statesInWords(value) {
  if (typeof value !== 'string') return [];
  const [first, ...rest] = value.split(', ');
  const [state, next] = ROLES.test(first) ? rest : [first, ...rest];
  return STATES[state] ? [STATES[state], STATES[next]].filter(Boolean) : [];
}

/** Give words the state of the only switch on their line that has no name, as in React Native, unless other words are closer to it. */
export function nameSwitches(elements) {
  const isOnLine = (e, other) => Math.abs(center(e).y - center(other).y) < Math.min(e.height, other.height) / 2;
  const isBetween = (e, a, b) => center(e).x > Math.min(center(a).x, center(b).x) && center(e).x < Math.max(center(a).x, center(b).x);
  const switches = elements.filter((e) => e.role === 'CheckBox' && !e.text && e.states && e.width > 0);
  if (!switches.length) return elements;
  return elements.map((words) => {
    if (words.role !== 'StaticText' || !words.text || words.states) return words;
    const [box, another] = switches.filter((e) => isOnLine(words, e));
    if (!box || another || elements.some((e) => e !== words && e.text && isOnLine(words, e) && isBetween(e, words, box))) return words;
    return { ...words, states: box.states, names: true };
  });
}
