import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parse } from 'yaml';
import { readJunit, writeJunit } from '../src/junit.js';
import { commentOf, commentOnPullRequest } from '../src/pr-comment.js';
import { fakeGitHub } from './helpers/fake-github.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const newDir = () => mkdtempSync(join(tmpdir(), 'os-comment-'));
const step = (action, error) => ({ action, ok: !error, ms: 5, ...(error && { error }) });
const good = { ok: true, ms: 1500, device: 'Pixel 9, Android 15', steps: [step('open')] };
const bad = (error) => ({ ok: false, ms: 900, device: 'Pixel 9, Android 15', steps: [step('open'), step('tap', error)], failedStep: 2, finalElements: 'button "Pay"' });

function event(dir, content) {
  const file = join(dir, 'event.json');
  writeFileSync(file, JSON.stringify(content));
  return { ...process.env, GITHUB_EVENT_PATH: file, GITHUB_REPOSITORY: 'me/app', GITHUB_WORKFLOW: 'CI', GITHUB_JOB: 'web', GITHUB_RUN_ID: '77', GITHUB_SERVER_URL: 'https://github.com' };
}

test('the file for CI servers can be read back', async () => {
  const dir = newDir();
  assert.equal(await readJunit(dir), undefined);
  await writeJunit(dir, [
    { name: 'a "b" <c> & d', report: good },
    { name: 'pay', report: bad('"Pay" &lt; is covered by <div>\nsecond line') },
    { name: 'shaky', report: { ...good, earlierTries: [{ step: 2, action: 'tap', error: 'too slow' }] } },
    { name: 'phone', device: 'iPhone 17', report: { ok: false, startError: 'no Mac here' } },
    { name: 'never', device: 'iPhone 17' },
  ]);
  const tests = await readJunit(dir);
  assert.deepEqual(tests.map((t) => [t.name, t.state]), [['a "b" <c> & d', 'passed'], ['pay', 'failed'], ['shaky', 'passed'], ['phone', 'failed'], ['never', 'skipped']]);
  assert.match(tests[1].message, /^Step 2, tap: "Pay" &lt; is covered by <div>\nsecond line/);
  assert.deepEqual([tests[0].seconds, tests[0].device], [1.5, 'Pixel 9, Android 15']);
  assert.equal(tests[2].tries, '🔁 Try 1 failed at step 2, tap: too slow');
  assert.match(tests[3].message, /^no Mac here/);
});

test('a comment says what failed and why, and words of the app stay words', () => {
  const tests = [
    { name: 'home', device: 'Pixel 9', seconds: 1.5, state: 'passed' },
    { name: 'pay', device: 'Pixel 9', seconds: 3, state: 'failed', message: `Step 2: </pre> @someone [link](http://evil.example)\n\n# no title\n${'line\n'.repeat(30)}` },
  ];
  const text = commentOf(tests, { marker: '<!-- m -->', job: 'https://job', report: 'https://report', sha: 'abcdef1234' });
  assert.match(text, /^<!-- m -->\n### ❌ open-simulator: 1 of 2 flows passed\n\n<pre>pay on Pixel 9\nStep 2: &lt;\/pre&gt; @someone \[link\]/);
  // An empty line inside would end the block, and what follows would be Markdown.
  assert.doesNotMatch(/<pre>([^]*?)<\/pre>/.exec(text)[1], /\n\n/);
  assert.match(text, /more lines in the report<\/pre>[^]*<summary>Passed: 1<\/summary>[^]*home on Pixel 9, 1\.5s/);
  assert.match(text, /\[Report with pictures\]\(https:\/\/report\) · \[Job\]\(https:\/\/job\) · Commit abcdef1\n$/);
  const many = commentOf(Array.from({ length: 500 }, (_, i) => ({ name: `f${i}`, device: 'x', state: 'failed', message: 'y'.repeat(390) })), { marker: 'm' });
  assert.ok(many.length < 65_000);
  assert.match(many, /The report shows \d+ more/);
  assert.match(commentOf(undefined, { marker: 'm', job: 'https://job' }), /no result[^]*The job says why/);
});

test('a comment tells what failed on the main branch already from what is new', () => {
  const one = (name, state) => ({ name, device: 'Pixel 9', seconds: 1, state, ...(state === 'failed' && { message: `why ${name}` }) });
  const tests = [one('old', 'failed'), one('new', 'failed'), one('added', 'failed'), one('repaired', 'passed'), one('fine', 'passed')];
  const before = { branch: 'ma`in', sha: '1234567890', tests: [one('old', 'failed'), one('new', 'passed'), one('repaired', 'failed'), one('fine', 'passed')] };
  const text = commentOf(tests, { marker: 'm', before });
  assert.match(text, /\n\*\*1 passed on `main` and fails here\*\* · 1 failed on `main` too · 1 failed on `main` and passes here \(compared with commit 1234567\)\n/);
  // The one that is not this pull request's comes last, and nothing is said about a flow that main does not have.
  assert.match(text, /Passed on `main`:\n\n<pre>new [^]*<\/pre>\n\n<pre>added [^]*Failed on `main` too:\n\n<pre>old /);
  assert.doesNotMatch(commentOf(tests, { marker: 'm' }), /too|compared/);
  assert.doesNotMatch(commentOf([one('fine', 'passed')], { marker: 'm', before }), /compared/);
  // The same flow on another device is another test.
  assert.doesNotMatch(commentOf([{ ...one('old', 'failed'), device: 'iPhone 17' }], { marker: 'm', before }), /too/);
});

test('each run replaces the comment of its job, and no other', async (t) => {
  const hub = await fakeGitHub(t);
  const dir = newDir();
  const comments = () => JSON.parse(readFileSync(join(hub, 'comments.json'), 'utf8'));
  const env = event(dir, { pull_request: { number: 5, head: { sha: 'abcdef1234' } } });
  const marker = '<!-- open-simulator: CI/web -->';
  // A full page of others, and a stranger who wrote our first line.
  const others = [...Array.from({ length: 100 }, (_, i) => ({ id: i + 1, body: 'Nice', user: { type: 'User' } })), { id: 101, body: `${marker} mine`, user: { type: 'User' }, author_association: 'NONE' }];
  writeFileSync(join(hub, 'comments.json'), JSON.stringify(others));
  await writeJunit(dir, [{ name: 'pay', report: bad('"Pay" is covered') }]);
  assert.deepEqual(await commentOnPullRequest(dir, { env }), { url: 'https://github.com/c/102', state: 'created' });
  await writeJunit(dir, [{ name: 'pay', report: good }]);
  assert.deepEqual(await commentOnPullRequest(dir, { env }), { url: 'https://github.com/c/102', state: 'updated' });
  assert.equal((await commentOnPullRequest(dir, { env: { ...env, GITHUB_JOB: 'ios' } })).state, 'created');
  const all = comments();
  assert.equal(all.length, 103);
  assert.match(all[101].body, /^<!-- open-simulator: CI\/web -->\n### ✅ open-simulator: 1 of 1 flow passed/);
  assert.match(all[101].body, /\[Job\]\(https:\/\/github\.com\/me\/app\/actions\/runs\/77\)/);
  assert.equal(all[100].body, `${marker} mine`);

  assert.equal(await commentOnPullRequest(dir, { env: event(dir, { ref: 'refs/heads/main' }) }), undefined);
  await assert.rejects(commentOnPullRequest(dir, { env: {} }), /in a job of GitHub Actions only/);
});

test('a job that may not comment says what it needs', async (t) => {
  await fakeGitHub(t, { refuse: 'comments' });
  const dir = newDir();
  await writeJunit(dir, [{ name: 'pay', report: good }]);
  await assert.rejects(commentOnPullRequest(dir, { env: event(dir, { pull_request: { number: 5 } }) }), /pull-requests: write/);
});

test('the action comments with the result that its run left', { skip: process.platform === 'win32' }, async (t) => {
  const hub = await fakeGitHub(t);
  const dir = newDir();
  const { steps } = parse(readFileSync(join(root, 'action.yml'), 'utf8')).runs;
  const own = steps.find((s) => s.name === 'Comment on the pull request');
  assert.ok(steps.indexOf(own) > steps.findIndex((s) => s.id === 'report'), 'the report has an address by then');
  assert.equal(own['continue-on-error'], true);
  await writeJunit(join(dir, 'open-simulator'), [{ name: 'pay', report: good }]);
  const env = { ...event(dir, { pull_request: { number: 5 } }), RUNNER_TEMP: dir, GITHUB_ACTION_PATH: root, OPEN_SIMULATOR_COMMENT: 'android', OPEN_SIMULATOR_REPORT_URL: 'https://report' };
  const { status, stdout, stderr } = spawnSync('bash', ['-c', own.run], { env, encoding: 'utf8' });
  assert.equal(status, 0, stderr);
  assert.match(stdout, /The pull request has the result: https:/);
  assert.ok(existsSync(join(hub, 'comments.json')));
  assert.match(JSON.parse(readFileSync(join(hub, 'comments.json'), 'utf8'))[0].body, /^<!-- open-simulator: CI\/web\/android -->[^]*\(https:\/\/report\)/);
});

test('the action keeps the result of a branch, and compares a pull request with it', { skip: process.platform === 'win32' }, async (t) => {
  const hub = await fakeGitHub(t);
  const dir = newDir();
  const { steps } = parse(readFileSync(join(root, 'action.yml'), 'utf8')).runs;
  const named = (name) => steps.find((s) => s.name === name);
  const output = join(dir, 'output');
  const env = { ...event(dir, { pull_request: { number: 5 } }), RUNNER_TEMP: dir, GITHUB_ACTION_PATH: root, GITHUB_OUTPUT: output, GITHUB_REF_NAME: 'main', GITHUB_SHA: 'fedcba9876' };
  const bash = (name, more = {}) => {
    writeFileSync(output, '');
    const { status, stderr } = spawnSync('bash', ['-eo', 'pipefail', '-c', named(name).run], { env: { ...env, ...more }, encoding: 'utf8' });
    assert.equal(status, 0, stderr);
    return readFileSync(output, 'utf8');
  };
  // A key with a comma is refused, and a workflow may be called "Test, and deploy".
  const key = bash('Name the result for later runs', { NAME: 'Test, and deploy/web/open-simulator' });
  assert.match(key, /^key=open-simulator-result-[\da-f]{40}\n$/);
  assert.notEqual(key, bash('Name the result for later runs', { NAME: 'Test, and deploy/ios/open-simulator' }));

  assert.equal(bash('Pack the result for pull requests'), '', 'a run without a result keeps none');
  await writeJunit(join(dir, 'open-simulator'), [{ name: 'pay', report: bad('covered') }]);
  assert.equal(bash('Pack the result for pull requests'), 'done=true\n');
  bash('Comment on the pull request');
  assert.match(JSON.parse(readFileSync(join(hub, 'comments.json'), 'utf8'))[0].body, /\n1 failed on `main` too \(compared with commit fedcba9\)\n/);

  const [get, keep] = [named('Get the result of the branch that it goes into'), named('Keep the result for pull requests')];
  assert.equal(get.with.path, keep.with.path);
  assert.equal(get.with.key, keep.with.key);
  assert.ok(keep.with.key.startsWith(get.with['restore-keys']));
  for (const step of [get, keep]) assert.equal(step['continue-on-error'], true);
});
