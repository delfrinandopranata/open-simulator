import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** A list of teas, each with a button to delete it. `remove` does that, with the `name` and the `row`. */
const app = (remove, more = '') => `<!doctype html><title>Teas</title><h1>Teas</h1><ul></ul><p id="p"></p>${more}<script>
  const list = document.querySelector('ul');
  const send = async (name, way = '') => { const answer = await fetch('/api/teas' + way + '?name=' + encodeURIComponent(name), { method: 'DELETE' }); return answer.ok; };
  const say = (text) => { p.textContent = text; };
  fetch('/api/teas').then((answer) => answer.json()).then((teas) => {
    for (const name of teas) {
      const row = document.createElement('li');
      row.innerHTML = '<span></span> <button>Delete</button>';
      row.firstChild.textContent = name;
      row.lastChild.onclick = async () => { ${remove} };
      list.append(row);
    }
  });
</script>`;
const DIALOG = '<dialog><p id="q"></p><button id="no">Keep it</button><button id="yes">Delete</button></dialog>';
const ask = (yes) => `q.textContent = 'Delete ' + name + '?'; document.querySelector('dialog').showModal(); no.onclick = () => document.querySelector('dialog').close(); yes.onclick = async () => { document.querySelector('dialog').close(); ${yes} };`;
const PAGES = new Map(Object.entries({
  '/asks': app(ask("await send(name); row.remove(); say(name + ' was deleted');"), DIALOG),
  // Many apps draw the question as a box that nothing marks as a dialog.
  '/box': app("const box = document.createElement('div'); box.style = 'position: fixed; inset: 0; background: white; padding: 90vh 0 0 50vw'; box.innerHTML = '<button>Cancel</button> <button>Delete</button>'; box.lastChild.onclick = async () => { box.remove(); await send(name); row.remove(); }; document.body.append(box);"),
  '/odd': app(ask('await send(name); row.remove();'), DIALOG.replace('>Delete<', '>Farewell<')),
  // A field of the question has the word on the button in its name.
  '/told': app(ask('await send(name); row.remove();'), DIALOG.replace('<dialog>', '<dialog><label>Farewell note <input></label>').replace('>Delete<', '>Farewell<')),
  '/native': app('if (confirm(`Delete ${name}?`)) { await send(name); row.remove(); }'),
  '/undo': app("await send(name); row.remove(); p.innerHTML = 'Deleted <button>Undo</button>';"),
  '/later': app("row.remove(); p.innerHTML = 'Deleted <button>Undo</button>'; setTimeout(() => send(name), 5000);"),
  '/once': app('await send(name); row.remove();'),
  '/back': app(ask("await send(name, '/no'); row.remove();"), DIALOG),
  '/screen': app(ask('row.remove();'), DIALOG),
  '/stale': app(ask('await send(name);'), DIALOG),
  '/refuses': app(ask("await send(name, '/broken'); row.remove();"), DIALOG),
  '/nothing': app(''),
  '/page': app("location = '/sure?name=' + encodeURIComponent(name);"),
  '/sure': '<!doctype html><title>Sure?</title><h1>Are you sure?</h1><form method="post" action="/sure"><input type="hidden" name="name"><button>Yes, I am sure</button> <a href="/page">No, take me back</a></form><script>document.querySelector("input").value = new URLSearchParams(location.search).get("name")</script>',
  '/one': app(ask("await send(name); location = '/log';"), DIALOG).replace("fetch('/api/teas')", "fetch('/api/teas').then((answer) => answer.clone().json().then((teas) => { if (!teas.includes('Green tea')) location = '/log'; return answer; }))"),
  '/log': '<!doctype html><title>Log</title><h1>What was done</h1><p>Green tea was deleted</p><p>Green tea</p>',
  '/tab': app('await send(name); row.remove();').replace('<ul>', '<button onclick="document.querySelector(`ul`).hidden = false">Archive</button><ul hidden>'),
}));
let teas;
let server;
let base;
let driver;
before(async () => {
  server = createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    const remove = (name) => { teas = teas.filter((tea) => tea !== name); };
    if (pathname === '/api/teas/broken') return res.writeHead(500).end();
    if (pathname === '/api/teas/no') return res.writeHead(200).end('{}');
    if (pathname === '/api/teas' && req.method === 'DELETE') remove(searchParams.get('name'));
    if (pathname === '/api/teas') await new Promise((resolve) => setTimeout(resolve, 300));
    if (pathname === '/api/teas') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(teas));
    if (req.method === 'POST') {
      remove(new URLSearchParams(body).get('name'));
      return res.writeHead(303, { location: '/page' }).end();
    }
    return res.writeHead(200, { 'content-type': 'text/html' }).end(PAGES.get(pathname) ?? '');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.close();
});
beforeEach(() => {
  teas = ['Assam', 'Green tea', 'Sencha'];
});

const run = (step) => runStep(driver, normalizeStep(step));
const remove = async (path, more) => {
  teas = ['Assam', 'Green tea', 'Sencha'];
  await run({ open: base + path });
  if (path === '/tab') await run({ tap: 'Archive' });
  await run({ waitFor: 'Green tea' });
  return (await run({ assertDeletes: { text: 'Delete', near: 'Green tea', ...more } })).text;
};

test('assertDeletes passes a page that asks or offers an undo, and really deletes', async () => {
  const gone = '"Green tea" is gone, also when the page is opened anew. ';
  for (const path of ['/asks', '/native', '/page', '/one', '/box']) {
    assert.equal(await remove(path), `${gone}The page asked first`, path);
    assert.deepEqual(teas, ['Assam', 'Sencha'], path);
  }
  assert.equal(await remove('/odd', { confirm: 'Farewell' }), `${gone}The page asked first`);
  teas = ['Assam', 'Green tea', 'Sencha'];
  assert.equal(await remove('/told', { confirm: 'Farewell' }), `${gone}The page asked first`);
  assert.equal(await remove('/undo'), `${gone}The page offers an undo`);
  assert.equal(await remove('/later'), `${gone}The page offers an undo`);
  assert.equal(driver.dialogAnswer, 'dismiss', 'the flow answers later questions as before');
});

test('assertDeletes finds what is deleted at once, or comes back', async () => {
  const wrong = 'deleting with "Delete" near "Green tea" goes wrong:\n';
  await assert.rejects(remove('/once'), { message: `${wrong}one tap on "Delete" near "Green tea" deletes "Green tea" at once: the page neither asks nor offers an undo` });
  assert.match(await remove('/once', { except: ['at once'] }), /The page did not ask$/);
  await assert.rejects(remove('/back'), { message: `${wrong}"Green tea" is there again when the page is opened anew` });
  await assert.rejects(remove('/screen'), { message: `${wrong}"Green tea" is there again when the page is opened anew: nothing was sent to a server` });
  await assert.rejects(remove('/stale'), { message: `${wrong}the page still shows "Green tea" after that` });
});

test('assertDeletes says why it cannot tell', async () => {
  await assert.rejects(remove('/refuses'), /the server did not delete "Green tea": DELETE .+ answered 500/);
  await assert.rejects(remove('/nothing'), /nothing happened after a tap on "Delete" near "Green tea"/);
  await assert.rejects(remove('/odd'), /the page asks something after .+ none of its buttons is clearly the yes/);
  await assert.rejects(remove('/tab'), /a second tab at the same address does not show "Green tea".+ Add the steps/);
  await assert.rejects(remove('/tab', { steps: [{ tap: 'Archive' }] }), /at once/);
  await assert.rejects(remove('/asks', { gone: 'Oolong' }), /"Oolong" is not on this page/);
});

test('assertDeletes has to know what goes away', () => {
  assert.throws(() => normalizeStep({ assertDeletes: 'Delete' }), /assertDeletes needs gone/);
  assert.equal(normalizeStep({ assertDeletes: { text: 'Delete', near: 'Tea' } }).gone, 'Tea');
  assert.throws(() => normalizeStep({ assertDeletes: { text: 'Delete', gone: 'Tea', confirm: 3.5, steps: [] } }), /steps must be/);
  assert.throws(() => normalizeStep({ assertDeletes: { text: 'Delete', gone: 'Tea', confirm: [] } }), /confirm must be/);
});
