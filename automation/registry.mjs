/**
 * Lists the published release in the official MCP Registry, from which other
 * directories copy. GitHub vouches for the repository, so there is no secret.
 * https://github.com/modelcontextprotocol/registry/blob/main/docs/reference/api/official-registry-api.md
 *
 * The owner decides with `registry` in .github/automation.json, because a
 * listing accepts the registry's terms and cannot be erased:
 *   false    list nothing
 *   "once"   list one version, and none after it
 *   "always" list every release
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep } from '../src/exec.js';
import { bundleName } from './bundle.mjs';
import { MAIN, PAUSE_FILE, REPO } from './config.mjs';
import { assertMayWrite, Blocked } from './policy.mjs';
import { createApi, options, summary } from './tools.mjs';
import { parseVersion } from './version.mjs';

export const REGISTRY = 'https://registry.modelcontextprotocol.io';
export const NAME = `io.github.${REPO}`;

/** What the registry shows. It allows 100 characters for the description. */
export function listing({ version, bundleSha256 }) {
  return {
    $schema: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
    name: NAME,
    title: 'open-simulator',
    description: 'Free iOS, Android and browser simulators for coding agents: tap, type and get screenshots back',
    version,
    websiteUrl: `https://github.com/${REPO}`,
    repository: { url: `https://github.com/${REPO}`, source: 'github' },
    packages: [
      {
        registryType: 'mcpb',
        identifier: `https://github.com/${REPO}/releases/download/v${version}/${bundleName(version)}`,
        version,
        fileSha256: bundleSha256,
        transport: { type: 'stdio' },
      },
    ],
  };
}

/** One request. Answers null for 404. Errors never hold a token. */
async function ask(fetch, url, { what, ...options }) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(30_000) });
  if (res.status === 404) return null;
  const text = await res.text();
  if (!res.ok) throw new Error(`${what} failed (${res.status})${what.startsWith('publishing') ? `: ${text.slice(0, 500)}` : ''}`);
  return JSON.parse(text);
}

async function token(fetch, env) {
  if (!env.ACTIONS_ID_TOKEN_REQUEST_URL) throw new Error('GitHub gives no identity here. The job needs `id-token: write`');
  const own = await ask(fetch, `${env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=${encodeURIComponent(REGISTRY)}`, {
    what: 'asking GitHub for an identity',
    headers: { authorization: `Bearer ${env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` },
  });
  const theirs = await ask(fetch, `${REGISTRY}/v0.1/auth/github-oidc`, {
    what: 'signing in to the registry',
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ oidc_token: own?.value }),
  });
  if (!theirs?.registry_token) throw new Error('the registry gave no token');
  return theirs.registry_token;
}

/** Returns `{state}`: `listed`, `current` when it was there already, or `skipped` with a reason. */
export async function register({ api, version, fetch = globalThis.fetch, env = process.env, wait = 5000 }) {
  if (!parseVersion(version)) throw new Error(`"${version}" is not a version`);
  const file = await api.get(`/contents/${PAUSE_FILE}?ref=${MAIN}`);
  const wanted = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8')).registry ?? false;
  if (wanted === false) return { state: 'skipped', reason: `\`registry\` is off in ${PAUSE_FILE}` };
  if (!['once', 'always'].includes(wanted)) throw new Error(`\`registry\` in ${PAUSE_FILE} must be false, "once" or "always"`);

  const shown = (which) => ask(fetch, `${REGISTRY}/v0.1/servers/${encodeURIComponent(NAME)}/versions/${which}`, { what: 'reading the registry' });
  if (wanted === 'once') {
    const any = await shown('latest');
    if (any && any.server.version !== version) return { state: 'skipped', reason: `v${any.server.version} is listed, and \`registry\` allows one version` };
  }

  const release = await api.get(`/releases/tags/v${version}`);
  const asset = (await api.list(`/releases/${release.id}/assets`)).find((a) => a.name === 'release.json');
  const meta = asset && JSON.parse((await api.download(asset.id)).toString('utf8'));
  if (!meta?.bundleSha256) return { state: 'skipped', reason: `v${version} has no ${bundleName(version)}` };
  if (meta.version !== version || !/^[\da-f]{64}$/.test(meta.bundleSha256)) throw new Error(`release.json of v${version} is not valid`);
  const wish = listing(meta);
  const isOurs = (found) => {
    if (!found) return false;
    if (found.server.packages?.[0]?.fileSha256 !== meta.bundleSha256) throw new Error(`the registry lists v${version} with another file`);
    return true;
  };
  const url = `${REGISTRY}/v0.1/servers/${encodeURIComponent(NAME)}/versions/${version}`;
  if (isOurs(await shown(version))) return { state: 'current', url };

  const bearer = await token(fetch, env);
  await assertMayWrite(api);
  let problem;
  try {
    await ask(fetch, `${REGISTRY}/v0.1/publish`, {
      what: `publishing v${version} in the registry`,
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${bearer}` },
      body: JSON.stringify(wish),
    });
  } catch (err) {
    // An answer that got lost can still mean that it was listed.
    problem = err;
  }
  for (let attempt = 1; attempt <= 6; attempt++) {
    if (isOurs(await shown(version).catch(() => null))) return { state: 'listed', url };
    await sleep(wait);
  }
  throw problem ?? new Error(`the registry accepted v${version} but does not show it`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const { version } = options(process.argv.slice(2));
  try {
    const { state, reason, url } = await register({ api: createApi(), version });
    summary(`### MCP Registry\n\nv${version}: ${state}${reason ? `, because ${reason}` : ''}.${url ? ` ${url}` : ''}`);
  } catch (err) {
    summary(`### MCP Registry\n\n❌ ${err.message}\n\nThe release itself is fine. The next cycle tries again.`);
    process.exitCode = err instanceof Blocked ? 0 : 1;
  }
}
