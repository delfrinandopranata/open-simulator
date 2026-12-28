/**
 * The button of an iPhone app that shows a date, a time or both, and opens a calendar or wheels over the screen.
 * What stands in them depends on the language, so only their order, their numbers and the ids of iOS are used.
 */
import { sleep } from '../exec.js';
import { wheelsIn } from './ios-wheels.js';

const OF_CALENDAR = 'DatePicker.';
const YEAR_BUTTON = 'DatePicker.Show';
const OUTSIDE = 'PopoverDismissRegion';
/** How often the same picture has to show before a calendar counts as at rest. */
const LOOKS_AT_REST = 2;

const all = (nodes) => [nodes ?? []].flat().flatMap((node) => [node, ...all(node.children)]);
const middleOf = ({ x, y, width, height }) => ({ x: Math.round(x + width / 2), y: Math.round(y + height / 2) });
const holds = (f, { x, y }) => x >= f.x && x <= f.x + f.width && y >= f.y && y <= f.y + f.height;

/** The numbers in a text, also those written in Arabic or Hindi. */
export function numbersIn(text) {
  // The ten digits of a script follow each other, and its zero is the one without a digit before it.
  const digit = (letter) => {
    let value = 0;
    while (value < 9 && /\p{Nd}/u.test(String.fromCodePoint(letter.codePointAt(0) - value - 1))) value++;
    return value;
  };
  return (String(text ?? '').match(/\p{Nd}+/gu) ?? []).map((digits) => Number([...digits].map(digit).join('')));
}

const showsTime = (text) => numbersIn(text).length === 2 && numbersIn(text).every((n) => n < 60);
const showsDate = (text) => numbersIn(text).length >= 2 && !showsTime(text);
const shown = (node) => String(node.AXValue || node.AXLabel || '');

/** The parts of a button that shows a date or a time, or nothing for any other. */
export function dateButton(node) {
  if (!/^(Button|Group|GenericElement)$/.test(node.type ?? '') || node.AXUniqueId || typeof node.AXValue !== 'string' || !node.frame) return undefined;
  if (numbersIn(node.AXValue).length < 2) return undefined;
  const parts = (node.children ?? []).filter((child) => child.type === 'Button');
  if (!parts.length && !node.children?.length) parts.push(node);
  const date = parts.find((part) => showsDate(shown(part)));
  const time = parts.find((part) => showsTime(shown(part)));
  return date || time ? { frame: node.frame, date, time } : undefined;
}

export const dateButtonAt = (tree, point) =>
  all(tree)
    .filter((node) => node.frame && !node.covered && holds(node.frame, point))
    .map(dateButton)
    .find(Boolean);

const isDay = (node) => node.type === 'Button' && !String(node.AXUniqueId ?? '').startsWith(OF_CALENDAR) && node.children?.some((child) => /^\p{Nd}+$/u.test(child.AXLabel ?? ''));

/** The nodes around the button for the year, from the outside in. `point` tells which calendar is meant where a screen has several. */
function aroundYear(nodes, point) {
  for (const node of nodes ?? []) {
    if (node.children?.some((child) => child.AXUniqueId === YEAR_BUTTON) && (!point || holds(node.frame, point))) return [node];
    const inner = aroundYear(node.children, point);
    if (inner) return [node, ...inner];
  }
  return undefined;
}

/** A calendar: the button that opens the wheels for the month and the year, and the days in their order. They lie beside the line with the month. */
export function calendarIn(tree, point) {
  const around = aroundYear([tree ?? []].flat(), point);
  if (!around) return undefined;
  const days = around.toReversed().map((node) => all(node.children).filter(isDay)).find((found) => found.length);
  return { year: around.at(-1).children.find((node) => node.AXUniqueId === YEAR_BUTTON), days: days ?? [] };
}

/** What lies over the screen until a tap beside it. */
function popoverIn(tree) {
  const nodes = all(tree);
  const siblings = [[tree].flat(), ...nodes.map((node) => node.children ?? [])].find((list) => list.some((node) => node.AXUniqueId === OUTSIDE));
  if (!siblings) return undefined;
  const { frame } = siblings.find((node) => node.AXUniqueId === OUTSIDE);
  const inside = siblings.filter((node) => node.AXUniqueId !== OUTSIDE).reverse().find((node) => calendarIn([node]) || all([node]).some((n) => wheelsIn(n).length));
  return inside && { inside, frame };
}

/** Beside a popover: above or below it, where there is more room. */
function beside({ inside, frame }) {
  const parts = all([inside]).map((node) => node.frame).filter((f) => f?.width > 0 && f.height > 0 && f.height < frame.height * 0.9);
  const top = Math.min(...parts.map((f) => f.y));
  const bottom = Math.max(...parts.map((f) => f.y + f.height));
  const end = frame.y + frame.height;
  return { x: middleOf(frame).x, y: Math.round(top - frame.y >= end - bottom ? (frame.y + top) / 2 : (bottom + end) / 2) };
}

/** The date and the time in a text like 2026-12-25, 14:30 or 2026-12-25 14:30. */
export function whenOf(text) {
  const [, date, time] = /^(\d{4}-\d\d-\d\d)?(?:(?:^|T| +)((?:[01]?\d|2[0-3]):[0-5]\d))?$/.exec(text.trim()) ?? [];
  if (!date && !time) throw new Error('this field takes a date like 2026-12-25, a time like 14:30, or both: 2026-12-25 14:30');
  if (date && new Date(`${date}T00:00Z`).toJSON()?.slice(0, 10) !== date) throw new Error(`there is no day ${date}`);
  return { date, time };
}

/**
 * Set what a button shows that was just tapped, or a calendar that is part of the screen. `phone` can `read` what is
 * on screen, `tap` a point and `turn` wheels.
 */
export async function setDate(phone, { point, button }, text) {
  const { date, time } = whenOf(text);
  const waitFor = async (find, problem) => {
    for (const until = Date.now() + phone.patience; ; await sleep(phone.pause)) {
      const found = find(await phone.read());
      if (found) return found;
      if (Date.now() >= until) throw new Error(problem);
    }
  };
  const now = () => phone.read().then((tree) => dateButtonAt(tree, point));

  const pickDay = async (find) => {
    const [year, month, day] = date.split('-').map(Number);
    const calendar = await waitFor(find, 'the tap opened no calendar');
    await phone.tap(middleOf(calendar.year.frame));
    const wheels = await waitFor((tree) => all(tree).map(wheelsIn).findLast((found) => found.length === 2), 'the calendar did not show its wheels for the month and the year');
    await phone.turn(wheels, `${year}-${date.slice(5, 7)}`);
    await phone.tap(middleOf(calendar.year.frame));
    const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
    let last;
    let rests = 0;
    const days = await waitFor((tree) => {
      const found = find(tree)?.days ?? [];
      const places = JSON.stringify(found.map((node) => [node.AXLabel, node.frame]));
      rests = places === last ? rests + 1 : 1;
      last = places;
      return found.length === length && rests >= LOOKS_AT_REST && found;
    }, `the calendar did not show the ${length} days of ${date.slice(0, 7)}`);
    const wanted = days[day - 1];
    if (wanted.enabled === false) throw new Error(`the app does not allow ${date}`);
    await phone.tap(middleOf(wanted.frame));
    if (!button) return;
    await waitFor((tree) => {
      const numbers = numbersIn(shown(dateButtonAt(tree, point)?.date ?? {}));
      return numbers.includes(day) && (numbers.includes(year) || numbers.includes(year % 100));
    }, `the app did not take ${date}`);
  };
  const close = async () => {
    const popover = popoverIn(await phone.read());
    if (!popover) return;
    await phone.tap(beside(popover));
    await waitFor((tree) => !popoverIn(tree), 'the calendar did not close');
  };

  if (!button) {
    if (time) throw new Error('this calendar takes a date only');
    return pickDay((tree) => calendarIn(tree, point));
  }
  if (date && !button.date) throw new Error('this field takes a time only');
  if (time && !button.time) throw new Error('this field takes a date only');
  // The tap on the field went to its middle. Where it has two parts, that can be either.
  const open = async (part) => {
    if (button.date && button.time) {
      await waitFor(popoverIn, 'the tap opened no calendar');
      await close();
      const parts = await now();
      if (!parts?.[part]) throw new Error('the field went away while it was set');
      await phone.tap(middleOf(parts[part].frame));
    }
    await waitFor(popoverIn, `the tap opened no ${part === 'date' ? 'calendar' : 'wheels'}`);
  };
  if (date) {
    await open('date');
    await pickDay((tree) => popoverIn(tree) && calendarIn([popoverIn(tree).inside]));
    // With another part to set, the popover is closed on the way there.
    if (!time) return close();
  }
  await open('time');
  const wheels = await waitFor((tree) => popoverIn(tree) && all([popoverIn(tree).inside]).map(wheelsIn).find((found) => found.length >= 2), 'the tap opened no wheels');
  await phone.turn(wheels, time);
  return close();
}
