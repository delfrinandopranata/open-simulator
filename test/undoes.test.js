import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { judgeUndo, takenAway } from '../src/undoes.js';

/** A list of teas, each with a button to archive it. `take` does that and `back` undoes it, with the `name`, the `row` and what stood `next`. */
const app = (take, back, more = '') => `<!doctype html><title>Teas</title><h1>Teas</h1><p id="n"></p><ul></ul><p id="p"></p>${more}<script>
  const list = document.querySelector('ul');
  const send = (method, name) => fetch('/api' + location.pathname + '?name=' + encodeURIComponent(name), { method });
  const count = () => { n.textContent = list.children.length + ' teas'; };
  const offer = (undo) => { p.innerHTML = 'Archived <button>Undo</button>'; p.lastChild.onclick = () => { p.textContent = ''; undo(); }; };
  let timer;
  fetch('/api' + location.pathname).then((answer) => answer.json()).then((teas) => {
    for (const name of teas) {
      const row = document.createElement('li');
      row.innerHTML = '<span></span> <button>Archive</button>';
      row.firstChild.textContent = name;
      row.lastChild.onclick = () => { const next = row.nextSibling; ${take} };
      list.append(row);
    }
    count();
  });
</script>`;
const TAKE = "row.remove(); count(); send('DELETE', name);";
const PUT = "list.insertBefore(row, next); count();";
const both = (take, back) => `${take} offer(() => { ${back} });`;
const PAGES = new Map(Object.entries({
  '/good': app(both(TAKE, `${PUT} send('PUT', name);`)),
  '/waits': app(both("row.remove(); count(); timer = setTimeout(() => send('DELETE', name), 4000);", `${PUT} clearTimeout(timer);`)),
  '/asks': app(`if (confirm('Archive it?')) { ${both(TAKE, `${PUT} send('PUT', name);`)} }`),
  '/other': app(both(TAKE, `${PUT} send('PUT', name);`).replace('offer', "p.style.color = 'black'; offer")).replace('>Undo<', '>Bring it back<'),
  '/slides': app(both(TAKE, `${PUT} send('PUT', name);`), '<style>@keyframes in { from { transform: translateY(300px) } } p:has(button) { animation: in 600ms }</style>'),
  '/screen': app(both(TAKE, PUT)),
  '/forgets': app(both("row.remove(); count(); setTimeout(() => send('DELETE', name), 4000);", PUT)),
  '/last': app(both(TAKE, "list.append(row); count(); send('PUT', name);")),
  '/count': app(both(TAKE, "list.insertBefore(row, next); send('PUT', name);")),
  '/dead': app(both(TAKE, '')),
  '/refuses': app(both(TAKE, `${PUT} fetch('/broken', { method: 'PUT' });`)),
  '/never': app(TAKE),
  '/still': app('offer(() => {});'),
}));
const ALL = ['Assam', 'Green tea', 'Sencha'];
const teas = new Map();
let server;
let base;
let driver;
before(async () => {
  server = createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    if (!pathname.startsWith('/api')) return res.writeHead(pathname === '/broken' ? 500 : 200, { 'content-type': 'text/html' }).end(PAGES.get(pathname) ?? '');
    const gone = teas.get(pathname) ?? new Set();
    teas.set(pathname, gone);
    if (req.method === 'DELETE') gone.add(searchParams.get('name'));
    if (req.method === 'PUT') gone.delete(searchParams.get('name'));
    return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(ALL.filter((tea) => !gone.has(tea))));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.close();
});

const run = (step) => runStep(driver, normalizeStep(step));
const undo = async (path, more) => {
  await run({ open: base + path });
  await run({ waitFor: 'Green tea' });
  try {
    return (await run({ assertUndoes: { text: 'Archive', near: 'Green tea', ...more } })).text;
  } catch (err) {
    return err.message;
  }
};
const WRONG = '"Undo" after "Archive" near "Green tea" does not bring everything back:\n';

test('an undo that brings everything back passes', async () => {
  const good = '"Undo" brings back "Green tea", also when the page is opened anew';
  assert.equal(await undo('/good'), good);
  assert.equal(await undo('/waits'), good);
  assert.equal(await undo('/asks'), good);
  assert.equal(await undo('/slides'), good);
  assert.equal(await undo('/other', { undo: 'Bring it back' }), good.replace('Undo', 'Bring it back'));
});

test('what an undo leaves behind is found', async () => {
  assert.equal(await undo('/screen'), `${WRONG}"Green tea" and 2 more do not come back when the page is opened anew. The undo was not sent to the server`);
  assert.equal(await undo('/forgets'), `${WRONG}"Green tea" and 2 more do not come back when the page is opened anew. The page sent it to the server after the undo. Call that off`);
  assert.equal(await undo('/last'), `${WRONG}"Green tea" comes back in another place: behind "Sencha", and not behind "Assam"`);
  assert.equal(await undo('/last', { except: 'another place' }), '"Undo" brings back "Green tea", also when the page is opened anew');
  assert.equal(await undo('/count'), `${WRONG}"3 teas" does not come back`);
  assert.match(await undo('/dead'), /"Green tea" and 2 more do not come back$/);
  assert.match(await undo('/refuses'), /the server did not take the undo: PUT .+ answered 500$/);
});

test('assertUndoes says why it cannot tell', async () => {
  assert.equal(await undo('/never'), 'the page offers no undo after a tap on "Archive" near "Green tea". If its button has another name, give it: undo: Bring it back');
  assert.match(await undo('/still'), /^nothing goes away after a tap on "Archive"/);
  assert.match(await undo('/good', { undo: 'Put it back' }), /^"Put it back" does not show after a tap on/);
  assert.throws(() => normalizeStep({ assertUndoes: { text: 'Archive', undo: [] } }), /undo must be/);
});

test('the texts of a page before and after', () => {
  const all = ['Teas', 'Assam', 'Delete', 'Sencha', 'Delete', '12:04', '2 minutes ago', '*'];
  const taken = takenAway(all, ['Teas', 'Assam', 'Delete']);
  assert.deepEqual(taken, ['Delete', 'Sencha']);
  assert.deepEqual(judgeUndo({ before: all, now: all, taken }), { missing: [], twice: [], moved: [] });
  assert.deepEqual(judgeUndo({ before: all, now: [...all, 'Sencha'], taken }).twice, ['Sencha']);
  assert.deepEqual(judgeUndo({ before: all, now: ['Sencha', 'Teas', 'Assam', 'Delete', 'Delete'], taken }).moved, [{ text: 'Sencha', from: 'Assam', to: undefined }]);
});
