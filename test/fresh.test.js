import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** An app that swaps its pages by itself. `asks` says when it asks the server for its list again. */
const app = (asks) => `<!doctype html><html lang="en"><title>Orders</title><meta name="viewport" content="width=device-width"><style>button { display: block }</style><h1>Orders</h1><p id="offer"></p><div id="view"></div><script>
offer.textContent = 'Offer ' + Math.random().toString(36).slice(2).replace(/\\d/g, 'x');
const base = location.pathname;
let kept;
const button = (text, act) => Object.assign(document.createElement('button'), { textContent: text, onclick: act });
const draw = (names) => view.replaceChildren(...names.map((name) => button(name, () => entry(name))), ...(names.length === 1 ? ['1 order'] : [names.length + ' orders']));
const ask = () => fetch('/api').then((answer) => answer.json()).then((names) => { kept = names; if (!location.hash) draw(names); });
const list = () => { history.pushState(0, '', base); if (kept) draw(kept); ${asks} };
const send = (body) => fetch('/api', { method: 'POST', body: JSON.stringify(body) });
const entry = (name) => {
  history.pushState(0, '', '#' + name);
  const field = Object.assign(document.createElement('input'), { value: name, ariaLabel: 'Name' });
  view.replaceChildren(field, button('Save', () => send({ name, to: field.value })), button('Remove', () => send({ name })), button('All orders', list));
};
ask();
</script></html>`;
let server, home, driver, orders;
before(async () => {
  server = createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    if (req.url !== '/api') return res.setHeader('content-type', 'text/html; charset=utf-8').end({ '/right': app('ask();'), '/late': app('setTimeout(ask, 1000);'), '/wrong': app('') }[req.url] ?? '');
    if (req.method === 'POST') {
      const { name, to } = JSON.parse(body);
      orders = orders.flatMap((one) => (one !== name ? [one] : to ? [to] : []));
    }
    return res.setHeader('content-type', 'application/json').end(JSON.stringify(orders));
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
const run = async (path, steps, more = {}) => {
  orders = ['Assam', 'Sencha'];
  await driver.open(`${home}${path}`);
  return runStep(driver, normalizeStep({ assertFresh: { steps, ...more } })).then(({ text }) => text, (err) => err.message.replaceAll(home, ''));
};
const remove = [{ tap: 'Assam' }, { tap: 'Remove' }, { tap: 'All orders' }];
const ADVICE = '\nAfter a change, throw away what the app keeps of it, such as with invalidateQueries, mutate, revalidatePath or router.refresh';

test('a list that asks again passes, also when that takes a moment', async () => {
  assert.equal(await run('/right', remove), 'the page shows the same as when it is opened anew');
  assert.equal(await run('/late', remove), 'the page shows the same as when it is opened anew');
  assert.equal(driver.context.pages().length, 1);
});

test('a list that still shows what was before is found', async () => {
  assert.equal(await run('/wrong', remove), `/wrong shows something old after these steps, until somebody loads it again:\nit still shows "Assam"\nit still shows "2 orders"\nit does not show "1 order"${ADVICE}`);
  const rename = [{ tap: 'Assam' }, { tap: 'Name' }, 'clear', { type: 'Oolong' }, { tap: 'Save' }, { tap: 'All orders' }];
  assert.match(await run('/wrong', rename), /\nit still shows "Assam"\nit does not show "/);
  assert.equal(await run('/wrong', remove, { except: ['order', 'Assam'] }), 'the page shows the same as when it is opened anew');
});

test('it needs steps that change something', async () => {
  assert.match(await run('/wrong', [{ tap: 'Assam' }, { tap: 'All orders' }]), /^a tab that is opened after these steps shows the same as before them/);
  assert.throws(() => normalizeStep({ assertFresh: [] }), /needs the steps that change something and come back/);
  assert.throws(() => normalizeStep({ assertFresh: [{ open: 'https://example.com' }] }), /cannot take open/);
});
