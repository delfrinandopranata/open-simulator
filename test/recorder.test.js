import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createDriver } from '../src/drivers/index.js';
import { parseFlow } from '../src/flow.js';
import { fromRecorder } from '../src/recorder.js';
import { runFlow } from '../src/runner.js';

const DESKTOP = { type: 'setViewport', width: 1280, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false, isLandscape: false };
const recording = (steps, more) => JSON.stringify({ title: 'Buy tea', ...more, steps });
const read = (steps) => parseFlow(fromRecorder(recording(steps)));
const on = (type, selectors, more) => ({ type, target: 'main', selectors: selectors.map((s) => [s].flat()), ...more });
/** Made on the page beside it by the code with which Chrome's Recorder listens to a page (chrome-devtools-frontend 1.0.1780921). */
const fixture = (name) => readFileSync(new URL(`fixtures/chrome-recording.${name}`, import.meta.url), 'utf8');
/** What a recorded click becomes. */
const tapOf = (...selectors) => {
  const [look, { action, ...rest }] = read([on('click', selectors, { offsetX: 5, offsetY: 5 })]).steps;
  assert.equal(look.action, 'scrollTo');
  assert.equal(action, 'tap');
  return rest;
};

test('a recording of Chrome becomes a flow of ours', () => {
  const EMAIL = ['aria/Email', '#field-1', 'xpath///*[@id="field-1"]', 'pierce/#field-1'];
  const flow = read([
    DESKTOP,
    { type: 'navigate', url: 'chrome://new-tab-page/' },
    { type: 'navigate', url: 'https://shop.example/', assertedEvents: [{ type: 'navigation', url: 'https://shop.example/', title: 'Shop' }] },
    on('click', EMAIL, { offsetX: 5, offsetY: 5 }),
    on('change', EMAIL, { value: 'ada@example.com' }),
    { type: 'keyDown', key: 'Tab' },
    { type: 'keyUp', key: 'Tab' },
    on('change', ['aria/Password'], { value: '${SHOP_PASSWORD}' }),
    on('change', ['aria/Country', 'form > select'], { value: 'id' }),
    on('change', ['aria/Note'], { value: '' }),
    { type: 'keyDown', key: 'Control' },
    { type: 'keyDown', key: 'k' },
    { type: 'keyUp', key: 'k' },
    { type: 'keyUp', key: 'Control' },
    { type: 'scroll', x: 0, y: 700 },
    on('click', ['aria/Order'], { timeout: 9000, assertedEvents: [{ type: 'navigation', url: 'https://shop.example/thanks?order=7' }] }),
    on('click', ['aria/Order 7'], { assertedEvents: [{ type: 'navigation', url: 'https://shop.example/orders/7' }] }),
    on('click', ['aria/Photo'], { duration: 900 }),
    on('click', ['aria/Photo'], { button: 'secondary' }),
    on('doubleClick', ['aria/Photo']),
    { type: 'emulateNetworkConditions', download: 0, upload: 0, latency: 0 },
    on('waitForElement', ['aria/Offline']),
    on('waitForElement', ['aria/Loading'], { visible: false }),
    { type: 'waitForExpression', expression: 'new Promise(resolve => setTimeout(() => resolve(true), 2000))' },
    { type: 'close', target: 'main' },
  ]);
  assert.equal(flow.name, 'Buy tea');
  assert.equal(flow.target, 'browser');
  assert.equal(flow.device, 'Desktop Chrome');
  assert.deepEqual(flow.steps.filter(({ action }) => action !== 'scrollTo'), parseFlow([
    { open: 'https://shop.example/' },
    { type: { text: 'ada@example.com', into: 'Email' } },
    { key: 'tab' },
    { type: { secret: 'SHOP_PASSWORD', into: 'Password' } },
    { select: { text: 'Country', option: 'id' } },
    { tap: 'Note' },
    'clear',
    { key: 'ctrl+k' },
    { tap: { text: 'Order', timeout: 9000 } },
    { assertAddress: '/thanks' },
    { tap: 'Order 7' },
    { longPress: 'Photo' },
    { rightClick: 'Photo' },
    { doubleTap: 'Photo' },
    { network: 'offline' },
    { waitFor: 'Offline' },
    { assertNotVisible: 'Loading' },
    { wait: 2000 },
  ]).steps);
  assert.equal(read([{ ...DESKTOP, isMobile: true }, { type: 'navigate', url: 'https://a.example' }]).device, undefined);
});

test('an element goes by what stays the same on another device', () => {
  assert.deepEqual(tapOf('aria/Log in', '#login', 'text/Log in'), { id: 'login' });
  assert.deepEqual(tapOf('aria/Log in', "[data-testid='log\\:in']"), { id: 'log:in' });
  assert.deepEqual(tapOf('aria/Log in', '#\\:r1\\:'), { text: 'Log in' });
  assert.deepEqual(tapOf('aria/Log in[role="button"]', 'div > button'), { text: 'Log in' });
  assert.deepEqual(tapOf(['aria/Milk', 'aria/Remove'], 'li:nth-of-type(2) > button'), { text: 'Remove', inside: { text: 'Milk' } });
  assert.deepEqual(tapOf(['aria/[role="main"]', 'aria/Remove']), { text: 'Remove' });
  assert.deepEqual(tapOf(['aria/Cart', 'aria/[role="image"]'], 'button > svg'), { text: 'Cart' });
  assert.deepEqual(tapOf('div.a', 'text/Free delivery'), { text: 'Free delivery' });
  assert.deepEqual(tapOf('#item-7'), { id: 'item-7' });
  assert.deepEqual(tapOf('#cart > svg'), { id: 'cart' });
});

test('a click on the words of a check box, which Chrome records twice, ticks it once', () => {
  const words = on('click', ['aria/Agree', 'label', 'text/Agree']);
  const box = on('click', ['aria/Agree', 'label > input']);
  assert.equal(read([words, box]).steps.length, 2, 'scrollTo and tap');
  assert.equal(read([box, box]).steps.length, 4, 'two clicks on the same box are two');
});

test('flows of ours stay as they are', () => {
  for (const text of ['- back', '{"steps":["back"]}', '{"title":"a","steps":[{"tap":"Next"}]}', '{"title":"a","steps":[]}', '{"title":', '- tap: click']) assert.equal(fromRecorder(text), text);
});

test('what does not work here is refused by its place, before anything starts', () => {
  for (const [step, message] of [
    [on('click', ['div.box > div:nth-of-type(3)']), /^recorded step 2, click: Chrome found no name for this element, only "div\.box > div:nth-of-type\(3\)"\. .*data-testid/],
    [on('click', ['aria/a'], { button: 'auxiliary' }), /no auxiliary mouse button/],
    [{ type: 'waitForExpression', expression: 'window.ready' }, /JavaScript does not run here/],
    [on('waitForElement', ['aria/Row'], { count: 3 }), /counting elements/],
    [{ type: 'customStep', name: 'pay', parameters: {} }, /"pay" of an extension/],
  ]) assert.throws(() => read([{ type: 'navigate', url: 'https://a.example' }, step]), (err) => message.test(err.message) && err.name === 'UsageError', message);
});

const PAGE = `<!doctype html><meta name="viewport" content="width=device-width"><title>Shop</title><form action="/thanks">
<label>Email <input id="field-1"></label><label>Country <select id="land"><option value="de">Germany</option><option value="id">Indonesia</option></select></label>
<div style="height:1500px"></div><label id="words"><input type="checkbox" onchange="out.textContent = checked ? 'Agreed' : 'Not agreed'"> Agree to the terms</label><p id="out"></p>
<ul><li aria-label="Milk" role="group">Milk <button type="button" onclick="done.textContent='Milk gone'">Remove</button></li><li aria-label="Tea" role="group">Tea <button type="button" onclick="done.textContent='Tea gone'">Remove</button></li></ul><p id="done"></p>
<button>Order</button></form>`;

test('a recording runs on a computer and on a phone', async () => {
  const asked = [];
  const http = createServer((req, res) => {
    asked.push(req.url);
    res.setHeader('content-type', 'text/html').end(req.url.startsWith('/thanks') ? '<h1>Thank you</h1>' : PAGE);
  }).listen(0, '127.0.0.1');
  await once(http, 'listening');
  const url = `http://127.0.0.1:${http.address().port}/`;
  const dir = mkdtempSync(join(tmpdir(), 'os-recorder-'));
  const text = `${recording([
    DESKTOP,
    { type: 'navigate', url },
    on('change', ['aria/Email', '#field-1'], { value: 'ada@example.com' }),
    on('click', ['aria/Country', '#land']),
    on('change', ['aria/Country', '#land'], { value: 'id' }),
    { type: 'scroll', x: 0, y: 1500 },
    on('click', ['aria/Agree to the terms', '#words', 'text/Agree to the terms']),
    on('click', ['aria/Agree to the terms', '#words > input']),
    on('waitForElement', ['text/Agreed']),
    on('click', [['aria/Tea', 'aria/Remove'], 'li:nth-of-type(2) > button']),
    on('waitForElement', ['text/Tea gone']),
    on('click', ['aria/Order'], { assertedEvents: [{ type: 'navigation', url: `${url}thanks?a=b`, title: '' }] }),
    on('waitForElement', ['aria/Thank you']),
  ])}\n//# recorderSourceMap=BCBQCRQCSQ`;
  try {
    for (const device of ['Desktop Chrome', 'Pixel 9']) {
      const driver = await createDriver('browser', { device });
      try {
        const report = await runFlow(driver, parseFlow(fromRecorder(text)), { outDir: dir });
        assert.deepEqual(report.steps.filter((s) => !s.ok), [], device);
      } finally {
        await driver.stop();
      }
    }
    // The command reads such a file as well.
    writeFileSync(join(dir, 'buy.json'), text);
    const bin = fileURLToPath(new URL('../bin/open-simulator.js', import.meta.url));
    const { stdout } = await promisify(execFile)(process.execPath, [bin, 'validate', join(dir, 'buy.json'), '--json']);
    assert.equal(JSON.parse(stdout).ok, true);
  } finally {
    http.close();
  }
});

test('what Chrome wrote down on a page runs on it again, on a computer and on a phone', async () => {
  const http = createServer((_, res) => res.setHeader('content-type', 'text/html').end(fixture('html'))).listen(0, '127.0.0.1');
  await once(http, 'listening');
  const flow = parseFlow(fromRecorder(fixture('json').replace('"URL"', `"http://127.0.0.1:${http.address().port}/"`)));
  assert.deepEqual(flow.steps.filter(({ action }) => action === 'key').map(({ key }) => key), ['tab'], 'the keys that filled in the date are not pressed again');
  try {
    for (const device of ['Desktop Chrome', 'Pixel 9']) {
      const driver = await createDriver('browser', { device });
      try {
        const report = await runFlow(driver, flow, { outDir: mkdtempSync(join(tmpdir(), 'os-recorder-')) });
        assert.deepEqual(report.steps.filter((s) => !s.ok), [], device);
      } finally {
        await driver.stop();
      }
    }
  } finally {
    http.close();
  }
});

test('convert prints a flow of ours that does the same', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'os-convert-'));
  const bin = fileURLToPath(new URL('../bin/open-simulator.js', import.meta.url));
  const convert = async (name, text) => {
    writeFileSync(join(dir, name), text);
    return (await promisify(execFile)(process.execPath, [bin, 'convert', join(dir, name)])).stdout;
  };
  const text = recording([DESKTOP, { type: 'navigate', url: 'https://shop.example/' }, on('click', ['aria/Order: now']), on('click', [['aria/Milk', 'aria/Remove']]), on('change', ['aria/Name'], { value: '007' })]);
  const yaml = await convert('buy.json', text);
  assert.deepEqual(parseFlow(yaml), parseFlow(fromRecorder(text)));
  assert.match(yaml, /^name: Buy tea\ntarget: browser\ndevice: Desktop Chrome\nsteps:\n  - open: https:\/\/shop\.example\/\n/);
  assert.match(yaml, /\n  - tap: "Order: now"\n/);
  assert.match(yaml, /\n  - tap: \{ text: Remove, inside: Milk \}\n/);
  assert.match(await convert('login.yaml', 'appId: com.example.app\n---\n- tapOn: Next\n'), /target: android\nsteps:\n  - tap: \{ matches: Next \}\n/);
  await assert.rejects(convert('ours.yaml', '- back'), (err) => err.code === 2 && /needs no converting/.test(err.stderr));
});
