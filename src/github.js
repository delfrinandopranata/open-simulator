import { CancelledError, CloudError, UsageError } from './errors.js';
import { exec, sleep } from './exec.js';

const API = 'https://api.github.com';
const ATTEMPTS = 4;
const MAX_WAIT = 60_000;

/** Whether the same read can work a moment later: GitHub was busy, or a network step failed. */
const isTemporary = (message) =>
  /HTTP (429|5\d\d)|\((429|5\d\d)\)|rate limit|abuse detection|timed out|ECONNRESET|ETIMEDOUT|EAI_AGAIN|connection reset|unexpected EOF|TLS handshake|fetch failed/i.test(message);

/**
 * Call the GitHub API with `gh` when it is installed, or with GITHUB_TOKEN.
 * Reads are repeated when GitHub is briefly unavailable. Writes are not,
 * because the first one may have worked.
 */
export async function github(method, path, { body, binary = false, signal } = {}) {
  const input = body && JSON.stringify(body);
  for (let attempt = 1; ; attempt++) {
    try {
      const out = await call(method, path, { input, binary, signal });
      if (binary) return out;
      return out ? JSON.parse(out) : null;
    } catch (err) {
      if (err.code === 'cancelled') throw err;
      if (method !== 'GET' || attempt === ATTEMPTS || !isTemporary(err.message)) {
        throw err.exitCode ? err : new CloudError(err.message, { cause: err });
      }
      const wait = err.retryAfter ?? Number(process.env.OPEN_SIMULATOR_RETRY_MS ?? 2000) * 2 ** (attempt - 1);
      if (wait > MAX_WAIT) throw new CloudError(`GitHub's rate limit is used up. Try again in ${Math.ceil(wait / 60_000)} minutes`);
      await sleep(wait, signal);
    }
  }
}

async function call(method, path, { input, binary, signal }) {
  try {
    const args = ['api', '-X', method, path, ...(input ? ['--input', '-'] : [])];
    return (await exec('gh', args, { input, binary, signal, timeout: 180_000 })).stdout;
  } catch (err) {
    if (!/not installed/.test(err.message)) throw err;
    return viaFetch(method, path, { input, binary, signal });
  }
}

async function viaFetch(method, path, { input, binary, signal }) {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) throw new CloudError('GitHub access is missing. Install gh and sign in, or set GITHUB_TOKEN');
  const limit = AbortSignal.timeout(180_000);
  const res = await fetch(`${API}/${path}`, {
    method,
    body: input,
    signal: signal ? AbortSignal.any([signal, limit]) : limit,
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'open-simulator' },
  });
  if (!res.ok) {
    const err = new Error(`GitHub ${method} ${path} failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
    const seconds = Number(res.headers.get('retry-after'));
    const reset = Number(res.headers.get('x-ratelimit-reset'));
    if (seconds) err.retryAfter = seconds * 1000;
    else if (res.headers.get('x-ratelimit-remaining') === '0' && reset) err.retryAfter = Math.max(reset * 1000 - Date.now(), 1000);
    throw err;
  }
  return binary ? Buffer.from(await res.arrayBuffer()) : res.text();
}

const OTHER_HOSTS = /^(?:[a-z+]+:\/\/)?(?:[^@/]*@)?([\w.-]*(?:gitlab|bitbucket|codeberg|dev\.azure|visualstudio)[\w.-]*)[:/]/i;

/** The repository of this folder. Other addresses than github.com can be right too, such as a proxy or an SSH alias. */
export async function currentRepo() {
  const { stdout } = await exec('git', ['remote', 'get-url', 'origin']).catch((err) => {
    if (err instanceof CancelledError) throw err;
    throw new UsageError('this folder has no git remote named origin, so the GitHub repository is not known. Pass --repo owner/name (repo over MCP)');
  });
  const address = stdout.trim();
  // The same name on GitHub can belong to somebody else.
  const [, other] = OTHER_HOSTS.exec(address) ?? [];
  if (other) throw new UsageError(`origin is on ${other}, but cloud runs need a repository on GitHub. Pass --repo owner/name (repo over MCP)`);
  const match = address.match(/[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?$/);
  if (!match) throw new UsageError('could not tell the GitHub repository. Pass --repo owner/name (repo over MCP)');
  return match[1];
}
