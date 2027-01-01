/** Install a package the way a user does, in an empty project, and use every way in: CLI, imports, init, a browser flow and MCP. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { options, ROOT, run } from './tools.mjs';

/** Speak MCP by hand, so that the test depends on nothing but the installed package. */
export async function useMcp(command, args, cwd, version) {
  const child = spawn(command, args, { cwd, stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = new Map();
  let buffer = '';
  child.stdout.on('data', (d) => {
    buffer += d;
    for (let end; (end = buffer.indexOf('\n')) >= 0; buffer = buffer.slice(end + 1)) {
      const message = JSON.parse(buffer.slice(0, end));
      waiting.get(message.id)?.(message.result);
    }
  });
  let id = 0;
  const send = (method, params) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...(method.startsWith('notifications/') ? {} : { id: ++id }), method, params })}\n`);
  const request = (method, params) =>
    new Promise((done, fail) => {
      const timer = setTimeout(() => fail(new Error(`${method} got no answer`)), 120_000);
      waiting.set(id + 1, (result) => (clearTimeout(timer), done(result)));
      send(method, params);
    });
  const call = async (name, params = {}) => {
    const result = await request('tools/call', { name, arguments: params });
    assert.ok(result && !result.isError, `${name}: ${result?.content?.[0]?.text}`);
    return result.content;
  };
  const exited = new Promise((done) => child.on('exit', done));
  try {
    const hello = await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'consumer', version: '1' } });
    if (version) assert.equal(hello.serverInfo.version, version);
    send('notifications/initialized');
    const { tools } = await request('tools/list', {});
    assert.deepEqual(tools.map((t) => t.name).sort(), ['simulator_cloud_result', 'simulator_cloud_run', 'simulator_do', 'simulator_save', 'simulator_start', 'simulator_steps', 'simulator_stop']);
    await call('simulator_start', { target: 'browser' });
    const page = 'data:text/html,<h1>Hello from MCP</h1>';
    const [text, image] = await call('simulator_do', { steps: [{ open: page }, { assertVisible: 'Hello from MCP' }] });
    assert.match(text.text, /Passed/);
    assert.equal(image.mimeType, 'image/png');
    await call('simulator_do', { steps: ['tree'] });
    await call('simulator_stop');
  } finally {
    child.stdin.end();
  }
  assert.equal(await exited, 0);
}

/** Start a .mcpb bundle from an empty folder with the command in its manifest, as an MCP app does. */
export async function checkBundle(file, { version } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'os-bundle-'));
  try {
    await run('unzip', ['-q', resolve(file), '-d', join(dir, 'app')]);
    const { server, ...info } = JSON.parse(await readFile(join(dir, 'app/manifest.json'), 'utf8'));
    if (version) assert.equal(info.version, version);
    assert.ok(existsSync(join(dir, 'app', server.entry_point)));
    const { command, args } = server.mcp_config;
    await useMcp(command, args.map((a) => a.replace('${__dirname}', join(dir, 'app'))), dir, version);
    return info.version;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** `spec` is anything npm can install: a tarball, or github:owner/repo#tag. */
export async function checkConsumer(spec, { version } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'os-consumer-'));
  const npx = (args, extra) => run('npx', ['--no-install', 'open-simulator', ...args], { cwd: dir, ...extra });
  try {
    await writeFile(join(dir, 'package.json'), '{"name":"consumer","private":true,"type":"module"}\n');
    await run('git', ['init', '-q'], { cwd: dir });
    await run('npm', ['install', '--no-fund', '--no-audit', spec], { cwd: dir });
    const installed = join(dir, 'node_modules/open-simulator');
    const actual = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8')).version;
    if (version) assert.equal(actual, version);

    assert.match((await npx(['--help'])).stdout, /open-simulator run <flow>/);
    // Versions before 1.1 have no --version.
    if (version && !version.startsWith('1.0.')) assert.equal((await npx(['--version'])).stdout.trim(), version);
    await writeFile(join(dir, 'use.mjs'), "import * as os from 'open-simulator';\nfor (const name of ['createDriver', 'runFlow', 'runStep', 'parseFlow', 'runInCloud']) if (typeof os[name] !== 'function') throw new Error(name);\n");
    await run(process.execPath, ['use.mjs'], { cwd: dir });
    await npx(['init']);
    assert.ok(existsSync(join(dir, '.github/workflows/open-simulator.yml')));

    if (!/✅ chromium/.test((await npx(['doctor'])).stdout)) await npx(['setup', 'chromium'], { timeout: 15 * 60_000 });
    const example = join(installed, 'examples/browser.yaml');
    const flow = (await readFile(example, 'utf8')).replace('examples/demo.html', join(installed, 'examples/demo.html').replaceAll('\\', '/'));
    await writeFile(join(dir, 'flow.yaml'), flow);
    await npx(['run', 'flow.yaml', '--out', 'report']);
    assert.equal(JSON.parse(await readFile(join(dir, 'report/report.json'), 'utf8')).ok, true);
    await useMcp('npx', ['--no-install', 'open-simulator', 'mcp'], dir, version && !version.startsWith('1.0.') ? version : undefined);
    return actual;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? '')) {
  const opt = options(process.argv.slice(2));
  let [spec] = opt._;
  const scratch = await mkdtemp(join(tmpdir(), 'os-pack-'));
  try {
    if (!spec) {
      const { stdout } = await run('npm', ['pack', '--ignore-scripts', '--silent', '--pack-destination', scratch], { cwd: ROOT });
      spec = join(scratch, stdout.trim().split('\n').pop());
    } else if (existsSync(spec)) spec = resolve(spec);
    console.log(`✅ ${spec} works for a new user (version ${await checkConsumer(spec, { version: opt.version })})`);
    if (opt.bundle) console.log(`✅ ${opt.bundle} works in an MCP app (version ${await checkBundle(opt.bundle, { version: opt.version })})`);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
