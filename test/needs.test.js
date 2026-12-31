import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { inOrder, missingIn, sessionsOf } from '../src/needs.js';

const bin = fileURLToPath(new URL('../bin/open-simulator.js', import.meta.url));
const flow = (name, ...steps) => ({ name, flow: { steps: steps.map((step) => ({ action: step.startsWith('+') ? 'saveSession' : 'useSession', name: step.slice(1) })) } });
const names = (runs) => runs.map(({ name }) => name).join(' ');

test('flows run after those that keep the session they start with', () => {
  const all = [flow('a', '-ada'), flow('b'), flow('c', '-ben'), flow('login', '+ada'), flow('ben', '-ada', '+ben')];
  const { runs, needs } = inOrder(all);
  assert.equal(names(runs), 'login a b ben c', 'the others keep their places');
  assert.deepEqual(needs, [[], [0], [], [0], [3]]);
  assert.deepEqual(missingIn([all[2]], all).map(({ run, by }) => `${run.name} for ${by.name}`), ['ben for c', 'login for ben']);
  assert.deepEqual(missingIn([all[1]], all), []);

  // One that takes a session and keeps it again brings nothing new.
  assert.deepEqual(sessionsOf(flow('again', '-ada', '+ada').flow), { brings: [], takes: ['ada'] });
  assert.deepEqual(sessionsOf(flow('checks', '+ada', '-ada').flow), { brings: ['ada'], takes: [] });
  assert.deepEqual(sessionsOf({ steps: [{ action: 'group', steps: [{ action: 'useSession', name: 'ada' }] }] }).takes, ['ada']);
  const circle = inOrder([flow('x', '-b', '+a'), flow('y', '-a', '+b')]);
  assert.equal(circle.runs.length, 2);
  circle.needs.forEach((places, i) => assert.ok(places.every((at) => at < i), 'no two wait for each other'));
});

test('a flow that signs in runs first, also with --parallel, --tag and --shard', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'os-needs-'));
  const probe = createServer();
  await new Promise((done) => probe.listen(0, '127.0.0.1', done));
  const { port } = probe.address();
  await new Promise((done) => probe.close(done));
  writeFileSync(join(dir, 'shop.cjs'), `require('node:http').createServer((request, answer) => {
  const isIn = request.url === '/in' || /user=ada/.test(request.headers.cookie ?? '');
  answer.writeHead(200, { 'content-type': 'text/html', ...(request.url === '/in' && { 'set-cookie': 'user=ada' }) });
  answer.end(isIn ? 'Welcome' : 'Please sign in');
}).listen(${port}, '127.0.0.1');`);
  mkdirSync(join(dir, 'flows'));
  const write = (name, text) => writeFileSync(join(dir, 'flows', `${name}.yaml`), text);
  const orders = `steps:\n  - useSession: ada\n  - open: http://127.0.0.1:${port}/\n  - assertVisible: { text: Welcome, timeout: 0 }`;
  write('a', orders);
  write('b', `tags: smoke\n${orders}`);
  write('c', 'steps: [{ wait: 1 }]');
  write('sign-in', `steps:\n  - open: http://127.0.0.1:${port}/in\n  - wait: 700\n  - saveSession: ada`);
  const run = (command, folder, ...args) => {
    // Sessions of an earlier run would hide a wrong order.
    const env = { ...process.env, XDG_STATE_HOME: mkdtempSync(join(tmpdir(), 'os-needs-state-')) };
    const { stdout, stderr } = spawnSync(process.execPath, [bin, command, folder, ...args, '--json'], { cwd: dir, encoding: 'utf8', env });
    const { ok, flows } = JSON.parse(stdout);
    return { ok, flows: flows?.map((each) => each.flow), stderr };
  };
  const start = ['--start', `"${process.execPath}" shop.cjs`];
  const parallel = run('run', 'flows', '--parallel', '4', ...start);
  assert.deepEqual([parallel.ok, parallel.flows], [true, ['sign-in', 'a', 'b', 'c']], parallel.stderr);
  const tagged = run('run', 'flows', '--tag', 'smoke', ...start);
  assert.deepEqual([tagged.ok, tagged.flows], [true, ['sign-in', 'b']], tagged.stderr);
  assert.match(tagged.stderr, /Also running sign-in, because b starts with the session that it keeps/);
  const first = run('run', 'flows', '--shard', '1/2', '--out', 'parts/1', ...start);
  assert.deepEqual([first.ok, first.flows], [true, ['sign-in', 'a', 'c']], first.stderr);
  const second = run('run', 'flows', '--shard', '2/2', '--out', 'parts/2', ...start);
  assert.deepEqual([second.ok, second.flows], [true, ['sign-in', 'b']], second.stderr);
  const merged = run('merge', 'parts', '--out', 'whole');
  assert.deepEqual([merged.ok, merged.flows], [true, ['a', 'b', 'c', 'sign-in']], 'one that ran in both parts counts once');
  assert.match(readFileSync(join(dir, 'whole', 'junit.xml'), 'utf8'), /tests="4" failures="0"/);
});
