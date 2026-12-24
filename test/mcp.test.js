import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fakeGitHub } from './helpers/fake-github.js';

const bin = fileURLToPath(new URL('../bin/open-simulator.js', import.meta.url));

async function connect(env = {}) {
  const client = new Client({ name: 'test', version: '1' });
  const transport = new StdioClientTransport({ command: process.execPath, args: [bin, 'mcp'], env: { ...process.env, ...env } });
  await client.connect(transport);
  const call = (name, args = {}, options) => client.callTool({ name, arguments: args }, undefined, options);
  return { client, call, pid: transport.pid };
}
const text = (result) => result.content[0].text;
const page = (body) => `data:text/html,${encodeURIComponent(body)}`;

test('overlapping calls run one after another, in order', async () => {
  const { client, call } = await connect();
  try {
    // Nothing is awaited between these, so all of them overlap.
    const results = await Promise.all([
      call('simulator_start', { target: 'browser' }),
      call('simulator_do', { steps: [{ open: page('<h1>One</h1>') }, { wait: 400 }, { assertVisible: 'One' }] }),
      call('simulator_do', { steps: [{ open: page('<h1>Two</h1>') }, { assertVisible: 'Two' }] }),
      call('simulator_start', { target: 'browser' }),
      call('simulator_do', { steps: ['tree'] }),
      call('simulator_stop'),
    ]);
    assert.deepEqual(results.map((r) => Boolean(r.isError)), Array(6).fill(false), results.map(text).join('\n'));
    assert.match(text(results[2]), /Two/);
    assert.doesNotMatch(text(results[4]), /Two/, 'a restart gives a clean simulator');
  } finally {
    await client.close();
  }
});

test('a call can be cancelled, reports progress, and the simulator still works after it', async () => {
  const { client, call } = await connect();
  try {
    await call('simulator_start', { target: 'browser' });
    const controller = new AbortController();
    const progress = [];
    const cancelled = call('simulator_do', { steps: ['home', { wait: 60_000 }] }, {
      signal: controller.signal,
      onprogress: (p) => {
        progress.push(p);
        controller.abort();
      },
    });
    await assert.rejects(cancelled);
    assert.match(progress[0].message, /step 1 of 2: home ok/);
    const started = Date.now();
    assert.ok(!(await call('simulator_do', { steps: ['tree'] })).isError);
    assert.ok(Date.now() - started < 20_000, 'the cancelled wait does not hold the next call');
  } finally {
    await client.close();
  }
});

test('an abandoned simulator stops by itself', async () => {
  const { client, call } = await connect({ OPEN_SIMULATOR_IDLE_MINUTES: '0.005' });
  try {
    await call('simulator_start', { target: 'browser' });
    await new Promise((r) => setTimeout(r, 1500));
    const late = await call('simulator_do', { steps: ['tree'] });
    assert.match(text(late), /not used for a while/);
  } finally {
    await client.close();
  }
});

test('when the client disconnects mid-call, the server cleans up and exits, with only protocol on stdout', async () => {
  const child = spawn(process.execPath, [bin, 'mcp'], { stdio: ['pipe', 'pipe', 'inherit'] });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  const send = (message) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  const until = async (id) => {
    while (!out.includes(`"id":${id}`)) await new Promise((r) => setTimeout(r, 20));
  };
  send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  await until(1);
  send({ method: 'notifications/initialized' });
  send({ id: 2, method: 'tools/call', params: { name: 'simulator_start', arguments: { target: 'browser' } } });
  await until(2);
  send({ id: 3, method: 'tools/call', params: { name: 'simulator_do', arguments: { steps: [{ wait: 60_000 }] } } });
  await new Promise((r) => setTimeout(r, 200));
  const exited = new Promise((resolve) => child.on('exit', resolve));
  child.stdin.end();
  assert.equal(await Promise.race([exited, new Promise((r) => setTimeout(() => r('still running'), 15_000).unref())]), 0);
  for (const line of out.trim().split('\n')) assert.equal(JSON.parse(line).jsonrpc, '2.0');
});

test('a cloud run answers before the client gives up, and its result comes with a second call', async (t) => {
  const dir = await fakeGitHub(t, { neverDone: true });
  const { client, call } = await connect();
  try {
    assert.match(text(await call('simulator_cloud_result')), /no cloud run/);
    const first = await call('simulator_cloud_run', { target: 'ios', steps: ['home'], repo: 'me/app', wait: 0 });
    assert.ok(!first.isError);
    assert.match(text(first), /^Not finished yet/);
    const id = /with id "([^"]+)"/.exec(text(first))[1];
    assert.match(text(await call('simulator_cloud_result', { id, wait: 0 })), /^Not finished yet/);
    await writeFile(join(dir, 'done'), '');
    const result = await call('simulator_cloud_result');
    assert.match(text(result), /^Passed on iPhone 17/);
    assert.equal(result.content[1].type, 'image');
  } finally {
    await client.close();
  }
});

test('a cloud run survives a call that timed out', async (t) => {
  const dir = await fakeGitHub(t, { neverDone: true });
  const { client, call } = await connect();
  try {
    await assert.rejects(call('simulator_cloud_run', { target: 'ios', steps: ['home'], repo: 'me/app' }, { timeout: 1500 }), /timed out/);
    await writeFile(join(dir, 'done'), '');
    assert.match(text(await call('simulator_cloud_result')), /^Passed/);
  } finally {
    await client.close();
  }
});

test('on a phone, a position in the screenshot is the position to tap', async () => {
  const { client, call } = await connect();
  try {
    await call('simulator_start', { target: 'browser', device: 'iPhone 17', engine: 'chromium' });
    const result = await call('simulator_do', { steps: [{ open: page('<meta name=viewport content="width=device-width"><h1>Hi</h1>') }] });
    const [, width, height] = text(result).match(/Screen: (\d+)x(\d+)\. .*so does the screenshot/).map(Number);
    const png = Buffer.from(result.content[1].data, 'base64');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [width, height]);
  } finally {
    await client.close();
  }
});
