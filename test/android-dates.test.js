import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isWhen, monthIn, pickerOn, setPicker, writtenDate } from '../src/drivers/android-dates.js';
import { readNodes } from '../src/drivers/android.js';

const SCREEN = { width: 1080, height: 2400 };
const DIALOG = [162, 597, 918, 1876];
/** A node as `uiautomator dump` writes it. The place is left, top, right, bottom. */
const node = (type, id, text, place, { says = '', on = true, taps = false } = {}, inside = []) =>
  `<node text="${text}" resource-id="${id}" class="${type}" content-desc="${says}" clickable="${taps}" enabled="${on}" bounds="[${place[0]},${place[1]}][${place[2]},${place[3]}]">${inside.join('')}</node>`;
const daysOf = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const two = (n) => String(n).padStart(2, '0');

/** An Android 15 phone with one picker of the kind that `draw` draws, and what a tap on its parts does. */
function phoneWith(draw, { locale = 'en-US', field = '', ...state } = {}) {
  const phone = { year: 2026, month: 5, day: 28, hour: 5, minute: 0, open: true, keys: false, ...state, field, patience: 30, pause: 1, set: undefined, focus: undefined };
  const parts = () => (phone.open ? draw(phone) : []);
  const screen = () => (phone.open ? node('android.widget.FrameLayout', 'android:id/content', '', DIALOG, {}, parts().map((p) => p.xml)) : node('android.widget.FrameLayout', 'android:id/content', '', [0, 0, 1080, 2400]));
  return Object.assign(phone, {
    locale: async () => locale,
    read: async () => Object.assign(readNodes(screen()), { screen: SCREEN }),
    tap: async ({ x, y }) => parts().findLast(({ at: [left, top, right, bottom], act }) => act && x >= left && x < right && y >= top && y < bottom)?.act(),
    drag: async (from, to) => void (phone.first = Math.min(Math.max((phone.first ?? 124) + Math.round((from.y - to.y) / 126), 0), phone.years?.[1] ?? 193)),
    write: async (value) => phone.focus?.(value, 'empty'),
    replace: async (value) => phone.focus?.(value, 'selected'),
  });
}
const part = (type, id, text, at, act, extra, inside) => ({ at, act, xml: node(type, id, text, at, { taps: Boolean(act), ...extra }, inside) });
const close = (phone) => () => ((phone.open = false), (phone.set = `${phone.year}-${two(phone.month)}-${two(phone.day)} ${two(phone.hour)}:${two(phone.minute)}`));

/** Android's own calendar. Its days say the whole date. */
const plainDate = (locale, last) => (phone) => {
  const name = new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(phone.year, phone.month - 1, 1));
  const turn = (by) => () => (phone.month += by) < 1 ? ((phone.month = 12), phone.year--) : phone.month > 12 && ((phone.month = 1), phone.year++);
  const cells = Array.from({ length: daysOf(phone.year, phone.month) }, (_, i) => part('android.view.View', '', String(i + 1), [215 + (i % 7) * 92, 1098 + Math.floor(i / 7) * 105, 307 + (i % 7) * 92, 1203 + Math.floor(i / 7) * 105], () => (phone.day = i + 1), { says: `${two(i + 1)} ${name} ${phone.year}`, on: !last || i < last }));
  const years = Array.from({ length: 8 }, (_, i) => 1900 + (phone.first ?? 124) + i).map((year, i) => part('android.widget.TextView', 'android:id/text1', String(year), [162, 840 + i * 111, 918, 951 + i * 111], () => Object.assign(phone, { year, list: false })));
  return [
    part('android.widget.TextView', 'android:id/date_picker_header_year', String(phone.year), [204, 618, 342, 709], () => (phone.list = true)),
    ...(phone.list
      ? [part('android.widget.ListView', 'android:id/date_picker_year_picker', '', [162, 840, 918, 1728], undefined, {}, years.map((p) => p.xml)), ...years.map((p) => ({ ...p, xml: '' }))]
      : [part('android.view.View', 'android:id/month_view', '', [162, 840, 918, 1728], undefined, {}, cells.map((p) => p.xml)), ...cells.map((p) => ({ ...p, xml: '' })), part('android.widget.ImageButton', 'android:id/prev', '', [198, 866, 324, 992], turn(-1)), part('android.widget.ImageButton', 'android:id/next', '', [756, 866, 882, 992], turn(1))]),
    part('android.widget.Button', 'android:id/button1', 'OK', [718, 1739, 886, 1865], close(phone)),
  ];
};

/** The calendars of Material Components and Compose. They take a typed date in the order of the language. */
const typedDate = (order, { compose = false, last = '9999', sign } = {}) => (phone) => {
  const take = (typed) => {
    // Each number that is full gets its sign, also where one was typed.
    const value = sign ? typed.replace(order[0] === 2 ? /^(\d\d)(.*?\d\d)/ : /^$/, `$1${sign}$2${sign}`) : typed;
    const groups = compose ? [value.slice(0, 2), value.slice(2, 4), value.slice(4)] : value.split(/\D/);
    phone.field = compose ? groups.join('/') : value;
    const [year, month, day] = order.map((i) => Number(groups[i]));
    if (`${year}-${two(month)}-${two(day)}` <= last && month <= 12) Object.assign(phone, { year, month, day, taken: true });
  };
  const header = `Month${phone.month} ${phone.day}, ${phone.year}`;
  const field = part('android.widget.EditText', '', phone.field, [132, 907, 948, 1054], () => (phone.focus = take));
  if (!compose)
    return [
      part('android.widget.TextView', 'a.b:id/mtrl_picker_header_selection_text', header, [132, 610, 854, 781]),
      part('android.widget.ImageButton', 'a.b:id/mtrl_picker_header_toggle', '', [854, 663, 910, 789], () => (phone.keys = !phone.keys)),
      ...(phone.keys ? [part('android.widget.LinearLayout', 'a.b:id/mtrl_picker_text_input_date', '', [132, 893, 948, 1054], undefined, {}, [field.xml]), { ...field, xml: '' }] : []),
      part('android.widget.Button', 'a.b:id/confirm_button', 'OK', [823, 1845, 910, 1870], close(phone)),
    ];
  const cells = Array.from({ length: 31 }, (_, i) => part('android.widget.TextView', '', `Someday, Month ${i + 1}, 2026`, [215 + (i % 7) * 92, 1098 + Math.floor(i / 7) * 105, 307 + (i % 7) * 92, 1203 + Math.floor(i / 7) * 105], () => {}));
  const wrong = () => assert.fail('a tap went beside the button for typing');
  return [
    part('android.widget.TextView', '', header, [170, 656, 630, 761]),
    part('android.view.View', '', '', [790, 646, 910, 772], () => (phone.keys = !phone.keys), { says: 'toggle' }),
    ...(phone.keys ? [field] : [part('android.view.View', '', 'May 2026', [170, 818, 407, 944], wrong), part('android.view.View', '', '', [600, 818, 725, 944], wrong), part('android.view.View', '', '', [730, 818, 855, 944], wrong), ...cells]),
    part('android.view.View', '', 'No', [500, 1836, 640, 1870], wrong),
    part('android.view.View', '', 'Fine', [744, 1836, 896, 1870], close(phone)),
  ];
};

const plainTime = (halves) => (phone) => [
  ...(phone.keys
    ? [
        part('android.widget.EditText', 'android:id/input_hour', String(halves ? phone.hour % 12 || 12 : phone.hour), [225, 1245, 340, 1385], () => (phone.focus = (v) => (phone.hour = halves ? (Number(v) % 12) + (phone.hour >= 12 ? 12 : 0) : Number(v)))),
        part('android.widget.EditText', 'android:id/input_minute', two(phone.minute), [356, 1245, 487, 1385], () => (phone.focus = (v, how) => how === 'empty' && (phone.minute = Number(v)))),
        ...(halves ? [part('android.widget.Spinner', 'android:id/am_pm_spinner', '', [623, 1259, 855, 1385])] : []),
      ]
    : [
        part('android.view.View', 'android:id/radial_picker', '', [204, 1021, 876, 1609]),
        ...(halves ? [part('android.widget.RadioButton', 'android:id/am_label', 'AM', [763, 722, 876, 826], () => (phone.hour %= 12)), part('android.widget.RadioButton', 'android:id/pm_label', 'PM', [763, 827, 876, 953], () => (phone.hour = (phone.hour % 12) + 12))] : []),
      ]),
  part('android.widget.ImageButton', 'android:id/toggle_mode', '', [194, 1619, 321, 1746], () => (phone.keys = !phone.keys)),
  part('android.widget.Button', 'android:id/button1', 'OK', [718, 1620, 886, 1746], close(phone)),
];

const materialTime = (phone) => {
  const field = (name, left, value, put) => {
    const at = [left, 729, left + 250, 939];
    const inner = phone.at === name ? node('android.widget.EditText', '', two(value), at, { taps: true }) : node('android.view.View', '', two(value), at, { taps: true });
    return part('android.widget.FrameLayout', `a.b:id/${name}`, '', at, () => ((phone.at = name), (phone.focus = (v, how) => (put(how === 'empty' ? v.slice(1) : v), name === 'material_hour_text_input' && (phone.at = 'material_minute_text_input')))), {}, [inner]);
  };
  return [
    ...(phone.keys
      ? [part('android.widget.LinearLayout', 'a.b:id/material_textinput_timepicker', '', [172, 708, 908, 982]), field('material_hour_text_input', 172, phone.hour % 12 || 12, (v) => (phone.hour = (Number(v) % 12) + (phone.hour >= 12 ? 12 : 0))), field('material_minute_text_input', 487, phone.minute, (v) => (phone.minute = Number(v)))]
      : [part('android.view.ViewGroup', 'a.b:id/material_timepicker_view', '', [172, 698, 908, 1696])]),
    part('android.view.View', 'a.b:id/material_clock_period_am_button', 'AM', [771, 698, 908, 820], () => (phone.hour %= 12)),
    part('android.view.View', 'a.b:id/material_clock_period_pm_button', 'PM', [771, 821, 908, 947], () => (phone.hour = (phone.hour % 12) + 12)),
    part('android.widget.Button', 'a.b:id/material_timepicker_mode_button', '', [165, 1759, 268, 1870], () => (phone.keys = !phone.keys)),
    part('android.widget.Button', 'a.b:id/material_timepicker_ok_button', 'OK', [782, 1764, 910, 1870], close(phone)),
  ];
};

const halves = (phone) =>
  [['AM', 613, () => (phone.hour %= 12)], ['PM', 718, () => (phone.hour = (phone.hour % 12) + 12)]].map(([name, top, act]) => {
    const drawn = part('android.view.View', '', '', [778, top, 904, top + 105], act, {}, [node('android.widget.TextView', '', name, [812, top + 36, 869, top + 89])]);
    return { ...drawn, xml: drawn.xml.replace('<node ', `<node checked="${(name === 'PM') === phone.hour >= 12}" `) };
  });

/** The clock of Compose, whose words are only read out. A tap sets every fifth minute, a finger that moves each. */
const composeTime = (hours, { digits = String } = {}) => (phone) => {
  const [x, y] = [540, 1263];
  const onDial = phone.dial === 'minutes' ? Array.from({ length: 12 }, (_, i) => i * 5) : Array.from({ length: hours }, (_, i) => (hours === 12 ? i || 12 : i));
  const dial = onDial.map((number, i) => {
    const [angle, radius] = [(i / 12) * 2 * Math.PI, i < 12 ? 265 : 170];
    const [left, top] = [Math.round(x + Math.sin(angle) * radius) - 40, Math.round(y - Math.cos(angle) * radius) - 40];
    const at = [left, top, left + 80, top + 80];
    const act = () => (phone.dial === 'minutes' ? (phone.minute = number) : ((phone.hour = hours === 12 ? (number % 12) + (phone.hour >= 12 ? 12 : 0) : number), (phone.dial = 'minutes')));
    return part('android.view.View', '', '', at, act, {}, [node('android.view.View', '', '', at, { says: `${digits(number)} o'clock` })]);
  });
  phone.drag = async (from, to) => {
    // The touch counts only after a few points, so where it began must not matter.
    const angle = Math.atan2(to.x - x, y - to.y);
    assert.equal(phone.dial, 'minutes');
    assert.ok(Math.hypot(to.x - x, to.y - y) < 280 && Math.hypot(from.x - x, from.y - y) > 60);
    phone.minute = (phone.slips = (phone.slips ?? 0) - 1) >= 0 ? 59 : (Math.round((angle / Math.PI) * 30) + 60) % 60;
  };
  // Android does not call the one that is chosen clickable.
  const box = (says, value, left, name) => part('android.view.View', '', '', [left, 622, left + 252, 832], () => (phone.dial = name), { taps: phone.dial !== name }, [node('android.view.View', '', '', [left, 622, left + 252, 832], { says }), node('android.widget.TextView', '', digits(two(value)), [left + 42, 639, left + 211, 815], { says: `${digits(value)} x` })]);
  return [
    box('Select hour', hours === 12 ? phone.hour % 12 || 12 : phone.hour, 183),
    box('Select minutes', phone.minute, 498, 'minutes'),
    ...(hours === 12 ? halves(phone) : []),
    ...dial,
    part('android.view.View', '', 'No', [600, 1726, 740, 1852], () => assert.fail('the wrong button')),
    part('android.view.View', '', 'Fine', [745, 1726, 897, 1852], close(phone)),
  ];
};

/** The clock of Compose with two boxes for typing, of which one is a field at a time. It loses keys, and takes a text as a whole. */
const composeTyped = (hours) => (phone) => {
  const [open, other] = phone.dial === 'minutes' ? ['minute', 'hour'] : ['hour', 'minute'];
  const at = { hour: [183, 643, 435, 832], minute: [498, 643, 750, 832] };
  const shown = { hour: hours === 12 ? phone.hour % 12 || 12 : phone.hour, minute: phone.minute };
  phone.fill = async (value) => {
    assert.match(value, /^\d\d$/);
    if (phone.deaf) return;
    phone[open] = open === 'hour' && hours === 12 ? Number(value) % 12 : Number(value); // an hour resets the half of the day
    if (open === 'hour' && hours === 12 && Number(value) > 1) phone.dial = 'minutes';
  };
  return [
    part('android.widget.EditText', '', two(shown[open]), at[open], () => {}),
    part('android.view.View', '', '', at[other], () => (phone.dial = other === 'minute' ? 'minutes' : undefined), {}, [node('android.widget.TextView', '', two(shown[other]), at[other])]),
    ...(hours === 12 ? halves(phone) : []),
    part('android.view.View', '', 'No', [600, 1726, 740, 1852], () => assert.fail('the wrong button')),
    part('android.view.View', '', 'Fine', [745, 1726, 897, 1852], close(phone)),
  ];
};

const set = async (draw, text, options) => {
  const phone = phoneWith(draw, options);
  const error = await setPicker(phone, text).then(() => undefined, (err) => err.message);
  return error ?? phone.set;
};

test("a date is chosen in Android's own calendar, also years away and in another language", async () => {
  for (const locale of ['en-US', 'de-DE', 'ja-JP', 'ar-EG', 'id-ID']) assert.equal(await set(plainDate(locale), '2025-12-03', { locale }), '2025-12-03 05:00', locale);
  assert.equal(await set(plainDate('en-US'), '1987-02-28'), '1987-02-28 05:00');
  assert.equal(await set(plainDate('en-US'), '2026-05-01'), '2026-05-01 05:00');
  assert.match(await set(plainDate('en-US', 10), '2026-05-11'), /the app does not allow 2026-05-11/);
  assert.match(await set(plainDate('en-US'), '2099-01-01', { years: [0, 130] }), /the app does not allow 2099-01-01/);
});

test('a date is typed into the calendars of Material and Compose, in the order of the language', async () => {
  assert.equal(await set(typedDate([2, 0, 1]), '2025-12-03', { field: '05/28/2026' }), '2025-12-03 05:00');
  assert.equal(await set(typedDate([2, 1, 0]), '2025-12-03', { locale: 'de-DE', field: 'TT.MM.JJJJ' }), '2025-12-03 05:00');
  assert.equal(await set(typedDate([2, 0, 1], { sign: '/' }), '2025-12-03', { field: '05/28/2026' }), '2025-12-03 05:00', 'the field puts the signs in');
  assert.equal(await set(typedDate([2, 0, 1], { compose: true }), '2025-12-03'), '2025-12-03 05:00');
  for (const compose of [false, true]) assert.match(await set(typedDate([2, 0, 1], { compose, last: '2026-06-01' }), '2026-12-03'), /the app does not allow 2026-12-03/);
  assert.equal(writtenDate('2025-12-03', 'ko-KR').text, '2025.12.03.');
  assert.equal(writtenDate('2025-12-03', 'nl-NL', '28-05-2026').text, '03-12-2025');
});

test('a time is typed into the clocks of Android and Material, with and without AM and PM', async () => {
  for (const [text, wanted] of [['00:05', '00:05'], ['14:30', '14:30'], ['12:00', '12:00'], ['9:45', '09:45']]) {
    for (const draw of [plainTime(true), plainTime(false), materialTime]) assert.equal(await set(draw, text), `2026-05-28 ${wanted}`);
    assert.equal(await set(plainTime(true), text, { keys: true }), `2026-05-28 ${wanted}`, 'the clock takes typing already');
  }
});

test('a time is set in the clocks of Compose, on the dial also the minutes between two numbers', async () => {
  const arabic = (n) => String(n).replace(/\d/g, (d) => String.fromCodePoint(0x660 + Number(d)));
  for (const time of ['00:05', '14:30', '12:59', '09:47', '23:01'])
    for (const hours of [12, 24]) {
      assert.equal(await set(composeTime(hours), time), `2026-05-28 ${time}`, `${hours} hours`);
      assert.equal(await set(composeTime(hours, { digits: arabic }), time, { dial: 'minutes' }), `2026-05-28 ${time}`, 'in Arabic, with the minutes in front');
    }
  assert.equal(await set(composeTime(12), '14:31', { slips: 2 }), '2026-05-28 14:31', 'the finger slipped at first');
  assert.match(await set(composeTime(12), '14:31', { slips: 9 }), /did not take the minutes of 14:31/);
  assert.match(await set(composeTime(12), '2025-12-03'), /the app asks for a time, not for a date/);
});

test('a time is set in the clock of Compose that has fields in place of a dial', async () => {
  for (const time of ['00:05', '01:08', '14:30', '12:59', '09:47', '23:01'])
    for (const hours of [12, 24]) for (const dial of [undefined, 'minutes']) assert.equal(await set(composeTyped(hours), time, { dial }), `2026-05-28 ${time}`, `${hours} hours`);
  assert.equal(await set(composeTyped(24), '14:31', { deaf: true }), 'the clock did not take the hour of 14:31');
});

test('a picker that asks for something else is an error', async () => {
  assert.match(await set(plainTime(true), '2025-12-03'), /the app asks for a time, not for a date/);
  assert.match(await set(plainDate('en-US'), '14:30'), /the app asks for a date, not for a time/);
  assert.match(await set(plainDate('en-US'), '2025-12-03 14:30'), /the app did not ask for a time/);
  assert.match(await set(() => [], '14:30'), /the app did not ask for a time/);
});

test('only dates and times look for a picker, and only a picker is taken for one', () => {
  assert.deepEqual(['2025-12-03', '14:30', '2025-12-03 14:30', 'Ann', '12/03/2025', '2025'].map(isWhen), [true, true, true, false, false, false]);
  assert.equal(pickerOn(readNodes(node('android.widget.EditText', 'a.b:id/date', '2026-05-28', DIALOG, { taps: true }))), undefined);
  const page = [node('android.widget.EditText', '', '05', [100, 600, 300, 700], { taps: true }), node('android.widget.TextView', '', '12', [400, 600, 600, 700])];
  assert.equal(pickerOn(Object.assign(readNodes(node('android.widget.FrameLayout', 'android:id/content', '', [0, 0, 1080, 2400], {}, page)), { screen: SCREEN })), undefined, 'two numbers on a page are no clock');
  assert.equal(monthIn('01 11月 2026', 'ja-JP'), 11);
});
