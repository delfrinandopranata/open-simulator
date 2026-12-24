import { exec } from './exec.js';

const API = 'https://api.github.com';

/** Call the GitHub API with `gh` when it is installed, or with GITHUB_TOKEN. */
export async function github(method, path, { body, binary = false } = {}) {
  const input = body && JSON.stringify(body);
  let out;
  try {
    const args = ['api', '-X', method, path, ...(input ? ['--input', '-'] : [])];
    out = (await exec('gh', args, { input, binary, timeout: 180_000 })).stdout;
  } catch (err) {
    if (!/not installed/.test(err.message)) throw err;
    out = await viaFetch(method, path, { input, binary });
  }
  if (binary) return out;
  return out ? JSON.parse(out) : null;
}

async function viaFetch(method, path, { input, binary }) {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) throw new Error('GitHub access is missing. Install gh and sign in, or set GITHUB_TOKEN');
  const res = await fetch(`${API}/${path}`, {
    method,
    body: input,
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'open-simulator' },
  });
  if (!res.ok) throw new Error(`GitHub ${method} ${path} failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
  return binary ? Buffer.from(await res.arrayBuffer()) : res.text();
}

export async function currentRepo() {
  const { stdout } = await exec('git', ['remote', 'get-url', 'origin']);
  const match = stdout.trim().match(/[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?$/);
  if (!match) throw new Error('could not tell the GitHub repository; pass --repo owner/name');
  return match[1];
}
