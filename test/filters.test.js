import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { judgeFilter, narrowedList, sameList } from '../src/pages.js';
import { runStep } from '../src/runner.js';

const entry = (text, mark = '') => ({ text, mark });

test('a filter is judged by what each entry holds', () => {
  const before = ['Sencha Green', 'Assam Black', 'Gyokuro Green'].map((text) => entry(text));
  const judge = (after, texts = ['green'], numbers) => {
    const { wrong, missing, hasMore } = judgeFilter({ before, after: after.map((text) => entry(text)), numbers }, texts);
    return [wrong.map(({ text }) => text).join(), missing.map(({ text }) => text).join(), hasMore];
  };
  assert.deepEqual(judge(['Sencha Green', 'Gyokuro Green']), ['', '', false]);
  assert.deepEqual(judge(['Sencha Green', 'Assam Black']), ['Assam Black', 'Gyokuro Green', false]);
  assert.deepEqual(judge(['Sencha Green'], ['green'], [[1, 1, 12]]), ['', '', true], 'the others can stand on the next page');
  assert.equal(judgeFilter({ before, after: before.slice(0, 1), numbers: [[1, 3]], earlier: [[3]] }, ['green']).missing.length, 1, 'a number that stood there before counts all entries');
  assert.deepEqual(judge(['Sencha Green', 'Assam Black', 'Gyokuro Green'], ['green', 'black']), ['', '', true]);
  assert.deepEqual(judgeFilter({ before: [], after: [{ ...entry('Ada'), pictures: 'Yes' }] }, ['yes']).wrong, [], 'a picture says it as well');
  assert.deepEqual(judge([]), ['', 'Sencha Green,Gyokuro Green', false]);
});

test('the list that a filter narrows is neither the box around it nor a row in it', () => {
  const list = (place, ...texts) => ({ place, entries: texts.map((text) => ({ text, mark: '' })) });
  const teas = ['Sencha Green', 'Assam Black', 'Matcha Green', 'Keemun Black', 'Bancha Green', 'Lapsang Black'];
  const fewer = teas.slice(0, 3);
  const boxed = (rows) => [list('BODY0', 'Green', rows.join(' ')), list('#chips', 'Green'), list('#teas', ...rows)];
  assert.equal(narrowedList(boxed(teas), boxed(fewer)), '#teas');
  const table = (rows) => [list('TBODY0', ...rows), ...rows.map((row, i) => list(`TBODY0 TR${i}`, ...row.split(' ')))];
  assert.equal(narrowedList(table(teas), table(teas.filter((tea) => tea !== 'Assam Black'))), 'TBODY0');
  assert.equal(narrowedList(table(teas), table(teas.slice(0, 5))), 'TBODY0');
  assert.equal(narrowedList(table(teas), table(teas)), undefined);
});

test('a list is found again after something above it moved it', () => {
  const old = [entry('Sencha Green'), entry('Assam Black')];
  assert.deepEqual(sameList(old, [{ place: 'UL0', entries: [entry('Green x')] }, { place: 'UL1', entries: [entry('Sencha Green')] }], 'UL0'), [entry('Sencha Green')]);
  assert.deepEqual(sameList(old, [], 'UL0'), []);
});

const TEAS = [['Sencha', 'Green'], ['Assam', 'Black'], ['Gyokuro', 'Green'], ['Darjeeling', 'Black'], ['Matcha', 'Green'], ['Keemun', 'Black'], ['Bancha', 'Green']];
/** A shop whose filter keeps what \`fits\`. `more` is what else happens then. */
const shop = (fits, { more = '', size = 20 } = {}) => `<!doctype html><title>Teas</title><nav><a href="/">Home</a> <a href="/">Shop</a></nav><h1>Teas</h1>
  <div><button id="all">All kinds</button> <button id="green">Only green</button> <button id="next">Next</button></div><ul id="teas"></ul><p id="none"></p><script>
  const all = ${JSON.stringify(TEAS)};
  let shown = all, from = 0;
  const draw = () => {
    const part = shown.slice(from, from + ${size});
    teas.innerHTML = part.map(([name, kind]) => '<li><b>' + name + '</b> <i>' + kind + '</i></li>').join('');
    none.textContent = part.length ? '' : 'No teas';
  };
  next.onclick = () => { from += ${size}; draw(); };
  green.onclick = () => setTimeout(() => { shown = all.filter(([name, kind]) => ${fits}); ${more}; draw(); }, 200);
  draw();
</script>`;
const PAGES = new Map(Object.entries({
  '/right': shop("kind === 'Green'"),
  '/one': shop("name === 'Matcha'"),
  '/chip': shop("kind === 'Green'", { more: "document.querySelector('div').insertAdjacentHTML('beforebegin', '<div><span>Green</span> <button>x</button></div>'); teas.removeAttribute('id'); globalThis.teas = document.querySelector('ul')" }),
  '/wrong': shop("kind === 'Green' || name === 'Keemun'"),
  '/misses': shop("kind === 'Green' && name !== 'Bancha'"),
  '/stays': shop("kind === 'Green'", { size: 4 }),
  '/first': shop("kind === 'Green'", { size: 4, more: 'from = 0' }),
  '/nothing': shop('true'),
}));
let server;
let base;
let driver;
before(async () => {
  server = createServer(({ url }, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(PAGES.get(url) ?? ''));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.close();
});
const run = (step) => runStep(driver, normalizeStep(step));
const filter = async (path, { first, ...more } = {}) => {
  await run({ open: base + path });
  if (first) await run(first);
  return (await run({ assertFilters: { steps: [{ tap: 'Only green' }], shows: 'Green', ...more } })).text;
};

test('assertFilters passes a filter that shows all that fits and nothing else', async () => {
  assert.equal(await filter('/right'), '4 of 7 entries show, and all hold "Green"');
  assert.equal(await filter('/chip'), '4 of 7 entries show, and all hold "Green"');
  assert.equal(await filter('/first', { first: { tap: 'Next' } }), '4 entries show, and all hold "Green". The list goes on, so entries that are missing were not looked for');
});

test('assertFilters names what does not fit and what is gone', async () => {
  await assert.rejects(filter('/wrong'), { message: 'the filter is not right:\n"Keemun Black" shows, and does not hold "Green"' });
  assert.match(await filter('/wrong', { except: ['Keemun'] }), /^5 of 7 entries show/);
  await assert.rejects(filter('/misses'), { message: 'the filter is not right:\n"Bancha Green" holds "Green", showed before, and is gone' });
  await assert.rejects(filter('/one'), /"Sencha Green" holds "Green", showed before, and is gone\n"Gyokuro Green"/);
  await assert.rejects(filter('/stays', { first: { tap: 'Next' } }), /is gone/);
  await assert.rejects(filter('/nothing'), /no list on the page changes with these steps/);
});

test('assertFilters needs steps, and a text that fits', () => {
  assert.throws(() => normalizeStep({ assertFilters: [{ tap: 'Green' }] }), /assertFilters needs shows/);
  assert.throws(() => normalizeStep({ assertFilters: { shows: 'Green' } }), /assertFilters needs the steps/);
  assert.throws(() => normalizeStep({ assertFilters: { steps: [{ open: '/' }], shows: 'Green' } }), /assertFilters cannot take open/);
  assert.deepEqual(normalizeStep({ assertFilters: { steps: [{ tap: 'Cheap' }], shows: [1, 'two'] } }).shows, ['1', 'two']);
});
