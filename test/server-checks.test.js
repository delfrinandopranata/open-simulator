import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { isSameSite, judgeAnswer, partsFor, readBody, sayWrong } from '../src/server-checks.js';

test('a form is read and written again with other values', () => {
  const change = (body, type, name, value) => {
    const { parts, write } = readBody(Buffer.from(body), type);
    return String(write(new Map([[parts.find(({ path }) => path.at(-1) === name), value]])));
  };
  assert.equal(change('tea=Assam&order%5Bcount%5D=2', 'application/x-www-form-urlencoded', 'count', '-1'), 'tea=Assam&order%5Bcount%5D=-1');
  assert.equal(change('{"order":{"tea":"Assam","count":2}}', 'application/json', 'count', '-1'), '{"order":{"tea":"Assam","count":-1}}');
  assert.equal(change('{"count":2}', 'application/json', 'count', ''), '{"count":null}');
  assert.equal(change('{"count":2}', 'application/json', 'count', 'two'), '{"count":"two"}');
  const file = Buffer.from([0, 200, 255, 13, 10]).toString('latin1');
  const form = (tea) => `--b1\r\nContent-Disposition: form-data; name="tea"\r\n\r\n${tea}\r\n--b1\r\nContent-Disposition: form-data; name="leaf"; filename="a.png"\r\n\r\n${file}\r\n--b1--\r\n`;
  const { parts, write } = readBody(Buffer.from(form('Assam'), 'latin1'), 'multipart/form-data; boundary=b1');
  assert.deepEqual(parts.map(({ path, value }) => [path.join('.'), value]), [['tea', 'Assam'], ['leaf', 'a.png']]);
  assert.ok(write(new Map([[parts[0], 'Süß']])).equals(Buffer.from(form(Buffer.from('Süß').toString('latin1')), 'latin1')));
  const empty = readBody(Buffer.from(form('Assam').replace(file, ''), 'latin1'), 'multipart/form-data; boundary=b1');
  assert.equal(empty.fill([{ name: 'other.png', data: '' }]), false, 'the browser left out the file');
  assert.equal(empty.fill([{ name: 'a.png', data: Buffer.from(file, 'latin1').toString('base64') }]), true);
  assert.ok(empty.write(new Map()).equals(Buffer.from(form('Assam'), 'latin1')));
  assert.match(String(write(new Map([[parts[1], 'note.html']]))), /filename="note\.html"\r\n\r\nopen-simulator:/);
  assert.equal(readBody('plain words', 'text/plain'), undefined);
});

test('a field finds its place in what is sent', () => {
  const { parts } = readBody('{"mail":"ada@shop.example","city":"Bonn","town":"Bonn","count":2,"password":"tea-1","again":"tea-1"}');
  const find = (field) => partsFor({ name: '', id: '', label: '', ...field }, parts).map(({ path }) => path.join('.')).join(' ');
  assert.equal(find({ label: 'E-mail address', value: 'ada@shop.example' }), 'mail');
  assert.equal(find({ name: 'town', value: 'Bonn' }), 'town');
  assert.equal(find({ label: 'Place', value: 'Bonn' }), '', 'two hold it');
  assert.equal(find({ label: 'Pieces', value: '2.0', isNumber: true }), 'count');
  assert.equal(find({ label: 'Password', value: 'tea-1', isSecret: true }), 'password again');
});

test('an answer tells whether a wrong value was taken', () => {
  const { parts } = readBody('{"count":2}');
  const judge = (wrong, right, value = '-1') => judgeAnswer({ status: 200, ...wrong }, { status: 200, ...right }, { parts, value });
  assert.equal(judge({ status: 422 }), 'refused');
  assert.equal(judge({ status: 429 }), 'busy');
  assert.equal(judge({ status: 500 }), 'broke');
  assert.equal(judge({ status: 204 }, { status: 204 }), 'taken');
  assert.equal(judge({ text: '{"id":7,"count":-1}' }, { text: '{"id":8,"count":2}' }), 'taken');
  assert.equal(judge({ text: '{"id":7,"count":1}' }, { text: '{"id":8,"count":2}' }), 'refused', 'the server put it right');
  assert.equal(judge({ text: '{"data":{"order":{"userErrors":[{"message":"no"}]}}}' }, { text: '{"data":{"order":{"userErrors":[]}}}' }), 'refused');
  assert.equal(judge({ text: '{"ok":false}' }, { text: '{"ok":true}' }), 'refused');
  assert.equal(judge({ status: 303, location: '/orders/7' }, { status: 303, location: 'http://shop.example/orders/8?new' }), 'taken');
  assert.equal(judge({ status: 303, location: '/order' }, { status: 303, location: '/orders/8' }), 'refused');
  assert.equal(judge({ text: '<form>' }, { status: 302, location: '/thanks' }), 'refused', 'the form came again');
  assert.equal(judge({ text: '<p>Thank you for order 7' }, { text: '<p>Thank you for order 8' }), 'taken');
  assert.equal(judge({ text: '<p>Count is too small' }, { text: '<p>Thank you' }), 'unclear');
  assert.ok(!sayWrong({ label: 'Password', kind: 'short', value: 'tea', isSecret: true }).includes('tea'));
  assert.ok(!sayWrong({ label: 'Name', kind: 'short', value: 'Ada' }).includes('Ada'), 'a part of what was typed would show');
  assert.ok(isSameSite('https://api.shop.example/a', 'https://www.shop.example') && isSameSite('http://127.0.0.1:1', 'http://localhost:2'));
  assert.ok(!isSameSite('https://pay.example/a', 'https://shop.example'));
});

const FIELDS = `<label>Name <input name="who" required maxlength="10" value="Ada"></label>
  <label>Mail <input name="mail" type="email" value="ada@shop.example"></label>
  <label>Pieces <input name="count" type="number" min="1" max="9" value="2"></label>
  <label>Tea <select name="tea"><option>Assam<option>Sencha</select></label>
  <label>Code <input name="code" pattern="[A-Z]{3}" value="TEA"></label>
  <label>Password <input name="password" type="password" minlength="8" value="tea-secret-1"></label>`;
const form = (action, fields = FIELDS) => `<!doctype html><title>Order</title><form method="post" action="${action}">${fields}<button>Order</button></form>`;
const app = (address, fields = FIELDS, send = 'JSON.stringify({ ...data, count: Number(data.count) })') => `<!doctype html><title>Order</title><form>${fields}<button>Order</button></form><p id="p"></p><script>
  document.querySelector('form').onsubmit = async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.target));
    const answer = await fetch('${address}', { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${send} });
    p.textContent = answer.ok ? 'Thank you' : 'No';
  };
</script>`;
let server;
let base;
let port;
let driver;
let saved = [];
const right = ({ who, mail, count, tea, code, password }) => who && who.length <= 10 && /@/.test(mail) && count >= 1 && count <= 9 && ['Assam', 'Sencha'].includes(tea) && /^[A-Z]{3}$/.test(code) && password.length >= 8;
before(async () => {
  const pages = () => ({
    '/safe': app('/api/safe'), '/open': app('/api/open'), '/form': form('/post/safe'), '/formopen': form('/post/open'), '/breaks': app('/api/breaks'),
    '/free': app('/api/open', '<label>Pieces <input name="count" value="2"></label>'), '/no': app('/api/no'), '/busy': app('/api/busy'),
    '/other': app(`http://[::1]:${port}/api/open`).replace('[::1]', 'tea.example'), '/unsent': app('/api/open', FIELDS, "'{\"a\":1}'"), '/none': '<!doctype html><title>Tea</title><button>Order</button>',
  });
  server = createServer(async (req, res) => {
    const say = (status, body = '', type = 'application/json') => res.writeHead(status, { 'content-type': type }).end(body);
    if (req.method === 'GET') return say(200, pages()[req.url] ?? '<!doctype html><title>Done</title>Thank you', 'text/html');
    let body = '';
    for await (const part of req) body += part;
    const isForm = req.url.startsWith('/post/');
    const data = isForm ? Object.fromEntries(new URLSearchParams(body)) : JSON.parse(body);
    const isRight = req.url.endsWith('/open') || right(data);
    if (req.url === '/api/no') return say(403, '{}');
    if (req.url === '/api/busy' && saved.push(data) < 3) return say(isRight ? 201 : 422, '{}');
    if (req.url === '/api/busy') return isRight ? say(201, '{}') : say(429);
    if (req.url === '/api/breaks' && !data.mail.includes('@')) return say(500);
    if (isRight) saved.push(data);
    if (isForm) return isRight ? res.writeHead(303, { location: '/thanks' }).end() : say(200, form('/post/safe'), 'text/html');
    return isRight ? say(201, JSON.stringify({ id: saved.length })) : say(422, '{"error":"no"}');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
  base = `http://127.0.0.1:${port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.closeAllConnections();
  server?.close();
});

const run = (step) => runStep(driver, normalizeStep(step), {});
const check = async (path, step = 'Order') => {
  await run({ open: base + path });
  saved = [];
  return run({ assertServerChecks: step }).then(({ text }) => text, (err) => err.message).then((text) => text.replaceAll(base, ''));
};

test('a server that checks passes, and gets the right form once', async () => {
  for (const path of ['/safe', '/form']) {
    assert.match(await check(path), /^POST \/(api|post)\/safe refuses 8 of 8 wrong values$/, path);
    assert.equal(saved.length, 1, path);
    assert.equal(saved[0].who, 'Ada');
    await run({ assertVisible: 'Thank you' });
  }
});

test('a server that takes everything is found out', async () => {
  for (const path of ['/open', '/formopen']) {
    const said = await check(path);
    for (const line of ['"Name": nothing, although the field is required', '"Name": a longer text than the field takes', '"Mail": a text that is no mail address ("nobody")', '"Pieces": less than the smallest value ("0")', '"Pieces": more than the largest value ("10")', '"Tea": a choice that the page does not offer ("no-such-choice")', '"Code": a text that does not fit the pattern of the field ("TEA§")', '"Password": a shorter text than the field takes\n']) assert.ok(said.includes(`it takes ${line}`), `${path} ${line}: ${said}`);
    assert.ok(!said.includes('tea-sec'), 'a password stays out of the report');
  }
  assert.match(await check('/open', { text: 'Order', except: ['Name', 'Mail', 'Pieces', 'Tea', 'Code'] }), /:\nit takes "Password"[^\n]+\nAnybody/);
  assert.match(await check('/breaks'), /:\nit breaks with 500 at "Mail": a text that is no mail address \("nobody"\)\nAnybody/);
});

test('wrong values can be named, and what cannot be checked is said', async () => {
  assert.match(await check('/free'), /says of no field of "Order" what is wrong there/);
  assert.match(await check('/free', { text: 'Order', with: { Pieces: [-1, 'two'] } }), /it takes "Pieces": the wrong value of this step \("-1"\)\nit takes "Pieces": the wrong value of this step \("two"\)/);
  assert.match(await check('/free', { text: 'Order', with: { Count: 1, Weight: 2 } }), /has no field "Weight"/);
  assert.match(await check('/no'), /refuses the form as it is filled in, with 403/);
  assert.match(await check('/busy'), /refuses 2 of 3 wrong values\. it takes no more for now/);
  assert.match(await check('/other'), /goes to tea\.example:\d+, a server of another site/);
  assert.match(await check('/unsent'), /sent none of the fields/);
  assert.match(await check('/none'), /no field belongs to "Order"/);
  await run({ mock: { address: '/api/safe', status: 201 } });
  assert.match(await check('/safe'), /the mock step answers/);
});

test('assertServerChecks refuses settings that say nothing', () => {
  for (const settings of [{ with: {} }, { with: 'Pieces' }, { with: { Pieces: [] } }, { to: ' ' }]) assert.throws(() => normalizeStep({ assertServerChecks: { text: 'Order', ...settings } }), /must (name|be)/);
});

test('a file goes out whole with each wrong value, and one of another kind instead of it', async () => {
  const got = [];
  const files = createServer(async (req, res) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    if (req.method === 'GET') return res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><title>Picture</title><form method="post" action="${req.url === '/any' ? '/any' : '/picky'}" enctype="multipart/form-data"><label>Name <input name="who" required value="Ada"></label><label>Picture <input type="file" name="picture" accept="image/*"></label><button>Send</button></form>`);
    const body = Buffer.concat(parts);
    const [, name] = /filename="([^"]*)"/.exec(body.toString('latin1'));
    const isWhole = body.includes(Buffer.from([0, 200, 255]));
    got.push([name, isWhole]);
    const isRight = /name="who"\r\n\r\nAda/.test(body.toString('latin1')) && (req.url === '/any' || (isWhole && name.endsWith('.png')));
    return isRight ? res.writeHead(303, { location: '/thanks' }).end() : res.writeHead(422).end();
  });
  await new Promise((resolve) => files.listen(0, '127.0.0.1', resolve));
  const tryIt = async (path) => {
    got.length = 0;
    await run({ open: `http://127.0.0.1:${files.address().port}${path}` });
    await driver.page.locator('[type=file]').setInputFiles({ name: 'tea.png', mimeType: 'image/png', buffer: Buffer.from([137, 80, 0, 200, 255]) });
    return run({ assertServerChecks: 'Send' }).then(({ text }) => text, (err) => err.message);
  };
  try {
    assert.match(await tryIt('/picky'), /refuses 2 of 2 wrong values$/);
    assert.deepEqual(got, [['tea.png', true], ['note.html', false], ['tea.png', true]]);
    assert.match(await tryIt('/any'), /:\nit takes "Picture": a file of a kind that the page does not let people choose \("note\.html"\)\nAnybody/);
  } finally {
    files.closeAllConnections();
    files.close();
  }
});
