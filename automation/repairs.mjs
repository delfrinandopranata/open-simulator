/**
 * Repairs that need no judgement. Each rule looks for one exact problem, and
 * says nothing about code it does not recognize:
 *
 *   find(dir)   null, or {key, title, cause}. `key` changes when the problem does.
 *   apply(dir)  makes the change. Doing it twice changes nothing more.
 *   check(dir)  returns what is still wrong, or null. It has to fail before and pass after.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LIMITS } from './config.mjs';
import { generate } from './generate.mjs';
import { ROOT, run, sha256 } from './tools.mjs';
import { compareVersions, parseVersion } from './version.mjs';

const json = async (dir, file) => JSON.parse(await readFile(join(dir, file), 'utf8'));
const REGISTRY = 'https://registry.npmjs.org/';

/** Files that follow from others. */
const examples = {
  id: 'generated-files',
  subject: 'fix: bring generated files up to date',
  async find(dir) {
    const changed = await generate(dir);
    const paths = Object.keys(changed);
    if (!paths.length) return null;
    return { key: sha256(JSON.stringify(changed)), title: 'Generated files are out of date', cause: `${paths.join(', ')} no longer follow from their sources.` };
  },
  async apply(dir) {
    for (const [path, content] of Object.entries(await generate(dir))) await writeFile(join(dir, path), content);
  },
  async check(dir) {
    const paths = Object.keys(await generate(dir));
    return paths.length ? `out of date: ${paths.join(', ')}` : null;
  },
};

/** The browser driver that lost its page when a popup closed, exactly as v1.0.0 had it. */
const POPUP_BEFORE = `    this.page = await this.context.newPage();
    // Follow links that open a new tab, as a person would.
    this.context.on('page', (page) => (this.page = page));
`;
const POPUP_AFTER = `    this.page = await this.context.newPage();
    // Follow links that open a new tab, and go back when it closes, as a person would.
    this.context.on('page', (page) => {
      const opener = this.page;
      this.page = page;
      page.on('close', () => {
        if (this.page === page) this.page = opener.isClosed() ? this.context.pages().at(-1) : opener;
      });
    });
`;
const popup = {
  id: 'popup-close',
  subject: 'fix: go back to the page behind a popup when the popup closes',
  test: 'test/popup-close.test.js',
  async find(dir) {
    const source = await readFile(join(dir, 'src/drivers/browser.js'), 'utf8');
    if (source.split(POPUP_BEFORE).length !== 2) return null;
    return { key: sha256(source), title: 'A flow stops working when a popup closes', cause: 'The browser driver keeps using the closed page.' };
  },
  async apply(dir) {
    const file = join(dir, 'src/drivers/browser.js');
    await writeFile(file, (await readFile(file, 'utf8')).replace(POPUP_BEFORE, POPUP_AFTER));
    await mkdir(join(dir, 'test'), { recursive: true });
    await writeFile(join(dir, this.test), `import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';

test('a popup that closes gives the page behind it back', async () => {
  const driver = await createDriver('browser');
  try {
    await driver.open("data:text/html,<h1>Main page</h1><script>const p = window.open('about:blank'); setTimeout(() => p.close(), 200)</script>");
    await new Promise((resolve) => setTimeout(resolve, 700));
    assert.ok((await driver.elements()).some((e) => e.text === 'Main page'));
  } finally {
    await driver.stop();
  }
});
`);
  },
  async check(dir) {
    const result = await run(process.execPath, [join(ROOT, 'automation/reproductions/popup-close.mjs'), dir], { check: false });
    return result.code === 0 ? null : result.stdout.trim() || result.stderr.trim().slice(-300);
  },
};

/** Problems with a changed lockfile. Only patch updates of packages that were there before are fine. */
export function lockfileProblems(before, after) {
  const problems = [];
  const [old, now] = [before.packages, after.packages];
  for (const path of Object.keys(old)) if (path && !now[path]) problems.push(`${path} disappeared`);
  for (const [path, entry] of Object.entries(now)) {
    if (!path) continue;
    const was = old[path];
    if (JSON.stringify(was) === JSON.stringify(entry)) continue;
    if (!was) {
      problems.push(`${path} is new`);
      continue;
    }
    const [a, b] = [parseVersion(was.version), parseVersion(entry.version)];
    if (!a || !b || a[0] !== b[0] || a[1] !== b[1] || b[2] <= a[2]) problems.push(`${path} goes from ${was.version} to ${entry.version}, which is not a patch`);
    if (!entry.resolved?.startsWith(REGISTRY)) problems.push(`${path} comes from ${entry.resolved}`);
    if (!/^sha512-/.test(entry.integrity ?? '')) problems.push(`${path} has no checksum`);
    if (entry.hasInstallScript && !was.hasInstallScript) problems.push(`${path} now runs a script when installed`);
    if (entry.license !== was.license) problems.push(`${path} changed its license to ${entry.license}`);
  }
  return problems;
}

/** The newest patch of `current` that is old enough to trust. */
export function pickPatch(current, info, now = Date.now()) {
  const [major, minor] = parseVersion(current);
  const old = now - LIMITS.minAgeDays * 24 * 60 * 60_000;
  return [info.versions]
    .flat()
    .filter((v) => {
      const p = parseVersion(v);
      return p && p[0] === major && p[1] === minor && compareVersions(v, current) > 0 && Date.parse(info.time[v]) <= old;
    })
    .sort(compareVersions)
    .at(-1);
}

const registryInfo = async (name) => JSON.parse((await run('npm', ['view', name, 'versions', 'time', '--json', `--registry=${REGISTRY}`])).stdout);

export const dependency = (lookUp = registryInfo) => ({
  id: 'dependency-patch',
  subject: 'fix: update a dependency to its latest patch',
  lockfile: true,
  async pick(dir) {
    const [pkg, lock] = [await json(dir, 'package.json'), await json(dir, 'package-lock.json')];
    for (const name of Object.keys(pkg.dependencies)) {
      const current = lock.packages[`node_modules/${name}`]?.version;
      // A range this rule does not write itself is somebody's decision.
      if (!parseVersion(current) || !/^\^\d+\.\d+\.\d+$/.test(pkg.dependencies[name])) continue;
      const version = pickPatch(current, await lookUp(name));
      if (version) return { name, current, version };
    }
    return null;
  },
  async find(dir) {
    const found = await this.pick(dir);
    if (!found) return null;
    const { name, current, version } = found;
    return { key: `${name}@${version}`, title: `${name} ${version} is available`, cause: `The lockfile has ${name} ${current}. ${version} is a patch that has been public for at least ${LIMITS.minAgeDays} days.` };
  },
  async apply(dir) {
    const found = await this.pick(dir);
    if (!found) return;
    const before = await json(dir, 'package-lock.json');
    const args = ['install', `${found.name}@^${found.version}`, '--save', '--package-lock-only', '--ignore-scripts', '--no-fund', '--no-audit', `--registry=${REGISTRY}`];
    await run('npm', args, { cwd: dir });
    const problems = lockfileProblems(before, await json(dir, 'package-lock.json'));
    if (problems.length) throw new Error(`the update is not a plain patch: ${problems.join('; ')}`);
  },
  async check(dir) {
    const found = await this.pick(dir);
    return found ? `${found.name} ${found.current} is behind ${found.version}` : null;
  },
});

/** In order of how much they matter to users. */
export const RULES = [popup, examples, dependency()];
