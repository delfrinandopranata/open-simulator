/** Everything in the repository that follows from another file. `npm run generate` writes it. */
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { help } from '../src/help.js';
import { REPO, STABLE_REF } from './config.mjs';
import { gitIn, ROOT, sha256 } from './tools.mjs';
import { compareVersions, parseVersion } from './version.mjs';

const HELP_PAGE = 'docs/reference/command-line.md';
const SCHEMA_FILE = 'flow.schema.json';
const USES = '      - uses: ./\n';

/** The files that should be different, as `{path: content}`. Throws when a source is not in the shape it knows. */
export async function generate(dir = ROOT, ref = STABLE_REF) {
  const read = (path) => readFile(join(dir, path), 'utf8');
  const wanted = {};

  const workflow = await read('.github/workflows/open-simulator.yml');
  if (workflow.split(USES).length !== 2) throw new Error('.github/workflows/open-simulator.yml does not use ./ exactly once');
  const template = workflow.replace(USES, `      # Build your app here, then pass its path as \`app\`.\n      - uses: ${REPO}@${ref}\n`);
  wanted['templates/open-simulator.yml'] = template;

  const git = gitIn(dir);
  const suffix = ref === 'main' ? '' : `#${ref}`;
  for (const path of (await git('ls-files', '*.md')).split('\n').filter(Boolean)) {
    wanted[path] = (await read(path))
      .replace(/(uses: delfrinandopranata\/open-simulator)@[\w.-]+/g, `$1@${ref}`)
      .replace(/(github:delfrinandopranata\/open-simulator)(#[\w.-]+)?/g, `$1${suffix}`);
  }
  // The page about the command line shows what the program itself prints.
  if (wanted[HELP_PAGE]) wanted[HELP_PAGE] = wanted[HELP_PAGE].replace(/```\n[^]*?\n```/, () => `\`\`\`\n${help()}\n\`\`\``);

  // Editors load it from the address that it names. It needs the packages, and the jobs of the maintenance that may
  // write have none. A test keeps an outdated one from main, so there is nothing to repair in it.
  const schema = await import('../src/schema.js').catch((err) => {
    if (err.code !== 'ERR_MODULE_NOT_FOUND') throw err;
  });
  if (schema) wanted[SCHEMA_FILE] = `${JSON.stringify(schema.flowSchema(), null, 1)}\n`;

  // `init --upgrade` recognizes the untouched templates of every published version.
  const setup = await read('src/setup.js');
  const list = /const EARLIER_TEMPLATES = \[([^\]]*)\];/;
  const known = setup.match(list)?.[1].match(/[\da-f]{64}/g);
  if (!known) throw new Error('src/setup.js has no list of earlier templates');
  const tags = (await git('tag', '--list', 'v*.*.*')).split('\n').filter(parseVersion).sort(compareVersions);
  // Most versions have the same template, so one question for all of them, and one for each that differs.
  const blobs = tags.length ? (await git('rev-parse', ...tags.map((tag) => `${tag}:templates/open-simulator.yml`))).split('\n') : [];
  for (const blob of new Set(blobs)) {
    const hash = sha256(`${await git('show', blob)}\n`);
    if (hash !== sha256(template) && !known.includes(hash)) known.push(hash);
  }
  const lines = known.map((h) => `  '${h}',\n`).join('');
  wanted['src/setup.js'] = setup.replace(list, `const EARLIER_TEMPLATES = [\n${lines}];`);

  const changed = {};
  for (const [path, content] of Object.entries(wanted)) if ((await read(path).catch(() => '')) !== content) changed[path] = content;
  return changed;
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? '')) {
  const changed = await generate();
  for (const [path, content] of Object.entries(changed)) {
    if (!process.argv.includes('--check')) await writeFile(join(ROOT, path), content);
    console.log(`${process.argv.includes('--check') ? '❌ out of date' : '✅ updated'}: ${path}`);
  }
  if (process.argv.includes('--check') && Object.keys(changed).length) process.exitCode = 1;
}
