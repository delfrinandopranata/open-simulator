import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { judgeShared } from '../src/shareable.js';

/** A list with a filter and a search. `keep` is what its script does with a choice, and `read` where it takes one from at the start. */
const shop = ({ keep = "history.pushState({}, '', '?' + chosen)", read = 'new URLSearchParams(location.search)', fill = 'true' } = {}) => `<!doctype html><html lang="en"><title>Teas</title><meta name="viewport" content="width=device-width"><h1>Teas</h1>
<input type="search" aria-label="Search"><button id="green">Green</button><button id="same">Same</button><p id="title"></p><ul></ul><script>
const TEAS = [['Sencha', 'green'], ['Matcha', 'green'], ['Assam', 'black'], ['Darjeeling', 'black']];
const field = document.querySelector('input');
let chosen = ${read};
const draw = () => {
  const color = chosen.get('color'), word = chosen.get('q') ?? '';
  document.querySelector('#title').textContent = color ? 'Only ' + color + ' teas' : 'All teas';
  document.querySelector('ul').replaceChildren(...TEAS.filter(([name, kind]) => (!color || kind === color) && name.toLowerCase().includes(word)).map(([name]) => Object.assign(document.createElement('li'), { textContent: name })));
};
const choose = (name, value) => { chosen.set(name, value); draw(); ${keep}; };
document.querySelector('#green').onclick = () => choose('color', 'green');
field.oninput = () => choose('q', field.value.toLowerCase());
if (${fill}) field.value = chosen.get('q') ?? '';
draw();</script></html>`;
const PAGES = new Map([
  ['/right', shop()],
  ['/same', shop({ keep: '' })],
  ['/ignores', shop({ read: 'new URLSearchParams()' })],
  ['/blank', shop({ fill: 'false' })],
  ['/session', shop({ keep: "history.pushState({}, '', '?chosen'); sessionStorage.setItem('chosen', String(chosen))", read: "new URLSearchParams(sessionStorage.getItem('chosen') ?? '')" })],
]);
let server, home, driver;
before(async () => {
  server = createServer((req, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(PAGES.get(req.url.split('?')[0]) ?? ''));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.closeAllConnections();
  server?.close();
});
const GREEN = [{ tap: { text: 'Green', exact: true } }];
const SEARCH = [{ type: { text: 'Ma', into: 'Search' } }];
const run = async (path, steps, more = {}) => {
  await driver.open(`${home}${path}`);
  return runStep(driver, normalizeStep({ assertShareable: { steps, timeout: 2_000, ...more } }));
};

test('assertShareable passes where the address holds what was chosen', async () => {
  assert.match((await run('/right', GREEN)).text, /\/right\?color=green shows the same to somebody else$/);
  assert.match(await driver.page.evaluate(() => document.body.innerText), /Only green teas/, 'the page stays as chosen');
  assert.match((await run('/right', SEARCH)).text, /\/right\?q=.* shows the same/);
});

test('assertShareable finds a choice that is not in the address', async () => {
  await assert.rejects(run('/same', GREEN), /the address stays http:.*\/same after these steps/);
});

test('assertShareable finds an address that the page does not read', async () => {
  await assert.rejects(run('/ignores', GREEN), /somebody else who opens http:.*\/ignores\?color=green does not see the same:\n"Only green teas" is missing\n"All teas" shows, although it was gone after the choice\n"Assam" shows/);
  await assert.rejects(run('/session', GREEN), /"Only green teas" is missing/);
  await assert.rejects(run('/blank', SEARCH), /"Search" holds nothing, and not "•••"$/);
  assert.match((await run('/blank', SEARCH, { except: '"Search"' })).text, /shows the same/);
});

test('assertShareable says when nothing was chosen', async () => {
  await assert.rejects(run('/right', [{ tap: 'Same' }], { timeout: 1_000 }), /these steps change nothing that people see/);
  assert.throws(() => normalizeStep({ assertShareable: [{ open: 'x.example' }] }), /cannot take open/);
  assert.throws(() => normalizeStep({ assertShareable: [] }), /needs the steps that choose something/);
});

test('numbers that run on are no difference', () => {
  const page = (...lines) => ({ lines, fields: [] });
  assert.deepEqual(judgeShared(page('All', 'Seen 1 minute ago'), page('Green', 'Seen 2 minutes ago'), page('Green', 'Seen 5 minutes ago')), { missing: [], back: [], fields: [] });
});
