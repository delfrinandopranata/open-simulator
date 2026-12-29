import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const CHAT = `<!doctype html><meta charset="utf-8"><title>Chat</title><p id="state">Connecting</p><button onclick="live.send(JSON.stringify({ type: 'say', text: 'Tea?' }))">Say</button><ul id="list"></ul><script>
  let live;
  const connect = () => {
    live = new WebSocket('ws://' + location.host + '/live?room=1');
    live.onopen = () => { state.textContent = 'Online'; live.send(JSON.stringify({ type: 'join' })); };
    live.onmessage = ({ data }) => { list.insertAdjacentHTML('beforeend', '<li></li>'); list.lastChild.textContent = data; };
    live.onclose = () => { state.textContent = 'Offline'; setTimeout(connect, 200); };
  };
  connect();
</script>`;

/** A server that greets whoever connects, in the few bytes that this takes. */
const greet = (req, socket) => {
  const key = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
  socket.on('error', () => {});
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
  const words = Buffer.from('From the server');
  socket.write(Buffer.concat([Buffer.from([0x81, words.length]), words]));
};

test('a flow answers for the server of a WebSocket', async (t) => {
  const open = new Set();
  const server = createServer((req, res) => res.setHeader('content-type', 'text/html').end(CHAT)).on('upgrade', (req, socket) => (open.add(socket), greet(req, socket)));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  t.after(async () => {
    await driver.stop();
    for (const socket of open) socket.destroy();
    server.close();
    server.closeAllConnections();
  });
  const run = (step) => runStep(driver, normalizeStep(step));
  const see = (text) => run({ assertVisible: { text, timeout: 5_000 } });
  const base = `http://127.0.0.1:${server.address().port}`;

  // The real server, whose messages are heard as well.
  await run({ open: base });
  await see('From the server');
  assert.match((await run({ assertSent: { address: '/live', method: 'message', contains: { type: 'join' } } })).text, /^MESSAGE ws:\/\/127\.0\.0\.1:\d+\/live$/);

  await run({ socket: { address: '/live', send: 'Welcome' } });
  await run({ socket: { address: '/live', on: { type: 'say' }, send: [{ type: 'said', text: 'Green' }, 'Bye'] } });
  await run({ open: base });
  await see('Welcome');
  await see('Online');
  assert.ok(driver.takeNotes().some((note) => /connected to ws:.*\/live, which the socket step answers for/.test(note)));
  await run({ tap: 'Say' });
  await see('{"type":"said","text":"Green"}');
  await see('Bye');
  await run({ assertSent: { address: '/live', method: 'MESSAGE', contains: { text: 'Tea?' }, count: 1 } });
  await run({ socket: { address: '/live', send: 'Ann is here' } });
  await see('Ann is here');

  await run({ socket: { address: '/live', closed: true } });
  await see('Offline');
  await run({ socket: { address: '/live', closed: false } });
  await see('Online');
  assert.equal(await driver.page.locator('li', { hasText: 'Welcome' }).count(), 1, 'it goes out once');

  await run({ socket: { address: '/live', off: true } });
  await run({ open: base });
  await see('From the server');
});
