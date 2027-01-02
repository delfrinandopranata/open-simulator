import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';
import { FREE_RUNNERS } from '../src/targets.js';
import { MAIN, REPO, STABLE_CHECKS } from '../automation/config.mjs';
import { checkBundle, checkConsumer } from '../automation/consumer.mjs';
import { generate } from '../automation/generate.mjs';
import { build, findRepair, isDue, isResting, merge, propose, readFindings, record } from '../automation/maintain.mjs';
import { checkProblems, eligibility, mergeProblems } from '../automation/policy.mjs';
import { fixForward, pack, plan, promote, publish } from '../automation/release.mjs';
import { NAME, REGISTRY, register } from '../automation/registry.mjs';
import { dependency, lockfileProblems, pickPatch, RULES } from '../automation/repairs.mjs';
import { AREAS, areaOf, checks, isWeekly, parseCoverage, PART_MINUTES, PARTS } from '../automation/review.mjs';
import { commitLevel, nextVersion, releaseNotes, subjectProblem } from '../automation/version.mjs';
import { decide, watch } from '../automation/watchdog.mjs';
import { fakeRepo } from './helpers/fake-repo.js';

const root = new URL('..', import.meta.url).pathname;
const passed = STABLE_CHECKS.map((name) => ({ name: `verify / ${name}`, conclusion: 'success' }));
const offline = RULES.filter((r) => r.id !== 'dependency-patch');
// The driver of v1.0.0, with an example that it can run.
const popup = {
  'src/drivers/browser.js': readFileSync(join(root, 'test/fixtures/browser-v1.0.0.js'), 'utf8'),
  'examples/browser.yaml': 'target: browser\nsteps:\n  - open: examples/demo.html\n  - tap: Greet\n  - assertVisible: Hello\n',
};

/** What the release workflow does, without its test jobs. */
async function release(sandbox, { stopAt = Infinity } = {}) {
  const planned = await plan({ api: sandbox.api, dir: sandbox.dir });
  if (planned.mode === 'publish') {
    const folder = join(sandbox.scratch, `${planned.version}-${planned.source.slice(0, 7)}`);
    sandbox.checkout(planned.source);
    const meta = await pack({ dir: sandbox.dir, version: planned.version, source: planned.source, out: folder });
    sandbox.checkout(planned.source);
    sandbox.state.stopAt = sandbox.state.writes.length + stopAt;
    const result = await publish({ api: sandbox.api, dir: sandbox.dir, folder });
    if (result.state === 'stale') return { planned, result };
    return { planned, meta, folder, result, alias: await promote({ api: sandbox.api, dir: sandbox.dir, version: planned.version }) };
  }
  if (planned.mode === 'promote') return { planned, alias: await promote({ api: sandbox.api, dir: sandbox.dir, version: planned.version }) };
  return { planned };
}

test('an idle cycle finds a bug, repairs it, merges it and releases one patch that installs', async (t) => {
  const sandbox = fakeRepo(t, { files: popup });
  const { api, dir, state, refs } = sandbox;
  const base = refs()['refs/heads/main'];
  const { repair, failures } = await findRepair({ base, repoDir: dir, rules: offline });
  assert.deepEqual(failures, []);
  assert.equal(repair.rule, 'popup-close');
  assert.match(repair.before, /broken/);
  assert.deepEqual(repair.files.map((f) => f.path), ['src/drivers/browser.js', 'test/popup-close.test.js']);

  const again = await build({ rule: 'popup-close', base, repoDir: dir, rules: offline });
  assert.equal(again.head, repair.head, 'every job that makes the change gets the same commit');
  const pr = await propose({ api, repoDir: dir, rule: repair.rule, base, fingerprint: repair.fingerprint, rules: offline });
  assert.equal((await propose({ api, repoDir: dir, rule: repair.rule, base, fingerprint: repair.fingerprint, rules: offline })).number, pr.number, 'no second pull request');
  assert.equal(state.pulls.length, 1);
  // As the rule on main has it.
  state.requiredChecks = passed.map((job) => job.name);
  const { sha } = await merge({ api, repoDir: dir, rule: repair.rule, number: pr.number, base, head: pr.head, jobs: passed, rules: offline });
  assert.equal(refs()['refs/heads/main'], sha);
  assert.equal(refs()[`refs/heads/${pr.branch}`], undefined, 'its branch is gone');

  // The merge started no other workflow, so the cycle itself goes on to the release.
  const { planned, meta, folder, result, alias } = await release(sandbox);
  assert.equal(planned.version, '1.0.1');
  assert.equal(meta.source, sha);
  assert.equal(result.state, 'published');
  assert.equal(alias.state, 'promoted');
  assert.equal(refs()['refs/tags/v1'], meta.commit);
  assert.equal(refs()['refs/heads/main'], sha, 'the release never changes main');
  assert.equal(await checkConsumer(join(folder, meta.package), { version: '1.0.1' }), '1.0.1');

  const writes = state.writes.length;
  const before = refs();
  for (let cycle = 0; cycle < 3; cycle++) {
    assert.equal((await findRepair({ base: sha, repoDir: dir, rules: offline })).repair, null);
    assert.equal((await release(sandbox)).planned.mode, 'none');
  }
  assert.equal(state.writes.length, writes, 'quiet cycles write nothing');
  assert.deepEqual(refs(), before);
});

test('a repair merges only when it is exactly what was tested', async (t) => {
  const { api, dir, state, refs, land, git } = fakeRepo(t, { files: popup });
  const base = refs()['refs/heads/main'];
  const { fingerprint } = await build({ rule: 'popup-close', base, repoDir: dir, rules: offline });
  const pr = await propose({ api, repoDir: dir, rule: 'popup-close', base, fingerprint, rules: offline });
  const attempt = (extra = {}) => merge({ api, repoDir: dir, rule: 'popup-close', number: pr.number, base, head: pr.head, jobs: passed, rules: offline, ...extra });
  const item = state.pulls[0];

  await assert.rejects(attempt({ jobs: passed.slice(1) }), /unit \(Node 20\) did not run/);
  for (const conclusion of ['failure', 'skipped', 'cancelled', null]) {
    await assert.rejects(attempt({ jobs: [...passed.slice(1), { name: `verify / ${STABLE_CHECKS[0]}`, conclusion }] }), /not complete/);
  }
  await assert.rejects(attempt({ head: base }), /gives another commit/);
  for (const [field, value, message] of [
    ['user', { login: 'somebody' }, /opened by somebody/],
    ['head', { ...item.head, repo: { full_name: 'fork/open-simulator' } }, /another repository/],
    ['head', { ...item.head, sha: base }, /commit changed/],
    ['draft', true, /draft/],
  ]) {
    const saved = item[field];
    item[field] = value;
    await assert.rejects(attempt(), message);
    item[field] = saved;
  }
  state.reviews = [{ user: { login: 'owner' }, state: 'CHANGES_REQUESTED' }];
  await assert.rejects(attempt(), /asked for changes/);
  state.reviews = [];
  state.reviewRequired = true;
  await assert.rejects(attempt(), /did not allow the merge/);
  state.reviewRequired = false;
  land('docs: something else', { 'docs/x.md': 'x' });
  await assert.rejects(attempt(), /main moved/);
  assert.equal(item.state, 'open');
  assert.deepEqual(Object.keys(state.statuses).filter((commit) => commit !== pr.head), [], 'no result on a commit that was not tested');
  assert.equal(git('ls-remote', 'origin', 'refs/tags/v1.0.1'), '');
});

test('nothing is written when paused, private or unclear', async (t) => {
  const { api, dir, state, refs, land } = fakeRepo(t, { files: popup });
  const base = refs()['refs/heads/main'];
  const { fingerprint } = await build({ rule: 'popup-close', base, repoDir: dir, rules: offline });
  const blocked = async (reason) => {
    const { ok, reason: why } = await eligibility(api);
    assert.equal(ok, false);
    assert.match(why, reason);
    await assert.rejects(propose({ api, repoDir: dir, rule: 'popup-close', base, fingerprint, rules: offline }), reason);
    await assert.rejects(promote({ api, dir, version: '1.0.0' }), reason);
    await assert.rejects(record({ api, problems: [{ fingerprint: 'x' }], healthy: false }), reason);
  };
  for (const [field, value, reason] of [['private', true, /not public/], ['visibility', undefined, /not public/], ['full_name', 'fork/x', /not delfrinandopranata/], ['default_branch', 'dev', /default branch/]]) {
    const saved = state.repo[field];
    state.repo[field] = value;
    await blocked(reason);
    state.repo[field] = saved;
  }
  land('chore: pause', { '.github/automation.json': '{"paused": true, "reason": "holiday"}' });
  await blocked(/paused.*holiday/);
  land('chore: break the switch', { '.github/automation.json': 'oops' });
  await blocked(/could not be read/);
  assert.deepEqual(state.writes, []);
  assert.equal(refs()['refs/tags/v1'], undefined);
});

test('a release that stops after any step is finished by the next run, once', async (t) => {
  // Draft, four files and the publication are the writes of one release.
  for (let stopAt = 1; stopAt <= 6; stopAt++) {
    const sandbox = fakeRepo(t);
    sandbox.land('fix: something', { 'src/index.js': `${sandbox.read('src/index.js')}// fixed\n` });
    await assert.rejects(release(sandbox, { stopAt }), /stopped/, `write ${stopAt}`);
    assert.equal(sandbox.refs()['refs/tags/v1'], undefined, 'the alias waits for a complete release');
    const { alias } = await release(sandbox);
    assert.equal(alias.state, 'promoted');
    assert.deepEqual(sandbox.state.releases.map((r) => [r.tag_name, r.draft]), [['v1.0.0', false], ['v1.0.1', false]]);
    assert.deepEqual(sandbox.state.assets.map((a) => a.name).sort(), ['SHA256SUMS', 'open-simulator-1.0.1.mcpb', 'open-simulator-1.0.1.tgz', 'release.json']);
    assert.equal((await release(sandbox)).planned.mode, 'none');
  }
});

test('a stopped release with a tag is finished before newer changes, and a draft without one moves on', async (t) => {
  const sandbox = fakeRepo(t);
  const { land, read, state, refs, git } = sandbox;
  const first = land('fix: one', { 'src/index.js': `${read('src/index.js')}// one\n` });
  await assert.rejects(release(sandbox, { stopAt: 6 }), /stopped/);
  state.releases.at(-1).draft = true; // Stopped just before the publication: the tag is there.
  const second = land('feat: two', { 'src/index.js': `${read('src/index.js')}// two\n` });
  const one = await release(sandbox);
  assert.deepEqual([one.planned.version, one.planned.source], ['1.0.1', first]);
  const two = await release(sandbox);
  assert.deepEqual([two.planned.version, two.planned.source], ['1.1.0', second]);
  assert.equal(refs()['refs/tags/v1'], two.meta.commit);

  land('fix: three', { 'src/index.js': `${read('src/index.js')}// three\n` });
  await assert.rejects(release(sandbox, { stopAt: 2 }), /stopped/);
  const fourth = land('fix: four', { 'src/index.js': `${read('src/index.js')}// four\n` });
  const { meta } = await release(sandbox);
  assert.deepEqual([meta.version, meta.source], ['1.1.1', fourth]);
  assert.equal(state.releases.filter((r) => r.tag_name === 'v1.1.1').length, 1);
  assert.equal(git('rev-parse', `${refs()['refs/tags/v1.1.1']}^`), fourth);
});

test('a release goes public although GitHub breaks off its answer', async (t) => {
  t.after(() => delete process.env.OPEN_SIMULATOR_RETRY_MS);
  process.env.OPEN_SIMULATOR_RETRY_MS = '1';
  const broken = new Error('gh api -X PATCH repos/a/b/releases/2 --input - failed (exit 1): unexpected end of JSON input');
  for (const { wasDone, times } of [{ wasDone: true, times: 1 }, { wasDone: false, times: 2 }]) {
    const sandbox = fakeRepo(t);
    sandbox.land('fix: something', { 'src/index.js': `${sandbox.read('src/index.js')}// fixed\n` });
    const { patch } = sandbox.api;
    let left = times;
    sandbox.api.patch = async (path, body) => {
      if (body.draft !== false || !left) return patch(path, body);
      left--;
      if (wasDone) await patch(path, body);
      throw broken;
    };
    assert.equal((await release(sandbox)).alias.state, 'promoted');
    assert.deepEqual(sandbox.state.releases.map((r) => [r.tag_name, r.draft]), [['v1.0.0', false], ['v1.0.1', false]]);
  }
  const sandbox = fakeRepo(t);
  sandbox.land('fix: something', { 'src/index.js': `${sandbox.read('src/index.js')}// fixed\n` });
  const { patch } = sandbox.api;
  sandbox.api.patch = async (path, body) => (body.draft === false ? Promise.reject(broken) : patch(path, body));
  await assert.rejects(release(sandbox), /unexpected end of JSON/, 'it does not try for ever');
});

test('conflicting or late writers never change a published release', async (t) => {
  const sandbox = fakeRepo(t);
  const { api, dir, state, land, read, refs, git, checkout } = sandbox;
  land('fix: one', { 'src/index.js': `${read('src/index.js')}// one\n` });
  const { meta, folder } = await release(sandbox);

  checkout(meta.source);
  assert.equal((await publish({ api, dir, folder })).state, 'current', 'a repeated event');
  state.assets[0].data = Buffer.from('tampered');
  checkout(meta.source);
  await assert.rejects(publish({ api, dir, folder }), /published v1.0.1 has a different/);

  assert.equal((await promote({ api, dir, version: '1.0.0' })).state, 'newer', 'the alias never moves back');
  git('push', '-q', '--force', 'origin', 'origin/main:refs/tags/v1');
  await assert.rejects(promote({ api, dir, version: '1.0.1' }), /not a release/);
  assert.equal(refs()['refs/tags/v1.0.1'], meta.commit);

  const other = fakeRepo(t);
  other.land('fix: one', { 'src/index.js': `${other.read('src/index.js')}// one\n` });
  other.state.releases.push({ id: 50, tag_name: 'v1.0.1', draft: true, body: 'my own notes' });
  await assert.rejects(release(other), /somebody else started a draft/);
});

test('the bundle of a release is the same each time, starts in an MCP app, and must be what was tested', async (t) => {
  const sandbox = fakeRepo(t);
  const { dir, land, read, checkout, scratch } = sandbox;
  land('fix: one', { 'src/index.js': `${read('src/index.js')}// one\n` });
  const { version, source } = await plan({ api: sandbox.api, dir });
  const build = async (name) => (checkout(source), pack({ dir, version, source, out: join(scratch, name) }));
  const meta = await build('one');
  assert.equal((await build('two')).bundleSha256, meta.bundleSha256);
  const file = join(scratch, 'one', meta.bundle);
  assert.equal(await checkBundle(file, { version }), version);
  writeFileSync(file, 'other');
  checkout(source);
  await assert.rejects(publish({ api: sandbox.api, dir, folder: join(scratch, 'one') }), /does not match its checksum/);
});

test('a release is listed in the MCP Registry only as far as the owner allows, and only once', async (t) => {
  const sandbox = fakeRepo(t);
  const { api, land, read } = sandbox;
  const allow = (registry) => land('ci: registry', { '.github/automation.json': JSON.stringify({ paused: false, registry }) });
  const ship = async (n) => (land(`fix: ${n}`, { 'src/index.js': `${read('src/index.js')}// ${n}\n` }), (await release(sandbox)).meta);
  const listed = {};
  const calls = [];
  let lose = false;
  const fetch = async (url, { method = 'GET', headers, body } = {}) => {
    calls.push(`${method} ${url}`);
    const answer = (status, value) => ({ ok: status < 400, status, text: async () => JSON.stringify(value) });
    if (url.startsWith('https://github.test/')) return answer(200, { value: headers.authorization === 'Bearer request' && new URL(url).searchParams.get('audience') === REGISTRY ? 'identity' : 'no' });
    const path = url.slice(REGISTRY.length);
    if (path === '/v0.1/auth/github-oidc') return JSON.parse(body).oidc_token === 'identity' ? answer(200, { registry_token: 'bearer' }) : answer(401, {});
    if (path === '/v0.1/publish') {
      if (headers.authorization !== 'Bearer bearer') return answer(401, {});
      const server = JSON.parse(body);
      listed[server.version] = server;
      return lose ? answer(502, 'bad gateway') : answer(200, { server });
    }
    const which = path.match(/versions\/(.+)$/)[1];
    const server = which === 'latest' ? Object.values(listed).at(-1) : listed[which];
    return server ? answer(200, { server }) : answer(404, {});
  };
  const env = { ACTIONS_ID_TOKEN_REQUEST_URL: 'https://github.test/token?x=1', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'request' };
  const list = (version) => register({ api, version, fetch, env, wait: 1 });

  allow(undefined);
  const one = await ship(1);
  assert.equal((await list(one.version)).state, 'skipped', 'off unless the owner turns it on');
  assert.deepEqual(calls, []);
  allow('once');
  assert.match((await list('1.0.0')).reason, /has no open-simulator-1.0.0.mcpb/);
  assert.equal((await list(one.version)).state, 'listed');
  assert.equal(listed[one.version].name, NAME);
  assert.deepEqual(listed[one.version].packages.map((p) => [p.identifier, p.fileSha256]), [[`https://github.com/${REPO}/releases/download/v1.0.1/open-simulator-1.0.1.mcpb`, one.bundleSha256]]);
  assert.ok(listed[one.version].description.length <= 100, 'the limit of the registry');
  assert.equal((await list(one.version)).state, 'current');
  const two = await ship(2);
  assert.match((await list(two.version)).reason, /allows one version/);
  allow('always');
  lose = true;
  assert.equal((await list(two.version)).state, 'listed', 'an answer that got lost');
  assert.equal(calls.filter((c) => c.endsWith('/publish')).length, 2);
  listed[two.version].packages[0].fileSha256 = 'f'.repeat(64);
  await assert.rejects(list(two.version), /another file/);
  const three = await ship(3);
  land('ci: pause', { '.github/automation.json': JSON.stringify({ paused: true, registry: 'always' }) });
  await assert.rejects(list(three.version), /paused/);
  assert.equal(listed[three.version], undefined);
  allow('yes');
  await assert.rejects(list(three.version), /must be false/);

  // A called workflow gets no more than its caller has, and GitHub refuses to start it otherwise.
  const jobsOf = (name) => parse(readFileSync(join(root, '.github/workflows', name), 'utf8')).jobs;
  assert.deepEqual(jobsOf('release.yml').registry.permissions, { contents: 'read', 'id-token': 'write' });
  const granted = jobsOf('maintain.yml').release.permissions;
  for (const [id, { permissions = {} }] of Object.entries(jobsOf('release.yml'))) {
    for (const [scope, level] of Object.entries(permissions)) assert.ok([level, 'write'].includes(granted[scope]), `maintain.yml does not grant ${scope}: ${level} for ${id}`);
  }
});

test('two releases that overlap never fight over a version, and the later change still ships', async (t) => {
  const sandbox = fakeRepo(t);
  const { api, dir, land, read, refs, checkout } = sandbox;
  const prepare = async (name) => {
    const { version, source } = await plan({ api, dir });
    const folder = join(sandbox.scratch, name);
    checkout(source);
    const meta = await pack({ dir, version, source, out: folder });
    return { meta, folder, publish: () => (checkout(source), publish({ api, dir, folder })) };
  };
  land('fix: one', { 'src/index.js': `${read('src/index.js')}// one\n` });
  const first = await prepare('first');
  land('fix: two', { 'src/index.js': `${read('src/index.js')}// two\n` });
  const second = await prepare('second');
  assert.equal(first.meta.version, second.meta.version);

  assert.equal((await first.publish()).state, 'published');
  assert.equal((await second.publish()).state, 'stale');
  assert.equal(refs()['refs/tags/v1.0.1'], first.meta.commit, 'the published tag stays');
  assert.equal((await release(sandbox)).result.version, '1.0.2');

  const workflow = parse(readFileSync(join(root, '.github/workflows/release.yml'), 'utf8'));
  assert.deepEqual(workflow.concurrency, { group: 'release', queue: 'max', 'cancel-in-progress': false }, 'and they normally wait for each other, however many');
  const [own] = workflow.jobs.smoke.steps;
  assert.equal(own.with.ref, 'v${{ needs.plan.outputs.version }}', 'a release is tested as its own version expects, not as a newer main does');
});

test('of several pushes that waited, only the newest does the work', async (t) => {
  const sandbox = fakeRepo(t);
  const { api, dir, land, read } = sandbox;
  const older = land('fix: one', { 'src/index.js': `${read('src/index.js')}// one\n` });
  const newer = land('fix: two', { 'src/index.js': `${read('src/index.js')}// two\n` });
  assert.equal((await plan({ api, dir, pushed: older })).mode, 'superseded');
  const planned = await plan({ api, dir, pushed: newer });
  assert.deepEqual([planned.mode, planned.version, planned.commits.length], ['publish', '1.0.1', 2], 'and it holds both changes');

  const { jobs } = parse(readFileSync(join(root, '.github/workflows/release.yml'), 'utf8'));
  assert.equal(jobs.verify.if, "needs.plan.outputs.mode != 'superseded'");
});

test('a release that does not install keeps the alias, and can be undone with a new patch', async (t) => {
  const sandbox = fakeRepo(t);
  const { api, dir, land, read, refs, state } = sandbox;
  await release(sandbox);
  const good = refs()['refs/tags/v1'];
  const index = read('src/index.js');
  land('fix: break it', { 'src/index.js': 'throw new Error("broken")\n', 'src/extra.js': '' });
  const planned = await plan({ api, dir });
  sandbox.checkout(planned.source);
  const folder = join(sandbox.scratch, 'bad');
  await pack({ dir, version: planned.version, source: planned.source, out: folder });
  sandbox.checkout(planned.source);
  await publish({ api, dir, folder });
  // The installation test fails here, so promote never runs.
  assert.equal(refs()['refs/tags/v1'], good);

  sandbox.checkout('origin/main');
  process.env.GIT_AUTHOR_NAME = process.env.GIT_COMMITTER_NAME = 'Dev';
  process.env.GIT_AUTHOR_EMAIL = process.env.GIT_COMMITTER_EMAIL = 'dev@example.com';
  const { branch, files } = await fixForward({ dir, bad: 'v1.0.1' });
  for (const name of ['AUTHOR_NAME', 'COMMITTER_NAME', 'AUTHOR_EMAIL', 'COMMITTER_EMAIL']) delete process.env[`GIT_${name}`];
  assert.deepEqual(files, ['src/extra.js', 'src/index.js']);
  assert.equal(read('src/index.js'), index);
  sandbox.git('push', '-q', 'origin', `${branch}:main`);
  const { meta, alias } = await release(sandbox);
  assert.equal(meta.version, '1.0.2');
  assert.equal(alias.state, 'promoted');
  assert.equal(state.releases.filter((r) => !r.draft).length, 3, 'the bad release stays as it was');
});

test('the version follows what users get, not what commits are called', async (t) => {
  const src = (n) => ({ 'src/index.js': `// ${n}\n` });
  const cases = [
    ['docs only', [['fix: a typo', { 'README.md': 'x' }], ['ci: x', { '.github/workflows/x.yml': 'x' }]], 'none'],
    ['request files', [['feat: run', { '.open-simulator/run.json': '{}' }]], 'none'],
    ['scripts in package.json', [['feat: x', (s) => ({ 'package.json': s.read('package.json').replace('"scripts": {', '"scripts": {"x": "y",') })]], 'none'],
    ['no prefix', [['Handle empty pages', src(1)]], '1.0.1'],
    ['misnamed', [['docs: really code', src(1)]], '1.0.1'],
    ['mixed', [['fix: a', src(1)], ['feat(cli): b', src(2)], ['docs: c', { 'README.md': 'x' }]], '1.1.0'],
    ['breaking mark', [['feat!: a', src(1)], ['fix: b', src(2)]], '2.0.0'],
    ['breaking note', [['fix: a\n\nBREAKING CHANGE: gone', src(1)]], '2.0.0'],
    ['cancelled out', [['feat: a', { 'src/new.js': 'x' }], ['Revert a', { 'src/new.js': null }]], 'none'],
  ];
  for (const [name, commits, expected] of cases) {
    const sandbox = fakeRepo(t);
    sandbox.git('push', '-q', 'origin', 'v1.0.0:refs/tags/v1');
    for (const [message, changes] of commits) sandbox.land(message, typeof changes === 'function' ? changes(sandbox) : changes);
    const { mode, version } = await plan({ api: sandbox.api, dir: sandbox.dir });
    assert.equal(mode === 'none' ? 'none' : version, expected, name);
  }
  assert.equal(commitLevel({ subject: 'feat!: x', files: ['docs/x.md'] }), 'none');
  assert.equal(nextVersion('1.9.9', 'minor'), '1.10.0');
});

test('a new major leaves the alias of the old one alone', async (t) => {
  const sandbox = fakeRepo(t);
  await release(sandbox);
  const old = sandbox.refs()['refs/tags/v1'];
  sandbox.land('feat!: new shape', { 'src/index.js': `${sandbox.read('src/index.js')}// 2\n` });
  const { meta } = await release(sandbox);
  assert.equal(meta.version, '2.0.0');
  assert.equal(sandbox.refs()['refs/tags/v1'], old);
  assert.equal(sandbox.refs()['refs/tags/v2'], meta.commit);
});

test('release notes explain migration and mention nobody', () => {
  const commits = [{ sha: 'a'.repeat(40), subject: 'feat: thanks @someone', body: 'Migration: pass --serial\nBREAKING CHANGE: x', files: ['src/a.js'] }];
  const text = releaseNotes({ version: '2.0.0', previous: '1.0.0', source: 'b'.repeat(40), commits, repo: REPO });
  assert.match(text, /## Breaking changes\n\n- Thanks/);
  assert.match(text, /- pass --serial\n- x/);
  assert.doesNotMatch(text, /@someone/);
});

test('a footer of several lines reaches the release notes whole, and ends where the next one begins', () => {
  const body = 'Some reason.\n\nBREAKING CHANGE: the option is gone,\n  use --out\nMigration: rename\nit\nReviewed-by: Z\n\nmore';
  const text = releaseNotes({ version: '2.0.0', previous: '1.0.0', source: 'b'.repeat(40), commits: [{ sha: 'a'.repeat(40), subject: 'feat!: x', body, files: ['src/a.js'] }], repo: REPO });
  assert.match(text, /- the option is gone, use --out\n- rename it\n\n/);
  assert.doesNotMatch(text, /Reviewed|more/);
});

test('a title has to be a Conventional Commit', () => {
  for (const title of ['feat: a', 'fix(cli): b', 'feat!: c', 'docs(site)!: d: e', 'chore: update x to 1.2.3']) assert.equal(subjectProblem(title), null, title);
  for (const title of ['', 'Fix it', 'fix:a', 'fix : a', 'fix(): a', 'feature: a', 'Feat: a', 'fix: ']) assert.ok(subjectProblem(title), title);
});

test('protected files and large changes always need a person', () => {
  const file = (path, added = 1, removed = 0) => ({ path, added, removed });
  assert.deepEqual(mergeProblems([file('src/elements.js'), file('test/x.test.js')]), []);
  for (const path of ['.github/workflows/ci.yml', '.github/automation.json', 'automation/config.mjs', 'action.yml', 'src/drivers/android.js', 'src/redact.js', 'src/cloud.js']) {
    assert.match(mergeProblems([file(path)]).join(), /protected/, path);
  }
  assert.match(mergeProblems([file('README.md', 200, 51)]).join(), /251 lines/);
  assert.match(mergeProblems(Array.from({ length: 9 }, (_, i) => file(`src/${i}.js`))).join(), /9 files/);
  assert.match(mergeProblems([file('package-lock.json')]).join(), /dependency check/);
  assert.deepEqual(mergeProblems([file('package.json'), file('package-lock.json', 900, 900)], { lockfileChecked: true }), []);
  assert.match(mergeProblems([]).join(), /changes nothing/);
  assert.equal(checkProblems([]).length, STABLE_CHECKS.length);
});

test('dependency patches are picked and checked with care', async (t) => {
  const now = Date.parse('2026-12-24');
  const time = { '1.2.3': '2026-01-01', '1.2.4': '2026-06-01', '1.2.5': '2026-12-23', '1.3.0': '2026-06-01', '1.2.6-beta.1': '2026-06-01' };
  assert.equal(pickPatch('1.2.3', { versions: Object.keys(time), time }, now), '1.2.4', 'not the one from yesterday, not a minor');
  assert.equal(pickPatch('1.2.4', { versions: Object.keys(time), time }, now), undefined);

  const entry = (version, extra) => ({ version, resolved: `https://registry.npmjs.org/a/-/a-${version}.tgz`, integrity: 'sha512-x', license: 'MIT', ...extra });
  const lock = (packages) => ({ packages: { '': {}, ...packages } });
  const check = (now, was = { a: entry('1.0.0') }) => lockfileProblems(lock(was), lock(now)).join();
  assert.equal(check({ a: entry('1.0.1') }), '');
  assert.match(check({ a: entry('1.1.0') }), /not a patch/);
  assert.match(check({ a: entry('1.0.1'), b: entry('1.0.0') }), /b is new/);
  assert.match(check({}), /disappeared/);
  assert.match(check({ a: entry('1.0.1', { resolved: 'https://evil.example/a.tgz' }) }), /comes from/);
  assert.match(check({ a: entry('1.0.1', { hasInstallScript: true }) }), /runs a script/);
  assert.match(check({ a: entry('1.0.1', { integrity: undefined }) }), /no checksum/);

  // A registry that cannot be reached is reported, and hides no other rule.
  const { dir, refs } = fakeRepo(t);
  const broken = dependency(async () => Promise.reject(new Error('registry is down')));
  const { repair, failures } = await findRepair({ base: refs()['refs/heads/main'], repoDir: dir, rules: [broken, ...offline] });
  assert.equal(repair, null);
  assert.match(failures[0].cause, /registry is down/);
});

test('a finding is written down once, rests after two attempts, and is closed when it is gone', async (t) => {
  const { api, state } = fakeRepo(t);
  const problem = { fingerprint: 'abc', title: 'A check fails', cause: 'why', repeat: 'npm test', sha: 'x' };
  const now = new Date('2026-12-24T00:00:00Z');
  await record({ api, problems: [problem], healthy: false, now });
  assert.equal(isResting((await readFindings(api)).get('abc'), now), false);
  await record({ api, problems: [problem], healthy: false, now });
  assert.equal(state.issues.length, 1);
  const finding = (await readFindings(api)).get('abc');
  assert.equal(finding.attempts, 2);
  assert.equal(isResting(finding, now), true);
  assert.equal(isResting(finding, Number(now) + 8 * 86_400_000), false);
  state.issues.push({ number: 99, state: 'open', user: { login: 'stranger' }, body: state.issues[0].body.replace('abc', 'spoofed') });
  assert.equal((await readFindings(api)).has('spoofed'), false);
  await record({ api, problems: [], healthy: true, now });
  assert.equal(state.issues[0].state, 'closed');
});

test('two starts on one day do the work once, and a skipped start is made up for', async () => {
  const now = new Date('2026-12-25T14:43:00Z');
  const run = (created_at, extra = {}) => ({ id: 1, created_at, status: 'completed', conclusion: 'success', html_url: 'run/1', ...extra });
  const due = async (runs, options) => (await isDue({ api: { get: async () => ({ workflow_runs: runs }) }, run: 9, now, ...options })).due;

  assert.equal(await due([run('2026-12-25T02:20:00Z')]), false, 'the morning cycle is done');
  assert.equal(await due([run('2026-12-25T02:20:00Z', { conclusion: 'failure' })]), false, 'its findings are written down already');
  assert.equal(await due([run('2026-12-24T21:29:00Z')]), true, 'GitHub skipped the morning start');
  assert.equal(await due([run('2026-12-25T02:20:00Z', { conclusion: 'cancelled' })]), true);
  assert.equal(await due([run('2026-12-25T14:43:00Z', { id: 9, status: 'in_progress', conclusion: null })]), true, 'its own run does not count');
  assert.equal(await due([run('2026-12-25T02:20:00Z')], { event: 'push' }), true, 'only the timer can be redundant');
  const blind = { get: async () => { throw new Error('GitHub is down'); } };
  assert.equal((await isDue({ api: blind, run: 9, now })).due, true);

  const steps = parse(readFileSync(join(root, '.github/workflows/maintain.yml'), 'utf8')).jobs.review.steps;
  const after = steps.slice(steps.findIndex((s) => s.id === 'due') + 1);
  assert.ok(after.length && after.every((s) => s.if === "steps.due.outputs.due == 'true'"));
});

test('the daily tests run in parts that miss nothing and have time to end', () => {
  const parts = checks({ date: '2027-01-02' }).filter(({ repeat }) => /--test-shard/.test(repeat));
  assert.deepEqual(parts.map(({ repeat }) => /--test-shard=(\S+)/.exec(repeat)[1]), ['1/4', '2/4', '3/4', '4/4']);
  const { review } = parse(readFileSync(join(root, '.github/workflows/maintain.yml'), 'utf8')).jobs;
  assert.ok(review['timeout-minutes'] >= PARTS * PART_MINUTES + 60, 'the job ends before its last part may');
});

test('the maintenance looks whether it is due, and repairs generated files, before any package is installed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'os-due-'));
  for (const name of ['automation', 'src', 'package.json']) cpSync(join(root, name), join(dir, name), { recursive: true });
  const { status, stderr } = spawnSync(process.execPath, ['--input-type=module', '-e', `const at = ${JSON.stringify(pathToFileURL(join(dir, 'automation/')).href)}; await import(at + 'maintain.mjs'); const { generate } = await import(at + 'generate.mjs'); await generate(${JSON.stringify(root)})`], { encoding: 'utf8' });
  assert.equal(status, 0, stderr);
});

test('the watchdog fails loudly when GitHub does not answer', async () => {
  const calls = [];
  const call = async (method) => {
    calls.push(method);
    throw new Error('GitHub GET  failed (403)');
  };
  await assert.rejects(watch({ call }), /403/);
  assert.deepEqual([...new Set(calls)], ['GET'], 'nothing was changed');
});

test('the watchdog starts one missed cycle and respects every other state', async () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const ago = (hours) => new Date(now - hours * 3_600_000).toISOString();
  const cycle = (hours, extra) => ({ head_branch: MAIN, event: 'schedule', status: 'completed', conclusion: 'success', created_at: ago(hours), updated_at: ago(hours), html_url: 'u', ...extra });
  const base = { repo: { full_name: REPO, private: false, archived: false, default_branch: MAIN }, pause: { paused: false }, workflow: { state: 'active' }, runs: [cycle(10)], now };
  const action = (extra) => decide({ ...base, ...extra }).action;
  assert.equal(action({}), 'none');
  assert.equal(action({ runs: [cycle(37)] }), 'start');
  assert.equal(action({ runs: [cycle(37), cycle(1, { status: 'in_progress', conclusion: null })] }), 'none');
  assert.equal(action({ runs: [cycle(37), cycle(1, { head_branch: 'fork' })] }), 'start');
  assert.equal(action({ runs: [cycle(37), cycle(1, { conclusion: 'cancelled' })] }), 'start');
  assert.equal(action({ runs: undefined }), 'none');
  assert.equal(action({ runs: [cycle(99)], pause: { paused: true } }), 'none');
  assert.equal(action({ runs: [cycle(99)], pause: null }), 'none');
  assert.equal(action({ runs: [cycle(99)], workflow: { state: 'disabled_manually' } }), 'none');
  assert.equal(action({ runs: [cycle(99)], repo: { ...base.repo, private: true } }), 'none');

  // 61 quiet days: GitHub turned the schedule off.
  const github = (state) => {
    const calls = [];
    const call = async (method, path) => {
      if (method !== 'GET') calls.push(`${method} ${path}`);
      if (path.endsWith('/enable')) state.workflow = 'active';
      if (path.endsWith('/dispatches')) state.runs = [cycle(0, { status: 'queued', event: 'workflow_dispatch' })];
      if (path === '') return base.repo;
      if (path.startsWith('/contents')) return { content: Buffer.from('{"paused":false}').toString('base64') };
      if (path.includes('/runs')) return { workflow_runs: state.runs };
      return { state: state.workflow };
    };
    return { call, calls };
  };
  const quiet = github({ workflow: 'disabled_inactivity', runs: [cycle(61 * 24)] });
  assert.match((await watch({ call: quiet.call, now, dryRun: true })).action, /would start/);
  assert.deepEqual(quiet.calls, []);
  assert.equal((await watch({ call: quiet.call, now })).action, 'started');
  assert.equal((await watch({ call: quiet.call, now })).action, 'none', 'one catch-up only');
  assert.deepEqual(quiet.calls, ['PUT /actions/workflows/maintain.yml/enable', 'POST /actions/workflows/maintain.yml/dispatches']);
  const off = github({ workflow: 'disabled_manually', runs: [cycle(61 * 24)] });
  await watch({ call: off.call, now });
  assert.deepEqual(off.calls, []);
});

test('every area is looked at within nine days, and Saturdays are the full cycle', () => {
  const days = Array.from({ length: 9 }, (_, i) => new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10));
  assert.equal(new Set(days.map((d) => areaOf(d).name)).size, AREAS.length);
  assert.deepEqual(days.filter(isWeekly), ['2026-12-26']);
  const tests = readdirSync(join(root, 'test'));
  for (const area of AREAS) for (const name of area.tests) assert.ok(tests.includes(`${name}.test.js`), name);
  assert.deepEqual(parseCoverage('SF:a.js\nDA:1,1\nDA:2,0\nend_of_record\n'), { 'a.js': { percent: 50, missed: [2] } });
});

test('generated files are up to date', async () => {
  assert.deepEqual(Object.keys(await generate(root)), [], 'run npm run generate');
});

test('drift in the consumer template is repaired from its source', async (t) => {
  const sandbox = fakeRepo(t);
  const template = sandbox.read('templates/open-simulator.yml');
  const base = sandbox.land('chore: drift', { 'templates/open-simulator.yml': template.replace('timeout-minutes: 40', 'timeout-minutes: 41') });
  const { repair } = await findRepair({ base, repoDir: sandbox.dir, rules: offline });
  assert.equal(repair.rule, 'generated-files');
  assert.deepEqual(repair.files.map((f) => f.path), ['templates/open-simulator.yml']);
  sandbox.checkout(repair.head);
  assert.equal(sandbox.read('templates/open-simulator.yml'), template);
  const strange = sandbox.land('chore: unknown shape', { '.github/workflows/open-simulator.yml': 'name: other\n' });
  const refused = await findRepair({ base: strange, repoDir: sandbox.dir, rules: offline });
  assert.equal(refused.repair, null);
  assert.match(refused.failures[0].cause, /exactly once/);
});

test('workflows are free, pinned, read-only by default and never see pull request data with write access', () => {
  const free = new Set(Object.values(FREE_RUNNERS).flat());
  const folder = join(root, '.github/workflows');
  for (const name of readdirSync(folder)) {
    const text = readFileSync(join(folder, name), 'utf8');
    const workflow = parse(text);
    assert.deepEqual(workflow.permissions, { contents: 'read' }, name);
    assert.doesNotMatch(text, /pull_request_target|secrets\.(?!LOGIN_PASSWORD)/, name);
    if (name !== 'open-simulator.yml') assert.doesNotMatch(text, /allow[-_]paid/, name);
    for (const [, action] of text.matchAll(/\buses: (\S+)/g)) assert.match(action, /^\.\/|@[\da-f]{40}$/, `${name} ${action}`);
    for (const [id, job] of Object.entries(workflow.jobs)) {
      if (job.uses) continue;
      assert.ok(job['timeout-minutes'], `${name} ${id} has no time limit`);
      if (name !== 'open-simulator.yml' || id !== 'run') {
        // The template may use the owner's own computer, in a private repository only.
        const machine = name === 'open-simulator.yml' ? /^\$\{\{ github\.event\.repository\.private && .+ && 'self-hosted' \|\| '([^']+)' \}\}$/.exec(job['runs-on'])?.[1] : job['runs-on'];
        const machines = machine === '${{ matrix.machine }}' ? job.strategy.matrix.include.map((i) => i.machine) : [machine];
        for (const one of machines) assert.ok(free.has(one), `${name} ${id}`);
      }
      for (const step of job.steps) assert.doesNotMatch(step.run ?? '', /\$\{\{/, `${name} ${id} puts an expression into a script`);
      if (Object.values(job.permissions ?? {}).includes('write')) {
        assert.ok(!('pull_request' in workflow.on), `${name} ${id}`);
        assert.doesNotMatch(JSON.stringify(job.steps), /npm (ci|test|install)|uses":"\.\//, `${name} ${id} runs code with write access`);
      }
    }
  }
  assert.equal(parse(readFileSync(join(folder, 'maintain.yml'), 'utf8')).jobs.merge.permissions.statuses, 'write', 'the merge puts its test results on the commit');
  assert.match(readFileSync(join(root, 'action.yml'), 'utf8'), /upload-artifact@[\da-f]{40}/);
  const verify = parse(readFileSync(join(folder, 'verify.yml'), 'utf8')).jobs;
  // A required check that is skipped counts as passed on GitHub, so it has to run and fail when a part does.
  assert.equal(verify.unit.needs, 'tests');
  assert.match(verify.unit.if, /^always\(\)/);
  assert.deepEqual(verify.unit.strategy.matrix.node, verify.tests.strategy.matrix.node);
  assert.equal(verify.tests.steps.at(-1).run, `node --test --test-shard="$PART/${verify.tests.strategy.matrix.part.length}" test/*.test.js`);
  assert.equal(verify.android.needs, 'simulator');
  assert.match(verify.android.if, /^always\(\)/);
  const simulators = verify.simulator.strategy.matrix.include;
  assert.deepEqual(simulators.filter(({ target }) => target === 'android').map(({ part }) => part), ['1/2', '2/2']);
  const names = [...verify.unit.strategy.matrix.node.map((n) => `unit (Node ${n})`), 'consumer', 'android', ...simulators.filter(({ target }) => target !== 'android').map((i) => i.name)];
  assert.deepEqual(names.sort(), [...STABLE_CHECKS].sort());
});
