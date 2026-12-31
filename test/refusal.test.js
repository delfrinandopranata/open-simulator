import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { mostSaid } from '../src/failures.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const page = (script) => `<!doctype html><title>Tea</title><h1>Order tea</h1><form id="form"><label>Name <input id="name"></label><label><input type="checkbox" id="gift">As a gift</label><button id="send">Send</button></form><p id="note" role="status"></p><script>
  const post = () => fetch('/api/orders', { method: 'POST', body: JSON.stringify({ name: document.getElementById('name').value }) });
  form.onsubmit = async (event) => { event.preventDefault(); ${script} };
</script>`;
const FILES = {
  '/good': page(`note.textContent = 'Sending'; send.disabled = true; const answer = await post(); send.disabled = false; note.textContent = answer.ok ? 'Thank you' : 'That did not work. Try again';`),
  '/dialog': page(`if (!(await post()).ok) alert('That did not work');`),
  '/silent': page('await post();'),
  '/lying': page(`await post(); note.textContent = 'Sorry'; form.reset();`),
  '/stuck': page(`send.disabled = true; const answer = await post(); if (!answer.ok) { note.textContent = 'Sorry'; return; } send.disabled = false;`),
  '/moves': page(`await post(); location.href = '/thanks';`),
  '/hash': page(`await post(); note.textContent = 'Thank you'; location.hash = '#/thanks';`),
  '/unheard': page(`const answer = await post(); note.textContent = answer.ok ? 'Thank you' : 'Try again';`),
  '/thanks': '<!doctype html><title>Tea</title><p>Thank you',
  '/plain': '<!doctype html><title>Tea</title><form method="post" action="/api/orders"><button>Send</button></form>',
  '/nothing': page(''),
  '/off': '<!doctype html><title>Tea</title><button aria-disabled="true">Send</button><p>Tea',
};

test('a tap whose request fails', async () => {
  const orders = [];
  const server = createServer((req, res) => {
    if (req.method === 'POST') orders.push(req.url);
    const file = FILES[req.url];
    res.writeHead(file ? 200 : 404, { 'content-type': 'text/html' }).end(file);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  const failing = async (path, more) => {
    await run({ open: base + path });
    if (path !== '/plain') {
      await run({ type: 'Ann', into: 'Name' });
      await run({ tap: 'As a gift' });
    }
    return run({ assertHandlesErrors: { tap: 'Send', ...more } });
  };
  const start = `the page does not cope when POST ${base}/api/orders fails after a tap on "Send":\n`;
  const fails = (path, lines) => assert.rejects(failing(path), (err) => {
    assert.equal(err.message, start + lines);
    return true;
  });
  try {
    assert.deepEqual(await failing('/good'), { text: `let POST ${base}/api/orders fail, and the page says so: "That did not work. Try again"` });
    // What people send afterwards arrives again.
    assert.equal(orders.length, 0);
    await run({ tap: 'Send' });
    await run({ assertVisible: 'That did not work. Try again' }); // this server knows no orders
    assert.equal(orders.length, 1);

    assert.deepEqual(await failing('/dialog'), { text: `let POST ${base}/api/orders fail, and the page says so in a dialog` });
    await fails('/silent', 'the page does not say that it did not work');
    await fails('/lying', 'people have to fill in "Name", "As a gift" again');
    assert.match((await failing('/lying', { except: 'fill in' })).text, /says so: "Sorry"$/);
    await fails('/stuck', 'the button stays switched off, so nobody can try again');
    await fails('/moves', `the page goes on to ${base}/thanks as if it had worked`);
    await fails('/hash', `the page goes on to ${base}/hash#/thanks as if it had worked`);
    assert.match((await failing('/plain')).text, /^not checked: the form of "Send" works without a script/);
    await assert.rejects(failing('/nothing'), /a tap on "Send" asked the server for nothing/);
    await run({ open: `${base}/off` });
    await assert.rejects(run({ assertHandlesErrors: { tap: { text: 'Send', timeout: 500 } } }), /disabled/);
    // A connection that is gone brings no answer at all, and fetch throws.
    assert.match((await failing('/unheard')).text, /says so: "Try again"$/);
    await assert.rejects(failing('/unheard', { answer: 'none' }), { message: `the page does not cope when POST ${base}/api/orders fails without an answer after a tap on "Send":\nthe page does not say that it did not work` });
    // Who is no longer signed in may land on another page.
    assert.deepEqual(await failing('/moves', { answer: 401 }), { text: `let POST ${base}/api/orders fail with 401, and the page goes on to ${base}/thanks` });
    assert.equal(orders.length, 1);
  } finally {
    await driver.stop();
    server.closeAllConnections();
    server.close();
  }
});

test('the line that tells of the failure is the one that is shown', () => {
  assert.equal(mostSaid(['Clear', 'Server response', 'Undocumented', 'Error: Internal Server Error', 'Another line that is longer than all others']), 'Error: Internal Server Error');
  assert.equal(mostSaid(['OK', 'Your order is still here']), 'Your order is still here');
});

test('the step takes a button', () => {
  assert.deepEqual(normalizeStep({ assertHandlesErrors: { tap: { id: 'send' } } }).tap, { id: 'send' });
  assert.throws(() => normalizeStep({ assertHandlesErrors: { tap: ['Send'] } }), /tap must be the button/);
  assert.equal(normalizeStep({ assertHandlesErrors: { answer: 429 } }).answer, 429);
  for (const answer of [200, 'gone']) assert.throws(() => normalizeStep({ assertHandlesErrors: { answer } }), /answer must be a number from 400 to 599/);
});
