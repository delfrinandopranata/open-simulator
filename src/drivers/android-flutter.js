/**
 * The calendar and the clock of Flutter, as Android lists them. They have no ids, and they lie in the window of the app,
 * so their parts are told by what they are and where they stand.
 */
import { numbersIn } from './dates.js';

const isA = (node, name) => node.box && node.attr('class') === `android.widget.${name}`;

/** What Flutter shows over the page: all between the page and the sheet that closes it with a tap, which is as large as the screen. */
export function flutterDialog(nodes) {
  const last = nodes.findLastIndex((node) => node.box && node.clickable);
  const sheet = nodes[last];
  const { screen } = nodes;
  const isAll = sheet && screen && sheet.attr('class') === 'android.view.View' && !sheet.inside.length && sheet.box.width >= screen.width && sheet.box.height >= screen.height * 0.9;
  return isAll ? nodes.slice(0, last) : undefined;
}

/** A day says its number and then the whole date, as "28, Thursday, May 28, 2026". One that cannot be chosen is not listed. */
const dayIn = (node) => {
  const [day, ...date] = isA(node, 'Button') ? numbersIn(node.text) : [];
  const year = date.find((n) => n >= 1000);
  return year && date.includes(day) ? { day, year } : undefined;
};

const isInList = (node) => {
  for (let at = node.parent; at; at = at.parent) if (at.scrollable) return true;
  return false;
};

/** The month that is open, its days, and the buttons above them: for the year, for the month before and for the one after. */
export function flutterMonth(nodes) {
  const days = nodes.filter((node) => dayIn(node) && isInList(node)).map((node) => ({ node, ...dayIn(node) }));
  if (!days.length) return undefined;
  const [years, before, after] = nodes.slice(0, nodes.indexOf(days[0].node)).filter((node) => isA(node, 'Button')).slice(-3);
  const label = days[0].node.text;
  return after && !numbersIn(before.text + after.text).length ? { days, years, before, after, label, year: days[0].year } : undefined;
}

/** The list of years, which takes the place of the days. */
export function flutterYears(nodes) {
  const list = nodes.find((node) => node.scrollable && node.box && node.inside.filter((inner) => isA(inner, 'Button') && numbersIn(inner.text)[0] >= 1000).length > 2);
  return list && { box: list.box, years: list.inside.filter((node) => isA(node, 'Button')) };
}

const isLevel = (a, b) => a.box.y === b.box.y && a.box.height === b.box.height && a.box.x + a.box.width <= b.box.x;
const isPairOf = (some) => some.length === 2 && (isLevel(...some) || isLevel(some[1], some[0]));

/** The clock: its hour and minute, the two halves of the day where it has them, and the button that changes between the dial and typing. */
export function flutterClock(nodes) {
  const shown = flutterDialog(nodes);
  if (!shown) return undefined;
  const fields = shown.filter((node) => isA(node, 'EditText'));
  const dials = shown.filter((node) => isA(node, 'SeekBar'));
  const isTyped = isPairOf(fields) && !dials.length;
  const boxes = isTyped ? fields : dials;
  const numbers = boxes.map((node) => numbersIn(node.text));
  // The field with the focus is empty until something is typed.
  const areSet = numbers.every((some, i) => (some.length === 1 && some[0] < 60) || (isTyped && !boxes[i].attr('text'))) && numbers.some((some) => some.length);
  if (!isPairOf(boxes) || !areSet) return undefined;
  const buttons = shown.slice(shown.indexOf(boxes[1])).filter((node) => isA(node, 'Button'));
  const halves = shown.filter((node) => isA(node, 'RadioButton'));
  if (buttons.length < 2 || (halves.length && halves.length !== 2)) return undefined;
  return { isTyped, hour: boxes[0], minute: boxes[1], halves: halves.length ? halves : undefined, mode: buttons.length > 2 ? buttons[0] : undefined, done: buttons.at(-1) };
}

/** The calendar as a field to type into. Its title holds the date and the button for the days, which tells it from other questions with a field. */
export function flutterDateField(nodes) {
  const shown = flutterDialog(nodes);
  const fields = shown?.filter((node) => isA(node, 'EditText')) ?? [];
  if (fields.length !== 1) return undefined;
  const above = shown.slice(0, shown.indexOf(fields[0]));
  const buttonsIn = (node) => node.inside.filter((inner) => isA(inner, 'Button'));
  const title = above.findLast((node) => node.box && /\n/.test(node.text) && node.inside.every((inner) => !inner.text || isA(inner, 'Button')) && buttonsIn(node).length < 2);
  // Without the button, only what is in the field tells a date from other questions.
  const looksLikeDate = () => [fields[0].attr('text'), fields[0].attr('hint')].some((text) => numbersIn(text).length === 3 || /^(\p{L}+[^\p{L}\s]){2}\p{L}+$/u.test(text));
  if (!title || (!buttonsIn(title).length && !looksLikeDate())) return undefined;
  const buttons = shown.slice(shown.indexOf(fields[0])).filter((node) => isA(node, 'Button'));
  return buttons.length > 1 ? { field: fields[0], mode: buttonsIn(title)[0], done: buttons.at(-1) } : undefined;
}

/** The first field of what lies over the page. */
export const flutterField = (nodes) => flutterDialog(nodes)?.find((node) => isA(node, 'EditText'));

/** The button that takes the choice, the last one before the sheet. A calendar that is a part of the page has none. */
export const flutterDone = (nodes) => flutterDialog(nodes)?.filter((node) => isA(node, 'Button')).at(-1);

/** Which of the two is on screen. */
export function flutterPicker(nodes) {
  if (flutterDateField(nodes) || flutterMonth(nodes)) return 'date';
  return flutterClock(nodes) ? 'time' : undefined;
}
