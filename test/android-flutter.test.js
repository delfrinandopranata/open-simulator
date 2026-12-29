import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isOverPage, pickerOn, setPicker } from '../src/drivers/android-dates.js';
import { AndroidDriver, readNodes } from '../src/drivers/android.js';

const SCREEN = { width: 1080, height: 2400 };
const two = (n) => String(n).padStart(2, '0');
const [VIEW, BUTTON, FIELD, RADIO, SEEK] = ['view.View', 'widget.Button', 'widget.EditText', 'widget.RadioButton', 'widget.SeekBar'];

/** Flutter's calendar and clock as Android 15 lists them, with what a tap on their parts does. */
function phoneWith(draw, { locale = 'en-US', ...state } = {}) {
  const phone = { year: 2026, month: 5, day: 28, hour: 5, minute: 0, open: true, patience: 30, pause: 1, first: 2013, set: undefined, ...state };
  let taps = [];
  phone.part = (type, says, at, act, { text = '', inside = '', more = '' } = {}) => {
    if (act) taps.push({ at, act });
    return `<node text="${text}" resource-id="" class="android.${type}" content-desc="${says}" clickable="${Boolean(act)}" enabled="true"${more} bounds="[${at[0]},${at[1]}][${at[2]},${at[3]}]">${inside}</node>`;
  };
  const screen = () => {
    taps = [];
    const own = phone.open ? draw(phone).join('') + phone.part(VIEW, 'Dismiss', [0, 0, 1080, 2400], () => (phone.open = false)) : '';
    if (phone.open) taps.unshift(taps.pop());
    return phone.part(VIEW, '', [0, 0, 1080, 2400], undefined, { inside: phone.part(BUTTON, 'Birthday', [40, 40, 500, 140], () => {}) + own });
  };
  return Object.assign(phone, {
    locale: async () => locale,
    read: async () => Object.assign(readNodes(screen()), { screen: SCREEN }),
    tap: async ({ x, y }) => (screen(), taps.findLast(({ at: [left, top, right, bottom] }) => x >= left && x < right && y >= top && y < bottom)?.act()),
    drag: async (from, to) => void (phone.first = Math.min(Math.max(phone.first + Math.round((from.y - to.y) / 137) * 3, 1950), 2013)),
    // Nothing there takes Ctrl+A, so what is typed only adds to what is in the field.
    clear: async () => phone.focus && (phone.fields[phone.focus] = ''),
    write: async (value) => phone.write_(value),
    replace: async (value) => phone.write_(value),
    write_: (value) => phone.focus && (phone.fields[phone.focus] += value),
  });
}
const closing = (phone) => [phone.part(BUTTON, 'Cancel', [625, 1851, 803, 1977], () => (phone.open = false)), phone.part(BUTTON, 'OK', [824, 1851, 992, 1977], () => ((phone.open = false), (phone.set = phone.result())))];

const calendar = (shown = 'en-US', { last = '9999' } = {}) => (phone) => {
  phone.result = () => (phone.keys ? phone.fields.date : `${phone.year}-${two(phone.month)}-${two(phone.day)}`);
  phone.fields ??= { date: `${two(phone.month)}/${two(phone.day)}/${phone.year}` };
  const turn = (by) => () => (phone.month += by) < 1 ? ((phone.month = 12), phone.year--) : phone.month > 12 && ((phone.month = 1), phone.year++);
  const toggle = phone.only ? '' : phone.part(BUTTON, 'Switch', [855, 649, 981, 775], () => (phone.keys = !phone.keys));
  const title = phone.part(VIEW, 'Select date&#10;Thu, May 28', [68, 491, 1013, 806], undefined, { inside: toggle && phone.part(VIEW, '', [855, 649, 981, 775], undefined, { inside: toggle }) });
  if (phone.keys) return [title, phone.part(FIELD, '', [173, 900, 908, 1047], () => (phone.focus = 'date'), { text: phone.fields.date, more: phone.focus ? ' focused="true"' : '' }), ...closing(phone)];
  const written = (day) => new Intl.DateTimeFormat(shown, { dateStyle: 'full' }).format(new Date(phone.year, phone.month - 1, day));
  const years = phone.part(BUTTON, `Select year&#10;May ${phone.year}`, [110, 806, 719, 943], () => (phone.list = !phone.list));
  if (phone.list) {
    const cells = Array.from({ length: 18 }, (_, i) => phone.first + i).map((year, i) => phone.part(BUTTON, String(year), [110 + (i % 3) * 294, 985 + Math.floor(i / 3) * 133, 383 + (i % 3) * 294, 1118 + Math.floor(i / 3) * 133], () => Object.assign(phone, { year, list: false })));
    return [title, years, phone.part('widget.ScrollView', '', [68, 985, 1013, 1783], undefined, { more: ' scrollable="true"', inside: cells.join('') }), ...closing(phone)];
  }
  const count = new Date(phone.year, phone.month, 0).getDate();
  const days = Array.from({ length: count }, (_, i) => i + 1).filter((day) => `${phone.year}-${two(phone.month)}-${two(day)}` <= last);
  const cells = days.map((day) => phone.part(BUTTON, `${day}, ${written(day)}`, [99 + ((day - 1) % 7) * 126, 1069 + Math.floor((day - 1) / 7) * 126, 225 + ((day - 1) % 7) * 126, 1195 + Math.floor((day - 1) / 7) * 126], () => (phone.day = day)));
  return [title, years, phone.part(BUTTON, 'Previous month', [750, 811, 876, 937], turn(-1)), phone.part(BUTTON, 'Next month', [876, 811, 1002, 937], turn(1)), phone.part(VIEW, '', [68, 943, 1013, 1825], undefined, { more: ' scrollable="true"', inside: phone.part(VIEW, '', [99, 943, 981, 1825], undefined, { inside: cells.join('') }) }), ...closing(phone)];
};

const clock = ({ halves = true } = {}) => (phone) => {
  phone.fields ??= { hour: '5', minute: '00' };
  phone.half ??= 0;
  phone.result = () => `${two((Number(phone.fields.hour) % (halves ? 12 : 24)) + (halves ? phone.half * 12 : 0))}:${phone.fields.minute}`;
  const box = (name, at) =>
    phone.keys
      ? phone.part(FIELD, '', at, () => Object.assign(phone, { focus: name }), { text: phone.fields[name], more: phone.focus === name ? ' focused="true"' : '' })
      : phone.part(SEEK, `Select ${name}s ${phone.fields[name]}`, at);
  return [
    box('hour', [173, 1058, 425, 1247]),
    box('minute', [488, 1058, 740, 1247]),
    ...(halves ? ['AM', 'PM'].map((name, i) => phone.part(RADIO, name, [771, 1027 + i * 126, 908, 1153 + i * 126], () => (phone.half = i), { more: ` checkable="true" checked="${phone.half === i}"` })) : []),
    phone.dialOnly ? '' : phone.part(BUTTON, 'Switch', [173, 1394, 299, 1520], () => Object.assign(phone, { keys: !phone.keys, focus: undefined })),
    ...closing(phone),
  ];
};
const setOn = async (phone, text) => (await setPicker(phone, text), phone.set);

test("a date is chosen in Flutter's calendar, also years away and where the app speaks another language than the phone", async () => {
  assert.equal(await setOn(phoneWith(calendar()), '2026-05-03'), '2026-05-03');
  assert.equal(await setOn(phoneWith(calendar()), '2025-12-24'), '2025-12-24');
  assert.equal(await setOn(phoneWith(calendar()), '1961-02-28'), '1961-02-28');
  assert.equal(await setOn(phoneWith(calendar('en-US'), { locale: 'de-DE' }), '2026-10-31'), '2026-10-31');
  assert.equal(await setOn(phoneWith(calendar('ja-JP'), { locale: 'ja-JP' }), '2026-07-09'), '2026-07-09');
  await assert.rejects(setOn(phoneWith(calendar('en-US', { last: '2026-05-28' })), '2026-05-30'), /does not allow 2026-05-30/);
});

test("Flutter's calendar goes back to its days where it opens with a field, and takes a typed date where it has only that", async () => {
  assert.equal(await setOn(phoneWith(calendar(), { keys: true }), '2026-08-15'), '2026-08-15');
  assert.equal(await setOn(phoneWith(calendar(), { keys: true, only: true }), '2026-08-15'), '08/15/2026');
  assert.equal(await setOn(phoneWith(calendar(), { keys: true, only: true, locale: 'en-GB' }), '2026-08-15'), '15/08/2026');
});

test("a time is typed into Flutter's clock, with and without AM and PM", async () => {
  assert.equal(await setOn(phoneWith(clock()), '14:31'), '14:31');
  assert.equal(await setOn(phoneWith(clock(), { keys: true }), '00:07'), '00:07');
  assert.equal(await setOn(phoneWith(clock({ halves: false })), '23:59'), '23:59');
  await assert.rejects(setOn(phoneWith(clock(), { dialOnly: true }), '14:31'), /no button for typing/);
});

test('other questions of a Flutter app with fields are not taken for a calendar or a clock', async () => {
  const kindOf = async (draw) => {
    const nodes = await phoneWith(draw).read();
    return [pickerOn(nodes)?.asks, isOverPage(nodes)];
  };
  const ask = (...fields) => (phone) => [
    phone.part(VIEW, 'Rename it?', [173, 800, 908, 880]),
    ...fields.map((text, i) => phone.part(FIELD, '', [173 + i * 400, 900, 500 + i * 400, 1047], () => {}, { text })),
    ...closing(Object.assign(phone, { result: () => 'x' })),
  ];
  assert.deepEqual(await kindOf(ask('')), [undefined, true]);
  assert.deepEqual(await kindOf(ask('2026-05-28')), [undefined, true]);
  assert.deepEqual(await kindOf(ask('', '')), [undefined, true]);
  assert.deepEqual(await kindOf(ask('Ann', 'Lee')), [undefined, true]);
  assert.deepEqual(await kindOf(clock()), ['time', true]);
  assert.deepEqual(await kindOf(calendar()), ['date', true]);
});

test('a field of a Flutter app is emptied although Ctrl+A does nothing there', async () => {
  const phone = new AndroidDriver();
  let text = 'Ann Lee';
  const keys = [];
  const answer = async (command) => {
    if (/uiautomator/.test(command)) return { stdout: `<hierarchy><node text="${text}" class="android.widget.EditText" focused="true" bounds="[0,0][900,100]" /></hierarchy>` };
    if (/^input|^if input/.test(command)) {
      // The first Delete, after a Ctrl+A that nothing took.
      const count = /^if/.test(command) ? 1 : command.split(' ').filter((key) => key === '67').length;
      text = text.slice(0, Math.max(0, text.length - count));
      keys.push(count);
    }
    return { stdout: '' };
  };
  Object.assign(phone, { shell: answer, adb: (args) => answer(args.join(' ')) });
  assert.equal(await phone.clear(), true);
  assert.equal(text, '');
  assert.deepEqual(keys, [1, 6]);
});
