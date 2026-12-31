import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { orderOf } from '../src/order.js';
import { runStep } from '../src/runner.js';

const order = (texts, language = 'en') => orderOf(texts.map((text) => ({ shown: text, by: text })), language);

test('columns in order are recognized, whatever they hold', () => {
  for (const [texts, language] of [
    [['$9.50', '$10.00', '$1,200.00']],
    [['9,50 €', '10,00 €', '1.200,00 €'], 'de'],
    [['-5', '0', '12%']],
    [['900 KB', '1.2 MB', '3 GB']],
    [['950', '1.2K', '3M']],
    [['1 day', '2 days', '10 days']],
    [['Dec 31, 2025', 'Jan 2, 2026', 'Feb 1, 2026']],
    [['31.12.2025', '02.01.2026', '01.02.2026'], 'de'],
    [['12/31/2025', '1/2/2026', '2/1/2026']],
    [['12/1/2026, 9:30 AM', '12/1/2026, 1:15 PM', '12/2/2026, 8:00 AM']],
    [['3 days ago', '2 hours ago', 'a minute ago']],
    [['apple', 'Élan', 'Zebra']],
    [['Ann 2', 'Ann 10', 'Ben']],
    [['Ann 10', 'Ann 2', 'Ben']],
    [['Öl', 'Zimt', 'zucker'], 'de'],
    [['Zimt', 'ärlig', 'öl'], 'sv'],
    [['1', '2', '3', '-', '']],
  ]) {
    assert.equal(order(texts, language).up, true, texts.join());
    assert.equal(order([...texts].reverse(), language).down, true, texts.join());
  }
});

test('columns in the wrong order say why', () => {
  assert.deepEqual(order(['1', '10', '9']), { kind: 'numbers', why: 'text', pair: ['10', '9'] });
  assert.equal(order(['$1,200.00', '$10.00', '$2.00', '$9.50']).why, 'text');
  assert.equal(order(['1.2 MB', '3 GB', '900 KB']).why, 'units');
  assert.equal(order(['Dec 31, 2025', 'Feb 1, 2026', 'Jan 2, 2026']).why, 'text');
  assert.equal(order(['01.02.2026', '02.01.2026', '15.01.2026', '31.12.2025'], 'de').why, 'text');
  assert.equal(order(['Zebra', 'apple', 'mint']).why, 'capitals');
  assert.equal(order(['mint', 'apple', 'zebra', 'berry']).why, 'none');
  assert.equal(order(['1', '', '2', '3']).why, 'empty');
  assert.equal(order(['a', 'a', 'b']).tooFew, true);
});

const teas = [['Mint', 9, '2026-02-01'], ['apple', 10, '2025-12-31'], ['Rose', 100, '2026-01-02'], ['Black', 25, '2026-01-20']];
/** A table with a compare function in its script, as many write it. */
const table = ({ compare, aria = true, third = false }) => `data:text/html,${encodeURIComponent(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Tea</title>
  <table><thead><tr><th colspan="2">Pick</th><th>Name</th><th>Price</th><th>Since</th></tr></thead><tbody></tbody></table>
  <script>
    const teas = ${JSON.stringify(teas)}, compare = ${compare};
    let by = -1, way = 0;
    const draw = () => {
      const rows = way ? [...teas].sort((a, b) => way * compare(a[by], b[by])) : teas;
      document.querySelector('tbody').innerHTML = rows.map(([name, price, since]) => '<tr><td>x</td><td>y</td><td>' + name + '</td><td>$' + price + '.00</td><td>' + new Date(since).toLocaleDateString('en-US', { timeZone: 'UTC', dateStyle: 'medium' }) + '</td></tr>').join('');
      document.querySelectorAll('th').forEach((th, i) => { if (${aria}) th.ariaSort = way && i === by + 1 ? (way > 0 ? 'ascending' : 'descending') : 'none'; });
    };
    document.querySelectorAll('th').forEach((th, i) => { th.onclick = () => setTimeout(() => { if (by !== i - 1) way = 0; by = i - 1; way = way === 1 ? -1 : way === -1 ? ${third ? 0 : 1} : 1; draw(); }, 150); });
    draw();
  </script>`)}`;

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Pixel 9' }); });
after(() => driver?.stop());
const check = async (page, step) => {
  await driver.open(page);
  try {
    return (await runStep(driver, normalizeStep({ assertSorts: step }))).text;
  } catch (err) {
    return err.message;
  }
};
const right = "(a, b) => typeof a === 'number' ? a - b : a.localeCompare(b)";

test('a table that sorts passes, both ways', async () => {
  for (const third of [false, true]) for (const head of ['Name', 'Price', 'Since']) assert.equal(await check(table({ compare: right, third }), head), '4 rows in order, both ways', head);
});

test('a table that sorts wrongly fails and says what to change', async () => {
  const asText = '(a, b) => String(a) < String(b) ? -1 : 1';
  assert.match(await check(table({ compare: asText }), 'Price'), /^the column "Price" does not sort as it should:\n"\$100\.00" stands right above "\$25\.00"\. It is sorted as text\. Compare the numbers themselves$/);
  assert.match(await check(table({ compare: asText }), 'Name'), /"Rose" stands right above "apple"\. Capital letters come before all others/);
  assert.match(await check(table({ compare: right, aria: false }), 'Price'), /screen readers do not say that it is sorted/);
  assert.equal(await check(table({ compare: right, aria: false }), { text: 'Price', except: ['screen readers'] }), '4 rows in order, both ways');
});

test('a head that is a link to the sorted page is followed', async () => {
  const server = createServer(({ url }, res) => {
    const down = url.endsWith('down');
    const prices = down ? [30, 20, 10] : url.endsWith('up') ? [10, 20, 30] : [20, 30, 10];
    res.setHeader('content-type', 'text/html');
    res.end(`<!doctype html><html lang="en"><table><thead><tr><th${url === '/' ? '' : ` aria-sort="${down ? 'desc' : 'asc'}ending"`}><a href="${url.endsWith('up') ? '/down' : '/up'}">Price</a>${url === '/' ? '' : '<div>1</div>'}</th></tr></thead><tbody>${prices.map((price) => `<tr><td>${price}</td></tr>`).join('')}</tbody></table></html>`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    assert.equal(await check(`http://127.0.0.1:${server.address().port}/`, 'Price'), '3 rows in order, both ways');
  } finally {
    server.close();
  }
});

test('without a column to sort, the step says so', async () => {
  assert.match(await check(table({ compare: '() => 0' }), { text: 'Price', timeout: '500ms' }), /nothing moves after a tap on it/);
  const inOrder = '<!doctype html><html lang="en"><table><tr><th>Price<tr><td>1<tr><td>2<tr><td>3</table>';
  assert.match(await check(`data:text/html,${inOrder}`, { text: 'Price', timeout: '500ms' }), /nothing moves after a tap on it$/);
  assert.match(await check('data:text/html,<button>Price</button>', 'Price'), /not the head of a column/);
  assert.match(await check('data:text/html,<table><tr><th>Price<tr><td>1<tr><td>2</table>', { text: 'Price', timeout: '500ms' }), /fewer than three different values/);
});
