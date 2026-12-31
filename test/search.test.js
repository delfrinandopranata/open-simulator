import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { foundLines, saysNothingFound } from '../src/search.js';

test('proposals that repeat what is on the page behind them count', () => {
  assert.deepEqual(foundLines('tea', ['Green tea', 'Black tea', 'Green tea'], ['Green tea', 'Black tea']), ['Green tea']);
});

test('lines that only repeat what was typed are no results', () => {
  assert.deepEqual(foundLines('tea', ['Tea shop', 'Green tea', '2 results for "tea"', 'tea'], ['Tea shop', '0 results for "zqxjkv"', 'Nothing']), ['Green tea', 'tea']);
  assert.deepEqual(foundLines('café', ['Cafe au lait', 'café'], ['zqxjkv', 'Nothing']), ['Cafe au lait']);
});

test('what says that nothing was found can stay once the field is empty, or be left from the last visit', () => {
  const nowhere = ['Teas', 'Nothing found'];
  assert.ok(saysNothingFound(nowhere, { before: ['Teas'], empty: ['Teas', 'Nothing found'], hits: ['Teas', 'Green tea'] }));
  assert.ok(saysNothingFound(nowhere, { before: ['Teas', 'Nothing found'], empty: ['Teas'], hits: ['Teas', 'Green tea'] }));
  assert.ok(!saysNothingFound(['Teas'], { before: ['Teas'], empty: ['Teas'], hits: ['Teas', 'Green tea'] }));
});

const NAMES = ['Green tea', 'Jasmine tea', 'Rosé', 'Coffee'];
const RIGHT = "const fold = (s) => s.normalize('NFD').replace(/\\p{M}/gu, '').toLowerCase().trim(); return fold(name).includes(fold(typed));";
const head = '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Teas</title><h1>Tea shop</h1>';
/** Searches while somebody types, after a short rest. `fits` is the script that compares, `none` what shows without a result. */
const live = ({ fits = RIGHT, none = 'No teas', clear = '' } = {}) => `data:text/html;charset=utf-8,${encodeURIComponent(`${head}<input type="search" placeholder="Search"><ul data-none="${none}"></ul><script>
  const names = ${JSON.stringify(NAMES)}, fits = (name, typed) => { ${fits} };
  const list = document.querySelector('ul'), field = document.querySelector('input');
  const draw = () => { ${clear} const found = names.filter((name) => fits(name, field.value)); list.innerHTML = found.map((name) => '<li>' + name + '</li>').join('') || list.dataset.none; };
  let timer;
  field.oninput = () => { clearTimeout(timer); timer = setTimeout(draw, 300); };
  draw();
</script>`)}`;

let driver;
let server;
let site;
before(async () => {
  driver = await createDriver('browser', { device: 'Pixel 9' });
  server = createServer(({ url }, res) => {
    const { pathname, searchParams } = new URL(url, 'http://localhost');
    const typed = searchParams.get('q') ?? '';
    res.setHeader('content-type', 'text/html; charset=utf-8');
    if (pathname === '/broken' && typed === '(') return res.writeHead(500).end('Internal error');
    const found = NAMES.filter((name) => typed && name.toLowerCase().includes(pathname === '/broken' ? typed : typed.trim().toLowerCase()));
    res.end(`${head}<form><label>Search <input name="q" id="q"></label></form><p id="says"></p><ul>${found.map((name) => `<li>${name}</li>`).join('')}</ul>
      <script>q.value = new URLSearchParams(location.search).get('q'); if (q.value) says.textContent = '${found.length} results for ' + q.value;</script>`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  site = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await driver?.stop();
  server?.close();
});
const check = async (page, step) => {
  await driver.open(page);
  try {
    return (await runStep(driver, normalizeStep({ assertSearch: { into: 'Search', ...step } }))).text;
  } catch (err) {
    return err.message;
  }
};

test('a search that finds a word however it is written passes', async () => {
  assert.equal(await check(live(), { text: 'tea' }), 'finds 2 entries for "tea" in 3 ways of writing it');
  assert.equal(await driver.page.inputValue('input'), '', 'the last search is not left for the next step');
  assert.equal(await check(live(), { text: 'Rosé' }), 'finds 1 entry for "Rosé" in 4 ways of writing it');
  assert.equal(await check(`${site}/shop`, { text: 'Jasmine' }), 'finds 1 entry for "Jasmine" in 3 ways of writing it');
});

test('a search that misses some ways to write a word says which', async () => {
  const strict = await check(live({ fits: 'return new RegExp(typed).test(name);' }), { text: 'Rosé' });
  assert.match(strict, /^the search in "Search" is not right:\n"Rosé" is not found in small letters\n"Rosé" is not found with a space after it, as phone keyboards add one\n"Rosé" is not found without the accents\n"\(" breaks the search: error in the page: .*Invalid regular expression/);
  assert.match(await check(`${site}/broken`, { text: 'tea' }), /"tea" is not found in capital letters\n"tea" is not found with a space.*\n"\(" breaks the search: the server answered 500$/);
});

test('a search without a result, and an emptied field, are looked at too', async () => {
  assert.match(await check(live({ none: '' }), { text: 'Jasmine' }), /:\nnothing says so when there is no result$/);
  assert.equal(await check(live({ none: '' }), { text: 'Jasmine', except: ['no result'] }), 'finds 1 entry for "Jasmine" in 3 ways of writing it');
  assert.match(await check(live({ clear: "if (!field.value) return;" }).replace(encodeURIComponent("  draw();\n<"), encodeURIComponent("  list.innerHTML = names.map((name) => '<li>' + name + '</li>').join('');\n<")), { text: 'Jasmine' }), /when the field is empty again, "Green tea" and 2 more from before the search do not come back/);
});

test('a field that searches nothing is named', async () => {
  assert.match(await check(`data:text/html;charset=utf-8,${encodeURIComponent(`${head}<input placeholder="Search">`)}`, { text: 'tea' }), /^nothing changes when "tea" is typed into "Search"/);
  assert.match(await check(live(), { text: 'Cocoa' }), /^the search does not find "Cocoa"/);
  assert.throws(() => normalizeStep({ assertSearch: 'tea' }), /assertSearch needs text, something that the search finds, and into/);
});
