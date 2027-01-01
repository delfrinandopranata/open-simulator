import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import { oneForEach, parseFlow } from '../src/flow.js';
import { readRows } from '../src/rows.js';
import { flowSchema } from '../src/schema.js';

const bin = fileURLToPath(new URL('../bin/open-simulator.js', import.meta.url));
const newDir = () => mkdtempSync(join(tmpdir(), 'os-rows-'));
const fileOf = (name, text) => {
  const file = join(newDir(), name);
  writeFileSync(file, text);
  return file;
};

test('tables are read as programs write them', () => {
  const rows = (text) => readRows(fileOf('a.csv', text));
  assert.deepEqual(rows('name,says\nAda,"Hello, ""you"""\n\nBen,"two\nlines"\n'), [{ name: 'Ada', says: 'Hello, "you"' }, { name: 'Ben', says: 'two\nlines' }]);
  // Excel: a mark at the start, semicolons, and the line ends of Windows.
  assert.deepEqual(rows('\uFEFFname; price \r\nTea;1,50\r\n'), [{ name: 'Tea', price: '1,50' }]);
  assert.deepEqual(rows('a\tb\n1\t\n'), [{ a: '1', b: '' }]);
  assert.deepEqual(rows('name\nAda\n5" nail\n'), [{ name: 'Ada' }, { name: '5" nail' }]);
  assert.throws(() => rows('a,b\n1,2\n1\n'), /row 2 has 1 cells, and the first line names 2 columns/);
  assert.throws(() => rows('a,a\n1,2\n'), /two columns are called "a"/);
  assert.throws(() => rows('a\n"1\n'), /a quote is not closed/);
  assert.deepEqual(readRows(fileOf('a.yaml', '- { a: 1 }')), [{ a: 1 }]);
  assert.throws(() => readRows(fileOf('a.json', '[{')), /not valid YAML or JSON/);
  assert.throws(() => readRows('no.csv'), /not there: no\.csv/);
  assert.throws(() => readRows('people.txt'), /such as people\.csv/);
});

test('each entry makes a flow with its values, and a name that tells it apart', () => {
  const made = (flow) => oneForEach(JSON.stringify({ steps: [{ tap: '${what}' }, { assertVisible: 'Order ${order}' }], ...flow }));
  const [tea, coffee] = made({ name: 'Buy', device: '${on}', each: [{ what: 'Green tea!', on: 'Pixel 9' }, { what: 7, on: 'iPhone 17' }] });
  assert.deepEqual([tea.row, coffee.row], ['Green-tea', '7']);
  const flow = parseFlow(tea.source);
  // A name that is not in the table stays for remember.
  assert.deepEqual([flow.name, flow.device, flow.steps[0].text, flow.steps[1].text], ['Buy (Green tea!)', 'Pixel 9', 'Green tea!', 'Order ${order}']);
  assert.equal(parseFlow(made({ name: 'Buy ${what}', each: [{ what: 'tea' }] })[0].source).name, 'Buy tea');
  assert.deepEqual(made({ each: [{ password: 'hunter2', what: 'x' }] })[0].row, '1', 'no secret in a name');
  const names = (...list) => made({ name: 'Buy', steps: ['back'], each: list.map((what) => ({ what })) }).map(({ source, row }) => [row, parseFlow(source).name]);
  assert.deepEqual(names('x', 'X', 'x 2', 'x', '', '!'), [['x', 'Buy (x)'], ['X-2', 'Buy (X-2)'], ['x-2-2', 'Buy (x-2-2)'], ['x-3', 'Buy (x-3)'], ['5', 'Buy (5)'], ['6', 'Buy (!)']]);
  assert.equal(made({ each: Array.from({ length: 12 }, () => ({ token: 'x' })) })[0].row, '01');
  const plain = JSON.stringify([{ tap: 'x' }]);
  assert.deepEqual(oneForEach(plain), [{ source: plain, row: '' }]);
  for (const [each, why] of [[[], /each needs names and their values/], [[{ 'a b': 1 }], /"a b" in each must be a name/], [Array(201).fill({ a: 1 }), /at most 200/]]) assert.throws(() => made({ each }), why);
  assert.throws(() => parseFlow('{"each":[{"a":1}],"steps":["back"]}'), /works only in a flow file/);

  const fits = new Ajv({ strict: false }).compile(flowSchema());
  for (const each of ['people.csv', [{ a: 1 }]]) assert.ok(fits({ each, steps: ['back'] }));
  for (const each of ['people.txt', []]) assert.ok(!fits({ each, steps: ['back'] }));
});

test('a row that fails does not hide the next, and --failed runs only that one', () => {
  const dir = newDir();
  writeFileSync(join(dir, 'people.csv'), 'who,says\nAda,Hello Ada\nBen,Hello Bob\nCy,Hello Cy\n');
  writeFileSync(join(dir, 'greet.yaml'), 'each: people.csv\nsteps:\n  - open: "data:text/html,Hello ${who}"\n  - assertVisible: { text: "${says}", timeout: 0 }\n');
  const run = (...args) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [bin, ...args, '--json'], { cwd: dir, encoding: 'utf8' });
    return { status, stderr, ...JSON.parse(stdout) };
  };
  const all = run('run', 'greet.yaml', '--parallel', '3');
  assert.deepEqual([all.status, all.flows.map((f) => [f.flow, f.ok])], [1, [['greet-Ada', true], ['greet-Ben', false], ['greet-Cy', true]]], all.stderr);
  assert.match(all.stderr, /2 of 3 runs passed[^]*Report|The step that failed: greet\.yaml:4/);
  assert.match(readFileSync(join(dir, 'open-simulator-out/junit.xml'), 'utf8'), /tests="3" failures="1"/);
  // Also when a line above it is new, which nothing knows yet.
  writeFileSync(join(dir, 'people.csv'), 'who,says\nZoe,Hello Zoe\nAda,Hello Ada\nBen,Hello Ben\nCy,Hello Cy\n');
  const again = run('run', 'greet.yaml', '--failed');
  assert.deepEqual([again.status, again.flows.map((f) => f.flow)], [0, ['greet-Zoe', 'greet-Ben']], again.stderr);
  const two = run('validate', 'greet.yaml', '--device', 'Pixel 7, iPhone 15');
  assert.deepEqual(two.flows.slice(2, 4).map((f) => f.flow), ['greet-Ada-Pixel-7', 'greet-Ada-iPhone-15']);
  // A mistake in one row stops everything before it starts, and says which.
  writeFileSync(join(dir, 'people.csv'), 'who,says\nAda,Hello Ada\nBen,\n');
  const wrong = run('run', 'greet.yaml');
  assert.equal(wrong.status, 2);
  assert.match(wrong.error.message, /^row 2, Ben: step 2: /);
});
