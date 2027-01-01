import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { onlyByTouch, signsOfTouch } from '../src/lets-go.js';
import { runStep } from '../src/runner.js';

const LONG = '<p style="height:2000px">Long</p>';
const PAGES = {
  '/click': `<h1>Cart</h1><p>Milk</p><button onclick="this.previousElementSibling.textContent='Empty'">Delete</button><a href="/next">Next</a><button onclick="a.textContent='Paid'">Pay</button><p id="a"></p>${LONG}`,
  '/down': `<h1>Cart</h1><p>Milk</p><button id="d">Delete</button><button>Keep</button><p id="a"></p>${LONG}<script>d.onpointerdown = () => { d.previousElementSibling.remove(); fetch('/items/3', { method: 'DELETE' }); }</script>`,
  '/leads': `<h1>Shop</h1><a href="/next" onpointerdown="location.href = this.href">Next</a>${LONG}`,
  '/heart': `<h1>Tea</h1><button id="d" aria-label="Like" aria-pressed="false">♡</button>${LONG}<script>d.onpointerdown = () => d.setAttribute('aria-pressed', d.ariaPressed === 'false')</script>`,
  // The page does not scroll, so the finger that leaves ends where it began for the button.
  '/end': `<h1>Quiz</h1><div style="height:300px"></div><button ontouchend="a.textContent='Chosen'" onmouseup="a.textContent='Chosen'">Blue</button><p id="a"></p>`,
  '/menu': `<h1>Mail</h1><button id="d" aria-haspopup="menu" aria-expanded="false">More</button><div id="a" hidden>Archive</div><button>Write</button>${LONG}<script>d.onpointerdown = () => { a.hidden = false; d.ariaExpanded = 'true'; }</script>`,
  '/alive': `<header id="h" style="position:fixed;top:0">Welcome</header><h1 style="margin-top:200px">News</h1><p id="t"></p><button>Read</button><div style="height:2000px"></div><script>let n = 0; setInterval(() => { t.textContent = 'Seconds: ' + n++; }, 150); onscroll = () => { h.hidden = scrollY > 50; };</script>`,
  '/tip': `<h1>Mode</h1><button id="d">☾</button><p id="a"></p>${LONG}<script>d.onfocus = d.onmouseenter = () => { a.textContent = 'Dark mode'; }; d.onmouseleave = () => { if (document.activeElement !== d) a.textContent = ''; };</script>`,
  '/drag': '<h1>List</h1><button id="d" style="cursor:grab" onpointerdown="d.textContent=\'Taken\'">Move</button>',
  '/steps': `<h1>Inbox</h1><button onclick="a.hidden = false">Edit</button><div id="a" hidden><button onpointerdown="b.textContent='Removed'">Remove</button></div><p id="b"></p>${LONG}`,
  '/next': '<h1>Next</h1>',
};
let server, home;
let deleted = 0;
const drivers = {};
before(async () => {
  server = createServer((req, res) => {
    if (req.method === 'DELETE') deleted++;
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Test</title>${PAGES[req.url] ?? ''}</html>`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  home = `http://127.0.0.1:${server.address().port}`;
  for (const device of ['Pixel 7', 'Desktop Chrome']) {
    drivers[device] = await createDriver('browser', { device });
  }
});
after(async () => {
  for (const driver of Object.values(drivers)) await driver.stop();
  server.close();
});
const check = async (path, step = 'assertLetsGo', device = 'Pixel 7') => {
  await drivers[device].open(home + path);
  return runStep(drivers[device], normalizeStep(step), {});
};

test('buttons that wait for a click pass, with a finger and with a mouse', async () => {
  assert.match((await check('/click')).text, /^3 buttons do nothing when a finger slides off$/);
  assert.match((await check('/click', 'assertLetsGo', 'Desktop Chrome')).text, /^3 buttons do nothing when the mouse slides off$/);
  assert.match((await check('/click', { assertLetsGo: 'Pay' })).text, /"Pay" does nothing/);
  assert.match(await drivers['Pixel 7'].page.innerText('body'), /Milk/);
});

test('a button that acts when the finger comes down is found, and nothing is deleted', async () => {
  for (const device of Object.keys(drivers)) {
    await assert.rejects(check('/down', 'assertLetsGo', device), (err) => {
      assert.match(err.message, /^a button acts on a /);
      assert.match(err.message, /"Delete": it sends DELETE .*\/items\/3, "Milk" is gone/);
      assert.doesNotMatch(err.message, /Keep/);
      return true;
    });
  }
  assert.equal(deleted, 0);
  await assert.rejects(check('/down', { assertLetsGo: 'Delete' }), /"Milk" is gone/);
  await check('/down', { assertLetsGo: { except: ['Delete'] } });
});

test('a link that leads away, a state that changes and a finger that leaves elsewhere are found', async () => {
  await assert.rejects(check('/leads'), /"Next": it leads to .*\/next/);
  await assert.rejects(check('/heart'), /"Like": it changes its state/);
  await assert.rejects(check('/end'), /"Blue": "Chosen" shows/);
});

test('a menu that opens under a finger is found, and with a mouse it may', async () => {
  await assert.rejects(check('/menu'), /"More": .*"Archive" shows/);
  assert.match((await check('/menu', 'assertLetsGo', 'Desktop Chrome')).text, /^1 button does nothing/);
});

test('what changes by itself or as the page scrolls is no finding, nor is what people drag', async () => {
  await check('/alive');
  await check('/tip', 'assertLetsGo', 'Desktop Chrome');
  await assert.rejects(check('/drag'), /no button or link in the window/);
});

test('steps bring the button on the page, each time', async () => {
  await assert.rejects(check('/steps', { assertLetsGo: { text: 'Remove', steps: [{ tap: 'Edit' }] } }), /"Remove": "Removed" shows/);
});

test('signs are compared without numbers, and only those of the touch count', () => {
  const look = (after, more) => signsOfTouch({ before: ['1 in cart', 'Milk'], after, address: 'a', landed: 'a', sent: [], tabs: 0, ...more });
  assert.deepEqual(look(['2 in cart', 'Milk']).map(({ kind, text }) => [kind, text]), [['shows', '2 in cart'], ['gone', '1 in cart']]);
  assert.deepEqual(onlyByTouch(look(['2 in cart', 'Milk']), look(['3 in cart', 'Milk']), []).length, 2);
  assert.deepEqual(onlyByTouch(look(['2 in cart', 'Milk']), look(['3 in cart', 'Milk']), look(['7 in cart', 'Milk'])), []);
  assert.deepEqual(look([], { landed: 'b' }).map(({ kind }) => kind), ['leads']);
});

test('what the step cannot take is refused', () => {
  assert.throws(() => normalizeStep({ assertLetsGo: { steps: [] } }), /takes the steps that bring/);
  assert.throws(() => normalizeStep({ assertLetsGo: { steps: ['assertFast'] } }), /cannot take assertFast/);
});
