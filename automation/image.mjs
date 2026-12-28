/**
 * Puts every release on GitHub Packages as a container image that anyone can
 * fetch without signing in. Every command can be repeated, and does only what
 * is missing:
 *
 *   node automation/image.mjs plan                    what is missing for the version that v1 points to
 *   node automation/image.mjs build --dir D --version V   build it on this machine, from a checkout of that version
 *   node automation/image.mjs check --dir D --version V [--image I]   use it the way people do
 *   node automation/image.mjs push --version V        publish it for this kind of machine
 *   node automation/image.mjs tag --version V         join both kinds under V, the major version and latest
 */
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MAIN, REPO } from './config.mjs';
import { assertMayWrite, Blocked, eligibility } from './policy.mjs';
import { createApi, options, output, ROOT, run, summary } from './tools.mjs';
import { parseVersion } from './version.mjs';

export const IMAGE = `ghcr.io/${REPO}`;
export const KINDS = { x64: 'amd64', arm64: 'arm64' };
const DESCRIPTION = 'Browser simulators for coding agents, with Chrome, Firefox and WebKit ready to use. Also starts iOS and Android simulators on free GitHub machines.';
const TYPES = ['application/vnd.oci.image.index.v1+json', 'application/vnd.docker.distribution.manifest.list.v2+json', 'application/vnd.oci.image.manifest.v1+json', 'application/vnd.docker.distribution.manifest.v2+json'];

const majorOf = (version) => String(parseVersion(version)[0]);
const local = (version) => `open-simulator-image:${version}`;

/** The id of what a tag points to, or null when it is not there. Without a token it sees what everybody sees. */
export async function digestOf(tag, { fetch = globalThis.fetch, token } = {}) {
  const ask = (url, headers) => fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
  const basic = token && { authorization: `Basic ${Buffer.from(`${REPO.split('/')[0]}:${token}`).toString('base64')}` };
  const pass = await ask(`https://ghcr.io/token?service=ghcr.io&scope=repository:${REPO}:pull`, basic ?? {});
  // The registry does not tell a package that is missing from one that is private.
  if ([401, 403, 404].includes(pass.status)) return null;
  if (!pass.ok) throw new Error(`GitHub Packages gave no pass (${pass.status})`);
  const res = await ask(`https://ghcr.io/v2/${REPO}/manifests/${tag}`, { authorization: `Bearer ${(await pass.json()).token}`, accept: TYPES.join(', ') });
  if ([401, 403, 404].includes(res.status)) return null;
  if (!res.ok) throw new Error(`reading ${tag} from GitHub Packages failed (${res.status})`);
  return res.headers.get('docker-content-digest');
}

/** What is missing. Only a version that `v1` points to counts, because its public installation was tested. */
export async function plan({ api, digest }) {
  const allowed = await eligibility(api);
  if (!allowed.ok) return { work: false, reason: allowed.reason };
  const { tag_name: name } = await api.get('/releases/latest');
  if (!parseVersion(name)) throw new Error(`the latest release has the name ${name}`);
  const version = name.slice(1);
  const commit = async (tag) => (await api.find(`/commits/${encodeURIComponent(`refs/tags/${tag}`)}`))?.sha;
  const source = await commit(name);
  if (!source || source !== (await commit(`v${majorOf(version)}`))) return { work: false, version, reason: `v${majorOf(version)} does not point to ${name} yet` };
  const kinds = [];
  const whole = await digest(version);
  if (!whole) for (const kind of Object.values(KINDS)) if (!(await digest(`${version}-${kind}`))) kinds.push(kind);
  const moved = whole && whole === (await digest('latest')) && whole === (await digest(majorOf(version)));
  if (moved) return { work: false, version, reason: `${name} is there already` };
  return { work: true, version, source, kinds, reason: kinds.length ? `${name} is missing for ${kinds.join(' and ')}` : `${name} has no complete tags yet` };
}

/** Year and week, so that a build in the same week can use what is there. */
export const weekOf = (date) => `${date.getUTCFullYear()}-${Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 0, 1)) / (7 * 86_400_000))}`;

export function buildArguments({ dir, version, playwright, source, week }) {
  const labels = {
    title: 'open-simulator', description: DESCRIPTION, version, revision: source, licenses: 'MIT',
    // This is what puts the package on the page of the repository.
    source: `https://github.com/${REPO}`, documentation: `https://github.com/${REPO}#readme`,
  };
  return [
    'buildx', 'build', '--load', '--provenance=false', '--file', join(ROOT, 'automation/image/Dockerfile'), '--tag', local(version),
    '--build-arg', `WEEK=${week}`, '--build-arg', `PLAYWRIGHT=${playwright}`,
    '--cache-from', `type=registry,ref=${IMAGE}:latest`, '--cache-to', 'type=inline',
    ...Object.entries(labels).flatMap(([k, v]) => ['--label', `org.opencontainers.image.${k}=${v}`]),
    dir,
  ];
}

async function build({ dir, version }) {
  const json = async (name) => JSON.parse(await readFile(join(dir, name), 'utf8'));
  assert.equal((await json('package.json')).version, version, 'the checkout has another version');
  const playwright = (await json('package-lock.json')).packages['node_modules/playwright-core'].version;
  const source = (await run('git', ['-C', dir, 'rev-parse', 'HEAD'])).stdout.trim();
  await run('docker', buildArguments({ dir: resolve(dir), version, playwright, source, week: weekOf(new Date()) }), { timeout: 30 * 60_000 });
}

/** Everything people do with it: the version, a flow in each browser, a report in their own folder, and MCP. */
async function check({ dir, version, image = local(version) }) {
  const work = await mkdtemp(join(tmpdir(), 'os-image-'));
  try {
    await chmod(work, 0o755);
    const docker = (...args) => run('docker', ['run', '--rm', ...args]);
    assert.equal((await docker(image, '--version')).stdout.trim(), version);
    const user = `${process.getuid()}:${process.getgid()}`;
    for (const engine of ['chromium', 'webkit', 'firefox']) {
      // The example opens a page next to it, by its path from /app.
      await docker('--user', user, '--volume', `${work}:/work`, '--workdir', '/app', image, 'run', 'examples/browser.yaml', '--engine', engine, '--out', `/work/${engine}`);
      assert.equal(JSON.parse(await readFile(join(work, engine, 'report.json'), 'utf8')).ok, true, engine);
      console.log(`✅ ${engine}`);
    }
    // The test of the same version knows which tools it has.
    const { useMcp } = await import(pathToFileURL(resolve(dir, 'automation/consumer.mjs')));
    await useMcp('docker', ['run', '--interactive', '--rm', image], work, version);
    console.log('✅ MCP');
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

async function push({ api, version }) {
  await assertMayWrite(api);
  const name = `${IMAGE}:${version}-${KINDS[process.arch]}`;
  await run('docker', ['tag', local(version), name]);
  await run('docker', ['push', name], { timeout: 20 * 60_000 });
}

export const tagArguments = (version) => [
  'buildx', 'imagetools', 'create',
  '--annotation', `index:org.opencontainers.image.description=${DESCRIPTION}`,
  '--annotation', `index:org.opencontainers.image.source=https://github.com/${REPO}`,
  '--annotation', 'index:org.opencontainers.image.licenses=MIT',
  ...[version, majorOf(version), 'latest'].flatMap((tag) => ['--tag', `${IMAGE}:${tag}`]),
  ...Object.values(KINDS).map((kind) => `${IMAGE}:${version}-${kind}`),
];

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const { _: [command], ...opt } = options(process.argv.slice(2));
  const api = createApi();
  const token = process.env.GH_TOKEN;
  try {
    if (command !== 'plan' && !parseVersion(opt.version)) throw new Error('--version is missing');
    if (command === 'plan') {
      const { work, version, kinds = [], reason } = await plan({ api, digest: (tag) => digestOf(tag, { token }) });
      output({ work, version, kinds: JSON.stringify(kinds) });
      summary(`### Container image\n\n${work ? 'To do' : 'Nothing to do'}: ${reason}.`);
    } else if (command === 'build') await build(opt);
    else if (command === 'check') await check(opt);
    else if (command === 'push') await push({ api, version: opt.version });
    else if (command === 'tag') {
      await assertMayWrite(api);
      await run('docker', tagArguments(opt.version));
      summary(`### Container image\n\nPublished ${IMAGE}:${opt.version}.`);
    } else throw new Error('use plan, build, check, push or tag');
  } catch (err) {
    summary(`### Container image\n\n❌ ${err.message}\n\nThe release itself is fine. The next run tries again; see docs/maintenance.md on ${MAIN}.`);
    process.exitCode = err instanceof Blocked ? 0 : 1;
  }
}
