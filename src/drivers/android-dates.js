/**
 * The calendars and clocks that Android apps open to ask for a date or a time: Android's own, those of Material
 * Components, and those of Compose and Flutter. Words depend on the language, so ids, numbers and places are used, and the
 * names of the months where nothing else tells them. Where a picker takes typing, that is what is used.
 */
import { plain } from '../elements.js';
import { sleep } from '../exec.js';
import { flutterClock, flutterDateField, flutterDialog, flutterDone, flutterField, flutterMonth, flutterPicker, flutterYears } from './android-flutter.js';
import { numbersIn, whenOf } from './dates.js';

const middleOf = ({ x, y, width, height }) => ({ x: Math.round(x + width / 2), y: Math.round(y + height / 2) });
const idOf = (node) => node.attr('resource-id');
const byId = (nodes, name) => nodes.find((node) => node.box && idOf(node).endsWith(`:id/${name}`));
const fieldIn = (node) => node?.inside.find((inner) => inner.attr('class').endsWith('EditText'));
/** How often the same years may show before the list of them counts as at its end. */
const LOOKS_AT_END = 3;
const MOST_TURNS = 80;

/** Whether what is on screen lies over the app, in a window of its own. */
export function isDialog(nodes) {
  const [screen, content] = [nodes.screen, byId(nodes, 'content')?.box];
  return Boolean(content && screen && content.width < screen.width);
}

/** Whether a picker lies over the page, so that a field with the focus does not matter. Flutter draws its own into the window of the app. */
export const isOverPage = (nodes) => isDialog(nodes) || Boolean(flutterDialog(nodes));

/** The days of the month that Compose shows. It gives them no id, but each says its whole date. */
function composeDays(nodes) {
  let days = [];
  let year;
  for (const node of nodes) {
    const numbers = node.clickable && node.box ? numbersIn(node.text) : [];
    const its = numbers.find((n) => n >= 1000);
    if (its && numbers.includes(days.length + 1) && (!days.length || its === year)) days.push(node);
    else if (days.length >= 28) break;
    else if (its) days = numbers.includes(1) ? [node] : [];
    year = its ?? year;
  }
  return days.length >= 28 ? days : undefined;
}

/** The hour and the minutes that a clock of Compose shows. The chosen one cannot be tapped, so that does not tell them. */
function composeBoxes(nodes) {
  const boxes = nodes.filter((node) => node.box && /^\p{Nd}{2}$/u.test(node.text)).sort((a, b) => a.box.x - b.box.x);
  const [hour, minute] = boxes.map(({ box }) => box);
  return boxes.length === 2 && hour.x + hour.width <= minute.x && Math.abs(middleOf(hour).y - middleOf(minute).y) < hour.height / 2 ? boxes : undefined;
}

/** The buttons for the two halves of the day, on a clock that has them: two that touch, and one of them is chosen. */
function composeHalves(nodes) {
  const named = nodes.filter((node) => node.box && node.inside.some((inner) => inner.text) && !node.inside.some((inner) => numbersIn(inner.text).length));
  const isUnder = (a, b) => a.box.x === b.box.x && a.box.width === b.box.width && a.box.y + a.box.height === b.box.y;
  const isBefore = (a, b) => a.box.y === b.box.y && a.box.height === b.box.height && a.box.x + a.box.width === b.box.x;
  for (const first of named) {
    const second = named.find((node) => (isUnder(first, node) || isBefore(first, node)) && node.checked !== first.checked);
    if (second) return [first, second];
  }
  return undefined;
}

/** What stands on the dial of a clock: twelve hours, all of them, or every fifth minute. */
const DIALS = { halves: Array.from({ length: 12 }, (_, i) => i + 1), hours: Array.from({ length: 24 }, (_, i) => i), minutes: Array.from({ length: 12 }, (_, i) => i * 5) };

/** The clock of Compose: what its dial shows, the numbers on it, the two boxes above and those for the half of the day. */
function composeClock(nodes) {
  const taps = nodes.filter((node) => node.clickable && node.box);
  // "5 o'clock" is read out for a number on the dial, while the boxes hold the number itself as well.
  const dial = taps.flatMap((node) => {
    const [label, ...more] = node.inside.filter((inner) => inner.text);
    const numbers = label && !more.length ? numbersIn(label.text) : [];
    return numbers.length === 1 ? [{ node, number: numbers[0] }] : [];
  });
  const shown = String(dial.map(({ number }) => number).sort((a, b) => a - b));
  const shows = Object.keys(DIALS).find((name) => String(DIALS[name]) === shown);
  if (!shows) return undefined;
  const boxes = composeBoxes(nodes);
  if (!boxes) return undefined;
  const halves = composeHalves(nodes);
  const points = dial.map(({ node, number }) => ({ number, node, ...middleOf(node.box) }));
  const middle = (side) => (Math.min(...points.map((point) => point[side])) + Math.max(...points.map((point) => point[side]))) / 2;
  const [hour, minute] = boxes.map((node) => ({ node, number: numbersIn(node.text)[0] }));
  return { shows, points, center: { x: middle('x'), y: middle('y') }, hour, minute, halves };
}

/** Whether the clock of Compose is on screen that is typed into. Only one of its two boxes is a field at a time. */
function isTypedClock(nodes) {
  const boxes = isDialog(nodes) && composeBoxes(nodes);
  return boxes && boxes.filter((node) => fieldIn({ inside: [node] })).length === 1;
}

/** Which picker is on screen, and whether it asks for a date or a time. */
export function pickerOn(nodes) {
  const has = (...names) => names.some((name) => byId(nodes, name));
  if (has('mtrl_picker_header_toggle', 'mtrl_picker_text_input_date')) return { kind: 'material', asks: 'date' };
  if (has('material_timepicker_view', 'material_textinput_timepicker')) return { kind: 'material', asks: 'time' };
  if (has('date_picker_header_year', 'date_picker_year_picker', 'month_view')) return { kind: 'plain', asks: 'date' };
  if (has('radial_picker', 'input_hour')) return { kind: 'plain', asks: 'time' };
  const flutter = flutterPicker(nodes);
  if (flutter) return { kind: 'flutter', asks: flutter };
  if (composeDays(nodes)) return { kind: 'compose', asks: 'date' };
  if (composeClock(nodes)) return { kind: 'compose', asks: 'time' };
  if (isTypedClock(nodes)) return { kind: 'composeKeys', asks: 'time' };
  return undefined;
}

/** The number of the month in a date like "28 May 2026". */
export function monthIn(text, locale) {
  const words = plain(text);
  const names = Array.from({ length: 12 }, (_, i) => {
    const day = new Date(Date.UTC(2026, i, 1));
    const written = new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'long', year: 'numeric', calendar: 'gregory', timeZone: 'UTC' }).formatToParts(day).find((part) => part.type === 'month')?.value;
    return [written, new Intl.DateTimeFormat(locale, { month: 'long', calendar: 'gregory', timeZone: 'UTC' }).format(day)].filter(Boolean).map((name) => ({ month: i + 1, name: plain(name) }));
  }).flat();
  // "11月" holds "1月" too.
  return names.filter(({ name }) => words.includes(name)).sort((a, b) => b.name.length - a.name.length)[0]?.month;
}

/** A date in the order of a language. The signs between come from what the field shows, be it a date or a hint. */
export function writtenDate(date, locale, shown = '') {
  const [year, month, day] = date.split('-');
  const parts = new Intl.DateTimeFormat(locale, { year: 'numeric', month: '2-digit', day: '2-digit', calendar: 'gregory', numberingSystem: 'latn', timeZone: 'UTC' }).formatToParts(new Date(`${date}T00:00Z`));
  const values = parts.filter((part) => ['year', 'month', 'day'].includes(part.type)).map((part) => ({ year, month, day })[part.type]);
  const between = shown.replace(/\s/g, '').split(/[\p{L}\p{Nd}]+/u);
  const signs = between.length === 4 ? between : ['', ...parts.filter((part) => part.type === 'literal').map((part) => part.value.trim()), '', ''].slice(0, 4);
  return { digits: values.join(''), text: `${signs[0]}${values[0]}${signs[1]}${values[1]}${signs[2]}${values[2]}${signs[3]}` };
}

/**
 * Set the picker that is on screen, and close it with its button. `phone` can `read` the nodes on screen, `tap` a
 * point, `drag` from one point to another, `clear` the field with the focus, `write` into it once it is empty, `replace` what is in it,
 * `fill` it as a whole without keys, and tell the `locale`.
 */
export async function setPicker(phone, text) {
  const { date, time } = whenOf(text);
  const waitFor = async (find, problem, patience = phone.patience) => {
    for (const until = Date.now() + patience; ; await sleep(phone.pause)) {
      const found = find(await phone.read());
      if (found) return found;
      if (Date.now() >= until) throw new Error(problem);
    }
  };
  const tap = (node) => phone.tap(middleOf(node.box));
  const tapId = async (name) => tap(await waitFor((nodes) => byId(nodes, name), `the picker has no "${name}"`));
  const refused = (what) => new Error(`the app does not allow ${what}`);
  /** Press the button that takes the choice. Without a window of its own, a calendar is a part of the page and has none. */
  const confirm = async (asks, find, what) => {
    const nodes = await phone.read();
    const button = find(nodes);
    if (!button) return;
    if (button.disabled) throw refused(what);
    await tap(button);
    await waitFor((now) => pickerOn(now)?.asks !== asks, `the ${asks === 'date' ? 'calendar' : 'clock'} did not close`);
  };
  /** Give a field the focus. The keyboard that it opens moves the window, and a tap beside the window would close it. */
  const focus = async (find) => {
    let last;
    const field = await waitFor((nodes) => {
      const found = find(nodes);
      const place = JSON.stringify(found?.box);
      const rests = found && place === last;
      last = place;
      return rests && found;
    }, 'the picker shows no field to type into');
    if (field.attr('focused') !== 'true') await tap(field);
    return field;
  };
  /** Type into the field that `find` finds, and see that it is there. `holder` is what shows it afterwards. */
  const fill = async (find, value, holder = find) => {
    // The clock of Material loses the first number after its field was emptied, and other fields do not let go of what is selected.
    for (const write of [phone.replace, phone.write]) {
      await focus(find);
      await write(value);
      const isIn = await waitFor((nodes) => {
        const box = holder(nodes);
        return box && [box, ...box.inside].some((node) => node.text && String(numbersIn(node.text)) === String(numbersIn(value)));
      }, '', phone.patience / 5).catch(() => false);
      if (isIn) return;
      const box = holder(await phone.read());
      if (!find(await phone.read()) && box) await tap(box);
    }
    throw new Error(`the picker did not take "${value}"`);
  };

  /** The last thing to tap in a window over the app. */
  const lastButton = (nodes) => nodes.filter((node) => node.clickable && node.box).at(-1);

  /** Choose a year in a list that scrolls. `listOf` finds the place of the list and the years that it shows. */
  const chooseYear = async (year, listOf) => {
    let last;
    for (let same = 0, turns = 0; ; turns++) {
      const { box, years } = await waitFor(listOf, 'the calendar shows no list of years');
      const wanted = years.find((node) => numbersIn(node.text)[0] === year);
      // A row that is cut off would get the tap of what lies beside the list.
      if (wanted && middleOf(wanted.box).y > box.y + 5 && middleOf(wanted.box).y < box.y + box.height - 5) {
        if (wanted.disabled) throw refused(date);
        return tap(wanted);
      }
      const now = String(years.map((node) => node.text));
      same = now === last ? same + 1 : 0;
      last = now;
      if (!years.length || same === LOOKS_AT_END || turns === MOST_TURNS) throw refused(date);
      const { x } = middleOf(box);
      const [top, bottom] = [Math.round(box.y + box.height * 0.15), Math.round(box.y + box.height * 0.85)];
      const isLater = year > numbersIn(years[Math.floor(years.length / 2)].text)[0];
      await phone.drag({ x, y: isLater ? bottom : top }, { x, y: isLater ? top : bottom });
    }
  };

  const plainDate = async () => {
    const [year, month, day] = date.split('-').map(Number);
    const daysNow = (nodes) => byId(nodes, 'month_view')?.inside.filter((node) => numbersIn(node.text).length === 1 && node.attr('content-desc'));
    const shows = (nodes) => {
      const [first] = daysNow(nodes) ?? [];
      const label = first?.attr('content-desc');
      return label && { label, nodes, year: numbersIn(label).find((n) => n >= 1000) };
    };
    const first = await waitFor((nodes) => (byId(nodes, 'date_picker_year_picker') ? { nodes } : shows(nodes)), 'the calendar shows no days');
    if (first.year !== year) {
      if (first.year) await tap(byId(first.nodes, 'date_picker_header_year'));
      await chooseYear(year, (nodes) => {
        const list = byId(nodes, 'date_picker_year_picker');
        return list && { box: list.box, years: list.inside.filter((node) => numbersIn(node.text).length === 1 && node.box) };
      });
    }
    let now = await waitFor(shows, 'the calendar shows no days');
    for (let turns = 0; ; turns++) {
      const at = monthIn(now.label, await phone.locale());
      if (!at) throw new Error(`the name of the month in "${now.label}" is unknown`);
      const missing = (year - now.year) * 12 + month - at;
      if (!missing) break;
      const button = byId(now.nodes, missing > 0 ? 'next' : 'prev');
      if (!button || turns === MOST_TURNS) throw refused(date);
      await tap(button);
      const { label } = now;
      now = await waitFor((nodes) => shows(nodes)?.label !== label && shows(nodes), 'the calendar did not turn to another month');
    }
    const wanted = daysNow(now.nodes).find((node) => numbersIn(node.text)[0] === day);
    if (!wanted || wanted.disabled) throw refused(date);
    await tap(wanted);
    await confirm('date', (nodes) => byId(nodes, 'button1'), date);
  };

  const typedDate = async ({ toKeys, field, button }) => {
    const [year, , day] = date.split('-').map(Number);
    const open = (nodes) => field(nodes);
    if (!open(await phone.read())) await tap(await waitFor(toKeys, 'the calendar has no button for typing a date'));
    const found = await focus(open);
    const { digits, text: written } = writtenDate(date, await phone.locale(), found.text);
    // Newer versions put the signs between the numbers themselves, and would double them.
    await phone.write(digits);
    if (String(numbersIn(field(await phone.read())?.text)) !== String(numbersIn(written))) await phone.write(written);
    // Both write the date above the field once they took it.
    const isTaken = (nodes) => nodes.some((node) => node !== field(nodes) && !node.inside.length && [day, year].every((n) => numbersIn(node.text).includes(n)));
    await waitFor(isTaken, `the app does not allow ${date}, or wants it written in another way than ${written}`);
    await confirm('date', button, date);
  };
  const materialDate = () =>
    typedDate({
      toKeys: (nodes) => byId(nodes, 'mtrl_picker_header_toggle'),
      field: (nodes) => fieldIn(byId(nodes, 'mtrl_picker_text_input_date')),
      button: (nodes) => byId(nodes, 'confirm_button'),
    });
  const composeDate = () => {
    let isOver;
    return typedDate({
      // The button stands alone on its line, above the one with the month.
      toKeys: (nodes) => {
        const top = composeDays(nodes)?.[0].box.y;
        const above = nodes.filter((node) => node.clickable && node.box && node.box.y < top).sort((a, b) => a.box.y - b.box.y);
        isOver = isDialog(nodes);
        return above.length > 3 && middleOf(above[0].box).y < above[1].box.y ? above[0] : undefined;
      },
      field: (nodes) => fieldIn({ inside: nodes }),
      // The app writes the button itself. In a window over the app, it is the last thing to tap.
      button: (nodes) => (isOver ? lastButton(nodes) : undefined),
    });
  };

  const [hour, minute] = (time ?? '').split(':').map(Number);
  const halfDay = (hasHalves) => (hasHalves ? hour % 12 || 12 : hour);
  const two = (n) => String(n).padStart(2, '0');
  const plainTime = async () => {
    const keys = (nodes) => byId(nodes, 'input_hour');
    let nodes = await phone.read();
    if (keys(nodes) && byId(nodes, 'am_pm_spinner')) {
      await tapId('toggle_mode');
      nodes = await waitFor((now) => byId(now, 'radial_picker') && now, 'the clock did not open');
    }
    const half = byId(nodes, hour < 12 ? 'am_label' : 'pm_label');
    if (half) await tap(half);
    if (!keys(nodes)) await tapId('toggle_mode');
    await fill(keys, String(half ? halfDay(true) : hour));
    await fill((now) => byId(now, 'input_minute'), two(minute));
    await confirm('time', (now) => byId(now, 'button1'), time);
  };
  const materialTime = async () => {
    const half = byId(await phone.read(), hour < 12 ? 'material_clock_period_am_button' : 'material_clock_period_pm_button');
    if (half) await tap(half);
    if (!byId(await phone.read(), 'material_textinput_timepicker')) await tapId('material_timepicker_mode_button');
    for (const [name, value] of [['material_hour_text_input', halfDay(half)], ['material_minute_text_input', minute]]) {
      // Only the one that was tapped is a field.
      await tapId(name);
      const box = (nodes) => byId(nodes, name);
      // After two digits, the clock goes on to the minutes, and the hour is no field any more.
      await fill((nodes) => fieldIn(box(nodes)), two(value), box);
    }
    await confirm('time', (nodes) => byId(nodes, 'material_timepicker_ok_button'), time);
  };

  /** The app may show one language and the phone another, as an app without translations does. */
  const monthOf = async (label) => monthIn(label, await phone.locale()) ?? monthIn(label, 'en');
  /** Its fields keep what was in them, unless it is taken out first. */
  const fillFlutter = async (find, value) => {
    await focus(find);
    await phone.clear();
    await fill(find, value);
  };
  const flutterDate = async () => {
    const [year, month, day] = date.split('-').map(Number);
    const typed = flutterDateField(await phone.read());
    if (typed && !typed.mode) {
      await fillFlutter(flutterField, writtenDate(date, await phone.locale(), typed.field.attr('text') || typed.field.attr('hint')).text);
      return confirm('date', flutterDone, date);
    }
    if (typed) await tap(typed.mode);
    let now = await waitFor(flutterMonth, 'the calendar shows no days');
    if (now.year !== year) {
      await tap(now.years);
      await chooseYear(year, flutterYears);
      now = await waitFor((nodes) => [flutterMonth(nodes)].find((open) => open?.year === year), `the calendar did not turn to ${year}`);
    }
    for (let turns = 0; ; turns++) {
      const at = await monthOf(now.label);
      if (!at) throw new Error(`the name of the month in "${now.label}" is unknown`);
      const missing = (year - now.year) * 12 + month - at;
      if (!missing) break;
      const button = missing > 0 ? now.after : now.before;
      if (button.disabled || turns === MOST_TURNS) throw refused(date);
      await tap(button);
      const { label } = now;
      now = await waitFor((nodes) => [flutterMonth(nodes)].find((open) => open && open.label !== label), 'the calendar did not turn to another month');
    }
    const wanted = now.days.find((one) => one.day === day);
    if (!wanted || wanted.node.disabled) throw refused(date);
    await tap(wanted.node);
    await confirm('date', flutterDone, date);
  };
  const flutterTime = async () => {
    const which = hour < 12 ? 0 : 1;
    let clock = flutterClock(await phone.read());
    if (!clock.isTyped) {
      if (!clock.mode) throw new Error('this clock has a dial only, and no button for typing the time');
      await tap(clock.mode);
      clock = await waitFor((nodes) => [flutterClock(nodes)].find((now) => now?.isTyped), 'the clock did not change to typing');
    }
    if (clock.halves && !clock.halves[which].checked) {
      const isTold = clock.halves[which].checked !== undefined;
      await tap(clock.halves[which]);
      if (isTold) await waitFor((nodes) => flutterClock(nodes)?.halves?.[which].checked, `the clock did not take the half of the day of ${time}`);
    }
    await fillFlutter((nodes) => flutterClock(nodes)?.hour, two(halfDay(clock.halves)));
    await fillFlutter((nodes) => flutterClock(nodes)?.minute, two(minute));
    await confirm('time', flutterDone, time);
  };

  const chooseHalf = async (halves) => {
    const which = hour < 12 ? 0 : 1;
    await tap(halves[which]);
    await waitFor((nodes) => composeHalves(nodes)?.[which].checked, `the clock did not take the half of the day of ${time}`);
  };
  const composeTime = async () => {
    const isOver = isDialog(await phone.read());
    const clock = (fits, problem) => waitFor((nodes) => [composeClock(nodes)].find((now) => now && fits(now)), problem);
    const { halves, hour: hourBox } = await clock(() => true, 'the clock is gone');
    if (halves) await chooseHalf(halves);
    await tap(hourBox.node);
    const hours = await clock((now) => now.shows !== 'minutes', 'the clock shows no hours');
    const wanted = hours.shows === 'halves' ? halfDay(true) : hour;
    await tap(hours.points.find((point) => point.number === wanted).node);
    const { minute: minuteBox } = await clock((now) => now.hour.number === wanted, `the clock did not take the hour of ${time}`);
    await tap(minuteBox.node);
    for (let tries = 0; ; tries++) {
      const { points, center } = await clock((now) => now.shows === 'minutes', 'the clock shows no minutes');
      // A tap takes every fifth minute only. A finger that moves takes each, and outwards it stays on the same one.
      const angle = (minute / 60) * 2 * Math.PI;
      const radius = Math.max(...points.map((point) => Math.hypot(point.x - center.x, point.y - center.y)));
      const at = (part) => ({ x: Math.round(center.x + Math.sin(angle) * radius * part), y: Math.round(center.y - Math.cos(angle) * radius * part) });
      await phone.drag(at(0.4), at(1));
      const isSet = await clock((now) => now.minute.number === minute, `the clock did not take the minutes of ${time}`).catch((err) => {
        if (tries === 2) throw err;
      });
      if (isSet) break;
    }
    // As with the calendar, the app writes the button itself.
    await confirm('time', (nodes) => (isOver ? lastButton(nodes) : undefined), time);
  };
  const composeTyped = async () => {
    const boxOf = (nodes, i) => composeBoxes(nodes)?.[i];
    const hasHalves = Boolean(composeHalves(await phone.read()));
    for (const [i, value] of [halfDay(hasHalves), minute].entries()) {
      const box = await waitFor((nodes) => boxOf(nodes, i), 'the clock is gone');
      // Only one box is a field at a time. After an hour that can be nothing else, the clock goes on to the minutes itself.
      if (!fieldIn({ inside: [box] })) await tap(box);
      await focus((nodes) => fieldIn({ inside: [boxOf(nodes, i)].filter(Boolean) }));
      // It loses some of the numbers that come as keys.
      await phone.fill(two(value));
      await waitFor((nodes) => numbersIn(boxOf(nodes, i)?.text ?? '')[0] === value, `the clock did not take the ${i ? 'minutes' : 'hour'} of ${time}`);
    }
    const halves = composeHalves(await phone.read());
    if (halves) await chooseHalf(halves);
    await confirm('time', lastButton, time);
  };

  const ways = { date: { plain: plainDate, material: materialDate, compose: composeDate, flutter: flutterDate }, time: { plain: plainTime, material: materialTime, compose: composeTime, composeKeys: composeTyped, flutter: flutterTime } };
  for (const asks of [date && 'date', time && 'time'].filter(Boolean)) {
    // A date alone in both is an app that asks for the time next.
    const picker = await waitFor(pickerOn, `the app did not ask for a ${asks}`);
    if (picker.asks !== asks) throw new Error(`the app asks for a ${picker.asks}, not for a ${asks}`);
    await ways[asks][picker.kind]();
  }
}

/** Whether a text could be meant for a picker. */
export const isWhen = (text) => /^\s*(\d{4}-\d\d-\d\d([T ]+\d?\d:\d\d)?|\d?\d:\d\d)\s*$/.test(text);

