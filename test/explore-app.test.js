import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseFlow, runFlow } from '../src/index.js';
import { readControls } from '../src/drivers/android-controls.js';
import { readNodes } from '../src/drivers/android.js';
import { checkRequest } from '../src/flow.js';

const APP = 'com.example.tea';
const ROW = 200;
const HEIGHT = 1000;
const escape = (text) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const node = ({ text = '', id = '', type = 'TextView', pkg = APP, clickable, checkable, checked, scrollable, box: [x, y, right, bottom] }, inside = '') =>
  `<node text="${escape(text)}" resource-id="${id}" class="android.widget.${type}" package="${pkg}" content-desc="" clickable="${Boolean(clickable)}" checkable="${Boolean(checkable)}" checked="${Boolean(checked)}" enabled="true" scrollable="${Boolean(scrollable)}" bounds="[${x},${y}][${right},${bottom}]">${inside}</node>`;

/** An app that is a list of rows on each screen. A row opens the screen `to`, or does `run`. */
function teaApp(screens) {
  const app = { stack: ['home'], scroll: 0, starts: 0, log: [], crash: undefined, front: APP, on: new Set() };
  const rows = () => screens[app.stack.at(-1)];
  const placed = () => rows().map((row, i) => ({ ...row, box: [0, i * ROW - app.scroll, 500, (i + 1) * ROW - app.scroll] })).filter(({ box }) => box[3] > 0 && box[1] < HEIGHT);
  const xml = () => {
    if (app.front !== APP) return node({ pkg: app.front, type: 'FrameLayout', box: [0, 0, 500, HEIGHT] }, node({ pkg: app.front, text: 'Clock', clickable: true, box: [0, 0, 500, 100] }));
    const inside = placed().map((row) => node({ type: row.to || row.run ? 'Button' : 'TextView', clickable: row.to || row.run, ...row, text: row.words?.() ?? row.text, checked: row.checkable && app.on.has(row.text) }));
    return node({ type: 'ScrollView', scrollable: rows().length * ROW > HEIGHT, box: [0, 0, 500, HEIGHT] }, inside.join(''));
  };
  const show = (name) => {
    app.stack.push(name);
    app.scroll = 0;
  };
  Object.assign(app, { show, xml });
  const driver = {
    target: 'android',
    device: 'Fake',
    homeApp: 'com.example.launcher',
    opened: APP,
    restTime: 5,
    launch: async () => {
      if (app.front.includes('vending')) throw new Error(`${APP} did not come to the front`);
      Object.assign(app, { stack: ['home'], scroll: 0, front: APP, starts: app.starts + 1 });
    },
    readScreen: async () => {
      const screen = readControls(readNodes(xml()));
      return { ...screen, isOwn: screen.app === APP };
    },
    tap: async (x, y) => {
      const row = placed().find(({ box }) => y >= box[1] && y < box[3]);
      app.log.push(row.text ?? row.id);
      if (row.checkable) app.on[app.on.has(row.text) ? 'delete' : 'add'](row.text);
      row.run?.(app);
      if (row.to) show(row.to);
    },
    swipe: async (direction) => {
      const most = Math.max(0, rows().length * ROW - HEIGHT);
      app.scroll = Math.min(most, Math.max(0, app.scroll + (direction === 'up' ? 700 : -700)));
    },
    back: async () => {
      if (app.front !== APP) app.front = APP;
      else if (app.stack.length > 1) app.stack.pop();
      else app.front = 'com.example.launcher';
      app.scroll = 0;
    },
    takeCrash: async () => {
      const { crash } = app;
      app.crash = undefined;
      return crash;
    },
    coverOf: async () => undefined,
    uncover: async () => false,
    unnamed: async () => placed().filter((row) => (row.to || row.run) && !row.text).map(({ id, box }) => `ImageButton "${id}" at ${box[0]},${box[1]}`),
    elements: async () => [],
    screenshot: async () => Buffer.from('\x89PNG\r\n\x1a\nfake', 'latin1'),
  };
  return { app, driver };
}

const explore = async (screens, options = {}) => {
  const { app, driver } = teaApp(screens);
  const report = await runFlow(driver, parseFlow([{ explore: { time: '60s', ...options } }]), { outDir: mkdtempSync(join(tmpdir(), 'os-explore-app-')) });
  return { app, step: report.steps[0] };
};
const crash = (app) => {
  app.crash = { app: APP, text: 'java.lang.RuntimeException: could not start\nat a.b.c\nCaused by: java.lang.IllegalStateException: the cart is empty\nat d.e' };
  app.front = 'com.example.launcher';
};

test('explore goes through an app, and says what is broken and how to get there', async () => {
  let seconds = 0;
  const { app, step } = await explore({
    home: [{ text: 'Tea shop' }, { text: 'Teas', to: 'teas' }, { text: 'Dead', run: () => {} }, { text: 'Log out', run: () => {} }, { text: 'Offers', to: 'offers' }, { text: 'Rate us', run: (at) => (at.front = 'com.android.vending') }, { text: 'Newsletter', run: () => {}, checkable: true, type: 'CheckBox' }],
    teas: [{ text: 'All teas' }, { words: () => `Open for ${++seconds} seconds` }, ...Array.from({ length: 15 }, (_, i) => ({ text: `Tea ${i + 1}`, to: 'tea' })), { text: 'Below the list', to: 'below' }],
    tea: [{ text: 'A tea', id: 'title' }, { text: 'Buy now', run: () => {} }, { id: 'heart', type: 'ImageButton', run: () => {} }],
    below: [{ text: 'Down here' }],
    offers: [{ text: 'Offers of today' }, { text: 'Open cart', run: crash }, { text: 'Terms', to: 'terms' }],
    terms: [],
  });
  assert.equal(step.ok, false);
  assert.match(step.error, /^found 3 problems:/);
  assert.match(step.error, /com\.example\.tea crashed: java\.lang\.RuntimeException: could not start Caused by: java\.lang\.IllegalStateException: the cart is empty\n {3}at the first screen > tap "Offers" > tap "Open cart"/);
  assert.match(step.error, /no name for screen readers: ImageButton "heart" at 0,400\n {3}at the first screen > tap "Teas" > tap "Tea 1"\n/);
  assert.match(step.error, /nothing that a screen reader could read shows on the screen\n {3}at the first screen > tap "Offers" > tap "Terms"/);
  assert.match(step.error, /Explored 6 screens with \d+ taps in \d+s: the first screen, "All teas", "Offers of today", /);
  assert.match(step.error, /Not tapped, because it could change something: "Buy now"\. With send: true it is/);
  assert.match(step.error, /Nothing seemed to happen: .*tap "Dead"/);
  assert.doesNotMatch(step.error, /happen:.*Newsletter/);
  assert.match(step.error, /Left out: \d+ buttons like others/);
  assert.match(step.error, /Left alone: what signs out/);
  assert.match(step.error, /Not followed into other apps: com\.android\.vending/);
  assert.doesNotMatch(step.error, /Not reached/);
  assert.equal(step.pictures.length, 6);
  assert.ok(!app.log.includes('Log out') && !app.log.includes('Buy now'));
  assert.ok(app.log.includes('Below the list'), 'it scrolls down to it');
  assert.equal(app.log.filter((text) => text.startsWith('Tea ')).length >= 2, true);
  assert.deepEqual([app.stack, app.front], [['home'], APP], 'the next step finds the app as it starts');
});

test('explore buys and sends in an app only when it may, and passes over what it is told to', async () => {
  const screens = { home: [{ text: 'Shop' }, { text: 'Buy now', run: crash }] };
  assert.equal((await explore(screens)).step.ok, true);
  assert.match((await explore(screens, { send: true })).step.error, /^found 1 problem:\n1\. com\.example\.tea crashed/);
  assert.equal((await explore(screens, { send: true, except: 'the cart is empty' })).step.ok, true);
});

test('explore stops at the number of screens, and says that there is more', async () => {
  const { step } = await explore({ home: [{ text: 'Shop' }, { text: 'One', to: 'one' }, { text: 'Two', to: 'two' }], one: [{ text: 'First' }], two: [{ text: 'Second' }] }, { screens: 2 });
  assert.match(step.output, /^Explored 2 screens with 2 taps/);
  assert.match(step.output, /Not looked at: 1 more screen\. Raise screens to go on/);
});

test('explore needs an app that was opened', async () => {
  const { driver } = teaApp({ home: [] });
  driver.opened = undefined;
  const report = await runFlow(driver, parseFlow(['explore']), { outDir: mkdtempSync(join(tmpdir(), 'os-explore-app-')) });
  assert.match(report.steps[0].error, /explore needs an app\. Put a launch step before it/);
});

test('explore is for browsers and Android', () => {
  const steps = parseFlow([{ launch: APP }, 'explore']).steps;
  checkRequest({ target: 'android', steps });
  assert.throws(() => checkRequest({ target: 'ios', steps }), /explore/);
});

test('what can be tapped on an Android screen has the words inside it, and its own place to tap', () => {
  const row = node({ type: 'LinearLayout', clickable: true, box: [0, 0, 500, 100] }, node({ text: 'Green tea', box: [0, 0, 200, 100] }) + node({ text: 'Like', type: 'Button', clickable: true, box: [200, 0, 300, 100] }));
  const { app, controls, texts, scrolls } = readControls(readNodes(node({ type: 'FrameLayout', clickable: true, box: [0, 0, 500, 1000] }, row + node({ text: 'Total', box: [0, 200, 500, 300] }))));
  assert.equal(app, APP);
  assert.equal(scrolls, false);
  assert.deepEqual(texts, [{ text: 'Total', id: '' }]);
  assert.deepEqual(controls.map(({ label, kind, aim }) => ({ label, kind, aim })), [
    { label: 'Green tea', kind: 'LinearLayout', aim: { x: 100, y: 50 } },
    { label: 'Like', kind: 'Button', aim: { x: 250, y: 50 } },
  ]);
});
