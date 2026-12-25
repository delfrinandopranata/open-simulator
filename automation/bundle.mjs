/**
 * The release as one file with everything it needs (.mcpb), which MCP apps such
 * as Claude Desktop install without npm. The MCP Registry lists this file.
 * The same source always gives the same bytes, so a release can be built again.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { REPO } from './config.mjs';

export const bundleName = (version) => `open-simulator-${version}.mcpb`;

/** What an app shows and starts. The format: https://github.com/modelcontextprotocol/mcpb/blob/main/MANIFEST.md */
export function manifest({ version, description, license, engines }) {
  return {
    manifest_version: '0.3',
    name: 'open-simulator',
    display_name: 'open-simulator',
    version,
    description,
    author: { name: REPO.split('/')[0], url: `https://github.com/${REPO.split('/')[0]}` },
    repository: { type: 'git', url: `https://github.com/${REPO}` },
    homepage: `https://github.com/${REPO}`,
    support: `https://github.com/${REPO}/issues`,
    license,
    server: {
      type: 'node',
      entry_point: 'bin/open-simulator.js',
      mcp_config: { command: 'node', args: ['${__dirname}/bin/open-simulator.js', 'mcp'] },
    },
    tools_generated: true,
    compatibility: { runtimes: { node: engines.node } },
  };
}

/** Type definitions and source maps are only for people who develop with a dependency. */
const isNeeded = (path) => !/\.d\.[cm]?ts$|\.map$/.test(path);

async function filesIn(dir, prefix) {
  const found = [];
  for (const entry of await readdir(join(dir, prefix), { withFileTypes: true })) {
    const path = `${prefix}/${entry.name}`;
    // Packages inside a package have an entry of their own in the lockfile. Links are only npm's shortcuts.
    if (entry.isDirectory() && entry.name !== 'node_modules') found.push(...(await filesIn(dir, path)));
    else if (entry.isFile() && isNeeded(path)) found.push(path);
  }
  return found;
}

/** `files` are the files of the npm package. The dependencies come from node_modules, as the lockfile names them. */
export async function buildBundle({ dir, files }) {
  // Loaded here, because the jobs that may write to GitHub install nothing.
  const { strToU8, zipSync } = await import('fflate');
  const json = async (path) => JSON.parse(await readFile(join(dir, path), 'utf8'));
  const pkg = await json('package.json');
  const all = [...files];
  for (const [path, locked] of Object.entries((await json('package-lock.json')).packages)) {
    if (!path || locked.dev) continue;
    if (locked.os || locked.cpu || locked.hasInstallScript) throw new Error(`${path} differs between machines, so one file cannot hold it for all`);
    const installed = (await json(`${path}/package.json`).catch(() => ({}))).version;
    if (installed !== locked.version) throw new Error(`${path} is ${installed ?? 'missing'} instead of ${locked.version}. Run npm ci first`);
    all.push(...(await filesIn(dir, path)));
  }
  const content = { 'manifest.json': strToU8(`${JSON.stringify(manifest(pkg), null, 2)}\n`) };
  for (const path of all.sort()) content[path] = new Uint8Array(await readFile(join(dir, path)));
  // Zip dates have no time zone, so a local date gives the same bytes everywhere.
  return Buffer.from(zipSync(content, { level: 9, mtime: new Date(2020, 0, 1) }));
}
