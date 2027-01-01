import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';
import { groups, slug } from '../site/worker.js';
import { ACTIONS, oneForEach, parseFlow } from '../src/flow.js';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const folder = (path) => readdirSync(new URL(`../${path}`, import.meta.url), { recursive: true }).filter((name) => name.endsWith('.md')).map((name) => `${path}${name}`);
/** Every page for people, also those of the project itself. */
const PAGES = [...readdirSync(new URL('..', import.meta.url)).filter((name) => name.endsWith('.md')), ...folder('docs/')];
const between = (page, from, to) => {
  const text = read(page);
  return text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
};

test('the reference lists every step, and each of its example steps is right', () => {
  const table = between('docs/reference/steps.md', '| Step | Example |', '\n\n');
  const listed = [...table.matchAll(/^\| ([^|]+) \|/gm)].flatMap(([, names]) => [...names.matchAll(/`(\w+)`/g)].map(([, name]) => name));
  assert.deepEqual(Object.keys(ACTIONS).filter((name) => name !== 'run' && !listed.includes(name)), []);
  assert.deepEqual(listed.filter((name) => !Object.hasOwn(ACTIONS, name)), []);
  const examples = [...table.matchAll(/`([a-zA-Z]+): ([^`]+)`/g)].filter(([, name]) => Object.hasOwn(ACTIONS, name));
  assert.ok(examples.length > 90, `only ${examples.length} examples`);
  for (const [, name, value] of examples) assert.doesNotThrow(() => parseFlow(`steps:\n  - ${name}: ${value}`), `${name}: ${value}`);
});

test('the reference lists every input of the action and every tool for agents', () => {
  const table = `${between('docs/reference/github-action.md', '| Input |', '\n\n')}`;
  assert.deepEqual([...table.matchAll(/^\| `([\w-]+)` \|/gm)].map(([, name]) => name), Object.keys(parse(read('action.yml')).inputs));
  const tools = [...read('src/mcp.js').matchAll(/'(simulator_\w+)'/g)].map(([, name]) => name);
  assert.ok(tools.length);
  for (const name of tools) assert.ok(read('docs/reference/agent-tools.md').includes(`| \`${name}\` |`), name);
});

test('every flow in the documentation is right, and every file and heading that it links to is there', () => {
  const flows = PAGES.flatMap((page) => [...read(page).matchAll(/```yaml\n([^]*?)```/g)].map(([, text]) => text)).filter((text) => /^steps:/m.test(text) && !/ file: | run: shared/.test(text));
  assert.ok(flows.length > 4, `only ${flows.length} flows`);
  // The table of an example stands beside it, and not in this folder.
  const first = (flow) => oneForEach(flow.replace(/^each: \S+\.csv$/m, 'each: [{ email: ada, message: No }]'))[0].source;
  for (const flow of flows) assert.doesNotThrow(() => parseFlow(first(flow)), flow);
  const ids = (page) => read(page).replace(/```[^]*?```/g, '').match(/^#+ .+/gm).map((line) => slug(line.replace(/^#+ /, '')));
  for (const page of PAGES) {
    for (const [, link, id] of read(page).replace(/```[^]*?```/g, '').matchAll(/\]\((?!https?:)([^)#]*)#?([^)]*)\)/g)) {
      const file = link ? join(dirname(page), link) : page;
      assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), `${page}: ${link}`);
      if (id) assert.ok(ids(file).includes(id), `${page}: ${link}#${id}`);
    }
  }
});

test('every page is in the list of pages once, and has one title and no gap between its headings', () => {
  const listed = groups(read('docs/README.md')).flatMap((g) => g.pages);
  assert.equal(new Set(listed.map((p) => p.slug)).size, listed.length);
  assert.deepEqual(folder('docs/').filter((page) => page !== 'docs/README.md').filter((page) => !listed.some((p) => p.file === page)), []);
  for (const page of PAGES) {
    const levels = (read(page).replace(/```[^]*?```/g, '').match(/^#+(?= )/gm) ?? []).map((marks) => marks.length);
    if (!levels.length) continue;
    assert.equal(levels.filter((level) => level === 1).length, 1, page);
    levels.forEach((level, i) => assert.ok(level <= (levels[i - 1] ?? 0) + 1, `${page}: heading ${i + 1} skips a level`));
  }
});
