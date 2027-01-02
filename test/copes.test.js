import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { changeData, changesFor, isInParts, judgeChange, LONG_NAME, MANY, withTotal } from '../src/copes.js';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const TEAS = { total: 3, teas: [{ id: 7, name: 'Assam', state: 'in_stock', price: 4.5, tags: ['black'] }, { id: 8, name: 'Sencha', state: 'in_stock', price: 6, tags: [] }, { id: 9, name: 'Rooibos', state: 'sold', price: 5, tags: ['red'] }] };

test('only what shows is changed, each list by itself and all texts at once', () => {
  const lines = ['3 teas', 'Assam', '4.5 euros', 'black', 'Sencha', '6 euros'];
  const of = (kinds) => changesFor(TEAS, kinds, lines);
  assert.deepEqual(of(['empty']), [{ kind: 'empty', path: 'teas', count: 3, weight: 3 }, { kind: 'empty', path: 'teas[].tags', count: 1, weight: 1 }]);
  assert.deepEqual(of(['long']), [{ kind: 'long', paths: ['teas[].name', 'teas[].tags[]'] }]);
  assert.deepEqual(of(['missing']).map(({ path }) => path), ['total', 'teas[].name', 'teas[].price', 'teas[].tags[]']);
  assert.deepEqual(changesFor([], ['empty', 'long', 'missing'], lines), []);
});

test('a change reaches every entry and leaves the rest', () => {
  assert.deepEqual(changeData(TEAS, { kind: 'empty', path: 'teas', count: 3 }), { total: 0, teas: [] });
  assert.deepEqual(withTotal({ data: [{ count: '63' }], page: 1, pageCount: 2 }, 25, 0), { data: [{ count: '0' }], page: 1, pageCount: 2 });
  assert.deepEqual(changeData(TEAS, { kind: 'missing', path: 'teas[].price' }).teas.map(({ name, price }) => [name, price]), [['Assam', null], ['Sencha', null], ['Rooibos', null]]);
  const long = changeData(TEAS, { kind: 'long', paths: ['teas[].name'] });
  assert.equal(long.teas[1].name, `Sencha ${LONG_NAME}`);
  assert.equal(long.teas[1].state, 'in_stock');
  assert.deepEqual(changeData(['a', 'b'], { kind: 'empty', path: '' }), []);
  // What stands where a name belongs can be an id.
  const byId = { teas: { 17: { name: 'Assam' }, 18: { name: 'Sencha' } } };
  assert.deepEqual(changesFor(byId, ['missing'], ['Assam']), [{ kind: 'missing', path: 'teas.*.name', weight: 1 }]);
  assert.deepEqual(changeData(byId, { kind: 'missing', path: 'teas.*.name' }), { teas: { 17: { name: null }, 18: { name: null } } });
});

test('a number of nothing says that there is nothing', () => {
  const look = (lines, more) => ({ lines, seen: new Set(lines.map((line) => line.replace(/\d+/g, '0'))), errors: [], misfits: [], ...more });
  const usual = look(['Teas', '3 teas', 'Assam', 'Sencha', 'Rooibos']);
  const change = { kind: 'empty', path: 'teas', count: 3, weight: 3 };
  assert.deepEqual(judgeChange(usual, look(['Teas', '0 teas']), change), []);
  assert.deepEqual(judgeChange(usual, look(['Teas', '3 teas']), change), [{ why: 'nothing says that there is nothing' }]);
  assert.deepEqual(judgeChange(usual, look(['Teas', '3 teas']), { ...change, count: 1 }), []);
  assert.deepEqual(judgeChange(usual, look(['Teas', '3 teas']), { ...change, count: 40 }), []);
});

test('a count of several for a single entry is found, and no other word behind a 1', () => {
  const look = (lines) => ({ lines, seen: new Set(), errors: [], misfits: [] });
  const judge = (before, now) => judgeChange(look([before]), look([now]), { kind: 'one', path: 'teas', count: 3, weight: 3 });
  assert.deepEqual(changeData(TEAS, { kind: 'one', path: 'teas', count: 3 }), { total: 1, teas: TEAS.teas.slice(0, 1) });
  for (const [before, now, part] of [['3 teas', '1 teas', '1 teas'], ['You have 3 new: 3 items', 'You have 1 new: 1 items', '1 items'], ['There are 3 people here', 'There are 1 people here', '1 people'], ['3 are left', '1 are left', '1 are']]) assert.deepEqual(judge(before, now), [{ why: `the page counts "${part}"`, text: now }]);
  for (const [before, now] of [['3 teas', '1 tea'], ['3 series', '1 series'], ['3 buses', '1 bus'], ['Oolong', '1 items'], ['1 items', '1 items'], ['Version 3.3 has', 'Version 3.1 has'], ['3 tea(s)', '1 tea(s)']]) assert.deepEqual(judge(before, now), [], now);
});

/** `draw` makes the page out of the answer, `data`. */
const page = (draw, style = '') => `<!doctype html><html lang="en"><title>Teas</title><meta name="viewport" content="width=device-width"><style>${style}</style><h1>Tea shop</h1><div id="app">Loading</div><script>
  fetch('/api/teas?at=' + Date.now()).then((answer) => answer.json()).then((data) => { const { teas, total } = data; ${draw} });
</script>`;
const LIST = "app.innerHTML = teas.map((tea) => '<p>' + tea.name + '</p><p>' + (tea.price === null ? 'Price on request' : tea.price.toFixed(2)) + '</p>').join('')";
const PAGES = {
  '/right': page(`${LIST} || 'No teas yet'`),
  '/silent': page(LIST),
  '/counts': page(`${LIST} || 'No teas yet'; app.append(total + ' teas')`),
  '/breaks': page("app.innerHTML = '<p>Try ' + teas[0].name + '</p>' + teas.map((tea) => '<p>' + tea.name + '</p>').join('');"),
  '/wide': page(`${LIST} || 'No teas yet'`, 'p { white-space: nowrap; font-size: 40px }'),
  '/slip': page("app.innerHTML = teas.map((tea) => '<p>' + tea.name + '</p><p>' + tea.price + ' euros</p>').join('') || 'No teas yet'"),
  '/slow': page(`${LIST}; for (const at of app.children) { const until = performance.now() + 1.5; while (performance.now() < until); }`),
  '/first': page(`data.teas = teas.slice(0, 50); ${LIST.replace('teas.map', 'data.teas.map')}`),
  '/parts': page(LIST).replace('/api/teas?at=', '/api/teas?limit=3&at='),
  '/plain': '<!doctype html><title>Tea</title><p>Tea',
};
let server;
let base;
let driver;
let asked = 0;
before(async () => {
  server = createServer(({ url }, res) => {
    const path = url.split('?')[0];
    if (path === '/api/teas') asked++;
    res.writeHead(200, { 'content-type': path === '/api/teas' ? 'application/json' : 'text/html' }).end(path === '/api/teas' ? JSON.stringify(TEAS) : PAGES[path] ?? '');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.close();
});
const check = async (path, step = 'assertCopes') => {
  await driver.open(base + path);
  try {
    return (await runStep(driver, normalizeStep(step), {})).text;
  } catch (err) {
    return err.message.replaceAll(base, '');
  }
};

test('a page that copes passes, and its server is asked no more than for one more visit', async () => {
  asked = 0;
  assert.equal(await check('/right'), 'tried 4 changes of its data');
  assert.equal(asked, 2);
  assert.equal(await check('/right', { assertCopes: { with: ['missing'] } }), 'the page does not cope with other data than today:\nGET /api/teas without a value in teas[].name: the page shows "null"');
  assert.equal(await check('/plain'), 'the page asks for no data while it loads');
});

test('a page that breaks, says nothing or gets too wide is told with the data that does it', async () => {
  assert.match(await check('/silent'), /:\nGET \/api\/teas with an empty list in teas: nothing says that there is nothing$/);
  assert.match(await check('/breaks'), /:\nGET \/api\/teas with an empty list in teas: a script of the page breaks: Cannot read properties of undefined \(reading 'name'\)$|the page goes on loading: Cannot read/);
  assert.match(await check('/counts'), /with one entry in teas: the page counts "1 teas"/);
  assert.match(await check('/wide'), /:\nGET \/api\/teas with long texts: .*Wolfeschlegel.*so the page scrolls sideways/);
  assert.match(await check('/slip', { assertCopes: 'missing' }), /without a value in teas\[\]\.price: the page shows "null" in "null euros"/);
  assert.equal(await check('/silent', { assertCopes: { except: 'nothing says' } }), 'tried 4 changes of its data');
});

test('a list of thousands of entries gets ids of its own, and only where the server sends it whole', () => {
  const [change] = changesFor(TEAS, ['many'], ['Assam', 'Sencha', 'Rooibos', 'black']);
  assert.deepEqual(change, { kind: 'many', path: 'teas', count: 3, weight: 4 });
  const { total, teas } = changeData(TEAS, change);
  assert.equal(total, MANY);
  assert.equal(teas.length, MANY);
  assert.equal(new Set(teas.map(({ id }) => id)).size, MANY);
  assert.deepEqual(teas.slice(0, 3), TEAS.teas);
  assert.equal(teas[4].name, 'Sencha');
  const url = 'https://tea.example/api/teas';
  assert.equal(isInParts({ url }, TEAS), false);
  assert.equal(isInParts({ url, body: '{"query":"{ teas { name } }","variables":{"shop":1}}' }, TEAS), false);
  assert.equal(isInParts({ url: `${url}?per_page=20` }, TEAS), true);
  assert.equal(isInParts({ url, body: '{"query":"query","variables":{"first":20}}' }, TEAS), true);
  assert.equal(isInParts({ url }, { ...TEAS, nextCursor: 'x' }), true);
  assert.equal(isInParts({ url }, { ...TEAS, total: 80 }), true);
});

test('a page that stands still with thousands of entries is found', async () => {
  const many = { assertCopes: 'many' };
  assert.match(await check('/slow', many), /:\nGET \/api\/teas with 2000 entries in teas: the page stands still for \d\.\d seconds and makes \d+ elements\. Show some at a time/);
  assert.equal(await check('/right', many), 'tried 1 change of its data');
  assert.equal(await check('/first', many), 'tried 1 change of its data');
  assert.equal(await check('/parts', many), 'the server sends its lists in parts, so none gets long');
});

test('with takes only the kinds that there are', () => {
  assert.deepEqual(normalizeStep({ assertCopes: 'long' }).with, ['long']);
  assert.throws(() => normalizeStep({ assertCopes: 'short' }), /with must be empty, long, one, missing, many, or a list of them/);
});
