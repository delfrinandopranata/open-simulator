import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ACTIONS, parseFlow } from '../src/flow.js';
import { STEP_LINES } from '../src/mcp.js';
import { helpFor, linesOf, shortHelp } from '../src/step-help.js';

const bin = fileURLToPath(new URL('../bin/open-simulator.js', import.meta.url));
const steps = (...args) => execFileSync(process.execPath, [bin, 'steps', ...args], { encoding: 'utf8' });

test('an agent gets every step by name, and the whole list of tools stays small', async () => {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [bin, 'mcp'], env: process.env }));
  try {
    const { tools } = await client.listTools();
    // It was 79,000 before, most of it the same help twice.
    assert.ok(JSON.stringify(tools).length < 30_000, `the tools take ${JSON.stringify(tools).length} characters`);
    const known = tools.find((t) => t.name === 'simulator_do').inputSchema.properties.steps.description;
    const missing = Object.keys(ACTIONS).filter((name) => !new RegExp(`^${name}: |"${name}"`, 'm').test(known));
    assert.deepEqual(missing, []);
    const ask = async (names) => (await client.callTool({ name: 'simulator_steps', arguments: { names } })).content[0].text;
    assert.match(await ask(['mock']), /"status":500.*"delay":"5s"/);
    assert.match(await ask('mock, assertConsent'), /"mock"[^]*"accept":"Accept all"/, 'some agents send a list as text');
    for (const name of ['simulator_do', 'simulator_cloud_run']) {
      const wrong = async (step) => (await client.callTool({ name, arguments: { target: 'browser', steps: [step] } })).content[0].text;
      assert.match(await wrong({ mock: { adress: '/api' } }), /no field "adress"[^]*"delay":"5s"/, `${name} says how the step is written`);
      assert.match(await wrong({ asertConsent: 'No' }), /unknown action[^]*"accept":"Accept all"/);
      assert.doesNotMatch(await wrong({ fly: 'up' }), /\n\n/);
    }
  } finally {
    await client.close();
  }
});

test('the help about each step shows how it is written, and is about that step', () => {
  for (const name of Object.keys(ACTIONS)) {
    const [help] = helpFor(STEP_LINES, [name]);
    assert.match(help.split('\n').slice(1).join('\n'), new RegExp(`"${name}"`), `${name} is missing in the help of src/mcp.js`);
    assert.ok(help.length < 2500, `${name}: ${help.length} characters`);
  }
  assert.doesNotMatch(helpFor(STEP_LINES, ['type'])[0], /"socket"/, 'a word in another step is not this step');
  assert.match(helpFor(STEP_LINES, ['assertsearch'])[0], /^assertSearch: /);
});

test('the example at the start of each line is a step that a flow takes', () => {
  let examples = 0;
  for (const line of STEP_LINES.filter((text) => text.startsWith('{"'))) {
    let end = 0;
    let depth = 0;
    for (const { 0: sign, index } of line.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\]]/g)) {
      if (sign.length > 1) continue;
      depth += '{['.includes(sign) ? 1 : -1;
      end = index + 1;
      if (!depth) break;
    }
    const step = JSON.parse(line.slice(0, end));
    // The files of the examples are not here, which is the only thing that may be wrong.
    try {
      parseFlow([step]);
    } catch (err) {
      assert.match(err.message, /not there|no such file/, line.slice(0, end));
    }
    examples += 1;
  }
  assert.ok(examples > 100);
});

test('a line that goes on with the same step is not taken for a new one', () => {
  assert.deepEqual(linesOf(String.raw`Steps:
{"tap":"A"} (one, such as "(" or {"id":"a"}, \
{"b":"c"} too), \
"back" (goes back), \
{"remember":{"matches":"(\\\\d+)","as":"n"}} (then \${n}),
which is all.`), ['Steps:', '{"tap":"A"} (one, such as "(" or {"id":"a"}, {"b":"c"} too)', '"back" (goes back)', '{"remember":{"matches":"(\\\\d+)","as":"n"}} (then ${n}), which is all.']);
});

test('people find a step with a word', () => {
  assert.match(steps(), /^mock +Answer requests/m);
  assert.match(steps('reload'), /see what stays/);
  const found = steps('cookies');
  assert.match(found, /^assertConsent: /m);
  assert.match(found, /^forget: /m);
  assert.doesNotMatch(found, /^tap: /m);
  assert.match(steps('asertConsent'), /Did you mean assertConsent\?/);
  assert.match(steps('zebra'), /^No step is about "zebra"\.$/m);
});

test('the list that an agent reads first stays short, and each line of it says something', () => {
  const list = shortHelp(STEP_LINES);
  assert.ok(list.length < 18_500, `${list.length} letters`);
  assert.match(list, /^assertSwitch: Turn a switch on and off, and fail if the keyboard cannot, if screen readers do not hear it$/m, 'a long line ends where a part of it ends');
  assert.match(list, /^assertHidesAccounts: Send a form [^\n]+ nobody has$/m, 'and not within a list');
  for (const line of list.split('\n')) assert.doesNotMatch(line, /,$/, line);
  assert.match(steps('assertSwitch'), /something else than what was saved/, 'the whole line is there for whoever asks');
});
