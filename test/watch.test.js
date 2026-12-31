import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { sleep } from '../src/exec.js';
import { runOnChange, watchFolders } from '../src/watch.js';

const bin = fileURLToPath(new URL('../bin/open-simulator.js', import.meta.url));
const newDir = () => realpathSync(mkdtempSync(join(tmpdir(), 'os-watch-')));
const until = async (check, what) => {
  for (const end = Date.now() + 20_000; !check(); ) {
    if (Date.now() > end) assert.fail(`waited too long for ${what}`);
    await sleep(30);
  }
};

test('it hears of files in the project, also in new folders, and not of what tools write', async () => {
  const dir = newDir();
  for (const name of ['src', 'node_modules', '.git', 'open-simulator-out', 'report']) mkdirSync(join(dir, name));
  const heard = new Set();
  const stop = watchFolders([dir], { skip: [join(dir, 'report')], onChange: (path) => heard.add(path.slice(dir.length + 1)) });
  try {
    for (const name of ['node_modules/a.js', '.git/index', 'open-simulator-out/report.json', 'report/report.json', 'server.log', 'data.sqlite-wal']) writeFileSync(join(dir, name), 'a');
    writeFileSync(join(dir, 'src/app.js'), 'a');
    mkdirSync(join(dir, 'src/new'));
    await until(() => heard.has('src/new'), 'the new folder');
    writeFileSync(join(dir, 'src/new/page.js'), 'a');
    await until(() => heard.has('src/new/page.js'), 'a file in the new folder');
    assert.deepEqual([...heard].sort(), ['src/app.js', 'src/new', 'src/new/page.js']);
  } finally {
    stop();
  }
});

/** Runs that do `during` and end by themselves. */
const fakeRuns = (during, code = 1) => {
  const runs = [];
  const start = (_, args) => {
    const child = Object.assign(new EventEmitter(), { kill: () => child.emit('exit', null) });
    runs.push(args);
    during(runs.length);
    setTimeout(() => child.emit('exit', code), 100);
    return child;
  };
  return { runs, start };
};

test('a file that every run writes does not start runs without end', async () => {
  const dir = newDir();
  const flow = join(dir, 'flow.yaml');
  writeFileSync(flow, '- back');
  const lines = [];
  const { runs, start } = fakeRuns(() => appendFileSync(join(dir, 'visits.json'), '1'));
  const controller = new AbortController();
  const done = runOnChange(['run', flow], { bin, flows: [flow], outDir: join(dir, 'out'), signal: controller.signal, log: (line) => lines.push(line), start });
  await until(() => lines.some((line) => /Waiting for a change/.test(line)), 'the end of the runs');
  assert.equal(runs.length, 3);
  assert.match(lines.join('\n'), /visits\.json changes during every run, so it is not watched any more/);
  // An edit still counts, also of a flow outside the folder that it was started in.
  appendFileSync(flow, '\n- back');
  await until(() => runs.length === 4, 'the run after an edit');
  controller.abort();
  assert.equal(await done, 130);
});

test('it ends by itself where this machine has no such simulator', async () => {
  const { runs, start } = fakeRuns(() => {}, 3);
  assert.equal(await runOnChange(['run', 'x'], { bin, outDir: newDir(), signal: new AbortController().signal, log: () => {}, start }), 3);
  assert.equal(runs.length, 1);
});

test('run --watch tries a repaired page again, until it is stopped', async () => {
  const dir = newDir();
  writeFileSync(join(dir, 'index.html'), '<title>Shop</title><h1>Closed</h1>');
  writeFileSync(join(dir, 'flow.yaml'), '- open: index.html\n- assertVisible: { text: Welcome, timeout: 500 }\n');
  const child = spawn(process.execPath, [bin, 'run', 'flow.yaml', '--watch'], { cwd: dir });
  let out = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (out += data));
  try {
    await until(() => /❌ Failed[\s\S]*Waiting for a change/.test(out), `the first run: ${out}`);
    writeFileSync(join(dir, 'index.html'), '<title>Shop</title><h1>Welcome</h1>');
    await until(() => /↻ index\.html changed[\s\S]*✅ Passed[\s\S]*Waiting for a change/.test(out), 'the second run');
  } finally {
    child.kill('SIGINT');
  }
  const [code] = await new Promise((done) => (child.exitCode === null ? child.once('exit', (...ended) => done(ended)) : done([child.exitCode])));
  assert.equal(code, 130);
  assert.equal(out.match(/Waiting for a change/g).length, 2, out);
});

test('--watch is refused where it makes no sense', () => {
  const cli = (...args) => spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', input: '- back' });
  for (const [args, message] of [
    [['run', '- back', '--watch', '--json'], /--json prints one result/],
    [['run', '-', '--watch'], /pass a file instead of -/],
    [['validate', '- back', '--watch'], /--watch works with the command run only/],
  ]) {
    const { status, stderr, stdout } = cli(...args);
    assert.equal(status, 2);
    assert.match(stderr + stdout, message);
  }
});
