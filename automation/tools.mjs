import { createHash } from 'node:crypto';
import { appendFileSync, existsSync } from 'node:fs';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from '../src/exec.js';
import { github } from '../src/github.js';
import { REPO } from './config.mjs';

export const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

export const run = (cmd, args, options) => exec(cmd, args, { timeout: 10 * 60_000, ...options });

/** Git in one folder. Returns trimmed output. */
export const gitIn = (cwd) => async (...args) => {
  const options = typeof args.at(-1) === 'object' ? args.pop() : {};
  return (await run('git', ['-C', cwd, ...args], options)).stdout.trimEnd();
};

/** Talks to GitHub. Tests replace it with one that lives in memory. */
export function createApi(repo = REPO) {
  const path = (p) => `repos/${repo}${p}`;
  const token = () => process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  const raw = async (url, options) => {
    const res = await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(180_000),
      headers: { authorization: `Bearer ${token()}`, 'user-agent': 'open-simulator', ...options.headers },
    });
    if (!res.ok) throw new Error(`GitHub ${options.method} ${new URL(url).pathname} failed (${res.status})`);
    return res;
  };
  return {
    get: (p) => github('GET', path(p)),
    post: (p, body) => github('POST', path(p), { body }),
    patch: (p, body) => github('PATCH', path(p), { body }),
    put: (p, body) => github('PUT', path(p), { body }),
    delete: (p) => github('DELETE', path(p)),
    async list(p, key) {
      const all = [];
      for (let page = 1; page <= 20; page++) {
        const answer = await this.get(`${p}${p.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
        const items = key ? answer[key] : answer;
        all.push(...items);
        if (items.length < 100) break;
      }
      return all;
    },
    /** Null when GitHub says it does not exist. Any other problem is still an error. */
    async find(p) {
      try {
        return await this.get(p);
      } catch (err) {
        if (/HTTP 404|\(404\)/.test(err.message)) return null;
        throw err;
      }
    },
    async upload(releaseId, name, data) {
      const url = `https://uploads.github.com/${path(`/releases/${releaseId}/assets`)}?name=${encodeURIComponent(name)}`;
      return (await raw(url, { method: 'POST', body: data, headers: { 'content-type': 'application/octet-stream' } })).json();
    },
    async download(assetId) {
      const url = `https://api.github.com/${path(`/releases/assets/${assetId}`)}`;
      return Buffer.from(await (await raw(url, { method: 'GET', headers: { accept: 'application/octet-stream' } })).arrayBuffer());
    },
  };
}

/** Hand values to later steps and jobs. */
export function output(values) {
  for (const [name, value] of Object.entries(values)) {
    const text = String(value ?? '');
    if (/[\r\n]/.test(text)) throw new Error(`output ${name} has more than one line`);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${text}\n`);
  }
}

export function summary(markdown) {
  console.log(markdown);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n\n`);
}

/** Run `work` in a clean copy of one commit, and remove the copy afterwards. */
export async function withCheckout(repoDir, commit, work, { modules = false } = {}) {
  const parent = await mkdtemp(join(tmpdir(), 'os-maintain-'));
  const dir = join(parent, 'repo');
  try {
    await run('git', ['clone', '-q', '--no-checkout', '--shared', repoDir, dir]);
    await gitIn(dir)('-c', 'advice.detachedHead=false', 'checkout', '-q', commit);
    if (modules === 'link' && existsSync(join(repoDir, 'node_modules'))) await symlink(join(repoDir, 'node_modules'), join(dir, 'node_modules'));
    return await work(dir, gitIn(dir));
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
}

/** `--name value` and `--flag` from the command line. */
export function options(argv) {
  const result = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) result._.push(argv[i]);
    else if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) result[argv[i].slice(2)] = true;
    else result[argv[i].slice(2)] = argv[++i];
  }
  return result;
}
