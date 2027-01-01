import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { amountsIn, judgeSum, sumsIn } from '../src/adds-up.js';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const shown = (text) => amountsIn(text).map((one) => one.shown);
const sum = (total, parts, language = 'en', offBy) => judgeSum({ total: amountsIn(total)[0], parts: parts.map((part) => ({ amount: amountsIn(part)[0] })) }, language, offBy);

test('amounts are found in the texts of shops', () => {
  assert.deepEqual(shown('2 × $4.50'), ['2', '$4.50']);
  assert.deepEqual(shown('Total (3 items): 1.234,50 €'), ['1.234,50 €']);
  assert.deepEqual(shown('Tax (10%) 19% Rp 25.000 Rp 5.000'), ['Rp 25.000', 'Rp 5.000']);
  assert.deepEqual(shown('-$5.00 ($3.00) −2 €'), ['-$5.00', '-$3.00', '-2 €']);
  assert.deepEqual(shown('Oolong B12'), []);
});

test('sums are counted in the smallest coin, in the way that the page writes them', () => {
  assert.equal(sum('$0.30', ['$0.10', '$0.20']).isRight, true);
  assert.equal(sum('1.234,50 €', ['1.200,00 €', '34,50 €'], 'de').isRight, true);
  assert.equal(sum('Rp 75.000', ['Rp 25.000', 'Rp 50.000'], 'id').isRight, true);
  assert.equal(sum('$1,234.50', ['$1,200.00', '$34.50'], 'xx-none-').isRight, true);
  const off = sum('$10.01', ['$3.33', '$6.67']);
  assert.deepEqual([off.isRight, off.sum, off.off, off.isMore, off.isRounding], [false, '10.00', '0.01', true, true]);
  assert.equal(sum('$10.01', ['$3.33', '$6.67'], 'en', 0.01).isRight, true);
  assert.deepEqual(sum('$3', ['$1', '€2']).currencies, ['$', '€']);
  assert.deepEqual(sum('USD 3', ['$1', '$2']).currencies, []);
  assert.equal(sum('2.000,00 €', ['1.200,00 €', '34,50 €'], 'de').sum, '1.234,50');
});

const page = (body) => `<!doctype html><html lang="en"><title>Cart</title><meta name="viewport" content="width=device-width"><style>.row{display:flex;justify-content:space-between}</style><h1>Cart</h1>${body}</html>`;
const table = (total, late) => page(`<table><thead><tr><th>Tea</th><th>Quantity</th><th>Price</th></tr></thead>
<tbody><tr><td>Sencha 2</td><td><input value="2" size="2"></td><td><s>$9.00</s> $4.50</td></tr><tr><td>Assam</td><td>1</td><td>$3.25</td></tr></tbody>
<tfoot><tr><td>Total</td><td>3</td><td id="total">${late ? '...' : total}</td></tr></tfoot></table>${late ? `<script>setTimeout(() => { document.querySelector('#total').textContent = '${total}'; }, 900);</script>` : ''}`);
const cart = (total) => page(`<ul><li><b>Green tea</b><p>2 × $4.50</p><p>$9.00</p></li><li><b>Assam</b><p>1 × $3.25</p><p>$3.25</p><small>7 left</small></li></ul>
<div class="row"><span>Subtotal (2 items)</span><span>$12.25</span></div><div class="row"><span>Discount</span><span>$2.25</span></div><div class="row"><span>Shipping</span><span>Free</span></div><div class="row"><span>Tax (10%)</span><span>$1.00</span></div>
<div class="row"><strong>Total</strong><strong>${total}</strong></div>`);

const figures = page(`<div style="display:flex;gap:80px"><div><div>Income</div><div>$500</div></div><div><div>Costs</div><div>$320</div></div><div><div>Profit</div><div>$180</div></div><p>9 new</p></div>
<div style="display:flex;gap:9px"><b>$700</b><span>Funds</span></div><div style="display:flex;gap:9px"><b>-$200</b><span>Spent</span></div><div>Left:</div><div style="font-size:30px">$500</div>`);

const lines = page(`<ul><li>All <b>$12</b></li><li>Cash <b>$5</b></li><li>Bank <b>$7</b></li></ul><ol><li>Milk <b>$2</b></li><li>Eggs <b>$3</b></li><li>Sum <b>$5</b></li></ol><p>Milk <b>$90</b></p>`);

let server;
let base;
let driver;
before(async () => {
  const pages = new Map([['/table', table('$12.25')], ['/unit', table('$7.75')], ['/late', table('$12.25', true)], ['/cart', cart('$11.00')], ['/off', cart('$11.10')], ['/figures', figures], ['/lines', lines], ['/summary', page(['Subtotal (2 items)|$12.25', 'Shipping|$3.00', 'Tax (10%)|$1.53', 'Total|$16.78'].map((line) => `<div class="row"><span>${line.split('|').join('</span><span>')}</span></div>`).join(''))]]);
  server = createServer((req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(pages.get(req.url) ?? '');
  }).listen(0);
  await new Promise((done) => server.once('listening', done));
  base = `http://localhost:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server.closeAllConnections();
  server.close();
});
const run = async (path, step) => {
  await runStep(driver, normalizeStep({ open: base + path }));
  return runStep(driver, normalizeStep({ assertAddsUp: step }));
};

test('assertAddsUp adds up a column, also with how many of each', async () => {
  assert.match((await run('/table', { text: 'Total', of: 'Price', times: 'Quantity' })).text, /^\$4\.50 × 2 \+ \$3\.25 × 1 = \$12\.25$/);
  assert.match((await run('/unit', { text: 'Total', of: 'Price' })).text, /^\$4\.50 \+ \$3\.25 = \$7\.75$/);
  assert.match((await run('/late', { text: 'Total', of: 'Price', times: 'Quantity' })).text, /= \$12\.25$/);
});

test('assertAddsUp adds up names and the entries of a cart', async () => {
  assert.match((await run('/cart', { text: 'Subtotal', of: { list: 'Green tea' } })).text, /^\$9\.00 \+ \$3\.25 = \$12\.25$/);
  assert.match((await run('/cart', { text: 'Total', of: ['Subtotal', 'Shipping', 'Tax'], minus: 'Discount' })).text, /^\$12\.25 \+ Free \+ \$1\.00 - \$2\.25 = \$11\.00$/);
});

test('assertAddsUp finds amounts below their names, and before them', async () => {
  assert.match((await run('/figures', { text: 'Profit', of: ['Income'], minus: 'Costs' })).text, /^\$500 - \$320 = \$180$/);
  assert.match((await run('/figures', { text: 'Left', of: ['Funds', 'Spent'] })).text, /^\$700 - \$200 = \$500$/);
});

test('a total can be the first line or the last one of its list', async () => {
  assert.match((await run('/lines', { text: 'All', of: { list: 'Bank' } })).text, /^\$5 \+ \$7 = \$12$/);
  assert.match((await run('/lines', { text: 'Sum', of: { list: 'Milk' } })).text, /^\$2 \+ \$3 = \$5$/);
  assert.match((await run('/lines', { text: 'Sum', of: ['Milk', 'Eggs'] })).text, /^\$2 \+ \$3 = \$5$/);
});

test('assertAddsUp says how much a total is off, and what it does not find', async () => {
  const timeout = 300;
  await assert.rejects(run('/off', { text: 'Total', of: ['Subtotal', 'Tax'], minus: 'Discount', timeout }), /do not add up to "Total":\n\$12\.25 \+ \$1\.00 - \$2\.25 = 11\.00, but "Total" shows \$11\.10, which is 0\.10 too much$/);
  await assert.rejects(run('/off', { text: 'Total', of: ['Tip'], timeout }), /"Tip" is not on the page/);
  await assert.rejects(run('/off', { text: 'Total', of: 'Weight', timeout }), /no column "Weight" is on the page/);
  await assert.rejects(run('/off', { text: 'Total', of: { list: 'Coffee' }, timeout }), /no list with "Coffee"/);
});

test('the sums of a page are found, and only those that are right', async () => {
  const sums = async (path) => {
    await runStep(driver, normalizeStep({ open: base + path }));
    return sumsIn(await driver.textsNow());
  };
  assert.deepEqual(await sums('/table'), [{ text: 'Total', of: 'Price', times: 'Quantity' }]);
  assert.deepEqual(await sums('/unit'), [{ text: 'Total', of: 'Price' }]);
  assert.deepEqual(await sums('/summary'), [{ text: 'Total', of: ['Subtotal', 'Shipping', 'Tax'] }]);
  assert.deepEqual(await sums('/cart'), [{ text: 'Total', of: ['Subtotal', 'Shipping', 'Tax'], minus: ['Discount'] }]);
  assert.deepEqual(await sums('/off'), []);
});

test('assertAddsUp needs a total and what it adds up', () => {
  assert.throws(() => normalizeStep({ assertAddsUp: 'Total' }), /needs of/);
  assert.throws(() => normalizeStep({ assertAddsUp: { text: 'Total', of: ['Tax'], times: 'Quantity' } }), /times must be/);
  assert.throws(() => normalizeStep({ assertAddsUp: { text: 'Total', of: 'Price', offBy: -1 } }), /offBy must be/);
});
