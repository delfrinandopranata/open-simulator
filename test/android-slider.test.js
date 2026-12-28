import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { AndroidDriver, parseUiAutomator, readNodes } from '../src/drivers/android.js';
import { isRightToLeft, pictureOf, pointOf, shareIn, shareOf, sliderAt, supportsRtl } from '../src/drivers/android-slider.js';
import { matchElements } from '../src/elements.js';
import { runStep } from '../src/index.js';

const node = (type, [left, top, right, bottom], says = '', inside = '', text = '') => `<node text="${text}" class="${type}" content-desc="${says}" enabled="true" bounds="[${left},${top}][${right},${bottom}]">${inside}</node>`;
const bar = (place, says, inside) => node('android.widget.SeekBar', place, says, inside);
const page = (...parts) => `<hierarchy>${node('android.widget.FrameLayout', [0, 0, 1080, 2400], '', parts.join(''))}</hierarchy>`;
/** As Android 15 lists them, at 420 dpi. */
const SLIDERS = {
  android: bar([40, 387, 1040, 434], 'Volume'),
  material: bar([40, 681, 1040, 807], 'Tone', bar([299, 681, 425, 807], 'Tone,Value, 30')),
  compose: node('androidx.compose.ui.platform.ComposeView', [0, 136, 1080, 1123], '', bar([16, 414, 1064, 530], 'Light')),
  web: node('android.webkit.WebView', [40, 1000, 1040, 1400], '', bar([61, 1100, 961, 1142], 'Web')),
};
const pointFor = (kind, share, more) => {
  const nodes = readNodes(page(SLIDERS[kind]));
  const { x, y, width, height } = nodes.find((n) => /SeekBar$/.test(n.attr('class'))).box;
  return pointOf(sliderAt(nodes, { x: x + width / 2, y: y + height / 2 }), share, { density: 420, ...more }).x;
};

test('a share of the way lies where the emulator showed it', () => {
  // Taps on a real emulator set Volume 23 at 290 and 77 at 790, Tone 21.8 at 290, and Light 0.234 at 278.
  const isAbout = (kind, share, x) => assert.ok(Math.abs(pointFor(kind, share) - x) <= 4, `${kind} ${share}: ${pointFor(kind, share)}, not ${x}`);
  isAbout('android', 0.23, 290);
  isAbout('android', 0.77, 790);
  isAbout('material', 0.21783, 290);
  isAbout('material', 0.95147, 940);
  isAbout('compose', 0.23401, 278);
  isAbout('compose', 0.92538, 959);
  // Right past the end, which each of them still takes.
  assert.deepEqual(Object.keys(SLIDERS).slice(0, 3).map((kind) => pointFor(kind, 0)), [79, 95, 45]);
  assert.equal(pointFor('android', 0.8, { isMirrored: true }), pointFor('android', 0.2));
  assert.equal(pointFor('web', 0.8, { isMirrored: true }), pointFor('web', 0.8), 'a page does not turn with the phone');
});

test('a slider with two knobs, and one that stands upright, are refused', () => {
  const range = readNodes(page(bar([40, 1035, 1040, 1161], 'Range', bar([211, 1035, 337, 1161], 'Start') + bar([654, 1035, 780, 1161], 'End'))));
  assert.throws(() => pointOf(sliderAt(range, { x: 540, y: 1100 }), 0.5, { density: 420 }), /has one knob/);
  const upright = readNodes(page(bar([500, 400, 616, 1400], 'Bass')));
  assert.throws(() => pointOf(sliderAt(upright, { x: 550, y: 900 }), 0.5, { density: 420 }), /lies on its side/);
  assert.deepEqual(['80%', ' 12.5 % ', '0%'].map(shareIn), [0.8, 0.125, 0]);
  for (const text of ['80', '101%', 'loud']) assert.throws(() => shareIn(text), /from 0% to 100%/);
});

/** A compiled manifest with an `application` that has these attributes, by their number in Android. */
function manifestWith(attributes) {
  const chunk = (type, header, body = Buffer.alloc(0)) => {
    const out = Buffer.concat([Buffer.alloc(8), header, body]);
    out.writeUInt16LE(type, 0);
    out.writeUInt16LE(8 + header.length, 2);
    out.writeUInt32LE(out.length, 4);
    return out;
  };
  const numbers = (...values) => Buffer.from(Uint32Array.from(values).buffer);
  const ids = Object.keys(attributes).map(Number);
  const start = Buffer.alloc(20);
  start.writeUInt16LE(20, 8);
  start.writeUInt16LE(20, 10);
  start.writeUInt16LE(ids.length, 12);
  const values = ids.map((id, i) => {
    const one = Buffer.concat([numbers(0, i, 0xffffffff, 0, attributes[id] ? 0xffffffff : 0)]);
    one.writeUInt16LE(8, 12);
    one.writeUInt8(0x12, 15);
    return one;
  });
  return chunk(0x0003, Buffer.alloc(0), Buffer.concat([chunk(0x0180, Buffer.alloc(0), numbers(...ids)), chunk(0x0102, numbers(1, 0xffffffff), Buffer.concat([start, ...values]))]));
}
const [DEBUGGABLE, SUPPORTS_RTL] = [0x0101000f, 0x010103af];

test('whether an app runs from right to left comes from its manifest and its language', () => {
  assert.equal(supportsRtl(manifestWith({ [DEBUGGABLE]: false, [SUPPORTS_RTL]: true })), true);
  assert.equal(supportsRtl(manifestWith({ [DEBUGGABLE]: true, [SUPPORTS_RTL]: false })), false);
  assert.equal(supportsRtl(manifestWith({ [DEBUGGABLE]: true })), false);
  assert.equal(supportsRtl(Buffer.from('unzip: no such file')), false);
  assert.deepEqual(['ar-EG', 'he', 'fa-IR', 'en-US', 'arn', 'id-ID'].map(isRightToLeft), [true, true, true, false, false, false]);
});

test('of the picture of a slider, only a checksum leaves the phone', async () => {
  const [width, height] = [4, 3];
  const file = join(await mkdtemp(join(tmpdir(), 'slider-')), 'screen');
  const sumWith = async (changed) => {
    const raw = Buffer.alloc(16 + width * height * 4);
    if (changed !== undefined) raw.fill(255, 16 + changed * 4, 20 + changed * 4);
    await writeFile(file, raw);
    const command = pictureOf({ attr: () => '', box: { x: 1, y: 1, width: 2, height: 1 } }, { width, height });
    return execFileSync('sh', ['-c', command.replace('screencap', `cat ${file}`)], { encoding: 'utf8' });
  };
  const before = await sumWith();
  assert.match(before, /^[0-9a-f]{32}\b/);
  assert.notEqual(await sumWith(5), before);
  assert.equal(await sumWith(1), before, 'above the slider');
  assert.equal(await sumWith(9), before, 'below it');
});

/** A phone with one of the app's own sliders under the word "Volume", which can lose a tap. */
function phoneWith({ loses = 0, locale = 'en-US' } = {}) {
  const phone = { at: 0, taps: [], typed: [], loses };
  const xml = page(node('android.widget.TextView', [40, 330, 300, 380], '', '', 'Volume'), bar([40, 387, 1040, 434], ''), node('android.widget.EditText', [40, 600, 1040, 700], '', '', 'Name'));
  const driver = new AndroidDriver();
  driver.adb = async (args, { binary } = {}) => {
    const command = args.at(-1);
    let stdout = '';
    if (command.startsWith('uiautomator dump')) stdout = xml;
    else if (command === 'wm size') stdout = 'Physical size: 1080x2400';
    else if (command === 'wm density') stdout = 'Physical density: 420';
    else if (command.startsWith('dumpsys activity')) stdout = '  topResumedActivity=ActivityRecord{1 u0 a.b/.Main t1}';
    else if (command.startsWith('dumpsys input_method')) stdout = 'mInputShown=true mServedInputConnection=x';
    else if (command.startsWith('cmd locale')) stdout = `Locales for a.b for user 0 are [${locale}]`;
    else if (command.includes('AndroidManifest.xml')) stdout = manifestWith({ [SUPPORTS_RTL]: true });
    else if (command.startsWith('screencap |')) stdout = `${phone.at}  -`;
    else if (command.startsWith('input tap')) {
      const x = Number(command.split(' ')[2]);
      phone.taps.push(x);
      if (phone.taps.length === 1 || phone.loses-- <= 0) phone.at = x;
    } else if (command.includes('input text')) phone.typed.push(command);
    return { code: 0, stdout: binary ? Buffer.from(stdout) : String(stdout), stderr: '' };
  };
  return Object.assign(phone, { driver });
}

test('`type` puts the slider under its name where it belongs, also when a tap gets lost', async () => {
  const step = { action: 'type', text: '80%', into: { text: 'Volume' } };
  const phone = phoneWith();
  await runStep(phone.driver, step);
  assert.deepEqual(phone.taps, [540, 815]);
  const lossy = phoneWith({ loses: 1 });
  await runStep(lossy.driver, step);
  assert.deepEqual([lossy.taps, lossy.at], [[540, 815, 815], 815]);
  const mirrored = phoneWith({ locale: 'ar-EG' });
  await runStep(mirrored.driver, step);
  assert.deepEqual(mirrored.taps, [540, 265]);
  await assert.rejects(runStep(phone.driver, { ...step, text: '80' }), /a slider on Android takes how far along it is/);
  assert.deepEqual([phone, lossy, mirrored].flatMap((p) => p.typed), [], 'nothing goes into the field with the focus');
});

test('the knob inside a slider is not a field of its own', () => {
  const elements = parseUiAutomator(page(SLIDERS.material));
  assert.deepEqual(elements.filter((e) => e.takes).map((e) => e.text), ['Tone']);
  assert.equal(matchElements(elements, { text: 'Tone', field: 'text' })[0].width, 1000);
});

test('a slider of Flutter is as wide as the view around its knob', () => {
  const [left, right] = [42, 1038];
  const flutter = (knob) => readNodes(page(node('android.view.View', [left, 1407, right, 1533], '', node('android.view.View', [0, 0, 1080, 2400]) + bar([knob, 1407, knob + 126, 1533], '30%'))));
  const at = { x: 540, y: 1470 };
  const slider = sliderAt(flutter(303), at);
  assert.ok(Math.abs(shareOf(slider, { density: 420 }) - 0.3) < 0.002);
  assert.equal(pointOf(slider, 0.8, { density: 420 }).x, 801);
  assert.ok(sliderAt(flutter(738), at), 'the slider stays the same one when its knob moves away');
  const [element] = parseUiAutomator(page(node('android.view.View', [left, 1407, right, 1533], '', bar([303, 1407, 429, 1533], '30%')))).filter((e) => e.takes);
  assert.deepEqual([element.x, element.width, element.aim], [42, 996, { x: 366, y: 1470 }]);
  // Two knobs stay refused.
  const range = readNodes(page(node('android.view.View', [left, 1407, right, 1533], '', bar([303, 1407, 429, 1533], '30%') + bar([603, 1407, 729, 1533], '60%'))));
  assert.throws(() => pointOf(sliderAt(range, at), 0.5, { density: 420 }), /has one knob/);
});
