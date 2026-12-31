import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { parseFlow, placesOf } from '../src/flow.js';
import { inFile } from '../src/lines.js';

const home = process.cwd();
process.chdir(mkdtempSync(join(tmpdir(), 'lines-')));
after(() => process.chdir(home));

/** The place of every step in words, beside its action. */
const places = (name, text) => {
  writeFileSync(name, text);
  const found = placesOf(name);
  const { steps } = parseFlow(text);
  assert.equal(found.length, steps.length);
  return steps.map((step, i) => `${step.action} ${inFile(found[i])}`);
};

test('each step knows its line, however the flow is written', () => {
  assert.deepEqual(places('a.yaml', 'target: browser\nsteps:\n  # first\n  - open: x.com\n  - back\n\n  - tap:\n      text: Go\n'), ['open a.yaml:4', 'back a.yaml:5', 'tap a.yaml:7']);
  assert.deepEqual(places('list.yaml', '- back\n- home'), ['back list.yaml:1', 'home list.yaml:2']);
  assert.deepEqual(places('one.yaml', '\nopen: x.com'), ['open one.yaml:2']);
  assert.deepEqual(places('a.json', '{"steps": [\n  "back",\n  {"open": "x.com"}\n]}'), ['back a.json:2', 'open a.json:3']);
});

test('steps from other files, in groups and for each of several values know theirs too', () => {
  writeFileSync('type.yaml', '- type: { text: "${who}", into: Name }\n- back');
  writeFileSync('login.yaml', 'steps:\n  - tap: Sign in\n  - run: { file: type.yaml, with: { who: "${who}" } }');
  const text = `steps:
  - run: { file: login.yaml, with: { who: Ada } }
  - run:
      with: [{ who: Ben }, { who: Cy }]
      steps:
        - tap: \${who}
        - run: { file: type.yaml, when: Name }
  - run:
      retry: 2
      steps:
        - back
  - run: login.yaml
  - home
`;
  const inner = (line) => `type.yaml:${line}, run by login.yaml:3, run by a.yaml:`;
  const each = ['tap a.yaml:6', 'type type.yaml:1, run by a.yaml:7', 'back type.yaml:2, run by a.yaml:7'];
  assert.deepEqual(places('a.yaml', text), [
    'tap login.yaml:2, run by a.yaml:2', `type ${inner(1)}2`, `back ${inner(2)}2`,
    ...each, ...each,
    'back a.yaml:11',
    'tap login.yaml:2, run by a.yaml:12', `type ${inner(1)}12`, `back ${inner(2)}12`,
    'home a.yaml:13',
  ]);
});

test('a file of another tool is named without a line, because its steps are not ours', () => {
  writeFileSync('m.yaml', 'appId: com.example\n---\n- launchApp\n- tapOn: Go');
  assert.ok(placesOf('m.yaml').every((place) => place.file === 'm.yaml' && !place.line));
});
