import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const bin = fileURLToPath(new URL('../bin/open-simulator.js', import.meta.url));
let server;
let site;
before(async () => {
  server = createServer((_, answer) => answer.end('<title>Shop</title>Tea')).listen(0, '127.0.0.1');
  await once(server, 'listening');
  site = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

/** A project with two flows and these settings, and a command to run in it. */
function project(settings) {
  const dir = mkdtempSync(join(tmpdir(), 'os-settings-'));
  mkdirSync(join(dir, 'flows'));
  writeFileSync(join(dir, 'flows/cart.yaml'), `tags: [slow]\nsteps:\n  - open: ${site}/cart\n  - assertVisible: Tea`);
  writeFileSync(join(dir, 'flows/home.yaml'), `- open: ${site}\n- assertVisible: Tea`);
  writeFileSync(join(dir, 'open-simulator.yaml'), settings);
  const { CI: _, ...env } = process.env;
  const run = async (args, more = {}) => {
    const child = spawn(process.execPath, [bin, ...args], { cwd: dir, env: { ...env, ...more } });
    let said = '';
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text) => (said += text));
    const [status] = await once(child, 'close');
    return { status, said };
  };
  return { dir, run };
}

test('run alone takes the flows and options of the project, and uses a server that is there', async () => {
  const { dir, run } = project('flows: flows\nstart: exit 7\nparallel: 2\nout: results\n');
  const all = await run(['run']);
  assert.equal(all.status, 0, all.said);
  assert.match(all.said, /^Settings from open-simulator\.yaml: flows, start, parallel, out$/m);
  assert.ok(all.said.includes(`Using the server that already answers at ${site}\n`));
  assert.match(all.said, /2 of 2 flows passed.*results/);
  assert.ok(existsSync(join(dir, 'results/index.html')));
  assert.equal((await fetch(site)).status, 200, 'the server is left running');
  const ci = await run(['run'], { CI: 'true' });
  assert.match(ci.said, /answers at \S+ already\. Stop it/);
  const other = await run(['run', '--base-url', site.replace('127.0.0.1', 'localhost'), '--out', 'mine']);
  assert.match(other.said, /^Settings from open-simulator\.yaml: flows, parallel$/m, 'the command line wins');
});

test('a flow in the command runs whatever its tags, and an address has nothing to do with the project', async () => {
  const { run } = project('flows: [flows]\ntag: not slow\nretries: 1\n');
  assert.match((await run(['validate'])).said, /1 of 2 flows: home\n/);
  const one = await run(['run', 'flows/cart.yaml', '--repeat', '2']);
  assert.equal(one.status, 0, one.said);
  assert.match(one.said, /2 of 2 runs passed/);
  assert.doesNotMatch(one.said, /Settings from/);
  assert.doesNotMatch((await run(['run', site])).said, /Settings from/);

  const { dir, run: again } = project('start: exit 7');
  writeFileSync(join(dir, 'other.yaml'), '- open: "data:text/html,Tea"');
  writeFileSync(join(dir, 'page.html'), 'Tea');
  assert.equal((await again(['run', 'other.yaml'])).status, 0, 'no server of this project is needed');
  assert.doesNotMatch((await again(['run', 'page.html'])).said, /Settings from/);
});

test('a mistake in the file is named, and a flow of that name is no settings file', async () => {
  for (const [text, reason] of [
    ['paralel: 2', /open-simulator\.yaml: there is no setting "paralel"\. Did you mean parallel\?/],
    ['device: Pixel 7', /there is no setting "device"\. The settings are flows, start/],
    ['flows: []', /flows must be a folder/],
    ['film: 3', /film must be true or false/],
    ['start: [a]', /start must be a text/],
    ['a: [', /not valid YAML \(line 1\)/],
    ['flows: flows\nparallel: 99', /parallel/],
  ]) {
    const { status, said } = await project(text).run(['run']);
    assert.equal(status, 2, said);
    assert.match(said, reason);
  }
  assert.match((await project('steps: [{ wait: 1 }]').run(['run'])).said, /name your flows in open-simulator\.yaml/);
  assert.equal((await project('steps: [{ wait: 1 }]').run(['run', 'open-simulator.yaml'])).status, 0);
});
