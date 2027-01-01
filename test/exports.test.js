import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { zip } from './helpers/zip.js';

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Desktop Chrome' }); });
after(() => driver?.stop());
const ROWS = [['Zoë Kühn', 'Tea, green', '$1,200.50', 'Jan 5, 2027', '00123'], ['Ada "Ace" Low', 'Mugs & more', '$80.00', 'Feb 11, 2027', '00124'], ['Max Roe', 'Pots', '$9.90', 'Mar 30, 2027', '00125']];
const RAW = [['Zoë Kühn', 'Tea, green', '1200.5', '2027-01-05T22:30:00Z', '00123'], ['Ada "Ace" Low', 'Mugs & more', '80', '2027-02-11T09:00:00Z', '00124'], ['Max Roe', 'Pots', '9.9', '2027-03-30T12:00:00Z', '00125']];
const quote = (cell) => (/[",\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell);
const csv = (rows, { head = ['Name', 'Goods', 'Price', 'Date', 'Number'], write = quote, mark = '\uFEFF' } = {}) => mark + [head, ...rows].map((row) => row.map(write).join(',')).join('\r\n');
const check = async (file, { name = 'orders.csv', after: below = '', rows = ROWS, ...step } = {}) => {
  const cell = (text) => text.replaceAll('&', '&amp;');
  const bytes = JSON.stringify([...Buffer.from(file)]);
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html lang="en"><title>Orders</title><h1>Orders</h1><button id="b">Export CSV</button>
    ${rows.length ? `<table><thead><tr><th>Name<th>Goods<th>Price<th>Date<th>Number<th>Actions</thead>${rows.map((row) => `<tr>${row.map((text) => `<td>${cell(text)}`).join('')}<td><button>Edit</button>`).join('')}</table>` : ''}${below}
    <script>b.onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([new Uint8Array(${bytes})])); a.download = '${name}'; a.click(); }</script>`)}`);
  try {
    return (await runStep(driver, normalizeStep({ assertExports: { text: 'Export CSV', timeout: 3000, ...step } }))).text;
  } catch (err) {
    return err.message;
  }
};
const WRONG = 'the file "orders.csv" is not what the page shows:\n';

test('a file that holds what the page shows passes', async () => {
  assert.equal(await check(csv(ROWS)), '"orders.csv" holds 3 rows, with all 3 of the page');
  assert.equal(await check(csv(RAW)), '"orders.csv" holds 3 rows, with all 3 of the page');
  // The sign that keeps a spreadsheet from running a cell is no other value.
  const sum = (rows, text) => rows.map((row, i) => (i ? row : row.with(1, text)));
  assert.equal(await check(csv(sum(RAW, "'=1+2")), { rows: sum(ROWS, '=1+2') }), '"orders.csv" holds 3 rows, with all 3 of the page');
  // More rows than the page, a title above, other heads in another order, and semicolons.
  const other = ['\uFEFFOrders of 2027;;', 'Date;Customer;Price', ...[...RAW, ['Ida Moe', '', '5', '2027-04-01', '']].map(([who, , price, date]) => `${date};"${who.replaceAll('"', '""')}";${price.replace('.', ',')}`)].join('\n');
  assert.equal(await check(other, { after: '<p>1–3 of 4</p><button>Next</button>' }), '"orders.csv" holds 4 rows, with all 3 of the page');
  assert.equal(await check(csv(RAW), { rows: [] }), '"orders.csv" holds 3 rows, with no table on the page to compare');
});

test('a file that breaks what it holds is found', async () => {
  assert.equal(await check(csv(ROWS.slice(0, 2).map(([a, b, , d, e]) => [a, b, '5', d, e]), { write: (cell) => cell.replaceAll('"', '') }), { rows: ROWS.slice(2), except: ['lacks', 'nothing of'] }), `${WRONG}line 2 (and 1 more) has 7 cells under 5 heads, so a cell was cut at a "," of its own. Put such cells in quotes`);
  assert.equal(await check(csv(RAW, { mark: '' })), `${WRONG}Excel shows "ZoÃ«" for "Zoë". Begin the file with a byte order mark (U+FEFF)`);
  assert.equal(await check(csv(RAW, { mark: '' }), { except: 'Excel' }), '"orders.csv" holds 3 rows, with all 3 of the page');
  assert.equal(await check(Buffer.from(csv(RAW, { mark: '' }), 'latin1')), `${WRONG}it is not written in UTF-8, so "Zoë" breaks in many programs`);
  assert.equal(await check(csv(RAW.map(([a, ...rest]) => [a.replaceAll('ë', 'Ã«').replaceAll('ü', 'Ã¼'), ...rest]))), `${WRONG}it says "ZoÃ« KÃ¼hn" for "Zoë Kühn", which was written in UTF-8 twice`);
  assert.equal(await check(csv(RAW.map(([a, b, ...rest]) => [a, b.replaceAll('&', '&amp;'), ...rest]))), `${WRONG}it says "Mugs &amp; more" for "Mugs & more". Write the text as it is, without the signs of HTML`);
  assert.equal(await check(csv(RAW).replace('Pots', '"Pots')), `${WRONG}the quote in line 4 never ends, so everything after it is one cell. Write a quote inside a cell twice`);
  assert.equal(await check(csv([...RAW, ['=HYPERLINK("http://x.example")', '-5', '+62 812', '', '']])), `${WRONG}a spreadsheet runs "=HYPERLINK("http://x.example")" in line 5 as a formula, which people can put there to attack others. Put a ' in front of it`);
  assert.equal(await check('<!doctype html><title>Sign in</title>'), `${WRONG}it holds a web page and no table, such as a sign-in or an error. Answer with the file, or with an error status`);
  assert.equal(await check(csv(RAW), { name: 'orders.data' }), 'the file "orders.data" is not what the page shows:\nits name does not end in .csv, so computers do not know what opens it');
});

test('a file that lacks or changes something is found', async () => {
  assert.equal(await check(csv(RAW.slice(0, 2))), `${WRONG}it lacks "Max Roe" of the 3 rows on the page`);
  assert.equal(await check(csv([])), `${WRONG}it holds no rows`);
  assert.equal(await check(csv(RAW.map((row, i) => (i ? row : row.with(2, '120.05'))))), `${WRONG}for "Zoë Kühn" it says "120.05" under "Price" where the page shows "$1,200.50"`);
  assert.equal(await check(csv(RAW.map((row, i) => (i ? row : row.with(4, '123'))))), `${WRONG}for "Zoë Kühn" it says "123" under "Number" where the page shows "00123"`);
  assert.equal(await check(csv(RAW), { after: '<button>Next</button>' }), `${WRONG}it holds only the 3 rows of this page, although there are more`);
  assert.equal(await check(csv([...RAW, ['Ida Moe', '', '5', '', '']]), { after: '<p>1–3 of 53</p>' }), `${WRONG}it holds 4 rows, and the page says that there are 53`);
  assert.equal(await check(csv([['a', 'b', 'c', 'd', 'e']])), `${WRONG}it holds nothing of what the table on the page shows`);
  assert.equal(await check('{"a":1}', { name: 'orders.json' }), '"orders.json" is no CSV or Excel file, and assertExports reads no other. Use download to see that it comes');
});

/** An Excel file as most programs write it: texts in a list of their own, and dates as numbers with a format. */
const book = (rows, { asText = false } = {}) => {
  const shared = [];
  const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  const cell = (value, at, line) => {
    const place = `r="${'ABCDE'[at]}${line}"`;
    if (line > 1 && at === 2 && !asText) return `<c ${place}><v>${value}</v></c>`;
    if (line > 1 && at === 3) return `<c ${place} s="1"><v>${Date.parse(value.slice(0, 10)) / 86_400_000 + 25_569}</v></c>`;
    return `<c ${place} t="s"><v>${shared.push(value) - 1}</v></c>`;
  };
  const lines = [['Name', 'Goods', 'Price', 'Date', 'Number'], ...rows].map((row, i) => `<row r="${i + 1}">${row.map((value, at) => cell(value, at, i + 1)).join('')}</row>`).join('');
  return zip([
    ['xl/workbook.xml', '<workbook><sheets><sheet name="Old" state="hidden" r:id="a"/><sheet name="Orders" r:id="b"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="a" Target="worksheets/old.xml"/><Relationship Id="b" Target="worksheets/orders.xml"/></Relationships>'],
    ['xl/styles.xml', '<styleSheet><numFmts><numFmt numFmtId="170" formatCode="dd/mm/yyyy"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="170"><alignment/></xf></cellXfs></styleSheet>'],
    ['xl/worksheets/orders.xml', `<worksheet><sheetData>${lines}</sheetData></worksheet>`, true],
    ['xl/sharedStrings.xml', `<sst>${shared.map((text) => `<si><t>${escape(text)}</t><rPh sb="0"><t>aid</t></rPh></si>`).join('')}</sst>`, true],
  ]);
};

test('an Excel file is compared too', async () => {
  const name = 'orders.xlsx';
  assert.equal(await check(book(RAW), { name }), '"orders.xlsx" holds 3 rows, with all 3 of the page');
  const wrong = 'the file "orders.xlsx" is not what the page shows:\n';
  assert.equal(await check(book(RAW.slice(1)), { name }), `${wrong}it lacks "Zoë Kühn" of the 3 rows on the page`);
  assert.equal(await check(book(RAW.map((row, i) => (i ? row : row.with(3, '2027-01-06')))), { name }), `${wrong}for "Zoë Kühn" it says "2027-01-06" under "Date" where the page shows "Jan 5, 2027"`);
  assert.equal(await check(book(ROWS.map((row, i) => row.with(3, RAW[i][3])), { asText: true }), { name }), `${wrong}Excel cannot add up "Price", since "$1,200.50" (and 2 more) is a text there. Write a number, and give the cell a format`);
  assert.match(await check(zip([['word/document.xml', '<document/>']]), { name: 'orders.docx' }), /^"orders.docx" is no CSV or Excel file/);
});
