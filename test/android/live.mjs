// Tests an app of our own on a real emulator, from installation to crash. Usage: node test/android/live.mjs <app.apk> [report folder] [1/2 or 2/2 for a half of it]
import assert from 'node:assert/strict';
import { copyFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createDriver } from '../../src/drivers/index.js';
import { touchedWindow } from '../../src/drivers/android.js';
import { ScreenReader } from '../../src/drivers/android-reader.js';
import { framesOf } from '../../src/film.js';
import { checkRequest, parseFlow } from '../../src/flow.js';
import { fromMaestro } from '../../src/maestro.js';
import { runFlow } from '../../src/runner.js';

const [apk, out = 'android-live', part] = process.argv.slice(2);
assert.ok([undefined, '1/2', '2/2'].includes(part), 'the third word is 1/2, 2/2 or nothing');
const APP = 'dev.opensimulator.sample';
const SLOW = 60_000;
const see = (text) => ({ waitFor: { text, timeout: SLOW } });

const driver = await createDriver('android', {});
console.log(`Ready: ${driver.device}`);
// Android's own reader steps in where ours does not work, which would hide that behind a slower test.
let theirs = 0;
const adb = driver.adb.bind(driver);
driver.adb = (args, options) => ((theirs += /uiautomator dump/.test(args[1]) ? 1 : 0), adb(args, options));
assert.match(driver.device, /^pixel_7, Android \d+$/);

async function flow(name, steps, options) {
  console.log(`\n${name}`);
  const parsed = parseFlow(steps);
  checkRequest({ target: 'android', steps: parsed.steps });
  const onStep = (e) => console.log(`${e.ok ? 'ok    ' : 'FAILED'} ${e.action} ${e.error ?? e.output ?? ''}`);
  return runFlow(driver, parsed, { outDir: join(out, name), onStep, ...options });
}
const passes = async (name, steps, options) => {
  const report = await flow(name, steps, options);
  assert.ok(report.ok, `${name} failed. On screen: ${report.finalElements}`);
  return report;
};

/** From the first start to a crash, and all that people do with the app. */
async function firstHalf() {
  const first = await passes('permission', [
    { install: { path: apk, grant: false } },
    { launch: APP },
    see('Camera: not allowed'),
    { tap: 'Ask for camera' },
    { tap: { text: "Don't allow", timeout: SLOW } },
    see('Camera: refused'),
    { tap: 'Ask for camera' },
    { tap: { text: 'While using the app', timeout: SLOW } },
    see('Camera: allowed'),
    'logs',
  ]);
  assert.equal(first.steps[0].output, `installed ${APP}`);
  assert.match(first.steps.at(-1).output, /I\/Sample *: opened with 1 visits/);

  // A tap on such a question waits for this, and would not wait at all if Android wrote it in another way.
  const front = touchedWindow((await driver.shell('dumpsys input')).stdout);
  assert.ok(front?.startsWith(`${APP}/`), `the window that takes touches is ${front}`);

  const ask = { tap: 'Ask for camera' };
  const denied = await passes('permissions', [
    { launch: { app: APP, permissions: { camera: 'deny', location: 'allow', contacts: 'allow' } } },
    see('Camera: not allowed'),
    ask,
    see('Camera: refused'), // without a question
    { launch: { app: APP, permissions: { camera: 'ask' } } },
    see('Camera: not allowed'),
    ask,
    { tap: { text: "Don't allow", timeout: SLOW } },
    see('Camera: refused'),
    { launch: { app: APP, fresh: true, permissions: { all: 'allow' } } },
    see('Camera: allowed'),
  ]);
  assert.match(denied.steps[0].output, /^nothing to set for contacts: /);

  const leaky = await flow('secrets', ['assertNoSecrets']);
  assert.match(leaky.steps[0].error, /^the app gives a secret key to everybody who has it:\na database password, postgres:\/\/\.\.\., from classes\.dex\n/);
  await passes('secrets-allowed', [{ assertNoSecrets: { except: 'classes.dex' } }]);

  const unsafe = await flow('unsafe', ['assertSecure']);
  assert.equal(unsafe.steps[0].error, `the app is not as safe as it could be:
the app may send data without encryption to anywhere (android:usesCleartextTraffic), so that others in the same Wi-Fi can read along and change it
every app on the phone can start dev.opensimulator.sample.Main$Sync, which works in the background (android:exported). Set it to false, or name a permission`);

  const heavy = await flow('heavy', ['assertLight']);
  assert.match(heavy.steps[0].error, /^the app is heavier than it has to be:\nassets\/(old\/)?stock\.bin is also there as assets\/(old\/)?stock\.bin\. Keeping one of them would save 20 KB\nassets\/wall\.png is 6000 x 6000, and the whole screen has \d+ x \d+\. A smaller one would save about \d\.\d MB, and up to 1\d\d\.\d MB of memory while it shows$/);
  const light = await passes('light-enough', [{ assertLight: { max: '1MB', except: ['stock.bin', 'wall.png'] } }]);
  assert.match(light.steps[0].output, /^\d+ KB in \d+ files$/);

  await passes('long-press', [{ tap: 'Hold me' }, { assertVisible: 'Hold me' }, { longPress: 'Hold me' }, see('Held')]);

  const is = (text, state) => ({ assertVisible: { text, state, timeout: SLOW } });
  await passes('states', [is('Newsletter', 'not checked'), { tap: 'Newsletter' }, is('Newsletter', 'checked'), is('Alerts', 'not checked'), { tap: 'Alerts' }, is('Alerts', 'checked'), { tap: { text: 'Accept all', optional: true } }]);

  await passes('swipe', [{ swipe: { direction: 'left', text: 'Held' } }, see('Swiped left'), { swipe: { direction: 'right', text: 'Swiped left' } }, see('Swiped right')]);

  // It has to be held first: the app counts no other finger that goes down there.
  await passes('drag', [{ drag: { text: 'Swiped right', to: 'Crash' } }, see('Dropped lower')]);

  await passes('double-tap', [{ tap: 'Dropped lower' }, see('Dropped lower'), { doubleTap: 'Dropped lower' }, see('Tapped twice')]);

  await passes('zoom', [{ zoom: { direction: 'in', x: 300, y: 900 } }, see('Zoom: in, left'), { zoom: { direction: 'out', x: 800, y: 900 } }, see('Zoom: out, right')]);

  await passes('come-back', ['home', { assertNotVisible: 'Zoom: out, right' }, { launch: { app: APP, restart: false } }, see('Zoom: out, right')]);
  await passes('start-again', [{ launch: { app: APP, restart: true } }, see('Zoom: none')]);

  await passes('links', [
    { open: 'sample://cart/7' },
    see('Link: sample://cart/7'),
    { open: { url: 'https://example.com/a?b=1&c=2', app: APP } },
    see('Link: https://example.com/a?b=1&c=2'),
  ]);
  const broken = await flow('errors', ['assertNoErrors', { open: 'sample://broken/tea' }, see('Link: sample://broken/tea'), 'assertNoErrors']);
  assert.equal(broken.steps.length, 4);
  assert.equal(broken.steps[3].error, 'the app had an error:\njava.lang.IllegalStateException: no stock for /tea');
  await passes('errors-passed-over', ['assertNoErrors', { open: 'sample://broken/milk' }, see('Link: sample://broken/milk'), { assertNoErrors: { except: 'no stock' } }]);
  const unknown = await flow('unknown-link', [{ open: 'nobody-has-this://a' }]);
  assert.match(unknown.steps[0].error, /no app here opens this link/);

  const there = (name, words) => [{ tap: name }, see(words), 'back', see('Open cart')];
  await passes('toast', [{ open: 'sample-shop://now' }, { tap: 'Add to cart' }, { waitFor: 'Tea is in your cart' }, { assertNotVisible: { text: 'Tea is in your cart', timeout: SLOW } }, 'back']);
  const order = (name) => [{ open: 'sample-order://now' }, { assertHandlesErrors: { tap: name } }];
  const told = await passes('offline-told', order('Order well'));
  assert.equal(told.steps[1].output, 'without a connection, the app says "You are offline. Try again later"');
  for (const [name, error] of [
    ['Order quietly', /^the app does not cope with a tap on "Order quietly" while the connection is gone:\nthe app does not say that it did not work$/],
    ['Order badly', /:\npeople read "java\.net\.UnknownHostException: .*", which only a programmer understands\npeople have to fill in "Tea for Ann" again$/],
    ['Order forever', /:\nthe app goes on loading for more than 15 seconds$/],
  ]) {
    const report = await flow(`offline-${name.split(' ')[1]}`, order(name));
    assert.match(report.steps[1].error, error);
    await passes('offline-over', ['back']);
  }
  await passes('offline-back', ['back', see('Link: ')]);
  const tidy = await passes('no-leak', [{ open: 'sample-shop://now' }, { assertNoLeak: { steps: there('Open help', 'How to use it'), times: 3 } }]);
  assert.equal(tidy.steps[1].output, 'nothing stays in memory after 3 times');
  const kept = await flow('leak', [{ open: 'sample-shop://now' }, { assertNoLeak: { steps: [{ tap: 'Read news' }, { tap: 'Take picture' }, ...there('Open cart', 'The cart is empty')], times: 3 } }]);
  console.log(kept.steps[1].error);
  assert.match(kept.steps[1].error, /^the app keeps more in memory each time, in all of 3 times:\n1 screen that is closed: 1 x dev\.opensimulator\.sample\.Main\$Cart\n   kept by Main\$Shop\.kept > ArrayList\.elementData > Main\$Cart\n\d+ views that no screen shows: .*\n1 picture\n2\d\d kB of data, with .*1 x dev\.opensimulator\.sample\.Main\$Shop\$News/);
  await passes('leak-over', ['back', 'back', see('Link: ')]);

  // Row 12 begins under the bar, and row 9 behind the keyboard.
  const under = await passes('under-a-bar', [{ open: 'sample-rows://list' }, { tap: 'Row 12' }, see('Chosen: Row 12'), { tap: 'Cart' }, see('Chosen: Cart'), 'back']);
  assert.doesNotMatch(under.steps[1].output, /covered/);
  // One of these begins under the bar of the page, depending on how much of the screen the page gets.
  const links = ['Link 14', 'Link 15', 'Link 16'].flatMap((text) => [{ tap: text }, see(`Picked: ${text}`)]);
  await passes('web-page', [{ open: 'sample-web://list' }, ...links, { tap: 'Bag' }, see('Picked: Bag'), 'back', see('Link: ')]);
  await passes('behind-the-keyboard', [{ open: 'sample-rows://list' }, { tap: 'Find a row' }, { wait: 3000 }, { tap: 'Row 9' }, see('Chosen: Row 9'), { scrollTo: 'Row 25' }, { swipe: 'down' }, see('Find a row'), 'back', 'back', see('Link: ')]);

  const choose = (text, option) => [{ select: { text, option } }, see(option)];
  await passes('lists', [{ open: 'sample-choices://form' }, ...choose('Size', 'Large'), ...choose('Room', 'Room 47'), ...choose('Room', 'Room 3'), see('Large'),
    { type: { text: '2025-12-03 14:30', into: 'Arrival', reveal: true } }, see('Arrival 2025-12-3 14:30'),
    ...[80, 0, 100].flatMap((at) => [{ type: { text: `${at}%`, into: 'Volume', reveal: true } }, see(`Level: ${at}`)]), 'back', see('Link: ')]);
  const noOption = await flow('no-option', [{ open: 'sample-choices://form' }, { select: { text: 'Size', option: 'Huge' } }]);
  assert.match(noOption.steps[1].error, /the list has no option "Huge". It has: .*Medium/);
  await passes('close-list', ['back', 'back', see('Link: ')]);

  const missing = await flow('missing-with-keyboard', [{ open: 'sample-rows://list' }, { tap: 'Find a row' }, { wait: 3000 }, { assertVisible: { text: 'Row 99', timeout: 100 } }]);
  assert.match(missing.steps[3].error, /"Row 99" not on screen after 0.1s\. The keyboard is open/);
  await passes('keyboard-closed', ['back', 'back', see('Link: ')]);

  const turned = await passes('turn', [{ rotate: 'landscape' }, see('Screen: sideways'), { zoom: { direction: 'in', x: 600, y: 500 } }, see('Zoom: in, left'), { zoom: { direction: 'out', x: 1700, y: 500 } }, see('Zoom: out, right'), { swipe: 'up' }, { rotate: 'portrait' }, see('Screen: upright')]);
  assert.equal(turned.steps[0].output, undefined);

  await passes('network', [see('Network: online'), { network: 'offline' }, see('Network: offline'), { network: 'online' }, see('Network: online')]);

  await passes('dark', [see('Theme: light'), { appearance: 'dark' }, see('Theme: dark'), { appearance: 'light' }, see('Theme: light')]);

  await passes('text-size', [see('Text: 1.0'), { textSize: 'largest' }, see('Text: 2.0'), { textSize: 'normal' }, see('Text: 1.0')]);

  await passes('language', [{ language: 'id-ID' }, { timezone: 'Asia/Jakarta' }, { launch: APP }, see('Language: id-ID'), see('Zone: Asia/Jakarta')]);
  await passes('language-back', [{ language: 'en-US' }, { timezone: 'UTC' }, { launch: APP }, see('Language: en-US'), see('Zone: UTC')]);

  await passes('maestro', fromMaestro(`
appId: ${APP}
env: { NAME: Ada }
---
- launchApp: { clearState: true }
- runFlow: { when: { visible: 'Rate .*', platform: Android }, commands: [back] }
- assertVisible: 'visits: \\d'
- tapOn: Your name
- inputText: \${NAME}
- hideKeyboard
- assertVisible: Ada
- eraseText: 1
- assertVisible: Ad
- tapOn: { text: Newsletter, index: 0 }
- assertVisible: { text: Newsletter, checked: true }
- assertVisible: { text: Alerts, checked: false }
- tapOn: { containsChild: { text: Alerts } }
- assertVisible: { text: Alerts, checked: true }
- copyTextFrom: 'Zone: .*'
- assertVisible: \${maestro.copiedText}
- stopApp
- assertNotVisible: Newsletter
- launchApp
- assertVisible: { text: Newsletter, checked: false }
`));

  await passes('fresh', [{ launch: { app: APP, fresh: true } }, see('Visits: 1'), see('Camera: not allowed')]);

  // The tap itself works, so only the crash can fail this.
  const crash = await flow('crash', [{ tap: 'Crash' }]);
  assert.equal(crash.ok, false);
  assert.match(crash.steps[0].error, /^dev\.opensimulator\.sample crashed:\njava\.lang\.IllegalStateException: the cart is empty\nat dev\.opensimulator\.sample\.Main/);

  await passes('after-crash', [{ launch: APP }, see('Visits: 2')]);
  // Not in Android's own search page: Android restarts that app while it finishes its first start.
  await passes('typing', [
    { tap: 'Your name' },
    { type: { text: 'Wrong', reveal: true } },
    see('Wrong'),
    'clear',
    { type: { text: 'Ada L', reveal: true } },
    see('Ada L'),
    { assertNotVisible: 'Wrong' },
    'clear',
    see('Your name'),
    { type: { text: 'Zoë 中文 🎉', reveal: true } },
    see('Zoë 中文 🎉'),
    { type: { text: ' и мир', reveal: true } },
    see('Zoë 中文 🎉 и мир'),
    'clear',
    see('Your name'),
    { type: { text: 'Bo', into: 'Your name', reveal: true } },
    see('Bo'),
    { type: { text: 'Cy', into: 'Bo', reveal: true } },
    see('Cy'),
    { assertNotVisible: 'Bo' },
    'clear',
  ]);
  await passes('signs', [{ tap: 'Your name' }, { type: { text: '100%sure', reveal: true } }, see('100%sure'), 'clear', { type: { text: 'say "hi"', reveal: true } }, see('say "hi"'), 'clear', see('Your name')]);
  const unselected = await passes('clear-nothing', [{ launch: { app: APP, fresh: true } }, see('Visits: 1'), 'clear']);
  assert.equal(unselected.steps.at(-1).output, 'no field was emptied');
  const nowhere = await passes('type-nowhere', [{ type: 'lost' }]);
  assert.match(nowhere.steps[0].output, /^no text field was selected/);
  await passes('background', [
    { launch: { app: APP, fresh: true } }, see('Visits: 1'), { zoom: { direction: 'in', x: 300, y: 900 } }, see('Zoom: in, left'), { background: '2s' }, { assertVisible: 'Zoom: in, left' },
    // The app does not save what the fingers did, but Android tells it that this is no new visit.
    { background: { ended: true } }, see('Zoom: none'), { assertVisible: 'Visits: 1' },
  ]);
  const forgets = await flow('forgets', [{ tap: 'Your name' }, { type: { text: 'Eve', reveal: true } }, { tap: 'Newsletter' }, { assertVisible: { text: 'Newsletter', state: 'checked' } }, 'assertKeeps']);
  assert.equal(forgets.steps.at(-1).error, 'the app loses what the person did once the phone was turned and turned back:\n"Eve" is gone from its field, which shows "Your name"');
  await passes('keeps', [{ assertVisible: { text: 'Newsletter', state: 'checked' } }, 'assertKeeps', { tap: 'Your name' }, { type: { text: 'Eve', reveal: true } }, { assertKeeps: { after: 'ended', except: 'Eve' } }]);
  await passes('copy', [{ launch: { app: APP, fresh: true } }, see('Visits: 1'), { tap: 'Copy code' }, { assertCopied: 'SAVE20 for Zoë' }]);
  await passes('paste', [{ clipboard: 'CODE9 für Ann' }, { longPress: 'Copy code' }, see('Pasted CODE9 für Ann'), { clipboard: 'SAVE20 for Zoë' }]);
  const slip = await flow('clean-text', ['assertCleanText', { clipboard: 'NaN' }, { longPress: 'Pasted CODE9 für Ann' }, see('Pasted NaN'), 'assertCleanText']);
  assert.match(slip.steps.at(-1).error, /^1 text shows what only a program should see:\n"Pasted NaN" at \d+,\d+: a value is missing, "NaN"$/);
  await passes('clean-text-except', [{ assertCleanText: { except: 'Pasted' } }, { clipboard: 'CODE9 für Ann' }, { longPress: 'Pasted NaN' }, see('Pasted CODE9 für Ann'), { clipboard: 'SAVE20 for Zoë' }]);
  const same = await flow('translated', [{ assertTranslated: [{ wait: 0 }] }]);
  assert.match(same.steps[0].error, /^these steps did not change the language/);
  const wrong = await flow('copy-other', [{ assertCopied: { text: 'SAVE30', timeout: 0 } }]);
  assert.equal(wrong.steps[0].error, '"SAVE30" was not copied after 0s: another text, 14 characters long, was');
  const nameless = await flow('labels', ['assertLabels']);
  assert.match(nameless.steps[0].error, /^1 control has no name that a screen reader could say:\nImageButton "android:id\/icon" at \d+,\d+\nGive each a contentDescription$/);
  await passes('labels-except', [{ assertLabels: { except: 'id/icon' } }]);
  // These controls are 50 pixels high, which is less than 24 dp on this phone.
  const small = await flow('tap-size', ['assertTapSize']);
  assert.match(small.steps[0].error, /^4 controls are hard to hit with a finger:\n/);
  for (const name of ['TextView "Pasted CODE9 für Ann"', 'ImageButton "android:id/icon"', 'CheckBox "Newsletter"', 'LinearLayout "Alerts"']) {
    const line = small.steps[0].error.split('\n').find((l) => l.startsWith(`${name} at `));
    assert.match(line ?? `${name} is missing`, / at \d+,\d+: \d+ x 19 dp, too close to /);
  }
  assert.match(small.steps[0].error, /\nMake each at least 24 x 24 dp large/);
  const pale = await flow('contrast', [{ open: 'sample-pale://list' }, see('Too pale'), 'assertContrast']);
  const [heading, ...shown] = (pale.steps[2].error ?? '').split('\n');
  assert.equal(heading, '4 texts are too pale to read well:');
  for (const line of ['"Too pale" #999999 on #ffffff is 2.84:1', '"Buy now" #8ab4f8 on #1a73e8 is 2.13:1', '"Pale beside a box" #aaaaaa on #ffffff is 2.32:1', '"Pale hint" #bbbbbb on #ffffff is 1.91:1']) {
    assert.ok(shown.some((l) => l.replace(/ at \d+,\d+:/, '').startsWith(`${line}, needs 4.5:1`)), `${line} is missing`);
  }
  const passed = await passes('contrast-except', [{ assertContrast: { except: ['Too pale', 'Buy now', 'Pale beside a box', 'Pale hint'] } }, 'back', see('Link: ')]);
  assert.match(passed.steps[0].output, /^not checked: 1 text whose colors/);
  const cold = await passes('fast', [{ launch: { app: APP, restart: true } }, { assertFast: '60s' }]);
  assert.match(cold.steps[1].output, /^a cold start: its first screen shows after \d+\.\ds$/);
  const slow = await flow('slow', [{ open: 'sample-slow://now' }, 'assertFast']);
  assert.match(slow.steps[1].error, /^the app does not start fast enough: its first screen shows after \d+\.\ds.*, and (2\.0s are allowed for a warm|1\.5s are allowed for a hot) start$/);
  const ready = await passes('ready', [see('Everything is here'), { assertFast: '60s' }, 'back', see('Link: ')]);
  assert.match(ready.steps[1].output, /^a (warm|hot) start: its first screen shows after \d+\.\ds and it says that it is ready after \d+\.\ds$/);
  const picture = join(out, 'saved.png');
  const none = await flow('compare-first', [{ launch: { app: APP, restart: true } }, see('Zoom: none'), { compare: picture }]);
  assert.match(none.steps[2].error, /there is no picture .*saved\.png yet/);
  await copyFile(join(out, 'compare-first', none.steps[2].screenshot), picture);
  await passes('compare-same', ['home', { launch: { app: APP, restart: false } }, { compare: { file: picture, timeout: SLOW } }]);
  const other = await flow('compare-other', [{ longPress: 'Hold me' }, see('Held'), { compare: { file: picture, timeout: 0 } }]);
  assert.match(other.steps[2].error, /% of the screen differs from .*saved\.png, all of it between \d+,\d+ and \d+,\d+/);
  const [part, rest] = [join(out, 'part.png'), join(out, 'rest.png')];
  const places = [{ compare: { file: part, of: 'Hold me', timeout: SLOW } }, { compare: { file: rest, except: ['Hold me', 'Held'], timeout: SLOW } }];
  await passes('compare-save', [{ launch: { app: APP, restart: true } }, see('Zoom: none'), ...places], { updatePictures: true });
  await passes('compare-part', places);
  await passes('compare-rest', [{ longPress: 'Hold me' }, see('Held'), places[1]]);
  const changed = await flow('compare-changed', [{ compare: { file: part, of: 'Held', timeout: 0 } }]);
  assert.match(changed.steps[0].error, /% of the part differs from .*part\.png|and the part \d+ x \d+/);
}

/** What reaches the app from outside, and `explore`. */
async function secondHalf() {
  await passes('install', [{ install: apk }, { launch: { app: APP, fresh: true } }, see('Visits: 1')]);
  await passes('photo', [
    { addMedia: 'test/fixtures/photo.png' },
    { tap: 'Choose photo' },
    { tap: { text: 'Photo taken on', timeout: SLOW } },
    see('Photo: 320 x 200'),
  ]);
  // The picker is a screen of another app, and has to go when the app starts again.
  await passes('start-over-another-app', [{ tap: 'Choose photo' }, { assertNotVisible: 'Choose photo' }, { launch: { app: APP, restart: true } }, see('No photo')]);
  await passes('location', [
    { install: apk },
    { launch: APP },
    { location: { latitude: -6.2, longitude: 106.82 } },
    { tap: 'Find me' },
    see('Place: -6.20, 106.82'),
    { location: { latitude: 52.37, longitude: 4.9 } },
    see('Place: 52.37, 4.90'),
    { location: { route: ['52.37, 4.9', '52.40, 4.9', '52.40, 4.95'], speed: '5000 km/h' } },
    see('Place: 52.40, 4.95'),
  ]);
  const [newer, foreign] = ['-2.apk', '-other.apk'].map((end) => apk.replace(/\.apk$/, end));
  const updated = await passes('update', [
    { launch: { app: APP, fresh: true } },
    see('Visits: 1'),
    { install: { path: newer, update: true } },
    { launch: APP },
    see('Visits: 2'),
  ]);
  assert.equal(updated.steps[2].output, `updated ${APP} from version 1 to 2`);
  for (const [path, reason] of [[newer, /is 2, not higher than the 2/], [apk, /a newer version of this app is on the device/], [foreign, /sample is on the device already, signed with another key/]]) {
    assert.match((await flow('update-refused', [{ install: { path, update: true } }])).steps[0].error, reason);
  }
  // Also while another screen is in front.
  await passes('notification', [
    { launch: { app: APP, permissions: { notifications: 'allow' } } }, { open: 'sample-reminders://x' }, { tap: 'Remind me' }, { assertNotified: 'the "big" one' }, { openNotification: 'Water the plants' }, see('Link: sample://reminder/7'),
    { open: 'sample-reminders://x' }, { tap: 'Remind me' }, 'home', { openNotification: 'Water the plants' }, see('Link: sample://reminder/7'),
  ]);
  const unnoticed = await flow('notification-none', [{ assertNotified: { text: 'Feed the cat', timeout: 0 } }]);
  assert.match(unnoticed.steps[0].error, /^no notification with "Feed the cat" after 0s: the app shows none/);
  // As on a real phone, which has no clipboard service of an emulator.
  const phone = new ScreenReader((...args) => driver.adb(...args));
  await phone.clipboard('write', 'mine für Ann');
  await passes('phone-field', [{ launch: { app: APP, restart: true } }, { tap: 'Your name' }]);
  await phone.clipboard('paste', 'Zoë 中文 🎉');
  await passes('phone-pasted', [see('Zoë 中文 🎉'), 'back']);
  assert.equal(await phone.clipboard('read'), 'mine für Ann', 'the clipboard has its content back');
  await passes('sms', [{ sms: { text: 'Your code for Zoë is 123456', from: '+15551234567' } }, see('Message from +15551234567: Your code for Zoë is 123456')]);
  const life = await passes('real-life', { film: true, steps: [
    { open: 'sample-life://now' }, see('Sound: free'),
    { call: { state: 'ring', from: '+15551234567' } }, see('Sound: ringing'), 'screenshot', { call: 'answer' }, see('Sound: in a call'), { call: 'end' }, see('Sound: free'),
    { battery: '5%' }, see('Battery: 5'), { battery: { level: 4, saver: true } }, see('Battery: 4, saver'), { battery: { level: 80, charging: true } }, see('Battery: 80, charging'),
    'back',
  ] });
  assert.equal(framesOf(await readFile(join(out, 'real-life', life.film)), 'film.png').length, life.steps.length, life.filmError);
  await passes('biometrics', [
    { biometrics: 'enrolled' },
    { launch: APP },
    { tap: 'Unlock' },
    { biometrics: 'noMatch' },
    { assertVisible: 'Use password' },
    { biometrics: 'match' },
    see('Unlocked'),
  ]);
  const explored = await flow('explore', [{ launch: APP }, { explore: { time: '4m', send: true } }]);
  const found = explored.steps[1].error ?? explored.steps[1].output;
  console.log(found);
  assert.match(found, /dev\.opensimulator\.sample crashed: java\.lang\.IllegalStateException: the cart is empty\n {3}at the first screen > tap "Crash"/);
  assert.match(found, /no name for screen readers: ImageButton "android:id\/icon" at \d+,\d+\n {3}at the first screen/);
  assert.match(found, /Explored \d+ screens? with \d+ taps/);
  assert.match(found, /filled in \d+ forms?/);
  // Each problem has a flow that shows it again.
  const again = [/the cart is empty/, /android:id\/icon/];
  for (const [i, { file, flow: text }] of explored.steps[1].flows.entries()) {
    const { error = '' } = (await flow(`explore-${file}`, text)).steps.at(-1);
    assert.ok(again.some((words) => words.test(error)), `${file} shows no problem: ${error}\n${text}`);
    if (i === 0) console.log(text);
  }
  assert.equal(explored.steps[1].flows.length, 2);
  // An app of many screens, which Android brings along: into some of them, back, and on.
  const toured = await flow('explore-settings', [{ launch: 'com.android.settings' }, { explore: { screens: 4, time: '3m' } }]);
  const tour = toured.steps[1].error ?? toured.steps[1].output;
  assert.match(tour, /Explored 4 screens with \d+ taps/);
  assert.doesNotMatch(tour, /could not go on/);
}

try {
  if (part !== '2/2') await firstHalf();
  if (part !== '1/2') await secondHalf();
  assert.ok(theirs < 5, `our reader did not work ${theirs} times`);
  console.log('\nAll as expected');
} finally {
  await driver.stop();
}
