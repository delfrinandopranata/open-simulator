import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { onlyIn, signsOf, strangerLike, tellingTimes } from '../src/hides-accounts.js';
import { runStep } from '../src/runner.js';

const KNOWN = 'ada@example.com';
/** A form that sends the name to its own address, and shows what `say` makes of the answer. */
const page = (say) => `<!doctype html><html lang="en"><title>Sign in</title><h1>Sign in</h1><form id="f"><label>Email <input id="mail" name="mail"></label><label>Password <input id="pass" type="password"></label><button>Go on</button></form><p id="out" role="status"></p><script>
f.onsubmit = async (event) => { event.preventDefault(); const answer = await fetch(location.pathname, { method: 'POST', body: JSON.stringify({ mail: mail.value }) }); const data = await answer.json().catch(() => ({})); ${say} };</script></html>`;
const SAME = "out.textContent = 'Wrong address or password';";
/** What each address answers to a name that it knows or not. */
const KINDS = {
  '/same': { say: SAME, answer: () => [401, { error: 'wrong', id: Math.random(), asked: '2027-01-01' }] },
  '/words': { say: 'out.textContent = data.error;', answer: (isKnown, mail) => [401, { error: isKnown ? 'Wrong password' : `No account for ${mail}` }] },
  '/status': { say: SAME, answer: (isKnown) => [isKnown ? 401 : 404, {}] },
  '/value': { say: SAME, answer: (isKnown) => [401, { error: { code: isKnown ? 'bad_password' : 'no_user' } }] },
  '/slow': { say: SAME, answer: (isKnown) => [401, {}, isKnown ? 130 : 5] },
  '/wait': { say: SAME, answer: () => [401, {}, 20 + Math.random() * 40] },
  '/limit': { say: SAME, answer: () => (asked.length > 3 ? [429, {}] : [401, {}]) },
  '/limited': { say: SAME, answer: () => [429, {}] },
};
let server, home, driver;
let asked = [];
before(async () => {
  server = createServer(async (req, res) => {
    const kind = KINDS[req.url];
    if (req.method === 'GET') {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      if (req.url === '/form') return res.end('<!doctype html><html lang="en"><title>Reset</title><h1>Reset</h1><button onclick="f.hidden = false">Forgotten?</button><form id="f" hidden method="post" action="/form"><label>Email <input name="mail"></label><button>Send link</button></form></html>');
      return res.end(kind ? page(kind.say) : '<!doctype html><html lang="en"><title>Done</title><h1>Done</h1></html>');
    }
    let body = '';
    for await (const part of req) body += part;
    if (req.url === '/form') return res.writeHead(303, { location: body.includes('ada') ? '/sent' : '/unknown' }).end();
    const { mail } = JSON.parse(body);
    asked.push(mail);
    const [status, data, wait = 0] = kind.answer(mail === KNOWN, mail);
    await new Promise((done) => setTimeout(done, wait));
    return res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
beforeEach(() => { asked = []; });
after(async () => {
  await driver?.stop();
  server?.closeAllConnections();
  server?.close();
});
const check = async (path, more = {}) => {
  await driver.open(`${home}${path}`);
  const step = normalizeStep({ assertHidesAccounts: { account: KNOWN, into: 'Email', steps: [{ type: { into: 'Password', text: 'wrong-password' } }, { tap: 'Go on' }], ...more } });
  return runStep(driver, step).then(({ text }) => text, (err) => err.message);
};
const WRONG = 'the form tells strangers who has an account:\n';

test('a form that says the same to everybody passes, and nobody real gets a mail', async () => {
  assert.equal(await check('/same'), 'an account and nobody get the same answer, in 6 tries');
  assert.equal(asked.filter((mail) => mail === KNOWN).length, 3);
  assert.equal(new Set(asked).size, 4);
  assert.ok(asked.every((mail) => mail.endsWith('@example.com')), asked.join());
  assert.equal(await driver.page.evaluate(() => `${document.querySelector('#mail').value}${document.querySelector('#out').textContent}`), '');
});

test('other words, another status and other values are found', async () => {
  const words = await check('/words');
  assert.ok(words.startsWith(`${WRONG}"Wrong password" shows only where the name belongs to an account\n"No account for …" shows only where the name belongs to nobody\n`), words);
  assert.ok(!words.includes('ada'), words);
  const status = await check('/status');
  assert.ok(status.startsWith(`${WRONG}POST /status answers 401 only where the name belongs to an account\nPOST /status answers 404 only where the name belongs to nobody\n`), status);
  const value = await check('/value');
  assert.ok(value.startsWith(`${WRONG}POST /value holds error.code: "bad_password" only where`), value);
  assert.equal(await check('/value', { except: ['error.code'] }), 'an account and nobody get the same answer, in 6 tries');
});

test('a plain form that leads somewhere else is found', async () => {
  const text = await check('/form', { first: [{ tap: 'Forgotten?' }], steps: [{ tap: 'Send link' }] });
  assert.ok(text.includes('the page leads to /sent only where the name belongs to an account') && text.includes('POST /form answers a way to /unknown only where the name belongs to nobody'), text);
});

test('a server that takes longer for an account is found, and one that is slow by chance is not', async () => {
  const text = await check('/slow');
  assert.match(text, /\nPOST \/slow takes 1\d\d ms where the name belongs to an account, and \d+ ms where it belongs to nobody\n/);
  assert.equal(asked.length, 12);
  assert.match(await check('/wait'), /^an account and nobody get the same answer/);
});

test('a server that takes no more tries ends the step', async () => {
  assert.equal(await check('/limit'), 'an account and nobody get the same answer, in 3 tries, after which the server took no more');
  assert.match(await check('/limited'), /answers 429 to the first tries already/);
});

test('tries are compared by what stays the same', () => {
  assert.match(strangerLike('ada@firm.com'), /^[a-z]{10}@example\.com$/);
  assert.match(strangerLike('ada.lovelace'), /^[a-z]{12}$/);
  const signs = (name, body) => signsOf({ names: [name, 'kim'], lines: [`Hello ${name}, try 3`], address: 'http://x.test/in?mail=a%40b.test', answers: [{ method: 'POST', url: `http://x.test/u/${name}`, status: 200, body }] });
  assert.deepEqual(onlyIn([signs('kim@a.test', '{"ok":true,"at":5}')], [signs('lee@b.test', '{"ok":true,"at":7}')]), []);
  assert.deepEqual(onlyIn([signs('kim', '{"ok":true}')], [signs('lee', '{"ok":false}')]), [{ kind: 'value', text: 'ok: true', short: 'POST /u/…' }]);
  const named = (name) => signsOf({ names: [name, 'admin@a.test'], lines: [], address: 'http://x.test/admin/login', answers: [] });
  assert.deepEqual(onlyIn([named('admin@a.test')], [named('lee@b.test')]), []);
  assert.equal(tellingTimes([100, 300, 110], [5, 120, 6]), undefined);
  assert.equal(tellingTimes([30, 31, 32], [5, 6, 7]), undefined);
  assert.deepEqual(tellingTimes([100, 130, 110], [5, 20, 6]), { known: 110, strange: 6 });
});

test('what the step cannot take is refused', () => {
  const step = (more) => () => normalizeStep({ assertHidesAccounts: { account: KNOWN, into: 'Email', steps: [{ tap: 'Go' }], ...more } });
  assert.throws(step({ account: undefined }), /needs account/);
  assert.throws(step({ into: undefined }), /needs into/);
  assert.throws(step({ steps: [] }), /needs the steps that send the form/);
  for (const list of ['first', 'steps']) assert.throws(step({ [list]: ['assertFast'] }), /cannot take assertFast/);
});
