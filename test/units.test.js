import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseForeground, parseUiAutomator, quote } from '../src/drivers/android.js';
import { createDriver } from '../src/drivers/index.js';
import { isAccepted } from '../src/drivers/browser.js';
import { asWanted, inTheirOrder } from '../src/drivers/page.js';
import { parseAxe } from '../src/drivers/ios.js';
import { mayChangeSimulators, pickSimulator, servicesAreOff, switchOffServices, switchOnServices, UNNEEDED } from '../src/drivers/ios-start.js';
import { toAddress } from '../src/drivers/address.js';
import { matchElements, center, distinctMatches, findElement, forTaps, pinchPoints, swipePoints } from '../src/elements.js';
import { parseFlow } from '../src/flow.js';
import { runStep } from '../src/runner.js';

test('a date or time as in 2026-12-25 fits a field in pieces, whatever their order', () => {
  const [year, month, day, hour, minute, half] = [9999, 12, 31, 12, 59, 1];
  assert.deepEqual(inTheirOrder('2026-07-18', [month, day, year]), ['07', '18', '2026']);
  assert.deepEqual(inTheirOrder('2026-07-18', [day, month, year]), ['18', '07', '2026']);
  assert.deepEqual(inTheirOrder('2026-07-18', [month, day, year, hour, minute, half]), ['07', '18', '2026'], 'the time stays');
  assert.deepEqual(inTheirOrder('2026-07-18T14:30', [month, day, year, hour, minute, half]), ['07', '18', '2026', '2', '30', 'p']);
  assert.deepEqual(inTheirOrder('00:05', [hour, minute, half]), ['12', '05', 'a']);
  assert.deepEqual(inTheirOrder('14:30', [23, minute]), ['14', '30']);
  assert.deepEqual(inTheirOrder('14:30', [hour, minute, 12]), ['2', '30', 'p'], 'Bits UI counts AM and PM up to 12');
  assert.deepEqual(inTheirOrder('2026-07-18 14:30', [month, day, year, hour, minute, 59, half]), ['07', '18', '2026', '2', '30', '00', 'p'], 'a field with seconds, as in Keystone');
  assert.deepEqual(inTheirOrder('14:30:15', [23, minute, 59]), ['14', '30', '15']);
  assert.equal(inTheirOrder('14:30:15', [23, minute]), undefined, 'no box for the seconds');
  for (const [text, most] of [['7/18/2026', [month, day, year]], ['2026-07-18', [month, year]], ['14:30', [month, day, year]], ['4242-42-42', [9999, 9999, 9999]], ['', [month, day, year]]]) {
    assert.equal(inTheirOrder(text, most), undefined, `${text} in ${most}`);
  }
});

test('flow shorthand, objects and bare names normalize to the same shape', () => {
  const { target, steps } = parseFlow('target: ios\nsteps:\n  - tap: Log in\n  - tap: {id: go}\n  - back\n  - {action: type, text: 5}');
  assert.equal(target, 'ios');
  assert.deepEqual(steps, [
    { action: 'tap', text: 'Log in' },
    { action: 'tap', id: 'go' },
    { action: 'back' },
    { action: 'type', text: '5' },
  ]);
});

test('two fingers for a zoom start on the element, and never reach the edge of the screen', () => {
  const phone = { width: 400, height: 800 };
  const map = { x: 100, y: 200, width: 200, height: 100 };
  assert.deepEqual(pinchPoints(phone, 'in', map), [[{ x: 120, y: 250 }, { x: 280, y: 250 }], [{ x: 40, y: 250 }, { x: 360, y: 250 }]]);
  assert.deepEqual(pinchPoints(phone, 'out', map), [[{ x: 120, y: 250 }, { x: 280, y: 250 }], [{ x: 160, y: 250 }, { x: 240, y: 250 }]]);
  for (const on of [undefined, { x: 200, y: 100, width: 0, height: 0 }]) {
    const all = pinchPoints(phone, 'in', on).flat();
    assert.ok(all.every(({ x, y }) => x >= 40 && x <= 360 && y >= 80 && y <= 720), 'the bar at the top opens under a finger that comes from it');
  }
  assert.throws(() => pinchPoints(phone, 'out', { x: 0, y: 300, width: 20, height: 20 }), /no room for two fingers/);
  assert.deepEqual(parseFlow('- zoom: in\n- zoom: {direction: out, text: Map}').steps, [{ action: 'zoom', direction: 'in' }, { action: 'zoom', direction: 'out', text: 'Map' }]);
  assert.throws(() => parseFlow('- zoom: {text: Map}'), /zoom needs direction: in or out/);
  assert.throws(() => parseFlow('- zoom: left'), /zoom needs direction: in or out/);
});

test('a swipe over an element starts on it, goes far enough and stays on the screen', () => {
  const phone = { width: 400, height: 800 };
  const row = { x: 0, y: 300, width: 400, height: 60 };
  assert.deepEqual(swipePoints(phone, 'left', row), [{ x: 340, y: 330 }, { x: 60, y: 330 }]);
  const typing = { ...phone, floor: 500 };
  assert.deepEqual(swipePoints(typing, 'down'), [{ x: 200, y: 200 }, { x: 200, y: 425 }], 'above the keyboard, and as high up as without it');
  assert.ok(swipePoints({ width: 800, height: 400, floor: 160 }, 'up').every(({ y }) => y < 160), 'turned sideways');
  assert.ok(swipePoints(typing, 'up', { x: 0, y: 300, width: 400, height: 500, inside: true }).every(({ y }) => y < 500), 'a list that goes on under the keyboard');
  assert.deepEqual(swipePoints(phone, 'right', row), [{ x: 60, y: 330 }, { x: 340, y: 330 }]);
  assert.deepEqual(swipePoints(phone, 'left', { x: 16, y: 300, width: 60, height: 20 }), [{ x: 360, y: 310 }, { x: 80, y: 310 }], 'a short label at the edge stands for its row');
  assert.deepEqual(swipePoints(phone, 'down', { x: 100, y: 200, width: 100, height: 40 }), [{ x: 150, y: 206 }, { x: 150, y: 606 }]);
  assert.deepEqual(swipePoints(phone, 'up', { x: 100, y: 0, width: 100, height: 40 }), [{ x: 150, y: 720 }, { x: 150, y: 320 }]);
  assert.deepEqual(parseFlow('- swipe: {direction: left, text: Milk}').steps, [{ action: 'swipe', direction: 'left', text: 'Milk' }]);
  assert.throws(() => parseFlow('- swipe: {text: Milk}'), /swipe needs direction/);
  assert.throws(() => parseFlow('- swipe: {direction: left, exact: true}'), /swipe needs text or id, or x and y/);
});

test('scrolling a part of the screen keeps the finger inside it', () => {
  const phone = { width: 400, height: 800 };
  const list = { x: 0, y: 600, width: 200, height: 100, inside: true };
  assert.deepEqual(swipePoints(phone, 'up', list), [{ x: 100, y: 685 }, { x: 100, y: 615 }]);
  assert.deepEqual(swipePoints(phone, 'up', { ...list, at: { x: 60, y: 640 } }), [{ x: 60, y: 685 }, { x: 60, y: 615 }], 'over what was named in the list');
  assert.deepEqual(swipePoints(phone, 'down', list), [{ x: 100, y: 615 }, { x: 100, y: 685 }]);
  assert.deepEqual(swipePoints(phone, 'left', list), [{ x: 170, y: 650 }, { x: 40, y: 650 }]);
  assert.deepEqual(swipePoints(phone, 'up', { ...list, height: 20 }), [{ x: 100, y: 617 }, { x: 100, y: 217 }], 'one row is too low to scroll in');
});

test('a drag names both ends', () => {
  const { steps } = parseFlow('- drag: {text: Milk, to: Done}\n- drag: {x: 1, y: 2, to: {id: bin}}');
  assert.deepEqual(steps, [{ action: 'drag', text: 'Milk', to: { text: 'Done' } }, { action: 'drag', x: 1, y: 2, to: { id: 'bin' } }]);
  for (const [flow, reason] of [['- drag: Milk', /drag needs to/], ['- drag: {to: Done}', /drag needs text or id, or x and y/], ['- drag: {text: Milk, to: {x: 1}}', /needs both x and y/], ['- drag: {text: Milk, to: {id: bin, timeout: 5}}', /timeout belongs to the drag/]]) {
    assert.throws(() => parseFlow(flow), reason);
  }
});

test('text is found by how it looks, not by the marks in it', () => {
  const on = (text) => [{ text, x: 0, y: 0, width: 9, height: 9 }];
  for (const [shown, wanted] of [['Rp\u00a050.000', 'Rp 50.000'], ['9:41\u202fPM', '9:41 PM'], ['Call \u2068Ada\u2069?', 'Call Ada?'], ['Order\n  sent', 'Order sent'], ['Inter\u00adnational', 'International']]) {
    assert.ok(findElement(on(shown), { text: wanted }), wanted);
    assert.ok(findElement(on(shown), { text: wanted, exact: true }), `${wanted}, exact`);
    assert.ok(findElement(on(wanted), { text: shown }), `${wanted}, copied from the screen`);
  }
  assert.ok(findElement(on('“Maps” wants your location'), { text: '"Maps" wants' }));
  assert.equal(findElement(on('Rp 50.000'), { text: 'rp 50.000', exact: true }), undefined, 'exact still tells capitals apart');
});

test('fields may stand beside their action where that can only mean one thing', () => {
  const same = (beside, inside) => assert.deepEqual(parseFlow([beside]).steps, parseFlow([inside]).steps);
  same({ tap: 'Next', timeout: 300 }, { tap: { text: 'Next', timeout: 300 } });
  same({ swipe: 'left', text: 'Milk' }, { swipe: { direction: 'left', text: 'Milk' } });
  same({ tap: { text: 'Next' }, near: 'Milk' }, { tap: { text: 'Next', near: 'Milk' } });
  assert.deepEqual(parseFlow('- tap: Next\n  timeout: 300').steps[0].timeout, 300);
});

test('bad flows name the step at fault', () => {
  assert.throws(() => parseFlow('[]'), /list of steps/);
  assert.throws(() => parseFlow('- back\n- fly: up'), /step 2: unknown action "fly"/);
  assert.throws(() => parseFlow('- constructor'), /unknown action/);
  assert.throws(() => parseFlow('- tap: {x: 1}'), /step 1: tap needs/);
  assert.throws(() => parseFlow('- swipe: sideways'), /swipe needs/);
  assert.throws(() => parseFlow('- {tap: a, type: b}'), /expected one action, got 2\. Make tap and type steps of their own$/);
  assert.throws(() => parseFlow([{ tap: 'Next', text: 'Nope' }]), /expected one action, got 2\. Write the fields inside the action: tap: \{ text: \.\.\. \}$/);
  assert.throws(() => parseFlow(['back', { type: 'open', url: 'a.html' }]), /step 2: .*Write the action as a name: open: \{ \.\.\. \}$/);
  assert.throws(() => parseFlow([{ tap: 'a', wrong: 'hunter2' }]), /expected one action, got 2\. tap has no field "wrong"$/);
  assert.throws(() => parseFlow('- {scrollTo: a, optional: true}'), /got 2\. scrollTo has no field "optional"$/);
});

test('the app in front is read from the Android activity dump', () => {
  const dump = (name) => `  mLastPausedActivity: x\n    topResumedActivity=ActivityRecord{1f2 u0 ${name} t8}\n`;
  assert.deepEqual(parseForeground(dump('com.android.settings/.Settings')), { app: 'com.android.settings', activity: '.Settings' });
  assert.equal(parseForeground(dump('com.android.settings/.FallbackHome')).activity, '.FallbackHome');
  assert.equal(parseForeground('nothing'), null);
});

test('Android screens become elements with decoded text', () => {
  const xml =
    '<hierarchy><node index="0" text="" resource-id="" class="android.widget.FrameLayout" content-desc="" bounds="[0,0][1080,2400]">' +
    '<node index="1" text="Network &amp; internet" resource-id="android:id/title" class="android.widget.TextView" content-desc="" bounds="[100,200][500,260]" />' +
    '<node index="2" text="" resource-id="" class="android.widget.ImageButton" content-desc="Go &#10;back" bounds="[0,0][90,90]" /></node></hierarchy>';
  const elements = parseUiAutomator(xml);
  assert.equal(elements.length, 3);
  assert.deepEqual(center(findElement(elements, { text: 'network & internet' })), { x: 300, y: 230 });
  assert.equal(findElement(elements, { id: 'title' }).role, 'TextView');
  assert.equal(elements[2].text, 'Go \nback');
});

test('device shell quoting survives quotes and metacharacters', () => {
  assert.equal(quote(`it's; rm $x`), `'it'\\''s; rm $x'`);
});

test('iOS tree is flattened and the newest iPhone is chosen', () => {
  const elements = parseAxe([
    { type: 'Application', AXLabel: 'Settings', frame: { x: 0, y: 0, width: 400, height: 800 }, children: [
      { type: 'Button', AXLabel: 'General', AXUniqueId: 'gen', frame: { x: 10, y: 100, width: 380, height: 40 } },
    ] },
  ]);
  assert.deepEqual(center(findElement(elements, { text: 'General' })), { x: 200, y: 120 });

  const sim = (name, udid, state = 'Shutdown') => ({ name, udid, state, isAvailable: true });
  const list = { devices: {
    'com.apple.CoreSimulator.SimRuntime.iOS-26-0': [sim('iPhone 17', 'a')],
    'com.apple.CoreSimulator.SimRuntime.iOS-26-5': [sim('iPad Pro', 'b'), sim('iPhone 17', 'c')],
    'com.apple.CoreSimulator.SimRuntime.watchOS-26-5': [sim('iPhone Fake', 'd')],
  } };
  assert.equal(pickSimulator(list).udid, 'c');
  assert.equal(pickSimulator(list, 'iPad Pro').udid, 'b');
  assert.equal(pickSimulator(list, 'ipad-pro').udid, 'b');
  assert.throws(() => pickSimulator(list, 'iPhone 3'), /no iOS simulator named/);
});

test('an iPhone that is already starting is the one to use', () => {
  const sim = (udid, state) => ({ name: 'iPhone 17', udid, state, isAvailable: true });
  const devices = { 'com.apple.CoreSimulator.SimRuntime.iOS-26-5': [sim('new', 'Shutdown')], 'com.apple.CoreSimulator.SimRuntime.iOS-26-0': [sim('starting', 'Booting')] };
  assert.equal(pickSimulator({ devices }).udid, 'starting');
});

test('services are switched off on GitHub machines only, and never over a list that exists', async () => {
  assert.equal(mayChangeSimulators({}), false);
  assert.equal(mayChangeSimulators({ RUNNER_ENVIRONMENT: 'self-hosted' }), false);
  assert.equal(mayChangeSimulators({ RUNNER_ENVIRONMENT: 'github-hosted' }), true);
  assert.equal(mayChangeSimulators({ RUNNER_ENVIRONMENT: 'github-hosted', OPEN_SIMULATOR_ALL_SERVICES: 'true' }), false);
  const folder = `${mkdtempSync(join(tmpdir(), 'os-ios-'))}/SimDevice.`;
  await switchOffServices('NEW', { folder });
  assert.match(readFileSync(`${folder}NEW/disabled.plist`, 'utf8'), /<key>com\.apple\.chronod<\/key><true\/>/);
  assert.equal(await servicesAreOff('NEW', { folder }), true);
  await switchOnServices('NEW', { folder });
  assert.equal(await servicesAreOff('NEW', { folder }), false);
  mkdirSync(`${folder}OLD`);
  writeFileSync(`${folder}OLD/disabled.plist`, 'mine');
  await switchOffServices('OLD', { folder });
  await switchOnServices('OLD', { folder });
  assert.equal(readFileSync(`${folder}OLD/disabled.plist`, 'utf8'), 'mine');
  // Without one of these, iOS never finishes starting on a slow Mac.
  for (const needed of ['biomed', 'dmd', 'sleepd', 'diagnosticd']) assert.ok(!UNNEEDED.includes(`com.apple.${needed}`));
});

test('whole words are meant before parts of words', () => {
  const at = (text, i, more) => ({ text, id: '', role: 'row', x: 0, y: i * 50, width: 100, height: 40, ...more });
  const first = (texts, selector) => matchElements(texts.map((text, i) => at(text, i)), selector)[0].text;
  assert.equal(first(['Row 20', 'Row 2, Milk'], { text: 'Row 2' }), 'Row 2, Milk');
  assert.equal(first(['Unsaved', 'Save now'], { text: 'save' }), 'Save now');
  assert.equal(first(['Rezoé', 'Hi Zoé!'], { text: 'zoé' }), 'Hi Zoé!');
  assert.equal(first(['$50', '$5 off'], { text: '$5' }), '$5 off');
  assert.equal(first(['Row 20'], { text: 'Row 2' }), 'Row 20', 'a part still counts');
  assert.equal(first(['Row 20', 'Row 2, Milk'], { text: 'Row 2', nth: 1 }), 'Row 20', 'counted from the top as before');
  const covered = [at('Row 20', 0), at('Row 2, Milk', 1, { coveredBy: 'a banner' })];
  assert.equal(matchElements(covered, { text: 'Row 2' })[0].text, 'Row 2, Milk');
  const form = ['Nickname', 'Full name'].map((text, i) => at(text, i, { role: 'TextField', takes: 'text' }));
  assert.equal(matchElements(form, { text: 'Name', field: 'text' })[0].text, 'Full name');
});

test('a place to type is a field, and not a button or a title with the same words', () => {
  const at = (role, text, x, y, more) => ({ role, text, id: '', x, y, width: 100, height: 20, ...more });
  const find = (elements, selector) => matchElements(elements, { field: 'text', ...selector })[0];
  const button = at('Button', 'Search', 0, 0);
  const field = at('TextField', 'Search', 0, 50);
  const second = at('TextField', 'Search', 0, 90);
  const screen = [button, field, second, at('StaticText', 'Results', 0, 200)];
  assert.equal(find(screen, { text: 'Search' }), field);
  assert.equal(find(screen, { matches: 'S.*' }), field);
  assert.equal(find(screen, { text: 'Search', exact: true }), field);
  assert.equal(find(screen, { text: 'Search', nth: 2 }), second);
  assert.equal(find(screen, { text: 'Search', near: { text: 'Results' } }), second);
  assert.equal(matchElements(screen, { text: 'Search' })[0], button, 'other steps take what they took');
  assert.equal(find([button], { text: 'Search' }), button, 'it may open the field');

  const link = at('link', 'Email', 0, 0, { reacts: true });
  const address = at('input', 'Email address', 0, 50, { takes: 'text' });
  assert.equal(find([link, address], { text: 'Email' }), address);

  const list = at('select', 'Peru', 0, 50, { takes: 'option' });
  assert.equal(matchElements([at('span', 'Country', 0, 28), address, list], { field: 'option', text: 'Country' })[0], list);

  // Words without a tie to the field that they name, as on Android.
  const city = at('TextView', 'City', 0, 100);
  const below = at('EditText', '', 0, 122);
  const right = at('EditText', '', 110, 100);
  const far = at('EditText', '', 0, 300);
  assert.equal(find([far, city, below], { text: 'City' }), below);
  assert.equal(find([city, below, right], { text: 'City' }), right);
  const hebrew = { ...city, text: 'עיר', x: 220 };
  assert.equal(find([hebrew, right, { ...right, x: 330 }], { text: 'עיר' }), right, 'from right to left');
  assert.equal(find([city, far], { text: 'City' }), city);
  assert.equal(find([city, { ...below, text: 'Zip', labelled: true }], { text: 'City' }), city, 'that field has a name');
  const wide = { ...city, width: 900 };
  assert.equal(find([{ ...below, x: 400, y: 138 }, wide, below], { text: 'City' }), below, 'the closest row');
  assert.equal(find([at('EditText', '', 0, 78), city], { text: 'City' }), city, 'a field above belongs to other words');
});

test('exact text beats a partial match, and hidden elements are ignored', () => {
  const box = (text, width = 10) => ({ text, id: '', x: 0, y: 0, width, height: 10 });
  const found = findElement([box('Log in now', 5), box('Log in', 0), box('Log in', 50)], { text: 'log in' });
  assert.equal(found.width, 50);
});

test('unknown targets are refused', async () => {
  await assert.rejects(createDriver('constructor'), /unknown target/);
});

test('a slow simulator gets its own waiting time, and a step can still set one', async () => {
  const slow = { patience: 1_200, elements: async () => (Date.now() - started > 700 ? [{ text: 'Go', id: '', x: 0, y: 0, width: 9, height: 9 }] : []) };
  let started = Date.now();
  await runStep(slow, { action: 'waitFor', text: 'Go' });
  started = Date.now();
  await assert.rejects(runStep(slow, { action: 'waitFor', text: 'Go', timeout: 0 }), /not on screen after 0s/);
});

test('signs that no keyboard has are found with the ones it has', () => {
  for (const [shown, typed] of [['Loading…', 'Loading...'], ['1 – 2', '1 - 2'], ['“Quoted” — it', '"Quoted" - it'], ['cafe\u0301', 'caf\u00e9'], ['caf\u00e9', 'cafe\u0301']]) {
    const element = { text: shown, id: '', x: 0, y: 0, width: 9, height: 9 };
    assert.equal(findElement([element], { text: typed }), element, typed);
  }
});

test('near picks the button in the row or on the card of a text', () => {
  const box = (text, x, y, width = 60, height = 20) => ({ text, id: '', x, y, width, height });
  const pick = (elements, near) => findElement(elements, { text: 'Remove', near });
  const wide = [box('Tea', 10, 100), box('Remove', 1200, 95, 60, 30), box('Milk', 10, 140), box('Remove', 1200, 135, 60, 30)];
  assert.equal(pick(wide, { text: 'Milk' }), wide[3]);
  assert.equal(pick(wide, { text: 'Tea' }), wide[1]);
  // The button of the card above is closer to the title than the card's own.
  const cards = [box('Tea', 10, 0), box('Remove', 10, 180), box('Milk', 10, 210), box('Remove', 10, 390), box('Rice', 210, 210), box('Remove', 210, 390)];
  assert.equal(pick(cards, { text: 'Milk' }), cards[3]);
  assert.equal(pick(cards, { text: 'Rice' }), cards[5]);
  assert.equal(pick(cards.slice(0, 3), { text: 'Milk' }), cards[1], 'with none below, the closest above');
  assert.equal(pick(wide, { text: 'Bread' }), undefined);
});

test('role finds a button or a link by what stands around it', () => {
  const at = (role, text, y, more) => ({ role, text, id: '', x: 200, y, width: 60, height: 20, ...more });
  const row = (y, words) => ({ ...at('li', '', y), x: 0, width: 400, height: 40, part: [words] });
  const all = [row(100, 'Milk Remove'), at('a', 'Milk', 110), at('button', 'Remove', 112), row(200, 'Tea Remove'), at('Button', '', 210), at('RadioButton', '', 212), at('input', 'Send', 300), at('input', 'Name', 330, { takes: 'text' })];
  const pick = (selector) => findElement(all, selector);
  assert.equal(pick({ role: 'button', inside: { text: 'Milk' } }), all[2]);
  assert.equal(pick({ role: 'link', inside: { text: 'Milk' } }), all[1]);
  assert.equal(pick({ role: 'button', inside: { text: 'Tea' } }), all[4]);
  assert.equal(pick({ role: 'button', text: 'Send' }), all[6]);
  assert.equal(pick({ role: 'button', text: 'Name' }), undefined);
  assert.throws(() => parseFlow([{ tap: { role: 'button' } }]), /role needs something beside it, such as \{ role: button, inside: Milk \}/);
  assert.throws(() => parseFlow([{ tap: { role: 'box', text: 'A' } }]), /role must be button or link/);
});

test('a place narrows the search to a part of the screen', () => {
  const box = (text, x, y, width = 60, height = 20, id = '') => ({ text, id, x, y, width, height });
  const [saved, cart] = [box('', 0, 100, 400, 100, 'saved'), box('', 0, 300, 400, 100, 'cart')];
  const [first, second, third] = [box('Remove', 300, 110), box('Remove', 300, 310), box('Remove', 300, 350)];
  const [title, far] = [box('Total', 10, 310), box('Remove gift', 10, 700)];
  const all = [saved, cart, first, second, third, title, far];
  const pick = (place) => findElement(all, { text: 'Remove', ...place });
  assert.equal(pick({ inside: { id: 'cart' } }), second);
  assert.equal(pick({ inside: { id: 'cart' }, nth: -1 }), third);
  assert.equal(pick({ inside: { id: 'gone' } }), undefined);
  assert.equal(pick({ below: { text: 'Total' } }), third, 'one that starts at the same height is not below');
  assert.equal(pick({ above: { text: 'Total' } }), first);
  assert.equal(pick({ rightOf: { text: 'Total' } }), second, 'the closest one');
  assert.equal(pick({ leftOf: { text: 'Total' } }), undefined);
  assert.equal(pick({ below: { id: 'saved' }, above: { text: 'Remove gift' }, nth: 1 }), first);
  assert.equal(pick({ below: { text: 'Remove', inside: { id: 'cart' }, nth: -1 } }), far, 'a part of a text will do where no whole one is');
  assert.equal(findElement(all, { idMatches: 'CA.*' }), cart);
});

test('has picks the element by what is in it', () => {
  const box = (text, y, height = 20, id = '', x = 10, width = 60) => ({ text, id, x, y, width, height });
  const row = (y) => box('', y, 40, 'row', 0, 400);
  const list = box('', 100, 200, 'list', 0, 400);
  const [tea, milk, sold] = [row(100), row(150), row(200)];
  const all = [box('Milk', 20), list, tea, box('Tea', 110), box('$2', 110, 20, '', 300), milk, box('Milk', 160), box('$3', 160, 20, '', 300), sold, box('Milk chocolate', 210), box('$3', 210, 20, '', 300)];
  const pick = (selector) => findElement(all, selector);
  assert.equal(pick({ id: 'row', has: { text: 'Milk' } }), milk);
  assert.equal(pick({ id: 'row', has: { text: 'chocolate' } }), sold);
  assert.equal(pick({ id: 'row', has: [{ text: '$3' }, { matches: 'Milk .*' }] }), sold);
  assert.equal(pick({ id: 'row', has: [{ text: '$2' }, { text: 'Milk' }] }), undefined, 'both in one');
  assert.equal(pick({ id: 'row', has: { text: '$3' }, nth: 2 }), sold);
  assert.equal(pick({ id: 'row', has: { text: '$3' }, below: { text: 'Milk', nth: 2 } }), sold);
  assert.equal(pick({ id: 'list', has: { id: 'row', has: { text: 'Tea' } } }), list);
  assert.deepEqual(pick({ has: { text: 'Tea' } }), tea, 'without a name, the smallest around it');
  assert.deepEqual(pick({ has: { text: '$3' }, nth: -1 }), sold);
  assert.deepEqual(pick({ has: [{ text: 'Tea' }, { text: 'Milk chocolate' }] }), list);
  assert.equal(pick({ has: { text: 'Bread' } }), undefined);
  assert.equal(distinctMatches(matchElements(all, { has: { text: '$3' } })).length, 2);
  // An iPhone can say a whole row in one text.
  const whole = [box('Milk', 20), box('Tea, $2', 100, 40, 'cell'), box('Milk, $3', 150, 40, 'cell')];
  assert.equal(findElement(whole, { id: 'cell', has: { text: 'Milk' } }), whole[2]);
  const hidden = [{ part: ['Eve'], text: '', id: '', role: '', x: 0, y: 0, width: 400, height: 40 }, { ...box('Eve', 10), coveredBy: 'div "Menu"' }];
  assert.equal(findElement(hidden, { has: { text: 'Eve' } }).coveredBy, 'div "Menu"');
});

test('of the parts with a text, the smallest that holds the element counts', () => {
  const button = (y) => ({ text: 'Edit', id: '', x: 300, y, width: 50, height: 20 });
  const part = (words, y, height) => ({ part: words, text: '', id: '', x: 0, y, width: 400, height });
  const all = [part(['Team', 'Ann Edit Bob Edit'], 0, 200), part(['Ann Edit'], 0, 40), button(10), part(['Bob Edit'], 40, 40), button(50)];
  const pick = (inside) => findElement(all, { text: 'Edit', inside });
  assert.equal(pick({ text: 'Bob' }), all[4]);
  assert.equal(pick({ text: 'Team', exact: true }), all[2]);
  assert.equal(pick({ matches: 'b.b.*' }), all[4]);
  assert.equal(pick({ text: 'Eve' }), undefined);
  assert.equal(findElement(all, { text: 'Team' }), undefined, 'a part is no element');
});

test('a label with a curly apostrophe is found with a plain one', () => {
  const deny = { text: 'Don’t allow', id: '', x: 0, y: 0, width: 9, height: 9 };
  assert.equal(findElement([deny], { text: "don't allow" }), deny);
  assert.equal(findElement([deny], { text: 'Don’t allow' }), deny);
});

test('open takes a file, a full address, or an address without its scheme', () => {
  const cases = {
    'https://example.com/a?b=1': 'https://example.com/a?b=1',
    'about:blank': 'about:blank',
    'data:text/html,<p>x</p>': 'data:text/html,<p>x</p>',
    'localhost:3000': 'http://localhost:3000',
    'localhost/app': 'http://localhost/app',
    '127.0.0.1:8080/x': 'http://127.0.0.1:8080/x',
    '[::1]:3000': 'http://[::1]:3000',
    'my-app:5173/login': 'http://my-app:5173/login',
    'example.com': 'https://example.com',
    'example.com/index.html': 'https://example.com/index.html',
  };
  for (const [value, address] of Object.entries(cases)) assert.equal(toAddress(value), address);
  assert.match(toAddress('package.json'), /^file:\/\/\/.*\/package\.json$/);
  for (const missing of ['nope.html', 'dist/index.html', './x', '/no/such/page.html']) {
    assert.throws(() => toAddress(missing), (err) => err.message.startsWith(`no such file: ${missing} (looked in ${process.cwd()})`));
  }
});

test('of several with the same words, a tap is meant for what reacts to it', () => {
  const title = { text: 'Log in', role: 'h1', x: 0, y: 0, width: 50, height: 20 };
  const button = { text: 'Log in', role: 'button', reacts: true, x: 0, y: 40, width: 300, height: 48 };
  assert.deepEqual(forTaps([title, button]), [button]);
  assert.deepEqual(forTaps([title]), [title]);
  // Behind a dialog, nothing reacts.
  const covered = [title, { ...button, coveredBy: 'dialog' }];
  assert.deepEqual(forTaps(covered), covered);
  const iphone = [{ ...title, role: 'Heading' }, { ...title, role: 'Button', y: 40 }];
  assert.deepEqual(forTaps(iphone), [iphone[1]]);
  const node = (cls, clickable, bounds, rest = '/>') => `<node text="Log in" class="${cls}" clickable="${clickable}" enabled="true" bounds="${bounds}"${rest}`;
  const android = parseUiAutomator(`<hierarchy>${node('TextView', false, '[0,0][50,20]')}${node('View', true, '[0,40][300,88]', '>')}${node('TextView', false, '[100,50][150,70]')}</node></hierarchy>`);
  assert.deepEqual(forTaps(android).map((e) => e.y), [40, 50]);
});

test('a control without a name is the closest one beside the words, on their line', () => {
  const at = (role, text, x, y, width = 40, more = {}) => ({ role, text, x, y, width, height: 40, ...more });
  const row = at('listitem', 'Milk', 0, 100, 400);
  const box = at('CheckBox', '', 10, 100, 40, { states: ['not checked'] });
  const words = at('span', 'Milk', 60, 110, 100, { height: 20 });
  const [pen, bin] = [at('ImageButton', '', 300, 100), at('Button', 'Remove', 350, 100)];
  const above = at('button', '', 170, 40);
  const picture = at('img', '', 200, 100);
  const screen = [above, row, picture, bin, pen, words, box];
  assert.deepEqual(matchElements(screen, { leftOf: { text: 'Milk' } }), [box]);
  assert.deepEqual(matchElements(screen, { rightOf: { text: 'Milk' } }), [pen]);
  assert.deepEqual(matchElements(screen, { rightOf: { text: 'Milk' }, nth: 2 }), [bin]);
  assert.deepEqual(matchElements(screen, { rightOf: { text: 'Milk' }, nth: 3 }), []);
  assert.deepEqual(matchElements(screen, { rightOf: { text: 'Bread' } }), []);
});

test('which files a file field asks for', () => {
  for (const [name, accept] of [['a.png', 'image/*'], ['A.JPG', '.jpeg'], ['a.pdf', 'image/*, .pdf'], ['a.csv', 'text/csv'], ['a.dat', 'image/*'], ['a.dat', '.dat'], ['a.txt', '*/*']]) assert.ok(isAccepted(name, accept), `${name} for ${accept}`);
  for (const [name, accept] of [['a.txt', 'image/*'], ['a.txt', '.png'], ['a.dat', '.png'], ['a.md', 'text/plain'], ['a', '.png']]) assert.ok(!isAccepted(name, accept), `${name} for ${accept}`);
});

test('a date in the way that an empty field asks for', () => {
  for (const [placeholder, date] of [['mm/dd/yyyy', '07/18/2026'], ['DD.MM.YYYY', '18.07.2026'], ['TT.MM.JJJJ', '18.07.2026'], ['jj/mm/aaaa', '18/07/2026'], ['дд.мм.гггг', '18.07.2026'], ['yyyy/mm/dd', '2026/07/18']]) assert.equal(asWanted('2026-07-18', placeholder), date);
  for (const placeholder of ['', undefined, 'Your birthday', 'mm/yyyy', 'mmmm dd yyyy', 'dd/dd/yyyy', 'Day of birth']) assert.equal(asWanted('2026-07-18', placeholder), undefined, String(placeholder));
  assert.equal(asWanted('7/18/2026', 'dd/mm/yyyy'), undefined, 'only a date that can be read in one way');
});
