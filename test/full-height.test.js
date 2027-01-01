import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let server, home, body;
const drivers = {};
before(async () => {
  server = createServer((req, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(`<!doctype html><html lang="en"><title>Tea</title><meta name="viewport" content="width=device-width">${body}</html>`));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}`;
  for (const device of ['Pixel 9', 'Desktop Chrome']) drivers[device] = await createDriver('browser', { device });
});
after(async () => {
  for (const driver of Object.values(drivers)) await driver.stop();
  server?.closeAllConnections();
  server?.close();
});
const check = async (html, more, device = 'Pixel 9') => {
  body = html;
  const driver = drivers[device];
  await driver.open(home);
  return runStep(driver, normalizeStep(more ? { assertFullHeight: more } : 'assertFullHeight')).then(({ text }) => text, (err) => err.message);
};
/** A chat as high as this, whose list scrolls, with the field and its button at the bottom. */
const chat = (height, { css = '', lines = 40 } = {}) => `<style>body { margin: 0 } #app { display: flex; flex-direction: column; height: ${height} } #list { flex: 1; overflow: auto; min-height: 0 } form { height: 50px } ${css}</style><div id="app"><div id="list">${Array.from({ length: lines }, (_, i) => `<p>Line ${i}</p>`).join('')}</div><form><input aria-label="Message"><button>Send</button></form></div>`;
const WRONG = "while the browser of a phone shows its address bar, which 100vh does not count:\n";
const ADVICE = '\nUse 100dvh in place of 100vh (h-dvh in place of h-screen in Tailwind)';

test('a page that goes by the height that shows passes', async () => {
  assert.equal(await check(chat('100%', { css: 'html, body { height: 100% }' })), 'nothing here goes by the height of a phone in vh');
  assert.equal(await check(chat('100dvh')), 'nothing here goes by the height of a phone in vh');
  assert.equal(await check(chat('100svh')), 'nothing here goes by the height of a phone in vh');
  // A first screen with the rest below it scrolls anyway.
  assert.equal(await check('<div style="min-height:100vh"><h1>Teas</h1></div><p>All</p><button>Buy</button>'), 'the address bar of a phone hides nothing');
  // Nor does anybody miss a footer.
  assert.equal(await check('<style>body { margin: 0; min-height: 100vh; display: grid; grid-template-rows: 1fr auto }</style><h1>Teas</h1><footer><a href="/imprint">Imprint</a></footer>'), 'the address bar of a phone hides nothing');
  assert.equal(await check(chat('100vh'), undefined, 'Desktop Chrome'), 'nothing here goes by the height of a phone. Set device: Pixel 9 or an iPhone for this step');
});

test('what the address bar hides is found, with or without a way to scroll to it', async () => {
  const until = `${WRONG}"Message" ends 65px under the edge of the screen until somebody scrolls\n"Send" ends 65px under the edge of the screen until somebody scrolls${ADVICE}`;
  assert.equal((await check(chat('100vh'))).replace(/\d+px/g, '65px'), until);
  const lost = await check(chat('100vh', { css: 'body { overflow: hidden }' }));
  assert.match(lost, /"Message" ends \d+px under the edge of the screen, and nothing there scrolls\n"Send" ends \d+px under the edge of the screen, and nothing there scrolls\n/);
  assert.match(await check(chat('100vh').replace('<input aria-label="Message">', '<div contenteditable="true" aria-label="Your text"><br></div>')), /"Your text" ends \d+px under/);
  assert.equal(await check(chat('100vh'), { except: ['Message', 'Send'] }), 'the address bar of a phone hides nothing');
});

test('lengths are found in variables, sums, media rules, inline styles and components', async () => {
  const found = /"Send" ends \d+px under/;
  assert.match(await check(chat('var(--full)', { css: ':root { --full: 100vh }' })), found);
  assert.match(await check(chat('calc(100lvh - 0px)')), found);
  assert.match(await check(chat('auto', { css: '@media (min-width: 1px) { @supports (display: flex) { #app { height: 100vh !important } } }' })), found);
  assert.match(await check(chat('auto').replace('<div id="app">', '<div id="app" style="height:100vh">')), found);
  assert.match(await check('<x-app></x-app><script>const root = document.querySelector("x-app").attachShadow({ mode: "open" }); const sheet = new CSSStyleSheet(); sheet.replaceSync(":host { position: fixed; inset: 0 auto auto 0; height: 100vh } button { position: absolute; bottom: 0 }"); root.adoptedStyleSheets = [sheet]; root.innerHTML = "<button>Send</button>";</script>'), /"Send" ends \d+px under the edge of the screen, and nothing there scrolls/);
});

test('a panel from the side that is as high as the screen is found, and one that scrolls passes', async () => {
  const panel = (css) => `<style>#menu { position: fixed; top: 0; left: 0; width: 200px; height: 100vh; transition: all 1s; ${css} } #menu button { position: absolute; top: calc(100% - 50px); height: 40px }</style><p style="height:3000px">Teas</p><div id="menu"><button>Sign out</button></div>`;
  assert.match(await check(panel('')), /"Sign out" ends \d+px under the edge of the screen, and nothing there scrolls/);
  assert.equal(await check(panel('max-height: 100%')), 'the address bar of a phone hides nothing');
  // One that is held at the bottom loses its top.
  const sheet = (height) => `<style>#sheet { position: fixed; bottom: 0; left: 0; right: 0; height: ${height} }</style><div id="sheet"><button>Close</button></div>`;
  assert.match(await check(sheet('97vh')), /"Close" begins \d+px over the edge of the screen, and nothing there scrolls/);
  assert.equal(await check(sheet('80vh')), 'the address bar of a phone hides nothing');
  // What lies under the edge already is not because of the bar.
  assert.equal(await check(panel('top: 200px')), 'the address bar of a phone hides nothing');
});

test('the page is as before', async () => {
  await check(chat('100vh', { css: '#list { scroll-behavior: smooth }' }));
  const { page } = drivers['Pixel 9'];
  const state = () => page.evaluate(() => [document.querySelector('#app').getBoundingClientRect().height - innerHeight, document.querySelectorAll('style').length, document.styleSheets[0].cssRules[1].style.height, document.querySelector('#list').scrollTop]);
  await page.evaluate(() => document.querySelector('#list').scrollTo({ top: 300, behavior: 'instant' }));
  await assert.rejects(runStep(drivers['Pixel 9'], normalizeStep('assertFullHeight')), /"Send"/);
  assert.deepEqual(await state(), [0, 1, '100vh', 300]);
});
