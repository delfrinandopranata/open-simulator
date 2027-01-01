import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { movedTo } from '../src/base-url.js';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { kindOf, moreThanBefore, unsaid } from '../src/reconnects.js';
import { runStep } from '../src/runner.js';

/** A chat. `closed` is what its script does when the connection ends, and `opened` what it does when it begins. */
const chat = ({ closed = 'setTimeout(connect, 400)', opened = "live.send(JSON.stringify({ type: 'join', room: 7 }))", message = 'show(JSON.parse(data).text)', start = 'connect()' } = {}) => `<!doctype html><html lang="en"><title>Chat</title><meta name="viewport" content="width=device-width"><h1>Chat</h1><button onclick="connect()">Enter</button><ul></ul><script>
const list = document.querySelector('ul'), seen = new Set();
const show = (text) => { const line = document.createElement('li'); line.textContent = text; list.append(line); };
let live;
const connect = () => {
  live = new WebSocket('ws://' + location.host + '/live?key=secret-7');
  live.onopen = () => { ${opened}; };
  live.onmessage = ({ data }) => { ${message}; };
  live.onclose = (event) => { ${closed}; };
};
${start};</script></html>`;
const ONCE = 'list.replaceChildren(); for (const text of JSON.parse(data).all) show(text)';
const PAGES = new Map([
  ['/good', chat({ message: ONCE })],
  ['/clean', chat({ message: ONCE, closed: 'if (!event.wasClean) setTimeout(connect, 400)' })],
  ['/never', chat({ closed: '' })],
  ['/busy', chat({ message: ONCE, closed: 'setTimeout(connect, 20)' })],
  ['/mute', chat({ opened: "if (!seen.size) live.send(JSON.stringify({ type: 'join', room: 7 })); seen.add(1)" })],
  ['/misses', chat({ message: "const { all, isNew } = JSON.parse(data); if (!seen.size || isNew) show(all.at(-1)); seen.add(1)" })],
  ['/twice', chat({ message: 'for (const text of JSON.parse(data).all) { show(text); if (seen.size) show(text); } seen.add(1)' })],
  ['/double', chat({ message: ONCE, closed: 'if (seen.size) return; seen.add(1); setTimeout(connect, 3300); setTimeout(connect, 3400)' })],
  ['/later', chat({ message: ONCE, start: '' })],
  ['/none', '<!doctype html><html lang="en"><title>None</title><h1>None</h1></html>'],
]);

/** A text in one frame, as a server sends it. */
const frame = (text) => {
  const body = Buffer.from(text);
  return Buffer.concat([body.length < 126 ? Buffer.from([0x81, body.length]) : Buffer.from([0x81, 126, body.length >> 8, body.length & 255]), body]);
};
let server, home, driver;
const messages = ['Welcome'];
const people = new Set();
before(async () => {
  server = createServer(async (req, res) => {
    if (req.method === 'POST') {
      let body = '';
      for await (const part of req) body += part;
      messages.push(JSON.parse(body).text);
      for (const person of people) person.write(frame(JSON.stringify({ all: messages, isNew: true })));
      return res.end('ok');
    }
    res.setHeader('content-type', 'text/html; charset=utf-8');
    return res.end(PAGES.get(req.url.split('?')[0]) ?? '');
  });
  server.on('upgrade', (req, socket) => {
    const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.on('error', () => {});
    socket.on('close', () => people.delete(socket));
    socket.on('data', (data) => {
      if ((data[0] & 15) === 8) return socket.end();
      people.add(socket); // all that the pages send is "join"
      return socket.write(frame(JSON.stringify({ all: messages })));
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.closeAllConnections();
  server?.close();
});

const run = async (path, more = {}) => {
  await driver.open(`${home}${path}`);
  return runStep(driver, normalizeStep({ assertReconnects: { address: '/live', timeout: 6_000, ...more } }));
};
const wrote = (text) => ({ meanwhile: [{ request: { url: `${home}/messages`, method: 'POST', body: { text } } }], once: text });

test('assertReconnects passes where the page takes its connection up again', async () => {
  const { text } = await run('/good', wrote('Ada is here'));
  assert.match(text, /the page took its connection to ws:\/\/127\.0\.0\.1:\d+\/live up again \d\.\d s after the server was back\. "Ada is here", which came meanwhile, is there once/);
  assert.doesNotMatch(text, /secret-7/);
  assert.match((await run('/clean')).text, /up again/, 'a cut connection is no clean end');
});

test('assertReconnects finds a page that stays without its connection', async () => {
  await assert.rejects(run('/never', { timeout: 2_000 }), /its live connection to ws:.*\/live is cut:\nthe page does not connect again within 2 seconds after the server is back, and never tried/);
  assert.match((await run('/never', { timeout: 2_000, except: 'does not connect again' })).text, /^cut$/);
});

test('assertReconnects finds a page that asks without a pause', async () => {
  await assert.rejects(run('/busy'), /asks for it \d{2,3} times in 3 seconds while it is away/);
});

test('assertReconnects finds what the page forgets on its new connection', async () => {
  await assert.rejects(run('/mute'), /on the first connection the page sent "join", and on the new one it does not/);
  await assert.rejects(run('/double'), /the page holds 2 connections to ws:.*\/live now, and 1 before/);
});

test('assertReconnects finds what came meanwhile and is missing, or there twice', async () => {
  await assert.rejects(run('/misses', wrote('Grace is here')), /"Grace is here" came while the connection was away, and the page does not show it/);
  await assert.rejects(run('/twice', wrote('Linus is here')), /"Linus is here" is there 2 times after that, and not once/);
});

test('assertReconnects takes steps to the connection, and says when there is none', async () => {
  assert.match((await run('/later', { steps: [{ tap: 'Enter' }] })).text, /up again/);
  await assert.rejects(run('/later', { timeout: 1_000 }), /opens no WebSocket to an address with "\/live" in a second tab\. If it does so later, add the steps/);
  await assert.rejects(run('/none', { timeout: 1_000, address: undefined }), /opens no WebSocket in a second tab/);
});

test('what a message is comes from its own words', () => {
  assert.deepEqual(['{"type":"subscribe","room":7}', '42["join",{"room":7}]', '40', '{"type":"ping"}', 'SUBSCRIBE /topic/7', '{"room":7,"as":"Ada"}', Buffer.from('x'), ''].map(kindOf), ['subscribe', 'join', '', '', 'SUBSCRIBE', 'as, room', '', '']);
  const link = (...sent) => ({ url: 'ws://a/live?sid=1', sent });
  assert.deepEqual(unsaid([link('{"op":"identify"}')], [link('{"op":"resume"}')]), [], 'something else in its place counts');
  assert.deepEqual(unsaid([link('{"type":"init"}', '{"type":"subscribe"}')], [link('{"type":"init"}')]), ['subscribe']);
  assert.deepEqual(moreThanBefore([link()], [link(), { url: 'ws://a/live?sid=2' }]), [{ place: 'ws://a/live', before: 1, now: 2 }]);
});

test('assertReconnects says what it needs', () => {
  assert.deepEqual(normalizeStep('assertReconnects'), { action: 'assertReconnects' });
  assert.deepEqual(normalizeStep({ assertReconnects: '/live' }), { action: 'assertReconnects', address: '/live' });
  assert.throws(() => normalizeStep({ assertReconnects: { once: 'Hi' } }), /meanwhile and once belong together/);
  assert.throws(() => normalizeStep({ assertReconnects: { once: 'Hi', meanwhile: [{ tap: 'Send' }] } }), /meanwhile cannot take tap\. It takes request and wait/);
  assert.throws(() => normalizeStep({ assertReconnects: { once: 'Hi', meanwhile: [{ wait: 1 }] } }), /meanwhile needs a request/);
  const steps = [{ open: 'http://localhost:3000' }, { assertReconnects: { once: 'Hi', meanwhile: [{ request: 'http://localhost:3000/hi' }] } }].map(normalizeStep);
  assert.equal(movedTo('https://test.example.com', steps).steps[1].meanwhile[0].url, 'https://test.example.com/hi');
});
