import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';
import { ACTIONS, parseFlow } from '../src/flow.js';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const readme = read('README.md');
const between = (from, to) => readme.slice(readme.indexOf(from), readme.indexOf(to, readme.indexOf(from)));

test('the README lists every step, and each of its example steps is right', () => {
  const table = between('| Step | Example |', '\n\n');
  const listed = [...table.matchAll(/^\| ([^|]+) \|/gm)].flatMap(([, names]) => [...names.matchAll(/`(\w+)`/g)].map(([, name]) => name));
  assert.deepEqual(Object.keys(ACTIONS).filter((name) => name !== 'run' && !listed.includes(name)), []);
  assert.deepEqual(listed.filter((name) => !Object.hasOwn(ACTIONS, name)), []);
  const examples = [...table.matchAll(/`([a-zA-Z]+): ([^`]+)`/g)].filter(([, name]) => Object.hasOwn(ACTIONS, name));
  assert.ok(examples.length > 90, `only ${examples.length} examples`);
  for (const [, name, value] of examples) assert.doesNotThrow(() => parseFlow(`steps:\n  - ${name}: ${value}`), `${name}: ${value}`);
});

test('the README lists every input of the action and every tool for agents', () => {
  const table = between('| Input |', '\n\n');
  assert.deepEqual([...table.matchAll(/^\| `([\w-]+)` \|/gm)].map(([, name]) => name), Object.keys(parse(read('action.yml')).inputs));
  const tools = [...read('src/mcp.js').matchAll(/'(simulator_\w+)'/g)].map(([, name]) => name);
  assert.ok(tools.length);
  for (const name of tools) assert.ok(readme.includes(`| \`${name}\` |`), name);
});

test('every flow in the README is right, and every file that the documentation links to is there', () => {
  const flows = [...readme.matchAll(/```yaml\n([^]*?)```/g)].map(([, text]) => text).filter((text) => /^steps:/m.test(text) && !/ file: | run: shared/.test(text));
  assert.ok(flows.length);
  for (const flow of flows) assert.doesNotThrow(() => parseFlow(flow), flow);
  for (const name of ['README.md', 'AGENTS.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'ROADMAP.md', 'docs/maintenance.md', 'docs/build-your-app.md', 'docs/policies.md']) {
    for (const [, link] of read(name).matchAll(/\]\((?!https?:|#)([^)#]+)[^)]*\)/g)) assert.ok(existsSync(new URL(`../${join(dirname(name), link)}`, import.meta.url)), `${name}: ${link}`);
  }
});
