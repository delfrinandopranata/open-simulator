import assert from 'node:assert/strict';
import { test } from 'node:test';
import { numbersIn, whenOf } from '../src/drivers/dates.js';
import { dateButton, setDate } from '../src/drivers/ios-calendar.js';
import { parseAxe } from '../src/drivers/ios.js';
import { turnsFor } from '../src/drivers/ios-wheels.js';
import { matchElements } from '../src/elements.js';

const node = (type, AXLabel, [x, y, width, height], extra = {}) => ({ type, AXLabel, AXValue: null, AXUniqueId: null, enabled: true, frame: { x, y, width, height }, children: [], ...extra });
const wheel = (AXValue, x, width) => node('Slider', null, [x, 442, width, 291], { AXValue });
const inside = (f, { x, y }) => x >= f.x && x <= f.x + f.width && y >= f.y && y <= f.y + f.height;
const SCREEN = [0, 0, 402, 874];

/** An iPhone with iOS 26 as it lists a form with "Birthday" (a date) or "Meeting" (with a time), what each opens, and which taps it takes. */
function phoneWith({ time, inline = false, monthFirst = true, last, months = (m) => `month ${m}`, takes = true }) {
  const phone = { year: 2026, month: 5, day: 28, hour: 5, minute: 0, open: inline ? 'date' : undefined, wheels: false, taps: [], patience: 40, pause: 1 };
  const date = () => `${months(phone.month)} ${phone.day}, ${phone.year}`;
  const clock = () => `${phone.hour % 12 || 12}:${String(phone.minute).padStart(2, '0')} ${phone.hour < 12 ? 'AM' : 'PM'}`;
  const field = () =>
    time
      ? node('Button', 'Date and Time Picker', [150, 424, 220, 36], { AXValue: `${clock()}, ${date()}`, children: [node('Button', date(), [150, 424, 129, 36]), node('Button', clock(), [283, 424, 87, 36])] })
      : node('Button', 'Date Picker', [241, 359, 129, 34], { AXValue: date() });
  const days = () => Array.from({ length: new Date(Date.UTC(phone.year, phone.month, 0)).getUTCDate() }, (_, i) =>
    node('Button', `some day, ${i + 1}`, [64 + (i % 7) * 43, 489 + Math.floor(i / 7) * 38, 43, 38], { enabled: !last || i + 1 <= last, children: [node('StaticText', String(i + 1), [70 + (i % 7) * 43, 496 + Math.floor(i / 7) * 38, 12, 24])] }));
  // The days are no part of the line with the month.
  const calendar = () => {
    const month = node('Button', 'Month', [54, 418, 320, 38], {
      AXValue: 'some month',
      children: [
        node('Button', 'Previous', [285, 418, 43, 38], { AXUniqueId: 'DatePicker.PreviousMonth' }),
        node('Button', 'Next', [329, 418, 43, 38], { AXUniqueId: 'DatePicker.NextMonth' }),
        node('Button', 'Year', [70, 418, 102, 38], { AXUniqueId: phone.wheels ? 'DatePicker.Hide' : 'DatePicker.Show' }),
        ...(phone.wheels ? [node('Group', null, [54, 456, 320, 260], { children: monthFirst ? [wheel(4992 + phone.month - 1, 108, 133), wheel(phone.year - 1, 246, 75)] : [wheel(phone.year - 1, 108, 75), wheel(4992 + phone.month - 1, 190, 133)] })] : []),
      ],
    });
    return node('Group', null, [54, 402, 320, 332], { children: [month, node('Group', null, [54, 472, 320, 16]), node('Group', null, [54, 488, 320, 231], { children: phone.wheels ? [] : days() })] });
  };
  const clockWheels = () => node('Group', null, [139, 469, 232, 204], { children: [wheel(4992 + ((phone.hour + 11) % 12), 165, 55), wheel(4980 + phone.minute, 225, 50), wheel(phone.hour < 12 ? 0 : 1, 280, 65)] });
  const tree = () => [
    node('Application', 'Demo', SCREEN, { children: [node('StaticText', time ? 'Meeting' : 'Birthday', [32, time ? 432 : 367, 64, 20]), ...(inline ? [calendar()] : [field()])] }),
    ...(!inline && phone.open ? [node('Group', null, SCREEN), phone.open === 'date' ? calendar() : clockWheels(), node('Button', 'dismiss popup', SCREEN, { AXUniqueId: 'PopoverDismissRegion' })] : []),
  ];
  const tap = async (point) => {
    phone.taps.push(point);
    const over = !inline && phone.open;
    const parts = phone.open === 'date' ? calendar().children.flatMap((n) => n.children) : [];
    const hit = parts.find((n) => inside(n.frame, point));
    if (hit?.AXLabel === 'Year') phone.wheels = !phone.wheels;
    else if (hit?.AXLabel.startsWith('some day')) hit.enabled && takes && (phone.day = Number(numbersIn(hit.AXLabel)[0]));
    else if (over && point.y > 400 && point.y < 740 && point.x > 50 && point.x < 375) return;
    else if (over) phone.open = undefined;
    else if (inside(field().frame, point)) phone.open = !time || point.x < 281 ? 'date' : 'time';
  };
  const turn = async (wheels, to) => {
    const at = wheels.map((w) => w.AXValue);
    for (const { wheel: i, missing } of turnsFor(wheels, to)) at[i] += missing(at[i]);
    if (phone.open === 'date') {
      const [month, year] = at[0] > 4000 ? at : at.toReversed();
      Object.assign(phone, { month: (month % 12) + 1, year: year + 1 });
      phone.day = Math.min(phone.day, new Date(Date.UTC(phone.year, phone.month, 0)).getUTCDate());
    } else Object.assign(phone, { hour: ((at[0] + 1) % 12) + 12 * at[2], minute: at[1] % 60 });
  };
  return Object.assign(phone, { read: async () => tree(), tap, turn });
}

const type = async (options, text) => {
  const phone = phoneWith(options);
  const point = options.inline ? { x: 214, y: 437 } : options.time ? { x: 260, y: 442 } : { x: 306, y: 376 };
  if (!options.inline) await phone.tap(point);
  const button = options.inline ? undefined : dateButton((await phone.read())[0].children[1]);
  const error = await setDate(phone, { point, button }, text).then(() => undefined, (err) => err.message);
  const two = (n) => String(n).padStart(2, '0');
  return { error, open: phone.open, set: `${phone.year}-${two(phone.month)}-${two(phone.day)} ${two(phone.hour)}:${two(phone.minute)}` };
};

test('a date is chosen in the calendar that a button of an iPhone app opens, in any language', async () => {
  const arabic = (m) => `${String(m).replace(/\d/g, (d) => String.fromCodePoint(0x660 + Number(d)))}‏/`;
  for (const options of [{}, { monthFirst: false }, { months: arabic }]) {
    assert.deepEqual(await type(options, '2025-12-03'), { error: undefined, open: undefined, set: '2025-12-03 05:00' });
    assert.deepEqual(await type(options, '2024-02-29'), { error: undefined, open: undefined, set: '2024-02-29 05:00' });
  }
});

test('a date, a time or both go to the button of an iPhone app that shows both', async () => {
  assert.deepEqual(await type({ time: true }, '2025-12-03 14:30'), { error: undefined, open: undefined, set: '2025-12-03 14:30' });
  assert.deepEqual(await type({ time: true }, '2025-12-03T00:05'), { error: undefined, open: undefined, set: '2025-12-03 00:05' });
  assert.deepEqual(await type({ time: true }, '23:59'), { error: undefined, open: undefined, set: '2026-05-28 23:59' });
  assert.deepEqual(await type({ time: true }, '2027-01-31'), { error: undefined, open: undefined, set: '2027-01-31 05:00' });
});

test('a calendar that is part of an iPhone screen takes a date, and stays', async () => {
  assert.deepEqual(await type({ inline: true }, '2025-12-03'), { error: undefined, open: 'date', set: '2025-12-03 05:00' });
  assert.match((await type({ inline: true }, '14:30')).error, /takes a date only/);
});

test('a date that an iPhone app does not take is an error', async () => {
  assert.match((await type({ last: 10 }, '2025-12-13')).error, /the app does not allow 2025-12-13/);
  assert.match((await type({ takes: false }, '2025-12-13')).error, /the app did not take 2025-12-13/);
  assert.match((await type({}, '14:30')).error, /this field takes a date only/);
  assert.throws(() => whenOf('2025-02-30'), /there is no day 2025-02-30/);
  for (const text of ['', 'tomorrow', '03/12/2025', '25:00']) assert.throws(() => whenOf(text), /takes a date like 2026-12-25, a time like 14:30/);
});

test('the button of a date is found by the words beside it, and other buttons stay what they are', async () => {
  const [app] = await phoneWith({}).read();
  assert.equal(matchElements(parseAxe([app]), { text: 'Birthday', field: 'text' })[0]?.text, 'Date Picker');
  const other = [node('Button', 'Size', [16, 292, 370, 52], { AXValue: 'Small' }), node('Button', 'Guests, Increment', [323, 485, 47, 32], { AXValue: '1', AXUniqueId: 'Increment' }), node('Button', 'May 28, 2026', [150, 424, 129, 36])];
  assert.deepEqual(parseAxe(other).map((e) => e.takes), [undefined, undefined, undefined]);
  assert.deepEqual(numbersIn('٢٨‏/٠٥‏/٢٠٢٦ at 5:07'), [28, 5, 2026, 5, 7]);
});
