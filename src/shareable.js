/** What somebody else sees who opens the address after a choice, for the step `assertShareable`. */
import { LOADING } from './failures.js';
import { fieldLike, isKept } from './saves.js';

/** Clocks and counters change by themselves, and so does the case when a style changes. */
const plain = (line) => line.replace(/\d+/g, '0').toLowerCase();
const count = (lines) => {
  const times = new Map();
  for (const line of lines) times.set(line, (times.get(line) ?? 0) + 1);
  return times;
};
const own = (lines) => lines.filter((line) => !LOADING.test(line));
/** The lines that are in the first and not in the second. */
const without = (lines, others) => {
  const there = count(others);
  return own(lines).filter((line) => !there.has(line));
};
const sameFields = (one, other) => one.length === other.length && one.every(({ value, label }, i) => value === other[i].value && label === other[i].label);

/** Whether the choice changed anything that people see. */
export const hasChanged = (before, after) => before.lines.join('\n') !== after.lines.join('\n') || !sameFields(before.fields, after.fields);

/**
 * Compares `{lines, fields}` of the page before a choice, after it, and as somebody else sees it. Resolves to the lines that are
 * `missing` there, those that are `back` although the choice took them away, and the `fields` that hold something else, each with what it holds `now`.
 */
export function judgeShared(before, after, other) {
  const fields = after.fields.filter((field) => {
    const old = fieldLike(field, before.fields);
    return !old || old.value !== field.value;
  }).map((field) => ({ field, same: fieldLike(field, other.fields) })).filter(({ field, same }) => same && !isKept(field.value, same.value)).map(({ field, same }) => ({ label: field.label, value: field.value, now: same.value }));
  const there = new Set(own(other.lines).map(plain));
  const brought = without(after.lines, before.lines);
  const taken = new Set(without(before.lines, after.lines));
  return { missing: [...new Set(brought.filter((line) => !there.has(plain(line))))], back: [...new Set(own(other.lines).filter((line) => taken.has(line)))], fields };
}
