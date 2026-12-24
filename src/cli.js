import { existsSync } from 'node:fs';
import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { runInCloud } from './cloud.js';
import { createDriver } from './drivers/index.js';
import { BrowserDriver } from './drivers/browser.js';
import { parseFlow } from './flow.js';
import { runFlow } from './runner.js';
import { doctor, init, setupBrowser } from './setup.js';

const HELP = `open-simulator: free Android and browser simulators for coding agents

  open-simulator run <flow>     Run a flow on this machine
  open-simulator cloud <flow>   Run a flow on a free GitHub machine in your public repository
  open-simulator init           Add the cloud workflow to this repository
  open-simulator mcp            Start the MCP server for an agent
  open-simulator setup [engine] Install chromium, webkit or firefox
  open-simulator doctor         Show what this machine can run

<flow> is a YAML or JSON file, or the steps themselves.

  --target android|browser|ios  Default: the flow's target, then browser. ios is experimental
  --device <name>               "iPhone 17", "Pixel 9", "Desktop Chrome", or an Android profile such as pixel_7
  --engine <name>               chromium, webkit or firefox (browser only)
  --api <level>                 Android API level, default 35 (run only)
  --app <path>                  .apk, .app or zipped .app to install first
  --out <dir>                   Report folder, default open-simulator-out
  --repo <owner/name>           cloud: default is this repository
  --ref <branch>                cloud: default is the default branch
  --runner <label>              cloud: GitHub machine, such as macos-latest for an Apple silicon Mac
  --push                        cloud: start by pushing a commit to your branch, if you may not start workflows
  --allow-paid                  cloud: allow a private repository, which GitHub charges for`;

const options = Object.fromEntries(
  ['target', 'device', 'engine', 'api', 'app', 'out', 'repo', 'ref', 'runner'].map((name) => [name, { type: 'string' }]),
);

async function readFlow(arg) {
  if (!arg) throw new Error('pass a flow file or inline steps');
  if (existsSync(arg)) return readFile(arg, 'utf8');
  if (/^\s*[-[{]|\n/.test(arg)) return arg;
  throw new Error(`no such flow file: ${arg}`);
}

const say = (entry) =>
  console.log(`${entry.ok ? '✅' : '❌'} ${entry.action}${entry.error ? `: ${entry.error}` : entry.output ? `\n${entry.output}` : ''}`);

export async function main(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { ...options, 'allow-paid': { type: 'boolean' }, push: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
  });
  // Workflow inputs that were left empty arrive as empty strings.
  const opt = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== ''));
  const [command, arg] = positionals;
  const outDir = opt.out ?? 'open-simulator-out';
  if (opt.help || !command) {
    console.log(HELP);
    return 0;
  }

  switch (command) {
    case 'run': {
      const flow = parseFlow(await readFlow(arg));
      const target = opt.target ?? flow.target ?? 'browser';
      if (opt.app) flow.steps.unshift({ action: 'install', path: opt.app });
      const driver = await createDriver(target, {
        device: opt.device ?? flow.device,
        engine: opt.engine ?? flow.engine,
        api: opt.api ?? flow.api,
      });
      try {
        console.log(`Ready: ${driver.device}`);
        const report = await runFlow(driver, flow, { outDir, onStep: say });
        if (process.env.GITHUB_STEP_SUMMARY) {
          await appendFile(process.env.GITHUB_STEP_SUMMARY, await readFile(join(outDir, 'report.md')));
        }
        if (!report.ok) console.log(`On screen at the end:\n${report.finalElements ?? report.captureError}`);
        console.log(`${report.ok ? '✅ Passed' : '❌ Failed'}. Report: ${join(outDir, 'index.html')}`);
        return report.ok ? 0 : 1;
      } finally {
        await driver.stop();
      }
    }
    case 'cloud': {
      const flow = await readFlow(arg);
      const parsed = parseFlow(flow);
      const report = await runInCloud({
        ...opt,
        flow,
        outDir,
        target: opt.target ?? parsed.target ?? 'browser',
        device: opt.device ?? parsed.device,
        engine: opt.engine ?? parsed.engine,
        allowPaid: opt['allow-paid'],
        onStatus: (s) => console.log(s),
      });
      report.steps.forEach(say);
      console.log(`${report.ok ? '✅ Passed' : '❌ Failed'} on ${report.device}. Report: ${join(outDir, 'index.html')}`);
      return report.ok ? 0 : 1;
    }
    case 'init': {
      const { file, created } = await init(process.cwd());
      console.log(created ? `✅ Created ${file}. Commit and push it to your default branch.` : `✅ ${file} already exists.`);
      return 0;
    }
    case 'setup':
      await setupBrowser(arg ?? new BrowserDriver(opt).engine);
      return 0;
    case 'doctor':
      for (const [name, problem] of Object.entries(await doctor())) {
        console.log(`${problem ? '❌' : '✅'} ${name}${problem ? `: ${problem}` : ''}`);
      }
      return 0;
    case 'mcp': {
      const { serve } = await import('./mcp.js');
      await serve();
      return 0;
    }
    default:
      throw new Error(`unknown command "${command}". Run open-simulator --help`);
  }
}
