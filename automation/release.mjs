/**
 * Plans, builds and publishes releases. Every command can be repeated: it looks
 * at what already exists and does only what is missing.
 *
 *   npm run release -- plan             what would be released from here, and why
 *   npm run release -- status           the state of the latest release and its alias
 *   npm run release -- fix-forward vX.Y.Z   a local branch that undoes a bad release
 *
 * bump, pack, publish and promote are for the release workflow.
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep } from '../src/exec.js';
import { buildBundle, bundleName } from './bundle.mjs';
import { BOT, isShipped, MAIN, REPO } from './config.mjs';
import { assertMayWrite, Blocked, eligibility } from './policy.mjs';
import { createApi, gitIn, options, output, ROOT, run, sha256, summary } from './tools.mjs';
import { compareVersions, nextVersion, parseVersion, releaseLevel, releaseNotes } from './version.mjs';

const META = 'release.json';
const SUMS = 'SHA256SUMS';
const tarballName = (version) => `open-simulator-${version}.tgz`;
const marker = (source) => `<!-- open-simulator-source: ${source} -->`;
const aliasOf = (version) => `v${parseVersion(version)[0]}`;

const commitOf = (git, ref) => git('rev-parse', '--verify', '-q', `${ref}^{commit}`).catch(() => null);

/** The commit behind a tag on GitHub, not in the local copy. */
async function remoteTag(git, tag) {
  const lines = (await git('ls-remote', 'origin', `refs/tags/${tag}`, `refs/tags/${tag}^{}`)).split('\n').filter(Boolean);
  const peeled = lines.find((l) => l.endsWith('^{}')) ?? lines[0];
  return peeled ? { commit: peeled.split('\t')[0], ref: lines[0].split('\t')[0] } : null;
}

const refresh = (git) => git('fetch', '-q', '--force', '--tags', 'origin', `+refs/heads/${MAIN}:refs/remotes/origin/${MAIN}`);

/** The main commit a release was built from. A release commit names it; v1.0.0 was made by hand and is its own source. */
async function sourceOf(git, version) {
  const tag = `v${version}`;
  const message = await git('show', '-s', '--format=%B', `${tag}^{commit}`);
  const named = message.match(/^Source: ([\da-f]{40})$/m)?.[1];
  if (!named) return commitOf(git, tag);
  if ((await commitOf(git, `${tag}^`)) !== named) throw new Error(`${tag} says it was built from ${named}, but its parent is another commit`);
  return named;
}

/** Whether a commit is a release commit that this automation made from a commit on main. */
async function isOwnRelease(git, commit, version) {
  const [subject, ...rest] = (await git('show', '-s', '--format=%B', commit)).split('\n');
  const source = rest.join('\n').match(/^Source: ([\da-f]{40})$/m)?.[1];
  if (subject !== `Release v${version}` || !source || (await commitOf(git, `${commit}^`)) !== source) return false;
  return git('merge-base', '--is-ancestor', source, `origin/${MAIN}`).then(() => true, () => false);
}

const publishedVersions = (releases) =>
  releases
    .filter((r) => !r.draft && !r.prerelease && parseVersion(r.tag_name))
    .map((r) => r.tag_name.slice(1))
    .sort(compareVersions);

/** Decide the next thing to do. Unfinished releases come before new ones. */
export async function plan({ api, dir = ROOT, head = `origin/${MAIN}`, pushed }) {
  const git = gitIn(dir);
  await refresh(git);
  const target = await commitOf(git, head);
  if (!target) throw new Error(`no commit ${head}`);
  // Every push has a run of its own, so the one of the newest commit releases for all that waited.
  if (pushed && pushed !== target) return { mode: 'superseded', source: target, reason: `${MAIN} moved on to ${target}, which has a run of its own` };
  const versions = publishedVersions(await api.list('/releases'));
  const latest = versions.at(-1);
  if (!latest) throw new Error('there is no published release to start from');

  // A tag without a published release is a release that stopped halfway. Its content is fixed already.
  const tags = (await git('tag', '--list', 'v*.*.*')).split('\n').filter(parseVersion);
  const halfway = tags.map((t) => t.slice(1)).filter((v) => compareVersions(v, latest) > 0).sort(compareVersions)[0];
  if (halfway) return { mode: 'publish', version: halfway, source: await sourceOf(git, halfway), previous: latest, reason: `v${halfway} has a tag but is not published yet` };

  const source = await sourceOf(git, latest);
  if (await git('merge-base', '--is-ancestor', source, target).then(() => false, () => true)) {
    if (await git('merge-base', '--is-ancestor', target, source).then(() => true, () => false)) {
      return { mode: 'none', version: latest, source, previous: latest, reason: `v${latest} already holds a newer commit` };
    }
    throw new Error(`v${latest} was built from ${source}, which is not part of ${head}`);
  }
  const { level, commits } = await releaseLevel(git, source, target);
  if (level !== 'none') {
    return { mode: 'publish', version: nextVersion(latest, level), source: target, previous: latest, level, commits, reason: `${commits.length} commits since v${latest}, highest change: ${level}` };
  }
  const alias = await remoteTag(git, aliasOf(latest));
  if (alias?.commit !== (await commitOf(git, `v${latest}`))) {
    return { mode: 'promote', version: latest, source, previous: latest, reason: `${aliasOf(latest)} does not point to v${latest} yet` };
  }
  return { mode: 'none', version: latest, source, previous: latest, reason: `nothing that ships changed since v${latest}` };
}

/** Write `version` into the files that carry it. */
export async function bump(dir, version) {
  if (!parseVersion(version)) throw new Error(`"${version}" is not a version`);
  for (const name of ['package.json', 'package-lock.json']) {
    const file = join(dir, name);
    const data = JSON.parse(await readFile(file, 'utf8'));
    data.version = version;
    if (name === 'package-lock.json') data.packages[''].version = version;
    await writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
  }
}

/**
 * The release commit: the source plus its version. Everything in it follows
 * from those two, so each job that makes it gets the same id.
 */
export async function releaseCommit(git, dir, version, source) {
  if ((await git('rev-parse', 'HEAD')) !== source) throw new Error('the checkout is not at the source commit');
  await bump(dir, version);
  const changed = (await git('diff', '--name-only')).split('\n').filter(Boolean);
  const unexpected = changed.filter((f) => !['package.json', 'package-lock.json'].includes(f));
  if (unexpected.length) throw new Error(`the checkout has other changes: ${unexpected.join(', ')}`);
  await git('add', 'package.json', 'package-lock.json');
  const tree = await git('write-tree');
  const date = await git('show', '-s', '--format=%cI', source);
  const env = { GIT_AUTHOR_NAME: BOT.name, GIT_AUTHOR_EMAIL: BOT.email, GIT_COMMITTER_NAME: BOT.name, GIT_COMMITTER_EMAIL: BOT.email, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
  return git('-c', 'commit.gpgsign=false', 'commit-tree', tree, '-p', source, '-m', `Release v${version}\n\nSource: ${source}`, { env });
}

/** Build the one package that is tested and then published. */
export async function pack({ dir = ROOT, version, source, out }) {
  const git = gitIn(dir);
  const commit = await releaseCommit(git, dir, version, source);
  await mkdir(out, { recursive: true });
  const { stdout } = await run('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', resolve(out)], { cwd: dir });
  const answer = JSON.parse(stdout);
  const [info] = Array.isArray(answer) ? answer : Object.values(answer);
  const tracked = new Set((await git('ls-files')).split('\n'));
  const names = info.files.map((f) => f.path);
  const strange = names.filter((f) => !tracked.has(f) || !(isShipped(f) || /^(README\.md|LICENSE)$/.test(f)));
  if (strange.length) throw new Error(`the package holds files that do not belong in it: ${strange.join(', ')}`);
  for (const needed of ['package.json', 'action.yml', 'bin/open-simulator.js', 'src/index.js', 'templates/open-simulator.yml', 'README.md', 'LICENSE']) {
    if (!names.includes(needed)) throw new Error(`the package lacks ${needed}`);
  }
  const digest = sha256(await readFile(join(out, tarballName(version))));
  const bundle = await buildBundle({ dir, files: names });
  await writeFile(join(out, bundleName(version)), bundle);
  const meta = { version, source, commit, package: tarballName(version), sha256: digest, files: names.length, bundle: bundleName(version), bundleSha256: sha256(bundle) };
  await writeFile(join(out, META), `${JSON.stringify(meta, null, 2)}\n`);
  const sums = [[digest, meta.package], [meta.bundleSha256, meta.bundle], [sha256(await readFile(join(out, META))), META]];
  await writeFile(join(out, SUMS), sums.map(([sum, name]) => `${sum}  ${name}\n`).join(''));
  return meta;
}

/** Read a built package and check it against its own checksums. */
export async function readPackage(folder) {
  const meta = JSON.parse(await readFile(join(folder, META), 'utf8'));
  if (!parseVersion(meta.version) || !/^[\da-f]{40}$/.test(meta.source) || meta.package !== tarballName(meta.version) || meta.bundle !== bundleName(meta.version)) throw new Error(`${META} is not valid`);
  const assets = {};
  for (const name of [meta.package, meta.bundle, META, SUMS]) assets[name] = await readFile(join(folder, name));
  if (sha256(assets[meta.package]) !== meta.sha256 || sha256(assets[meta.bundle]) !== meta.bundleSha256) throw new Error('the package does not match its checksum');
  return { meta, assets };
}

async function retry(work, { attempts = 3, wait = Number(process.env.OPEN_SIMULATOR_RETRY_MS ?? 3000) } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (err) {
      if (attempt === attempts || err instanceof Blocked) throw err;
      await sleep(wait * attempt);
    }
  }
}

/** Fail unless a release holds exactly these files. Uploads what is missing while it is a draft. */
async function completeAssets(api, release, assets) {
  let existing = await api.list(`/releases/${release.id}/assets`);
  for (const [name, data] of Object.entries(assets)) {
    const own = existing.find((a) => a.name === name);
    const same = own?.state === 'uploaded' && sha256(await retry(() => api.download(own.id))) === sha256(data);
    if (same) continue;
    if (!release.draft) throw new Error(`the published ${release.tag_name} has a ${own ? 'different' : 'missing'} ${name}`);
    await assertMayWrite(api);
    // Nobody has seen a draft, so an upload that broke halfway can be replaced.
    if (own) await api.delete(`/releases/assets/${own.id}`);
    await api.upload(release.id, name, data);
  }
  existing = await api.list(`/releases/${release.id}/assets`);
  const extra = existing.filter((a) => !assets[a.name]).map((a) => a.name);
  if (extra.length) throw new Error(`${release.tag_name} holds unknown files: ${extra.join(', ')}`);
  for (const [name, data] of Object.entries(assets)) {
    const own = existing.find((a) => a.name === name);
    if (!own || sha256(await retry(() => api.download(own.id))) !== sha256(data)) throw new Error(`${name} did not arrive on GitHub unchanged`);
  }
}

/** How often a release is made public, and how long to wait before the next try, in milliseconds. */
const PUBLIC_TRIES = 4;
const PUBLIC_REST = 5_000;
const BROKE_OFF = /unexpected end of JSON input|unexpected EOF|HTTP 5\d\d|timed out|connection reset|ECONNRESET/i;

/**
 * Make a draft public. GitHub sometimes breaks off its answer to this, and has then done it or not. Asking for the same once more
 * changes nothing, so this looks, and tries again.
 */
async function makePublic(api, id, rest = Number(process.env.OPEN_SIMULATOR_RETRY_MS ?? PUBLIC_REST)) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await api.patch(`/releases/${id}`, { draft: false, make_latest: 'true' });
    } catch (err) {
      if (!BROKE_OFF.test(err.message)) throw err;
      const now = await api.get(`/releases/${id}`).catch(() => undefined);
      if (now && !now.draft) return now;
      if (attempt === PUBLIC_TRIES) throw err;
      await sleep(rest * attempt);
      await assertMayWrite(api);
    }
  }
}

/**
 * Publish a tested package: draft, files, tag, release. Returns `{state}`:
 * `published`, `current` when it was there already, or `stale` when main or
 * another release overtook it.
 */
export async function publish({ api, dir = ROOT, folder, evidence }) {
  const { meta, assets } = await readPackage(folder);
  const git = gitIn(dir);
  const { version, source } = meta;
  const tag = `v${version}`;
  await assertMayWrite(api);
  await refresh(git);
  if (await git('merge-base', '--is-ancestor', source, `origin/${MAIN}`).then(() => false, () => true)) {
    throw new Error(`${source} is not on ${MAIN}, so it cannot be released`);
  }
  if ((await releaseCommit(git, dir, version, source)) !== meta.commit) throw new Error('the package was built from another release commit');

  const releases = await api.list('/releases');
  const versions = publishedVersions(releases);
  const latest = versions.at(-1);
  const existingTag = await remoteTag(git, tag);
  const published = releases.find((r) => r.tag_name === tag && !r.draft);
  if (existingTag && existingTag.commit !== meta.commit) {
    // Another run of this workflow took the version while this one was testing. The next plan picks a new one.
    if (published && (await isOwnRelease(git, existingTag.commit, version))) return { state: 'stale', version, reason: 'another run published that version from another commit' };
    throw new Error(`${tag} already exists with other content. It is never moved`);
  }
  if (published) {
    await completeAssets(api, published, assets);
    return { state: 'current', version };
  }
  if (compareVersions(version, latest) <= 0) return { state: 'stale', version, reason: `v${latest} is newer` };
  const from = await sourceOf(git, latest);
  const { level, commits } = await releaseLevel(git, from, source);
  if (nextVersion(latest, level) !== version) return { state: 'stale', version, reason: `the next version after v${latest} is not ${version}` };

  const body = `${releaseNotes({ version, previous: latest, source, commits, repo: REPO, evidence, digest: meta.sha256 })}\n${marker(source)}\n`;
  const fields = { tag_name: tag, target_commitish: MAIN, name: `open-simulator ${version}`, body, draft: true, prerelease: false };
  const drafts = releases.filter((r) => r.draft && r.tag_name === tag);
  if (drafts.some((r) => !/<!-- open-simulator-source: [\da-f]{40} -->/.test(r.body ?? ''))) {
    throw new Error(`somebody else started a draft for ${tag}. Publish or delete it first`);
  }
  await assertMayWrite(api);
  // A draft for an older commit was never public, so it can become this one.
  const draft = drafts[0] ? await api.patch(`/releases/${drafts[0].id}`, fields) : await api.post('/releases', fields);
  await completeAssets(api, { ...draft, draft: true }, assets);

  if (!existingTag) {
    await assertMayWrite(api);
    // Refused by git when the tag appeared in the meantime.
    await git('push', '-q', 'origin', `${meta.commit}:refs/tags/${tag}`);
  }
  await assertMayWrite(api);
  await makePublic(api, draft.id);
  const done = await api.get(`/releases/tags/${tag}`);
  if (done.draft || (await remoteTag(git, tag))?.commit !== meta.commit) throw new Error(`${tag} was not published correctly`);
  return { state: 'published', version, url: done.html_url };
}

/** Move the major alias, such as v1, to a release that passed its installation test. It only ever moves forward. */
export async function promote({ api, dir = ROOT, version }) {
  const git = gitIn(dir);
  await assertMayWrite(api);
  await refresh(git);
  const release = await api.get(`/releases/tags/v${version}`);
  if (release.draft || release.prerelease) throw new Error(`v${version} is not published`);
  const target = await commitOf(git, `v${version}`);
  const alias = aliasOf(version);
  const now = await remoteTag(git, alias);
  if (now?.commit === target) return { state: 'current', alias };
  if (now) {
    const tags = (await git('tag', '--points-at', now.commit)).split('\n').filter(parseVersion);
    if (!tags.length) throw new Error(`${alias} points to ${now.commit}, which is not a release. Check who moved it`);
    const current = tags.map((t) => t.slice(1)).sort(compareVersions).at(-1);
    if (compareVersions(current, version) >= 0) return { state: 'newer', alias, current };
  }
  await assertMayWrite(api);
  // The lease makes git refuse when somebody moved the alias since it was read.
  await git('push', '-q', `--force-with-lease=refs/tags/${alias}:${now?.ref ?? ''}`, 'origin', `${target}:refs/tags/${alias}`);
  if ((await remoteTag(git, alias))?.commit !== target) throw new Error(`${alias} did not move to v${version}`);
  return { state: 'promoted', alias };
}

/** A branch on top of main whose shipped files are those of the last good release. */
export async function fixForward({ dir = ROOT, bad }) {
  const git = gitIn(dir);
  const version = bad?.replace(/^v/, '');
  if (!parseVersion(version)) throw new Error('name the bad release, such as v1.2.3');
  if (await git('status', '--porcelain')) throw new Error('commit or stash your changes first');
  await refresh(git);
  const good = (await git('tag', '--list', 'v*.*.*')).split('\n').filter(parseVersion).map((t) => t.slice(1)).filter((v) => compareVersions(v, version) < 0).sort(compareVersions).at(-1);
  if (!good) throw new Error(`there is no release before v${version}`);
  const branch = `fix/undo-v${version}`;
  await git('switch', '-q', '-c', branch, `origin/${MAIN}`);
  const [from, to] = [await sourceOf(git, good), `origin/${MAIN}`];
  const files = (await git('diff', '--name-only', '--no-renames', '-z', from, to)).split('\0').filter((f) => f && isShipped(f));
  for (const file of files) {
    const there = await git('cat-file', '-e', `${from}:${file}`).then(() => true, () => false);
    if (there) await git('checkout', '-q', from, '--', file);
    else await git('rm', '-q', '--', file);
  }
  await git('commit', '-q', '-m', `fix: go back to v${good}, because v${version} does not work when installed`);
  return { branch, good, files };
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const opt = options(rest);
  const api = createApi();
  if (command === 'plan') {
    const allowed = await eligibility(api);
    if (!allowed.ok) {
      output({ mode: 'none' });
      return summary(`### Release\n\nSkipped: ${allowed.reason}. Nothing was changed.`);
    }
    const pushed = process.env.GITHUB_EVENT_NAME === 'push' ? process.env.GITHUB_SHA : undefined;
    const result = await plan({ api, head: opt.head, pushed });
    output({ mode: result.mode, version: result.version, source: result.source, commit: await commitOf(gitIn(ROOT), `v${result.version}`) });
    const text = { none: 'Nothing to release', superseded: 'Left to a newer run', publish: `Release v${result.version}`, promote: `Finish v${result.version}` }[result.mode];
    summary(`### Release\n\n**${text}**: ${result.reason}. Source: ${result.source}.`);
    if (result.commits && result.mode === 'publish') {
      summary(releaseNotes({ version: result.version, previous: result.previous, source: result.source, commits: result.commits, repo: REPO }));
    }
  } else if (command === 'status') {
    const allowed = await eligibility(api);
    console.log(allowed.ok ? 'Automation may run: public repository, not paused.' : `Automation is stopped: ${allowed.reason}`);
    const { mode, version, reason } = await plan({ api });
    console.log({ none: 'Up to date', publish: `v${version} is waiting to be published`, promote: `v${version} is published but not promoted` }[mode] + `: ${reason}`);
  } else if (command === 'bump') await bump(ROOT, opt.version);
  else if (command === 'pack') console.log(await pack({ version: opt.version, source: opt.source, out: opt.out }));
  else if (command === 'publish') {
    const result = await publish({ api, folder: opt.folder, evidence: opt.evidence });
    output({ state: result.state });
    summary(`### Publish\n\nv${result.version}: ${result.state}${result.reason ? `, because ${result.reason}` : ''}. ${result.url ?? ''}`);
  } else if (command === 'promote') {
    const result = await promote({ api, version: opt.version });
    summary(`### Alias\n\n${result.alias}: ${result.state}${result.current ? ` (v${result.current})` : ` (v${opt.version})`}.`);
  } else if (command === 'fix-forward') {
    const { branch, good, files } = await fixForward({ bad: opt._[0] });
    console.log(`Made ${branch}: ${files.length} files as in v${good}. Next: npm ci && npm test, then push it and open a pull request.`);
  } else throw new Error('use plan, status, fix-forward, bump, pack, publish or promote');
}

if (process.argv[1] && existsSync(process.argv[1]) && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((err) => {
    summary(`### Release\n\n❌ ${err.message}\n\nTry again with \`npm run release -- plan\`; see docs/maintenance.md.`);
    process.exitCode = err instanceof Blocked ? 0 : 1;
  });
}
