import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { changedLines, whoDiffers } from '../src/hydrates.js';
import { runStep } from '../src/runner.js';

const SIGN_IN = '<label>Email <input name="email" type="email"></label><label>Password <input name="password" type="password"></label><button>Sign in</button>';
const page = (body, script) => `<!doctype html><html lang="en"><title>Shop</title><body><main><h1>Shop</h1>${body}</main>${script ? `<script defer src="${script}"></script>` : ''}</body></html>`;
const PAGES = new Map([
  ['/good', page(`<form method="post">${SIGN_IN}</form>`, '/keeps.js')],
  ['/address', page(`<form>${SIGN_IN}</form>`, '/keeps.js')],
  ['/locked', page(`<form>${SIGN_IN.replace('<button', '<button disabled')}</form>`, '/keeps.js')],
  ['/reloads', page('<form><label>Your question <textarea></textarea></label><button>Send</button></form>', '/keeps.js')],
  ['/search', page('<form><label>Search <input name="q"></label><button>Go</button></form>', '/keeps.js')],
  ['/top', page(`<form>${SIGN_IN}</form>`, '/keeps.js').replace('<body>', '<script src="/keeps.js?top"></script><body>')],
  ['/bottom', page(`<form>${SIGN_IN}</form>`, '/keeps.js').replace('defer ', '')],
  ['/forgets', page(`<form method="post">${SIGN_IN}</form>`, '/forgets.js')],
  ['/empties', page('<label>Coupon <input name="coupon"></label>', '/empties.js')],
  ['/saves', page('<label>Note <input name="note"></label>', '/saves.js')],
  ['/date', page('<p>Ordered <b id="date">12/31/2026, 8:00 PM</b></p><p>Thank you</p>', '/date.js')],
  ['/always', page('<p id="n">1</p><p>Thank you</p>', '/always.js')],
  ['/dark', page('<p>Thank you</p>', '/dark.js')],
  ['/before', page('<p>Thank you</p>').replace('<body>', '<script src="/keeps.js"></script><body>')],
  ['/still', page('<p>Thank you</p>')],
  ['/empty', '<!doctype html><title>Shop</title><div id="root"></div><script defer src="/draws.js"></script>'],
]);
const DIFFERS = "console.error('Hydration completed but contains mismatches.')";
const SCRIPTS = new Map([
  ['/keeps.js', ''],
  // As React does: the field still shows the text, but the script knows nothing of it and empties it with the next letter.
  ['/forgets.js', "const [mail, word] = document.querySelectorAll('input'); word.oninput = () => (mail.value = '')"],
  ['/empties.js', "document.querySelector('input').value = ''"],
  ['/saves.js', "const note = document.querySelector('input'); fetch('/notes', { method: 'POST', body: note.value })"],
  ['/date.js', `const now = new Date('2026-12-31T20:00:00Z').toLocaleString('en-US', { dateStyle: 'short', timeStyle: 'short' }); if (new Date().getTimezoneOffset() === -825) { date.textContent = now; ${DIFFERS}; }`],
  ['/always.js', `n.textContent = '2'; ${DIFFERS}`],
  ['/dark.js', `if (matchMedia('(prefers-color-scheme: dark)').matches) ${DIFFERS}`],
  ['/draws.js', "root.textContent = 'Hello'"],
]);
let server, home, driver;
const posted = [];
before(async () => {
  server = createServer((req, res) => {
    const [path] = req.url.split('?');
    if (req.method === 'POST') posted.push(path);
    const script = SCRIPTS.get(path);
    const text = script ?? PAGES.get(path);
    res.setHeader('content-type', script === undefined ? 'text/html; charset=utf-8' : 'text/javascript');
    res.statusCode = text === undefined ? 404 : 200;
    res.end(text ?? 'Not here');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(async () => {
  await driver.stop();
  server.closeAllConnections();
  server.close();
});
const check = async (path, step = 'assertHydrates') => {
  await driver.open(home + path);
  return (await runStep(driver, normalizeStep(step), {})).text;
};

test('a page that keeps what people type early, and looks the same everywhere, passes', async () => {
  const everywhere = 'no script objects to what the server sent, also for people in another time zone, with another language, who like it dark';
  assert.equal(await check('/good'), `${everywhere}; 2 fields keep what people type before the scripts are there`);
  assert.equal(await check('/search'), `${everywhere}; 1 field keeps what people type before the scripts are there`, 'a search works without a script');
  assert.match(await check('/locked'), /2 fields keep/, 'nobody can send a form whose button is off');
  assert.equal(await check('/before'), everywhere);
  assert.match(await check('/still'), /^this page loads no script/);
  assert.match(await check('/empty'), /^the server sends an empty page/);
});

test('a form that puts the password into the address, or only loads the page again, is found', async () => {
  await assert.rejects(check('/address'), /\nwho sends the form with "Email", "Password" before the scripts are there puts "Password" into the address of the page[^\n]*method="post"$/);
  for (const path of ['/top', '/bottom']) await assert.rejects(check(path), /puts "Password" into the address/, path);
  await assert.rejects(check('/reloads'), /\nwho sends the form with "Your question" before the scripts are there loads the page again/);
  assert.match(await check('/address', { assertHydrates: { except: 'into the address' } }), /2 fields keep/);
});

test('a field that forgets what was typed early is found, and nothing of it is saved', async () => {
  await assert.rejects(check('/forgets'), /\nwhat people type before the scripts are there gets lost: "Email"\. /);
  await assert.rejects(check('/empties'), /gets lost: "Coupon"\. /);
  posted.length = 0;
  await check('/saves');
  assert.equal(posted.length, 3, 'once by the flow, as usual and for the other person, who all typed nothing');
});

test('a page that differs from what the server sent is found, with the people who see it', async () => {
  await assert.rejects(check('/date'), (err) => {
    assert.match(err.message, /\nVue reports, for people in another time zone, that its own page differs from what the server sent, such as "Ordered 1\/1\/27, 9:45\sAM" instead of "Ordered 12\/31\/2026, 8:00 PM"\. /);
    assert.equal(err.message.split('\n').length, 2, 'the language and the theme change nothing');
    return true;
  });
  await assert.rejects(check('/dark'), /\nVue reports, for people who like it dark, that/);
  await assert.rejects(check('/always'), /\nVue reports that its own page differs from what the server sent, such as "2" instead of "1"\. /);
});

test('the words of each framework are known, and other errors are not taken for them', () => {
  for (const [line, who] of [
    ['Minified React error #418; visit https://react.dev/errors/418?args[]=text&args[]= for the full message', 'React'],
    ["Hydration failed because the server rendered text didn't match the client.", 'React'],
    ['Minified React error #4180; visit https://react.dev/errors/4180', undefined],
    ['Minified React error #31; visit https://react.dev/errors/31', undefined],
    ['Hydration completed but contains mismatches.', 'Vue'],
    ['[Vue warn]: Hydration text content mismatch on', 'Vue'],
    ['https://svelte.dev/e/hydration_mismatch', 'Svelte'],
    ['ERROR NG0500: During hydration Angular expected <div> but found <p>', 'Angular'],
    ['NG0100: ExpressionChangedAfterItHasBeenCheckedError', undefined],
    ['Failed to load resource: the server responded with a status of 500', undefined],
  ]) assert.equal(whoDiffers(line), who, line);
  assert.deepEqual(changedLines(['a', '1'], ['a', '2']), [{ sent: '1', shows: '2' }]);
  assert.deepEqual(changedLines(['a', '1'], ['a', 'new', '2']), [], 'nobody knows which belong together');
});
