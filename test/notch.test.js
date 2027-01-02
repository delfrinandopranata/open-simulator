import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const page = ({ fit = ', viewport-fit=cover', head = '', style = '', rows = 40 } = {}) => `<!doctype html><html lang="en"><title>Shop</title>
<meta name="viewport" content="width=device-width, initial-scale=1${fit}">${head}<style>body { margin: 0; padding: 0 16px 50px } main { padding: 0 } footer { position: fixed; bottom: 0; left: 0; right: 0; height: 48px; padding: 0 16px; background: #eee; display: flex; align-items: end } ${style}</style>
<header>Teas</header><main>${'<p>Jasmine</p>'.repeat(rows)}</main><footer><button>Buy</button></footer></html>`;
const SAFE = `body { padding-left: max(16px, env(safe-area-inset-left)); padding-right: max(16px, env(safe-area-inset-right)); padding-top: env(safe-area-inset-top); padding-bottom: calc(50px + env(safe-area-inset-bottom)) }
footer { padding: 0 max(16px, env(safe-area-inset-right)) env(safe-area-inset-bottom) max(16px, env(safe-area-inset-left)) }`;
const TRANSLUCENT = '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">';

let phone, desktop;
before(async () => {
  phone = await createDriver('browser', { device: 'Pixel 9' });
  desktop = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(async () => {
  await phone.stop();
  await desktop.stop();
});
const check = async (html, { on = phone, ...more } = {}) => {
  await on.open(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  return (await runStep(on, normalizeStep({ assertNotch: more }), {})).text;
};

test('a page that leaves the room free passes, and is as it was afterwards', async () => {
  assert.equal(await check(page({ style: SAFE, head: TRANSLUCENT })), 'nothing lies under the camera or the home bar of a phone, upright and sideways');
  const { width, room } = await phone.page.evaluate(() => ({ width: innerWidth, room: getComputedStyle(document.querySelector('footer')).paddingBottom }));
  assert.ok(width < 500);
  assert.equal(room, '0px');
});

test('a button under the home bar and texts under the camera are found', async () => {
  await assert.rejects(check(page()), (err) => {
    assert.match(err.message, /\nupright, "Buy" reaches \d+ px into the 34 px at the lower edge that the home bar needs\n/);
    assert.match(err.message, /\nsideways, "Jasmine" reaches 43 px into the 59 px at the left edge that the camera needs\n/);
    assert.doesNotMatch(err.message, /upper edge/, 'the phone keeps the clock free');
    return true;
  });
  await assert.rejects(check(page({ head: TRANSLUCENT })), /upright, "Teas" reaches \d+ px into the 59 px at the upper edge/);
});

test('what scrolls out of there passes, and so does a page that the phone keeps away from it', async () => {
  const noBar = `${SAFE} footer { display: none } body { padding-bottom: env(safe-area-inset-bottom) } p { margin: 0 }`;
  assert.match(await check(page({ style: noBar })), /nothing lies under/);
  assert.match(await check(page({ fit: '' })), /keeps this page away/);
  assert.match(await check(page(), { on: desktop }), /a computer has no camera/);
});
