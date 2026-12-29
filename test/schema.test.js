import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import Ajv from 'ajv';
import { parse } from 'yaml';
import { ACTIONS, parseFlow } from '../src/flow.js';
import { flowSchema, missing } from '../src/schema.js';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const fits = new Ajv({ strict: false, allErrors: true, formats: { regex: true } }).compile(flowSchema());
const isRight = (flow) => {
  try {
    return Boolean(parseFlow(flow));
  } catch {
    return false;
  }
};

test('the schema knows every step and every field, and says what each step does', () => {
  assert.deepEqual(missing(), [], 'src/schema.js needs a line in ABOUT for each new step and a kind in KINDS for each new field');
  const { step } = flowSchema().definitions;
  assert.deepEqual(Object.keys(step.then.properties), [...Object.keys(ACTIONS), 'run']);
});

test('the schema takes every step and flow that the documentation shows', () => {
  const page = read('docs/reference/steps.md');
  const examples = [...page.matchAll(/`([a-zA-Z]+): ([^`]+)`/g)].filter(([, name]) => Object.hasOwn(ACTIONS, name));
  assert.ok(examples.length > 90, `only ${examples.length} examples`);
  const files = [...readdirSync(new URL('../docs/', import.meta.url), { recursive: true }).filter((name) => name.endsWith('.md')).map((name) => `docs/${name}`), 'README.md'];
  const flows = files.flatMap((name) => [...read(name).matchAll(/```yaml\n([^]*?)```/g)].map(([, text]) => text)).filter((text) => /^steps:/m.test(text));
  assert.ok(flows.length > 6, `only ${flows.length} flows`);
  const own = readdirSync(new URL('../examples/', import.meta.url)).filter((name) => name.endsWith('.yaml')).map((name) => read(`examples/${name}`));
  for (const text of [...examples.map(([, name, value]) => `steps:\n  - ${name}: ${value}`), ...flows, ...own]) {
    assert.ok(fits(parse(text)), `${text}\n${JSON.stringify(fits.errors?.slice(0, 3))}`);
  }
});

test('the schema and the program agree about mistakes', () => {
  const wrong = [
    [{ tapp: 'Next' }],
    [{ tap: { txt: 'Next' } }],
    [{ tap: {} }],
    [{ tap: ['Next'] }],
    ['tap'],
    [{ back: 'now' }],
    [{ tap: 'Next' }, { waitFor: { text: 'Done', timeout: '5 minutes' } }],
    [{ waitFor: { text: 'Done', timeout: 600_001 } }],
    [{ waitFor: { text: 'Done', state: 'on' } }],
    [{ tap: { text: 'Next', exact: 'yes' } }],
    [{ tap: { text: 'Next', nth: 0 } }],
    [{ tap: { text: 'Next', inside: { x: 1, y: 2 } } }],
    [{ tap: { x: 1 } }],
    [{ sms: { text: 'Hi', from: 'Bank' } }],
    [{ assertAddress: '/' }],
    [{ swipe: 'sideways' }],
    [{ zoom: 'up' }],
    [{ select: 'Indonesia' }],
    [{ upload: { text: 'Choose' } }],
    [{ drag: { text: 'Milk' } }],
    [{ remember: { id: 'total' } }],
    [{ addMedia: 'photo.txt' }],
    [{ launch: { app: 'com.example', permissions: { location: 'maybe' } } }],
    [{ location: { latitude: 91, longitude: 0 } }],
    [{ battery: '200%x' }],
    [{ type: { secret: 'not a name' } }],
    [{ assertNoLeak: { steps: [{ type: 'secret' }] } }],
    [{ assertNoLeak: { steps: [{ tap: 'Open' }], times: 2 } }],
    [{ assertTranslated: [{ type: 'secret' }] }],
    [{ run: { file: 'a.yaml', steps: ['back'] } }],
    [{ run: { steps: ['back'], retry: 11 } }],
    [],
    { steps: ['back'], targets: 'ios' },
    { steps: ['back'], film: 'yes' },
  ];
  for (const flow of wrong) {
    assert.equal(isRight(flow), false, `the program takes ${JSON.stringify(flow)}`);
    assert.equal(fits(flow), false, `the schema takes ${JSON.stringify(flow)}`);
  }
});
