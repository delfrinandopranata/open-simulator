import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** A shop on one page, as frameworks build it. `good` keeps the place and the filter in its history, the other forgets both. */
const shop = (good) => `<!doctype html><title>Shop</title><meta name="viewport" content="width=device-width"><body><script>
  history.scrollRestoration = 'manual';
  const list = () => {
    const state = history.state ?? {};
    document.body.innerHTML = '<h1>Our shop</h1><input placeholder="Filter" type="search"><button id="help">Help</button>' + Array.from({ length: 80 }, (_, i) => '<p><button class="shoe">Shoes ' + (i + 1) + '</button></p>').join('');
    const filter = document.querySelector('input');
    if (${good}) { filter.value = state.filter ?? ''; scrollTo(0, state.at ?? 0) }
    for (const shoe of document.querySelectorAll('.shoe')) shoe.onclick = () => {
      history.replaceState({ filter: filter.value, at: scrollY }, '');
      history.pushState(null, '', '/shoes');
      page();
    };
    document.querySelector('#help').onclick = () => {
      if (${good}) history.pushState(null, '');
      document.body.insertAdjacentHTML('beforeend', '<div role="dialog" id="ask" style="position:fixed; inset:20px; background:white">Ask us</div>');
    };
  };
  const page = () => { document.body.innerHTML = '<h1>Running shoes</h1>'; scrollTo(0, 0) };
  onpopstate = () => {
    const ask = document.querySelector('#ask');
    if (ask) return ask.remove();
    // The server takes a moment.
    setTimeout(location.pathname === '/shoes' ? page : list, 300);
  };
  list();
</script>`;

test('assertBack finds what people lose when they go back', async () => {
  const server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(req.url === '/start' ? '<!doctype html><title>Start</title><a href="/plain">Go</a>' : shop(req.url.startsWith('/good'))));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = `http://127.0.0.1:${server.address().port}`;
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  const away = [{ scrollTo: 'Shoes 40' }, { tap: { text: 'Shoes 40', exact: true } }];
  try {
    await run({ open: `${address}/good` });
    await run({ type: { text: 'secret wish', into: 'Filter' } });
    assert.match((await run({ assertBack: [{ tap: 'Shoes 2' }] })).text, /was at its top/);
    await run({ assertBack: [{ tap: 'Help' }] });
    await assert.rejects(run({ assertBack: [{ tap: 'Our shop' }] }), /these steps lead nowhere/);
    assert.equal((await run({ assertBack: away })).text, undefined);

    await run({ open: `${address}/start` });
    await run({ tap: 'Go' });
    await run({ type: { text: 'secret wish', into: 'Filter' } });
    await assert.rejects(run({ assertBack: away }), (err) => {
      assert.match(err.message, /^Back does not lead to where the person was:\nthe page is scrolled to 0, and was at \d{3,}\nthe field "Filter" lost what was in it$/);
      return true;
    });
    // The dialog is not in the history, so Back leaves the page behind it.
    await run({ open: `${address}/start` });
    await run({ tap: 'Go' });
    await assert.rejects(run({ assertBack: [{ tap: 'Help' }] }), /\nit leads to http:\S+\/start, and they were at http:\S+\/plain$/);
  } finally {
    await driver.stop();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('where the person is can be asked while the page before is on its way', async () => {
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  try {
    await driver.open('data:text/html,<title>Start</title><h1>Start</h1>');
    const { page } = driver;
    const { evaluate } = page;
    page.evaluate = (...given) => {
      page.evaluate = evaluate;
      return given[0]?.name === 'placeHere' ? Promise.reject(new Error('page.evaluate: Execution context was destroyed, most likely because of a navigation')) : page.evaluate(...given);
    };
    assert.match((await driver.place()).address, /^data:text/);
  } finally {
    await driver.stop();
  }
});
