import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';
import { buildArguments, digestOf, IMAGE, KINDS, plan, tagArguments, weekOf } from '../automation/image.mjs';
import { REPO } from '../automation/config.mjs';

const root = new URL('..', import.meta.url).pathname;

/** GitHub with one release, and the commits behind its tags. */
const github = ({ latest = 'v1.2.0', tags = { 'v1.2.0': 'aaa', v1: 'aaa' }, paused = false } = {}) => ({
  async get(path) {
    if (path === '') return { full_name: REPO, private: false, visibility: 'public', archived: false, default_branch: 'main' };
    if (path.startsWith('/contents/')) return { content: Buffer.from(JSON.stringify({ paused })).toString('base64') };
    if (path === '/releases/latest') return { tag_name: latest };
    throw new Error(`unexpected ${path}`);
  },
  async find(path) {
    const sha = tags[decodeURIComponent(path).replace('/commits/refs/tags/', '')];
    return sha ? { sha } : null;
  },
});
const has = (digests) => async (tag) => digests[tag] ?? null;

test('a release gets its image once, and only what is missing is made', async () => {
  const look = (digests, options) => plan({ api: github(options), digest: has(digests) });

  assert.deepEqual((await look({})).kinds, ['amd64', 'arm64']);
  const half = await look({ '1.2.0-amd64': 'x' });
  assert.deepEqual([half.work, half.kinds], [true, ['arm64']]);
  const untagged = await look({ '1.2.0-amd64': 'x', '1.2.0-arm64': 'y' });
  assert.deepEqual([untagged.work, untagged.kinds], [true, []], 'only the tags are missing');
  const behind = await look({ '1.2.0': 'new', 1: 'old', latest: 'old' });
  assert.deepEqual([behind.work, behind.kinds], [true, []]);
  assert.equal((await look({ '1.2.0': 'new', 1: 'new', latest: 'new' })).work, false);

  assert.equal((await look({}, { tags: { 'v1.2.0': 'bbb', v1: 'aaa' } })).work, false, 'its installation did not pass yet');
  assert.match((await look({}, { paused: true })).reason, /paused/);
});

test('a private or missing package looks missing, and a broken registry is an error', async () => {
  const answers = (pass, manifest) => async (url, { headers }) => {
    if (url.startsWith('https://ghcr.io/token')) return Response.json({ token: headers.authorization ? 'own' : 'public' }, { status: pass });
    assert.match(headers.authorization, /^Bearer (own|public)$/);
    return new Response('', { status: manifest, headers: { 'docker-content-digest': 'sha256:abc' } });
  };
  assert.equal(await digestOf('latest', { fetch: answers(200, 200) }), 'sha256:abc');
  assert.equal(await digestOf('latest', { fetch: answers(200, 404), token: 't' }), null);
  assert.equal(await digestOf('latest', { fetch: answers(403) }), null);
  await assert.rejects(digestOf('latest', { fetch: answers(200, 500) }), /500/);
  await assert.rejects(digestOf('latest', { fetch: answers(503) }), /503/);
});

test('the image names its repository, and one name serves both kinds of machine', () => {
  const build = buildArguments({ dir: '/released', version: '1.2.0', playwright: '1.66.1', source: 'aaa', week: '2026-51' });
  assert.ok(build.includes(`org.opencontainers.image.source=https://github.com/${REPO}`));
  assert.equal(build.at(-1), '/released');
  const tag = tagArguments('1.2.0');
  for (const name of ['1.2.0', '1', 'latest']) assert.ok(tag.includes(`${IMAGE}:${name}`), name);
  assert.deepEqual(tag.slice(-2), Object.values(KINDS).map((kind) => `${IMAGE}:1.2.0-${kind}`));
  assert.ok(!tag.includes('--annotation'), 'Docker refuses these for pushed images');
  assert.equal(weekOf(new Date('2026-01-01T00:00:00Z')), '2026-0');
  assert.notEqual(weekOf(new Date('2026-12-21T12:00:00Z')), weekOf(new Date('2026-12-28T12:00:00Z')));
});

test('the image follows the workflows that release, and signs in only after its tests', () => {
  const read = (name) => parse(readFileSync(join(root, '.github/workflows', name), 'utf8'));
  const { on, jobs } = read('image.yml');
  assert.deepEqual(on.workflow_run.workflows, [read('release.yml').name, read('maintain.yml').name]);
  const steps = jobs.build.steps.map((s) => s.run ?? '');
  const [check, login] = [steps.findIndex((s) => s.includes('image.mjs check')), steps.findIndex((s) => s.includes('docker login'))];
  assert.ok(check >= 0 && login > check);
  assert.ok(jobs.build.steps.slice(0, login).every((s) => !JSON.stringify(s.env ?? {}).includes('token')));
  assert.equal(jobs.public.permissions, undefined, 'the last test sees what everybody sees');
  assert.doesNotMatch(JSON.stringify(jobs.public), /docker login/);
});
