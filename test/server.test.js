import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { localServers, startServer } from '../src/server.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const newDir = () => mkdtempSync(join(tmpdir(), 'os-server-'));
const signal = new AbortController().signal;
const node = (file) => `"${process.execPath}" "${file}"`;

/** A port that nothing uses. */
const freePort = async () => {
  const server = createServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
};

/** A server as npm starts one: from a program that only waits for it. It is slow to begin, and first answers with an error. */
const slowServer = (port) => {
  const file = join(newDir(), 'server.cjs');
  writeFileSync(file, `
if (!process.argv[2]) require('node:child_process').spawn(process.execPath, [__filename, 'real'], { stdio: 'inherit' });
else setTimeout(() => {
  const began = Date.now();
  require('node:http').createServer((_, answer) => {
    answer.statusCode = Date.now() - began < 600 ? 503 : 200;
    answer.end('<title>Shop</title>Tea');
  }).listen(${port}, '127.0.0.1', () => console.log('the shop is open'));
}, 300);`);
  return node(file);
};
const answers = (port) => fetch(`http://127.0.0.1:${port}`).then(({ status }) => status, () => 'nothing');

test('it finds the servers of this computer in the steps', () => {
  const steps = [
    { action: 'open', url: 'localhost:3000/cart' },
    { action: 'open', url: 'http://localhost:3000/${page}' },
    { action: 'request', url: 'http://127.0.0.1:4000/api' },
    { action: 'open', url: 'http://10.0.2.2:5000' },
    { action: 'open', url: 'https://example.com' },
    { action: 'open', url: 'myapp://cart' },
    { action: 'open', url: '${address}' },
    { action: 'open' },
    { action: 'tap', text: 'localhost:9' },
  ];
  assert.deepEqual(localServers(steps), ['http://localhost:3000', 'http://127.0.0.1:4000', 'http://127.0.0.1:5000']);
});

test('it waits until the server answers without an error, and stops all of it', async () => {
  const port = await freePort();
  const server = await startServer(slowServer(port), [`http://127.0.0.1:${port}`], { signal });
  try {
    assert.equal(await answers(port), 200);
    assert.equal(server.last(), 'the shop is open');
  } finally {
    await server.stop();
  }
  assert.equal(await answers(port), 'nothing', 'also what the command started');
});

test('it says why no server came, and does not take one that was there before', async () => {
  const port = await freePort();
  const at = [`http://127.0.0.1:${port}`];
  const broken = join(newDir(), 'broken.cjs');
  writeFileSync(broken, `console.error('no database'); process.exit(4);`);
  await assert.rejects(startServer(node(broken), at, { signal }), /ended \(4\) before the server answered\. The last it wrote:\nno database/);
  await assert.rejects(startServer(slowServer(port), at, { signal, time: 500 }), /did not bring up http:\S+ within/);
  assert.equal(await answers(port), 'nothing', 'one that came too late is stopped too');
  await assert.rejects(startServer('exit 0', [], { signal }), /no step says where/);

  const other = createServer((_, answer) => answer.end('another app'));
  await new Promise((done) => other.listen(port, '127.0.0.1', done));
  try {
    await assert.rejects(startServer('exit 0', at, { signal }), /answers at http:\S+ already/);
  } finally {
    other.close();
    other.closeAllConnections();
  }
});

test('run --start runs the flows against the server, and shows its words when one fails', async () => {
  const port = await freePort();
  const dir = newDir();
  writeFileSync(join(dir, 'good.yaml'), `- open: http://127.0.0.1:${port}\n- assertVisible: Tea`);
  writeFileSync(join(dir, 'bad.yaml'), `- open: http://127.0.0.1:${port}\n- assertVisible: { text: Coffee, timeout: 0 }`);
  const run = (...args) => spawnSync(process.execPath, [join(root, 'bin/open-simulator.js'), ...args, '--start', slowServer(port)], { encoding: 'utf8', cwd: dir });
  const good = run('run', 'good.yaml');
  assert.equal(good.status, 0, good.stderr);
  assert.doesNotMatch(good.stdout, /the shop is open/);
  const bad = run('run', 'good.yaml', 'bad.yaml');
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /1 of 2 flows passed/);
  assert.match(bad.stdout, /The last that your server wrote:\nthe shop is open/);
  assert.equal(await answers(port), 'nothing');
  assert.match(run('validate', 'good.yaml').stderr, /--start works with the commands run, explore, check and suggest only/);

  const step = parse(readFileSync(join(root, 'action.yml'), 'utf8')).runs.steps.find((s) => s.name === 'Run the flow');
  assert.match(step.run, / --start="\$START" /);
  assert.equal(step.env.START, '${{ inputs.start }}');
});

test('--base-url runs flows of one site on another, here on another port', async () => {
  const [old, port] = [await freePort(), await freePort()];
  const dir = newDir();
  for (const name of ['a', 'b']) writeFileSync(join(dir, `${name}.yaml`), `- open: http://127.0.0.1:${old}/${name}\n- assertVisible: Tea\n- assertAddress: 127.0.0.1:${old}/${name}`);
  const run = (...args) => spawnSync(process.execPath, [join(root, 'bin/open-simulator.js'), ...args], { encoding: 'utf8', cwd: dir });
  const other = `http://127.0.0.1:${port}`;
  const there = run('run', 'a.yaml', 'b.yaml', '--start', slowServer(port), '--base-url', other);
  assert.equal(there.status, 0, there.stdout + there.stderr);
  assert.equal(there.stdout.split(`Testing ${other} instead of http://127.0.0.1:${old}\n`).length, 2, 'said once');
  assert.match(readFileSync(join(dir, 'open-simulator-out/b/report.json'), 'utf8'), new RegExp(`"url": "${other}/b"`));
  assert.equal(run('explore', 'a.yaml', '--base-url', 'nonsense').status, 2);
  assert.match(run('validate', 'a.yaml', '--base-url', other).stderr, /--base-url works with the commands run, explore and check only/);
  assert.equal(run('validate', 'a.yaml', '--base-url=').status, 0, 'the action passes an empty one');

  const step = parse(readFileSync(join(root, 'action.yml'), 'utf8')).runs.steps.find((s) => s.name === 'Run the flow');
  assert.match(step.run, / --base-url="\$BASE_URL" /);
  assert.equal(step.env.BASE_URL, '${{ inputs.base-url }}');
});
