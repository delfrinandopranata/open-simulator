/** The checks of one maintenance cycle. They run every time, also when nothing changed. */
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { generate } from './generate.mjs';
import { ROOT, run, withCheckout } from './tools.mjs';

/** One area gets a closer look each day. `files` are the sources whose tests should reach every line. */
export const AREAS = [
  { name: 'flow parsing', tests: ['flow', 'units', 'random'], files: ['src/flow.js'] },
  { name: 'selectors', tests: ['units', 'runner', 'random'], files: ['src/elements.js'] },
  { name: 'browser navigation', tests: ['browser'], files: ['src/drivers/browser.js'] },
  { name: 'Android device ownership', tests: ['android'], files: ['src/drivers/android.js'] },
  { name: 'MCP lifecycle', tests: ['mcp'], files: ['src/mcp.js'] },
  { name: 'privacy', tests: ['runner', 'random'], files: ['src/redact.js'] },
  { name: 'reports', tests: ['runner'], files: ['src/report.js', 'src/runner.js'] },
  { name: 'cloud delivery', tests: ['cloud', 'random'], files: ['src/cloud.js', 'src/evidence.js', 'src/github.js'] },
  { name: 'installation', tests: ['cli'], files: ['src/cli.js', 'src/setup.js'] },
];

const DAY = 24 * 60 * 60_000;
export const dayNumber = (date) => Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY);
export const areaOf = (date) => AREAS[dayNumber(date) % AREAS.length];
export const isWeekly = (date) => new Date(`${date}T00:00:00Z`).getUTCDay() === 6;

/** Line coverage per file, from an lcov report. */
export function parseCoverage(lcov) {
  const files = {};
  for (const block of lcov.split('end_of_record')) {
    const file = block.match(/^SF:(.+)$/m)?.[1];
    if (!file) continue;
    const lines = [...block.matchAll(/^DA:(\d+),(\d+)/gm)];
    files[file] = { percent: lines.length ? Math.round((lines.filter((l) => l[2] !== '0').length / lines.length) * 100) : 100, missed: lines.filter((l) => l[2] === '0').map((l) => Number(l[1])) };
  }
  return files;
}

const testFiles = async (dir) => (await readdir(join(dir, 'test'))).filter((f) => f.endsWith('.test.js')).map((f) => join('test', f));
const nodeTest = (dir, files, { env, args = [], minutes = 15 } = {}) => run(process.execPath, ['--test', ...args, ...files], { cwd: dir, env, timeout: minutes * 60_000 });

/** Time the same flow in two folders, taking turns so that a busy machine slows both. */
export async function compareSpeed(dirs, rounds = 7) {
  const times = dirs.map(() => []);
  const script = `const { createDriver, runFlow, parseFlow } = await import(process.argv[1] + '/src/index.js');
const { mkdtemp } = await import('node:fs/promises');
const driver = await createDriver('browser');
const items = Array.from({ length: 400 }, (_, i) => '<button id=b' + i + '>Item ' + i + '</button>').join('');
const flow = parseFlow([{ open: 'data:text/html,' + items }, ...Array(10).fill({ assertVisible: 'Item 1' })]);
const started = performance.now();
const report = await runFlow(driver, flow, { outDir: await mkdtemp('/tmp/os-speed-') });
console.log(report.ok ? performance.now() - started : 'failed');
await driver.stop();`;
  for (let i = 0; i < rounds; i++) {
    for (const [n, dir] of dirs.entries()) {
      const { stdout } = await run(process.execPath, ['--input-type=module', '-e', script, dir]);
      const ms = Number(stdout);
      if (!Number.isFinite(ms)) throw new Error(`the speed test failed in ${dir}`);
      times[n].push(ms);
    }
  }
  return times.map((t) => t.sort((a, b) => a - b)[Math.floor(t.length / 2)]);
}

/** The test suite takes longer than one time limit should allow, so it runs in parts, each with a limit of its own. */
export const PARTS = 4;
export const PART_MINUTES = 25;

/** Every check, as `{name, repeat, work}`. `work` throws on a problem and may return a line for the summary. */
export function checks({ date, weekly, latestTag }) {
  const area = areaOf(date);
  const env = { OPEN_SIMULATOR_SEED: date, OPEN_SIMULATOR_ROUNDS: weekly ? '5000' : '1000' };
  const list = [
    ...Array.from({ length: PARTS }, (_, i) => ({
      name: `unit, contract, MCP and browser tests, part ${i + 1} of ${PARTS}`,
      repeat: `node --test --test-shard=${i + 1}/${PARTS} test/*.test.js`,
      work: async () => void (await nodeTest(ROOT, await testFiles(ROOT), { args: [`--test-shard=${i + 1}/${PARTS}`], minutes: PART_MINUTES })),
    })),
    {
      name: `closer look: ${area.name}`,
      repeat: `OPEN_SIMULATOR_SEED=${date} OPEN_SIMULATOR_ROUNDS=${env.OPEN_SIMULATOR_ROUNDS} node --test ${area.tests.map((t) => `test/${t}.test.js`).join(' ')}`,
      work: async () => {
        const args = ['--experimental-test-coverage', '--test-reporter=lcov'];
        const { stdout } = await nodeTest(ROOT, area.tests.map((t) => `test/${t}.test.js`), { env, args });
        const coverage = parseCoverage(stdout);
        return area.files
          .filter((f) => coverage[f])
          .map((f) => `${f}: ${coverage[f].percent}% of lines tested${coverage[f].missed.length ? `, first untested line ${coverage[f].missed[0]}` : ''}`)
          .join('; ');
      },
    },
    { name: 'installation as a new user', repeat: 'node automation/consumer.mjs', work: async () => void (await run(process.execPath, ['automation/consumer.mjs'], { cwd: ROOT, timeout: 15 * 60_000 })) },
    {
      name: 'known vulnerabilities in dependencies',
      repeat: 'npm audit --omit=dev --audit-level=high',
      work: async () => void (await run('npm', ['audit', '--omit=dev', '--audit-level=high'], { cwd: ROOT })),
    },
    {
      name: 'generated files',
      repeat: 'npm run generate -- --check',
      work: async () => {
        const paths = Object.keys(await generate(ROOT));
        if (paths.length) throw new Error(`out of date: ${paths.join(', ')}`);
      },
    },
    {
      name: 'latest compatible dependencies',
      repeat: 'npm update --no-save && npm test',
      work: () =>
        withCheckout(ROOT, 'HEAD', async (dir) => {
          await run('npm', ['update', '--no-save', '--no-fund', '--no-audit'], { cwd: dir });
          // The browser that is installed belongs to the locked Playwright, so browser tests stay with that one.
          await nodeTest(dir, ['flow', 'units', 'runner', 'cloud', 'android'].map((t) => `test/${t}.test.js`));
          const { stdout } = await run('npm', ['ls', '--json', '--depth=0'], { cwd: dir });
          return Object.entries(JSON.parse(stdout).dependencies).map(([name, d]) => `${name} ${d.version}`).join(', ');
        }),
    },
  ];
  if (weekly && latestTag) {
    list.push({
      name: `speed compared with ${latestTag}`,
      repeat: 'npm run maintain -- --dry-run --full',
      work: () =>
        withCheckout(ROOT, latestTag, async (dir) => {
          const [now, before] = await compareSpeed([ROOT, dir]);
          const text = `${Math.round(now)} ms now, ${Math.round(before)} ms in ${latestTag} (median of 7)`;
          if (now > before * 2 && now - before > 500) throw new Error(`the same flow became much slower: ${text}`);
          return text;
        }, { modules: 'link' }),
    });
  }
  return list;
}
