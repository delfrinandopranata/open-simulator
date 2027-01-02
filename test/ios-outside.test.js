import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { findElement } from '../src/elements.js';
import { IosDriver, parseAxe, wordsInApp } from '../src/drivers/ios.js';
import { coverOf, inSightNear, withOutside } from '../src/drivers/ios-outside.js';

const APP = 100;
const OTHER = 200;
const frame = (x, y, width, height) => ({ x, y, width, height });
const node = (type, AXLabel, f, { pid = APP, children = [], ...more } = {}) => ({ type, AXLabel, frame: f, pid, children, ...more });
const screen = (...children) => [node('Application', 'Demo', frame(0, 0, 402, 874), { children })];
const holds = (f, { x, y }) => x >= f.x && x <= f.x + f.width && y >= f.y && y <= f.y + f.height;

/** Answers as the simulator does, and counts. `parts` are what another process shows, by their place on screen. */
function simulator(parts, background) {
  const ask = async (point) => {
    ask.count++;
    return parts.find((p) => holds(p.at, point))?.node ?? background;
  };
  ask.count = 0;
  return ask;
}
const part = (n, at = n.frame) => ({ node: n, at });
const read = async (tree, ask) => parseAxe(await withOutside(tree, ask));

test('a web page inside an app is read, and what lies behind it counts as covered', async () => {
  const tree = screen(
    node('Button', 'Greet', frame(150, 300, 100, 20)),
    node('Button', 'Above', frame(150, 20, 100, 20)),
    node('Group', null, frame(0, 60, 402, 814)),
    node('Button', 'Floating', frame(150, 700, 100, 40)),
  );
  const ask = simulator([
    part(node('Heading', 'Web title', frame(8, 125, 124, 30), { pid: OTHER })),
    part(node('Button', 'Yes', frame(8, 165, 40, 44), { pid: OTHER })),
    part(node('Button', 'No', frame(56, 165, 40, 44), { pid: OTHER })),
  ]);
  const elements = await read(tree, ask);
  assert.deepEqual(elements.slice(-3).map((e) => [e.text, e.x, e.y]), [['Web title', 8, 125], ['Yes', 8, 165], ['No', 56, 165]]);
  assert.ok(ask.count < 200, `${ask.count} questions`);
  const covered = (text) => Boolean(findElement(elements, { text }).coveredBy);
  assert.deepEqual(['Greet', 'Above', 'Floating', 'Yes'].map(covered), [true, false, false, false]);
});

test('a part that counts from its own corner, like the share sheet, is put where it is on screen', async () => {
  const sheet = node('Group', null, frame(0, 0, 384, 366), {
    pid: OTHER,
    // iOS nests groups of the same size.
    children: [node('Group', null, frame(0, 0, 384, 366), { pid: OTHER, children: [node('Button', 'Copy', frame(20, 200, 340, 50), { pid: OTHER })] })],
  });
  const tree = screen(node('Group', null, frame(9, 499, 384, 366)));
  const elements = await read(tree, simulator([part(sheet, frame(9, 499, 384, 366))]));
  const { x, y } = findElement(elements, { text: 'Copy' });
  assert.deepEqual([x, y], [29, 699]);
  assert.equal(elements.filter((e) => e.text === 'Copy').length, 1);
});

test('a plain background costs two questions, and a screen without empty groups none', async () => {
  const own = node('Group', null, frame(0, 0, 402, 874));
  const ask = simulator([], own);
  const tree = screen(own, node('Button', 'Greet', frame(150, 300, 100, 20)));
  assert.equal(await withOutside(tree, ask), tree);
  assert.equal(ask.count, 2);
  const full = simulator([], own);
  await withOutside(screen(node('Button', 'Greet', frame(150, 300, 100, 20))), full);
  assert.equal(full.count, 0);
});

test('the empty group that comes with the keyboard costs a few questions only', async () => {
  const field = node('TextField', 'Name', frame(16, 180, 370, 21));
  const tree = screen(node('Heading', 'Title', frame(16, 70, 100, 40)), field, node('Group', null, frame(0, 0, 402, 874)));
  const ask = simulator([part(field)]);
  assert.equal(await withOutside(tree, ask), tree);
  assert.ok(ask.count <= 3, `${ask.count} questions`);
  // Only the bar answers for the app here, and the page starts lower.
  const bar = node('Heading', 'Title', frame(16, 70, 100, 40));
  const page = simulator([part(bar), part(node('Button', 'Pay', frame(57, 600, 288, 48), { pid: OTHER }))]);
  assert.ok(findElement(await read(screen(bar, node('Group', null, frame(0, 0, 402, 874))), page), { text: 'Pay' }));
});

test('the empty backgrounds in the rows of a list are not asked about, while a page in a tall card is', async () => {
  // As in Apple's Settings: a row with a name holds groups that hold nothing.
  const row = (y) => node('Button', 'About', frame(20, y, 362, 53), { children: [node('Group', null, frame(20, y, 362, 53), { children: [node('Group', null, frame(20, y, 362, 53))] })] });
  const list = simulator([]);
  await withOutside(screen(row(391), row(444), row(532), row(832)), list);
  assert.equal(list.count, 0);
  const card = node('Button', 'Card', frame(20, 200, 362, 400), { children: [node('Group', null, frame(20, 200, 362, 400))] });
  const page = simulator([part(node('Button', 'Pay', frame(57, 300, 288, 48), { pid: OTHER }))]);
  assert.ok(findElement(await read(screen(card), page), { text: 'Pay' }));
});

test('nothing is asked where the app lists something in front, nor soon again on the same screen', async () => {
  const own = node('Group', null, frame(0, 0, 402, 874));
  const rows = [250, 420].map((y) => node('Button', 'Row', frame(16, y, 370, 52)));
  const list = simulator([], own);
  await withOutside(screen(own, ...rows), list);
  assert.equal(list.count, 0);
  // Behind the group, as under a sheet, the rows say nothing about it.
  const sheet = simulator([part(node('Button', 'Pay', frame(0, 60, 402, 700), { pid: OTHER }))]);
  assert.ok(findElement(await read(screen(...rows, own), sheet), { text: 'Pay' }));

  const ask = simulator([], own);
  const memory = {};
  await withOutside(screen(own), ask, memory);
  await withOutside(screen(own), ask, memory);
  assert.equal(ask.count, 2);
  await withOutside(screen(own, node('Group', null, frame(9, 498, 384, 367))), ask, memory);
  assert.ok(ask.count > 2);
  memory.since = undefined;
  const before = ask.count;
  await withOutside(screen(own, node('Group', null, frame(9, 498, 384, 367))), ask, memory);
  assert.ok(ask.count > before);
});

test('a page that answers with the nearest thing needs few questions', async () => {
  const things = [
    node('Heading', 'Web title', frame(8, 71, 124, 36), { pid: OTHER }),
    node('StaticText', 'Web words', frame(8, 125, 70, 18), { pid: OTHER }),
    node('TextField', 'Web field', frame(8, 165, 154, 21), { pid: OTHER }),
    node('Button', 'Web button', frame(161, 165, 86, 21), { pid: OTHER }),
  ];
  const far = (f, { x, y }) => Math.hypot(Math.max(f.x - x, 0, x - f.x - f.width), Math.max(f.y - y, 0, y - f.y - f.height));
  let count = 0;
  const ask = async (point) => {
    count++;
    const [near] = things.slice().sort((a, b) => far(a.frame, point) - far(b.frame, point));
    return far(near.frame, point) < 150 ? near : undefined;
  };
  const elements = await read(screen(node('Group', null, frame(0, 62, 402, 778))), ask);
  // A question just below a thing gets that thing for an answer. It must not count as lying further down.
  assert.deepEqual(elements.slice(-4).map((e) => [e.text, e.x, e.y]), things.map((e) => [e.AXLabel, e.frame.x, e.frame.y]));
  assert.ok(count < 120, `${count} questions`);
});

test('of two radio buttons side by side on a page, both are found', async () => {
  const [gift, card, cash, email] = [
    node('CheckBox', 'Gift wrap', frame(8, 307, 98, 23), { pid: OTHER }),
    node('RadioButton', 'Card', frame(8, 347, 64, 23), { pid: OTHER }),
    node('RadioButton', 'Cash', frame(77, 347, 67, 23), { pid: OTHER }),
    node('TextField', 'Email', frame(58, 387, 240, 34), { pid: OTHER }),
  ];
  // Between two lines, Safari names the field below although the radio button is nearer.
  const ask = async ({ x, y }) => (y < 330 ? gift : y < 346 ? email : y < 371 ? (x < 75 ? card : cash) : email);
  const elements = await read(screen(node('Group', null, frame(0, 62, 402, 778))), ask);
  assert.deepEqual(elements.slice(-4).map((e) => e.text), ['Gift wrap', 'Card', 'Cash', 'Email']);
});

test('the clock is left out, and a question of iOS is read', async () => {
  const front = [node('Application', ' ', frame(0, 0, 402, 874), { children: [node('Group', null, frame(0, 0, 402, 874)), node('Group', null, frame(30, 291, 64, 64))] })];
  const clock = part(node('StaticText', '12:30 PM', frame(52, 22, 45, 20), { pid: 300 }), frame(0, 0, 402, 60));
  const question = simulator([clock, part(node('Button', 'Cancel', frame(57, 410, 288, 48), { pid: OTHER }))]);
  assert.deepEqual((await read(front, question)).map((e) => e.text).filter((text) => text.trim()), ['Cancel']);
  const home = simulator([clock]);
  assert.equal(await withOutside(front, home), front);
  assert.equal(home.count, 2);
});

test('an empty page is given up after a number of questions', async () => {
  const ask = simulator([]);
  const tree = screen(node('Group', null, frame(0, 0, 402, 874)));
  assert.equal(await withOutside(tree, ask), tree);
  assert.ok(ask.count <= 100, `${ask.count} questions`);
});

/** An `axe` that answers `describe-ui` with `tree`, and `serve` as `serve` does. */
async function withAxe(t, tree, serve) {
  const dir = await mkdtemp(join(tmpdir(), 'os-axe-'));
  await writeFile(
    join(dir, 'axe'),
    `#!${process.execPath}
const fs = require('node:fs');
const say = (data) => console.log(JSON.stringify(data));
if (process.argv[2] === 'describe-ui') fs.appendFileSync(${JSON.stringify(join(dir, 'looks'))}, 'x'), say(${JSON.stringify(tree)});
else { fs.appendFileSync(${JSON.stringify(join(dir, 'starts'))}, 'x'); ${serve} }
`,
  );
  await chmod(join(dir, 'axe'), 0o755);
  const saved = process.env.PATH;
  process.env.PATH = `${dir}:${saved}`;
  const driver = new IosDriver();
  driver.udid = 'FAKE';
  t.after(async () => {
    process.env.PATH = saved;
    await driver.stop();
  });
  const count = (name) => async () => (await readFile(join(dir, name), 'utf8').catch(() => '')).length;
  return { driver, starts: count('starts'), looks: count('looks') };
}

const web = screen(node('Group', null, frame(0, 60, 402, 200)));
const page = node('Button', 'Pay', frame(0, 60, 402, 200), { pid: OTHER });

test('the driver asks one axe for all points', async (t) => {
  const { driver, starts } = await withAxe(
    t,
    web,
    `say({ data: { result: { ready: true } } });
     require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => say(/^describe-ui --point \\d+,\\d+$/.test(line) ? { data: { result: ${JSON.stringify(page)} } } : { didError: true, data: {} }));`,
  );
  for (let i = 0; i < 2; i++) assert.equal(findElement(await driver.elements(), { text: 'Pay' }).y, 60);
  assert.equal(await starts(), 1);
});

test('after the start, one axe reads the screen again and again', async (t) => {
  const { driver, starts, looks } = await withAxe(
    t,
    screen(node('Button', 'Old', frame(0, 60, 100, 40))),
    `say({ data: { result: { ready: true } } });
     require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => say(line === 'describe-ui' ? { data: { result: ${JSON.stringify(screen(node('Button', 'New', frame(0, 60, 100, 40))))} } } : { didError: true }));`,
  );
  driver.quick = true;
  for (let i = 0; i < 3; i++) assert.deepEqual((await driver.elements()).map((e) => e.text), ['Demo', 'New']);
  assert.deepEqual([await starts(), await looks()], [1, 0]);
});

test('when the server fails, axe is started for each look, and soon only that', async (t) => {
  const { driver, starts, looks } = await withAxe(t, screen(), 'process.exit(64)');
  driver.quick = true;
  for (let i = 0; i < 5; i++) assert.deepEqual((await driver.elements()).map((e) => e.text), ['Demo']);
  assert.deepEqual([await starts(), await looks()], [3, 5]);
});

test('an axe that cannot be asked point by point still gives the tree', async (t) => {
  const { driver } = await withAxe(t, web, 'process.exit(64)');
  assert.deepEqual((await driver.elements()).map((e) => e.text), ['Demo', '']);
});

test('what lies over a row is named, and what belongs to it is not', async () => {
  // A list under the tab bar of iOS 26, as an iPhone 17 reports it.
  const tab = node('RadioButton', 'Cart', frame(154, 795, 94, 54));
  const bar = node('Group', 'Tab Bar', frame(0, 791, 402, 83), { children: [node('RadioButton', 'Home', frame(68, 795, 94, 54)), tab] });
  const row = (n, y) => node('Button', `Row ${n}`, frame(16, y, 370, 52), { children: [node('StaticText', `Row ${n}`, frame(32, y + 16, 50, 20))] });
  const [row5, row12, row13] = [row(5, 428), row(12, 792), row(13, 844)];
  const glass = node('Button', null, frame(0, 540, 402, 60));
  const tree = screen(row5, node('StaticText', 'Card', frame(16, 560, 370, 20)), row12, row13, node('Button', 'Cut off', frame(180, 660, 42, 20)), node('Button', 'Far', frame(180, 900, 42, 20)), glass, bar);
  const blank = { x: 201, y: 670 };
  const ask = async (point) => [tab, bar, glass, row5].find((n) => holds(n.frame, point) && !(point.x === blank.x && point.y === blank.y));
  const elements = parseAxe(tree);
  const over = async (text, role = 'Button') => (await coverOf(tree, elements.find((e) => e.text === text && e.role === role), ask))?.by;
  assert.equal(await over('Row 12'), 'RadioButton "Cart"');
  assert.equal(await over('Row 13'), 'Group "Tab Bar"');
  assert.equal(await over('Cut off'), 'the edge of the part that scrolls');
  assert.equal(await over('Far'), 'the edge of the screen');
  assert.equal(await over('Row 5'), undefined);
  assert.equal(await over('Row 5', 'StaticText'), undefined, 'the button that holds the words');
  assert.equal(await over('Card', 'StaticText'), undefined, 'a button without a name makes a card react');
  assert.equal(await over('Cart', 'RadioButton'), undefined);
});

test('what a finger hardly hits in an iPhone app, without what is out of sight', async (t) => {
  const button = (name, x, y, size = 16, more) => node('Button', name, frame(x, y, size, size), more);
  const bar = node('Button', 'Home', frame(0, 791, 402, 83));
  const small = async (min, ...nodes) => {
    const { driver } = await withAxe(
      t,
      screen(...nodes),
      `say({ data: { result: { ready: true } } });
       require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
         const [x, y] = line.match(/--point (\\d+),(\\d+)$/).slice(1).map(Number);
         const isAt = ({ frame: f }) => x >= f.x && x <= f.x + f.width && y >= f.y && y <= f.y + f.height;
         say({ data: { result: ${JSON.stringify(screen(...nodes)[0].children)}.findLast(isAt) } });
       });`,
    );
    return (await driver.small(min)).map((e) => [e.text, e.width, e.near?.text]);
  };
  assert.deepEqual(await small(undefined, button('Less', 20, 100), button('More', 38, 100)), [['Less', 16, 'More'], ['More', 16, 'Less']]);
  assert.deepEqual(await small(undefined, button('Less', 20, 100), button('More', 60, 100)), []);
  assert.deepEqual(await small(undefined, button('Less', 20, 100), button('More', 38, 100, 16, { enabled: false })), []);
  // iOS lists both, although a bar lies over them.
  assert.deepEqual(await small(undefined, button('Less', 20, 800), button('More', 38, 800), bar), []);
  assert.deepEqual(await small(44, button('Buy', 20, 100, 30), button('Pay', 100, 100, 44), button('Under', 20, 800, 30), bar), [['Buy', 30, undefined]]);
});

test('of an iPhone screen, only words count that the app shows itself and that nothing covers', () => {
  const hidden = node('Button', 'Under', frame(20, 800, 80, 20));
  const tree = screen(
    node('StaticText', 'Under the clock', frame(20, 10, 200, 20)),
    node('StaticText', 'Read me', frame(20, 100, 200, 20)),
    node('Button', 'Sold out', frame(20, 130, 200, 20), { enabled: false }),
    node('CheckBox', 'Alerts', frame(20, 160, 200, 30), { AXValue: '1', children: [node('StaticText', 'Alerts', frame(20, 165, 60, 20))] }),
    { ...node('TextField', 'Name', frame(20, 200, 200, 30)), AXValue: 'Your name' },
    node('Button', 'Version, 26.5', frame(20, 240, 360, 44)),
    node('Image', 'Cart', frame(20, 300, 20, 20)),
    node('StaticText', '•••', frame(20, 330, 60, 20)),
    { ...node('StaticText', 'Web words', frame(20, 360, 60, 20)), pid: 99 },
    node('StaticText', 'Too wide', frame(300, 400, 200, 20)),
    hidden,
    node('Button', 'Home', frame(0, 790, 402, 80)),
  );
  assert.deepEqual(wordsInApp(tree).map((e) => [e.text, e.box.y, e.isRow]), [['Read me', 100, false], ['Alerts', 165, false], ['Your name', 200, false], ['Version, 26.5', 240, true]]);
  assert.deepEqual(wordsInApp([]), []);
});

test('pale words in an iPhone app are found, without those that iOS lists behind something else', async (t) => {
  const nodes = [node('StaticText', 'little', frame(20, 100, 80, 20)), node('StaticText', 'little', frame(20, 200, 80, 20)), node('StaticText', 'little', frame(20, 300, 80, 20))];
  const { driver } = await withAxe(
    t,
    screen(...nodes),
    `say({ data: { result: { ready: true } } });
     require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
       const y = Number(line.match(/--point \\d+,(\\d+)$/)[1]);
       // Something without a name lies over the second one.
       const glass = { type: 'Group', AXLabel: null, pid: ${APP}, frame: { x: 0, y: 190, width: 402, height: 60 } };
       say({ data: { result: y > 190 && y < 250 ? glass : ${JSON.stringify(nodes)}.find((n) => y >= n.frame.y && y <= n.frame.y + 20) } });
     });`,
  );
  // Two pixels to a point: grey letters in the first two places, and black ones in the third.
  const lines = Buffer.alloc(1748 * (804 * 3 + 1), 255);
  for (let y = 0; y < 1748; y++) {
    lines[y * 2413] = 0;
    const ink = y >= 600 ? 0 : 0x99;
    if (y < 200 || y % 200 < 5 || y % 200 > 28) continue;
    for (let i = 0; i < 6; i++) for (let x = 50 + i * 14; x < 54 + i * 14; x++) lines.fill(ink, y * 2413 + 1 + x * 3, y * 2413 + 4 + x * 3);
  }
  const part = (type, data) => {
    const size = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    return Buffer.concat([size, Buffer.from(type), data, Buffer.alloc(4)]);
  };
  const head = Buffer.from([0, 0, 3, 0x24, 0, 0, 6, 0xd4, 8, 2, 0, 0, 0]);
  driver.screenshot = async () => Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), part('IHDR', head), part('IDAT', deflateSync(lines))]);
  assert.deepEqual(await driver.pale(), { found: [{ text: 'little', ratio: 2.84, needs: 4.5, words: '#999999', ground: '#ffffff', at: { x: 60, y: 110 } }], unclear: 0 });
});

test('the finger that scrolls a hidden button into sight starts in the same list', async () => {
  const cut = (n, y) => node('Button', `Cut ${n}`, frame(180, y, 42, 20));
  const list = node('Group', null, frame(100, 93, 200, 300), { children: [cut(6, 333), cut(7, 379), cut(8, 425), cut(9, 471)] });
  const outside = node('Button', 'Outside', frame(171, 399, 59, 20));
  const tree = screen(list, outside);
  const ask = async (point) => [outside, ...list.children.slice(0, 2)].find((n) => holds(n.frame, point));
  const target = parseAxe(tree).find((e) => e.text === 'Cut 9');
  assert.deepEqual(await inSightNear(tree, target, ask), { x: 201, y: 389 });
});

test('a control behind the keyboard is covered by it', async () => {
  const home = node('RadioButton', 'Home', frame(68, 795, 94, 54), { children: [node('Image', 'home', frame(98, 801, 33, 28))] });
  const space = { ...node('Button', ' ', frame(103, 752, 197, 54)), AXUniqueId: 'space' };
  const tree = screen(home, space);
  const elements = parseAxe(tree);
  const ground = node('GenericElement', null, frame(0, 583, 402, 291));
  const over = async (role, answer) => (await coverOf(tree, elements.find((e) => e.role === role), async () => answer))?.by;
  assert.equal(await over('RadioButton', ground), 'the keyboard');
  assert.equal(await over('Image', space), 'the keyboard');
  assert.equal(await over('Button', space), undefined);
});
