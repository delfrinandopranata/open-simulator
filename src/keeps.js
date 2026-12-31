/** What a phone app loses when it is turned or ended in the background, for the step `assertKeeps`. */

import { seen } from './elements.js';
import { onScreen, PHONE_FIELD } from './translated.js';

/** Clocks and counters change by themselves. */
const keyOf = (text) => seen(text).toLowerCase().replace(/\p{N}+/gu, '0');
/** A field that hides what is typed shows only how long it is. */
const DOTS = /^[•●*·\s]+$/;
const TICKS = ['checked', 'not checked', 'partly checked'];

const fieldsOf = (elements) => elements.filter((e) => PHONE_FIELD.test(e.role) && e.width > 0 && e.height > 0);
const tickOf = (e) => e.states?.find((state) => TICKS.includes(state));
/** The words beside what can be ticked, with how it stands. A name that is there twice says nothing. */
function ticksOf(elements) {
  const ticks = new Map();
  for (const e of elements) {
    if (!e.text || !tickOf(e)) continue;
    const name = seen(e.text);
    ticks.set(name, ticks.has(name) && ticks.get(name) !== tickOf(e) ? undefined : tickOf(e));
  }
  return ticks;
}

/**
 * What the person had on the screen before and not after, as a list of `{kind, text, now}`: "screen" if it is another one,
 * and otherwise "typed" and "ticked". What an empty field shows is there both times, so it never counts as typed.
 */
export function lost(before, after) {
  const texts = [...new Set(onScreen(before).map((e) => keyOf(e.text)))];
  const now = new Set(onScreen(after).map((e) => keyOf(e.text)));
  const kept = texts.filter((text) => now.has(text)).length;
  if (kept < texts.length / 2) return [{ kind: 'screen' }];

  const found = [];
  const [had, has] = [fieldsOf(before), fieldsOf(after)];
  // With fewer fields than before, one of them can lie outside the part that shows.
  if (has.length >= had.length) {
    const left = has.map((e) => seen(e.text ?? ''));
    for (const [i, text] of had.map((e) => seen(e.text ?? '')).entries()) {
      if (!text) continue;
      const at = left.indexOf(text);
      if (at >= 0) left.splice(at, 1);
      else found.push({ kind: 'typed', text: DOTS.test(text) ? undefined : text, now: has.length === had.length ? seen(has[i].text ?? '') : undefined });
    }
  }
  const ticks = ticksOf(after);
  for (const [text, state] of ticksOf(before)) {
    const then = ticks.get(text);
    if (state && then && state !== then) found.push({ kind: 'ticked', text, state, now: then });
  }
  return found;
}
