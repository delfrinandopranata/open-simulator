import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** A page whose script holds on to its text nodes, as React does. */
const page = (draw, { head = '', tap = '' } = {}) => `<!doctype html><html lang="en"><title>Tea</title><meta name="viewport" content="width=device-width">${head}<h1>Teas</h1><div id="app"></div><button id="go">Add</button><script>
const text = (words) => document.createTextNode(words); let count = 0; ${draw} go.onclick = () => { count += 1; ${tap} };</script></html>`;
const PAGES = {
  // The element gets its new text as a whole.
  '/whole': page("app.textContent = '0 in the cart';", { tap: 'app.textContent = `${count} in the cart`;' }),
  // Two texts side by side, of which one changes: "{count} in the cart".
  '/beside': page("const number = text('0'); app.append(number, text(' in the cart'));", { tap: 'number.data = String(count);' }),
  // A text that comes and goes: "{isEmpty && 'Nothing yet'}".
  '/goes': page("const none = text('Nothing yet'); app.append(none, document.createElement('p'));", { tap: "app.removeChild(none); app.append('In the cart');" }),
  '/guarded': page("const number = text('0'); app.translate = false; app.append(number, text(' in the cart'));", { tap: 'number.data = String(count);' }),
  '/refuses': page("app.textContent = '0';", { head: '<meta name="google" content="notranslate">', tap: 'app.textContent = count;' }),
  '/leads': page('', { tap: "location.href = '/beside';" }),
};
let server, home, driver;
before(async () => {
  server = createServer((req, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(PAGES[req.url] ?? ''));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.closeAllConnections();
  server?.close();
});
const check = async (path, more = {}) => {
  await driver.open(`${home}${path}`);
  return runStep(driver, normalizeStep({ assertBrowserTranslates: { steps: [{ tap: 'Add' }], ...more } })).then(({ text }) => text, (err) => err.message);
};
const WRONG = 'the page breaks while the browser translates it, as Chrome does for people who read another language:\n';
const ADVICE = '\nChrome puts <font> elements in the place of texts. Give a text that changes an element of its own, such as <span>{count}</span> beside other words, or translate="no"';

test('a page that sets whole texts passes, and is not translated afterwards', async () => {
  assert.equal(await check('/whole'), 'the steps work while the browser translates the page too, with 3 texts');
  assert.deepEqual(await driver.page.evaluate(() => [document.querySelectorAll('font').length, document.querySelector('#app').textContent]), [0, '1 in the cart']);
  assert.equal(await check('/guarded'), 'the steps work while the browser translates the page too, with 2 texts');
});

test('a text that stays as it was is found', async () => {
  assert.equal(await check('/beside'), `${WRONG}it still shows "0 in the cart"\n"1 in the cart" does not come${ADVICE}`);
  assert.match(await check('/beside', { except: 'in the cart' }), /^the steps work/);
});

test('a page that breaks is found, with the error of its script', async () => {
  const text = await check('/goes');
  assert.ok(text.startsWith(`${WRONG}it still shows "Nothing yet"\n"In the cart" does not come\nerror in the page: `) && text.endsWith(ADVICE), text);
  assert.match(text, /removeChild|can not be found|not a child/);
});

test('the page that a step leads to is translated too', async () => {
  assert.equal(await check('/leads', { steps: [{ tap: 'Add' }, { tap: 'Add' }] }), `${WRONG}"1 in the cart" does not come${ADVICE}`);
});

test('a page that refuses to be translated is told, and the step needs steps', async () => {
  assert.equal(await check('/refuses'), 'the page asks browsers not to translate it, so people who need that cannot read it');
  assert.match(await check('/whole', { steps: [{ tap: 'Teas' }] }), /^no text on the page changes with these steps/);
  assert.throws(() => normalizeStep('assertBrowserTranslates'), /needs the steps that change something/);
});
