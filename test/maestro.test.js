import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { parseFlow } from '../src/flow.js';
import { fromMaestro } from '../src/maestro.js';
import { runFlow } from '../src/runner.js';
import { box, fakeDriver } from './helpers/fake-driver.js';

const HEAD = 'appId: com.example.app\n---\n';
const stepsOf = (commands, dir) => parseFlow(fromMaestro(HEAD + commands, dir)).steps;

test('a Maestro file becomes a flow of ours, with the files it runs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'os-maestro-'));
  mkdirSync(join(dir, 'shared'));
  writeFileSync(join(dir, 'shared', 'hello.yaml'), 'appId: com.example.app\nenv: { NAME: Nobody, END: "!" }\n---\n- assertVisible: "Hello ${NAME}.*${END}"\n- addMedia: [../photo.png]\n');
  const flow = parseFlow(fromMaestro(`appId: com.example.app
name: Sign in
tags: [smoke]
env: { USER: ada }
onFlowStart:
  - setLocation: { latitude: 1.5, longitude: "2" }
---
- launchApp: { clearState: true, permissions: { all: allow } }
- tapOn: { id: email, retryTapIfNoChange: false, label: The field }
- inputText: \${USER}@example.com
- inputText: \${PASSWORD}
- inputText: \${CITY || 'Jakarta'}
- runFlow: { file: shared/hello.yaml, env: { NAME: Bob } }
- repeat: { times: 2, while: { visible: Next }, commands: [{ tapOn: { text: Next, index: 1 } }] }
- runFlow: { when: { platform: iOS, notVisible: Menu }, commands: [back] }
- scrollUntilVisible: { element: Total (3), direction: DOWN, timeout: 5000 }
- swipe: { start: "90%,50%", end: "10%, 50%", duration: 300 }
- swipe: { from: { text: Milk, point: "50%, 85%" }, direction: LEFT }
- extendedWaitUntil: { visible: Done, timeout: 30000 }
- tapOn: { text: Remove, index: -1, above: { id: total }, childOf: { id: "cart|basket" } }
- assertVisible: { id: row, containsChild: { text: Milk }, containsDescendants: [{ id: price }, $3.99] }
- tapOn: { containsChild: { text: Order 12345 } }
- travel: { points: ['48.8578, 2.3522', '41.9029, 12.4964'], speed: 150000 }
- assertVisible: { below: Terms, text: Agree, checked: true }
- tapOn: { point: "50%,90%" }
- tapOn: { text: Later, optional: true }
- copyTextFrom: { id: total }
- copyTextFrom: Total (a|b)
- pasteText
- setClipboard: SAVE20
- assertVisible: Paid \${maestro.copiedText}
- clearState
- launchApp
- launchApp: com.example.other
- launchApp: { permissions: { all: deny, medialibrary: allow, location: inuse, camera: unset, speech: allow } }
`.replaceAll('\\$', '$'), dir));
  assert.equal(flow.name, 'Sign in');
  assert.deepEqual(flow.tags, ['smoke']);
  assert.equal(flow.target, 'android');
  const next = { visible: { matches: 'Next' } };
  assert.deepEqual(flow.steps, [
    { action: 'location', latitude: 1.5, longitude: 2 },
    { action: 'launch', app: 'com.example.app', fresh: true, permissions: { all: 'allow' } },
    { action: 'tap', id: 'email' },
    { action: 'type', text: 'ada@example.com' },
    { action: 'type', secret: 'PASSWORD' },
    { action: 'type', text: 'Jakarta' },
    { action: 'assertVisible', matches: 'Hello Bob.*!' },
    { action: 'addMedia', file: relative(process.cwd(), join(dir, 'photo.png')) },
    { action: 'tap', matches: 'Next', nth: 2, when: [next] },
    { action: 'tap', matches: 'Next', nth: 2, when: [next, next] },
    { action: 'back', when: [{ target: 'ios', notVisible: { matches: 'Menu' } }] },
    { action: 'scrollTo', matches: 'Total (3)', timeout: 5000 },
    { action: 'swipe', x: '90%', y: '50%', direction: 'left' },
    { action: 'swipe', direction: 'left', matches: 'Milk' },
    { action: 'waitFor', matches: 'Done', timeout: 30000 },
    { action: 'tap', matches: 'Remove', nth: -1, above: { id: 'total' }, inside: { idMatches: 'cart|basket' } },
    { action: 'assertVisible', id: 'row', has: [{ matches: 'Milk' }, { id: 'price' }, { matches: '$3.99' }] },
    { action: 'tap', has: { matches: 'Order 12345' } },
    { action: 'location', route: [{ latitude: 48.8578, longitude: 2.3522 }, { latitude: 41.9029, longitude: 12.4964 }], speed: '150000 m/s' },
    { action: 'assertVisible', matches: 'Agree', below: { matches: 'Terms' }, state: 'checked' },
    { action: 'tap', x: '50%', y: '90%' },
    { action: 'tap', matches: 'Later', optional: true },
    { action: 'remember', id: 'total', as: 'copiedText' },
    { action: 'remember', matches: '(Total (a|b)|Total \\(a\\|b\\))', as: 'copiedText' },
    { action: 'type', text: '${copiedText}' },
    { action: 'clipboard', text: 'SAVE20', as: 'copiedText' },
    { action: 'assertVisible', matches: 'Paid ${copiedText}' },
    { action: 'launch', app: 'com.example.app', fresh: true },
    { action: 'launch', app: 'com.example.other', restart: true },
    { action: 'launch', app: 'com.example.app', restart: true, permissions: { all: 'deny', mediaLibrary: 'allow', location: 'allow', camera: 'ask' } },
  ]);
  // One of ours can run such a file as well.
  const file = join(dir, 'shared', 'hello.yaml');
  assert.deepEqual(parseFlow([{ run: file }]).steps[0], { action: 'assertVisible', matches: 'Hello Nobody.*!' });
});

test('a Maestro file for a site opens it in a browser', () => {
  const { target, steps } = parseFlow(fromMaestro('url: https://example.com\n---\n- launchApp\n- tapOn: Buy\n'));
  assert.equal(target, 'browser');
  assert.deepEqual(steps[0], { action: 'open', url: 'https://example.com' });
});

test('flows of ours stay as they are', () => {
  for (const text of ['- back', '- open: a.com\n- swipe: up', 'steps:\n  - tap: Next', '{"steps":["back"]}', 'a: b: c', '- tap: tapOn']) assert.equal(fromMaestro(text), text);
});

test('what does not work here is refused by name, before anything starts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'os-maestro-'));
  writeFileSync(join(dir, 'again.yaml'), `${HEAD}- runFlow: again.yaml`);
  for (const [commands, message] of [
    ['- back\n- runScript: a.js', /command 2, runScript: this Maestro command does not work here$/],
    ['- tapOn: ${output.id}', /command 1, tapOn: the JavaScript in \$\{output\.id\} does not run here/],
    ['- tapOn: ${WHO}', /\$\{WHO\} has no value/],
    ['- tapOn: { css: .buy }', /"css" has no counterpart here/],
    ['- tapOn: { text: a, checked: true }', /work in assertVisible only/],
    ['- launchApp: { arguments: { a: 1 } }', /"arguments" has no counterpart/],
    ['- launchApp: { permissions: { usertracking: deny } }', /"usertracking" cannot be refused/],
    ['- launchApp: { permissions: { photos: limited } }', /photos cannot be "limited"/],
    ['- repeat: { while: { visible: a }, commands: [back] }', /needs times/],
    ['- runFlow: gone.yaml', /there is no file gone\.yaml/],
    ['- runFlow: again.yaml', /again\.yaml: command 1, runFlow: .*runs itself/],
    ['- pressKey: volume up', /there is no key "volume up"/],
    ['- runFlow: { when: { true: "${maestro.platform}" }, commands: [back] }', /JavaScript/],
  ]) assert.throws(() => stepsOf(commands, dir), message, commands);
});

test('a text there is a pattern for the whole text, and the index counts from the top', async () => {
  const elements = [box('Remove', { y: 90 }), box('Remove', { y: 30 }), box('Remove all', { y: 10 }), box('Total (3)', { y: 200 })];
  const run = async (commands) => {
    const driver = fakeDriver({ elements });
    const report = await runFlow(driver, { steps: stepsOf(commands) }, { outDir: mkdtempSync(join(tmpdir(), 'os-maestro-')) });
    return [report.ok, ...driver.calls.map(([, , y]) => y - 10)];
  };
  assert.deepEqual(await run('- tapOn: { text: remove, index: 0 }\n- tapOn: { text: remove, index: 1 }\n- tapOn: Remove a.*\n- tapOn: Total (3)'), [true, 30, 90, 10, 200]);
  assert.deepEqual(await run('- assertNotVisible: { text: total, timeout: 0 }\n- assertNotVisible: { text: Remove, index: 2, timeout: 0 }'), [true]);
});

test('retry there tries the commands again here', () => {
  const [tap, see, back] = stepsOf('- retry: { maxRetries: 3, commands: [{ tapOn: Refresh }, { assertVisible: Ready }] }\n- retry: { maxRetries: 0, commands: [back] }');
  assert.deepEqual(tap.retry, [{ times: 3, when: [] }]);
  assert.equal(tap.retry[0], see.retry[0]);
  assert.equal(back.retry, undefined);
  assert.equal(stepsOf('- retry: { commands: [back] }')[0].retry[0].times, 1);
});
