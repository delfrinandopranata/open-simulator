import { existsSync, statSync } from 'node:fs';
import { appendFile, mkdir, readdir, readFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { collectCloudRun, startCloudRun, stoppedWaiting } from './cloud.js';
import { createDriver } from './drivers/index.js';
import { BrowserDriver } from './drivers/browser.js';
import { EXIT, UsageError } from './errors.js';
import { checkOpens, checkRequest, parseFlow } from './flow.js';
import { holdFolder } from './hold.js';
import { fromMaestro } from './maestro.js';
import { checkSecrets } from './redact.js';
import { timeSpent, writeOverview } from './report.js';
import { clearReport, folderName, reportFailedStart, runFlow } from './runner.js';
import { doctor, init, setupBrowser } from './setup.js';
import { ENGINES } from './targets.js';
import { COMMAND, VERSION } from './version.js';

const HELP = `open-simulator: free iOS, Android and browser simulators for coding agents

  open-simulator run <flow>...    Run one or more flows on this machine
  open-simulator cloud <flow>     Run a flow on a free GitHub machine in your public repository
  open-simulator result <id>      Get the result of a cloud run that you did not wait for
  open-simulator validate <flow>  Check one or more flows without starting anything
  open-simulator init             Add the cloud workflow to this repository
  open-simulator mcp              Start the MCP server for an agent
  open-simulator setup [engine]   Install chromium, webkit or firefox, or the browser that a <flow> needs
  open-simulator doctor           Show what this machine can run

<flow> is a YAML or JSON file, or the steps themselves. run, validate and setup also take a folder of such files.
An address or an .html file works too: it opens the page and says what is on it.

  --target ios|android|browser  Default: the flow's target, then browser
  --device <name>               "iPhone 17", "Pixel 9", "Desktop Chrome", or an Android profile such as pixel_7.
                                run: "iPhone 17, Pixel 9" runs the flow on each, one after the other
  --engine <name>               chromium, webkit or firefox (browser only)
  --api <level>                 Android API level, default 35 (run only)
  --serial <id>                 run: use this connected Android device instead of a new emulator
  --allow-physical              run: let --serial name a real phone. Flows can change what is on it
  --app <path>                  .apk, .app or zipped .app to install first
  --out <dir>                   Report folder, default open-simulator-out
  --repo <owner/name>           cloud: default is this repository
  --ref <branch>                cloud: default is the default branch
  --runner <label>              cloud: a free GitHub machine, such as macos-latest for an Apple silicon Mac.
                                In a private repository: self-hosted, for your own computer, free of charge
  --push                        cloud: start by pushing a commit to your branch, if you may not start workflows
  --no-wait                     cloud: only start the run and print its id. result: look once, do not wait
  --allow-paid                  cloud: allow a private repository or another machine, which GitHub charges for
  --upgrade                     init: replace a workflow that an earlier version made and you did not change
  --json                        run, cloud, result, validate, doctor: print one JSON result
  --version                     Print the version

Exit codes: 0 passed, 1 the flow failed, 2 the request is wrong, 3 this machine cannot run it,
4 GitHub or its report failed, 5 the cloud run has not finished, 130 cancelled.`;

const TEXT = ['target', 'device', 'engine', 'api', 'serial', 'app', 'out', 'repo', 'ref', 'runner'];
const FLAGS = ['allow-paid', 'allow-physical', 'push', 'no-wait', 'json', 'upgrade', 'version'];
const OPTIONS = {
  ...Object.fromEntries(TEXT.map((name) => [name, { type: 'string' }])),
  ...Object.fromEntries(FLAGS.map((name) => [name, { type: 'boolean' }])),
  help: { type: 'boolean', short: 'h' },
};

/** Steps instead of a file name. */
const INLINE = /^\s*[-[{]|\n/;

/** A page instead of a flow, such as https://example.com, localhost:3000 or index.html. */
const PAGE = /^https?:\/\/\S+$|^(localhost|127\.0\.0\.1)(:\d+)?(\/\S*)?$|\.html?$/i;

const isFolder = (path) => Boolean(path) && existsSync(path) && statSync(path).isDirectory();

/** A folder stands for the flow files in it, by name. */
async function flowsIn(args) {
  const all = [];
  for (const arg of args) {
    if (!isFolder(arg)) {
      all.push(arg);
      continue;
    }
    const files = (await readdir(arg, { withFileTypes: true })).filter((f) => !f.isDirectory() && /\.(ya?ml|json)$/i.test(f.name));
    if (!files.length) throw new UsageError(`the folder ${arg} has no .yaml, .yml or .json file`);
    all.push(...files.map((f) => join(arg, f.name)).sort());
  }
  return all;
}

async function readFlow(arg) {
  if (!arg) throw new UsageError('pass a flow file or inline steps');
  if (isFolder(arg)) throw new UsageError(`${arg} is a folder. Pass one flow file`);
  if (!INLINE.test(arg) && PAGE.test(arg) && (existsSync(arg) || !/^[^:]*\.html?$/i.test(arg))) return JSON.stringify([{ open: arg }, 'tree']);
  if (existsSync(arg)) return fromMaestro(await readFile(arg, 'utf8'), dirname(arg));
  if (INLINE.test(arg)) return arg;
  throw new UsageError(`no such flow file: ${arg}. Put quotes around inline steps`);
}

/** A phone takes minutes to start, too long to learn only then that a path is wrong. */
function checkFiles(steps) {
  for (const { action, path, file } of steps) {
    const needed = { install: path, addMedia: file }[action];
    if (needed && !existsSync(needed)) throw new UsageError(`${action} needs a file that is not there: ${needed} (looked in ${process.cwd()})`);
  }
}

/** What to call a flow: after its file. */
const labelOf = (flow, i) => (existsSync(flow) ? basename(flow, extname(flow)).replace(/[^\w-]+/g, '-') : `flow-${i + 1}`);

/** A report folder of its own for each run. */
function foldersFor(names) {
  const taken = new Set();
  return names.map((name) => {
    let folder = name;
    // Some disks do not tell capital letters apart.
    for (let n = 2; taken.has(folder.toLowerCase()); n++) folder = `${name}-${n}`;
    taken.add(folder.toLowerCase());
    return folder;
  });
}

/** The devices to run on, from the command line ("iPhone 17, Pixel 9") or else from the flow. */
function devicesOf(option, flow) {
  const named = option === undefined ? [flow.device].flat() : option.split(',').map((name) => name.trim()).filter(Boolean);
  const devices = [...new Set(named)];
  if (!devices.length) throw new UsageError('device must name at least one device');
  return devices;
}

const say = (entry) =>
  `${entry.ok ? '✅' : entry.retried ? '🔁' : '❌'} ${entry.action}${entry.retried ? ', tried again' : ''}${entry.error ? `: ${entry.error}` : entry.output ? `\n${entry.output}` : ''}${(entry.notes ?? []).map((n) => `\n  note: ${n}`).join('')}`;

/** Aborts when the user presses Ctrl-C or the machine asks us to stop, so that everything started is cleaned up. */
async function cancellable(work) {
  const controller = new AbortController();
  const cancel = (name) => controller.abort(name);
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  for (const s of signals) process.on(s, cancel);
  try {
    return await work(controller.signal);
  } finally {
    for (const s of signals) process.off(s, cancel);
  }
}

function parse(argv) {
  // Inline steps such as "- home" start with a dash, but they are not options.
  const inline = argv.findIndex((a) => /^-\s/.test(a));
  const args = inline < 0 || argv.slice(0, inline).includes('--') ? argv : [...argv.slice(0, inline), ...argv.slice(inline + 1), '--', argv[inline]];
  try {
    return parseArgs({ args, allowPositionals: true, options: OPTIONS });
  } catch (err) {
    throw new UsageError(err.message.split('. ')[0], { cause: err });
  }
}

/** The reason of a failure for whoever reads standard error, and for GitHub. */
function tell(err, where = '') {
  console.error(`open-simulator: ${where}${err.message}`);
  // GitHub keeps this with the job, where a cloud run finds the reason when there is no report.
  if (process.env.OPEN_SIMULATOR_ANNOTATE) {
    const text = `${where}${err.message}`.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
    console.error(`::error title=open-simulator::${text}`);
  }
}

const problemOf = (err) => ({ code: err.code ?? 'error', message: err.message });

export async function main(argv) {
  const wantsJson = argv.slice(0, argv.includes('--') ? argv.indexOf('--') : undefined).includes('--json');
  try {
    return await command(argv);
  } catch (err) {
    const exitCode = err.exitCode ?? EXIT.failed;
    if (wantsJson) console.log(JSON.stringify({ ok: false, version: VERSION, error: problemOf(err), exitCode }));
    if (!wantsJson || process.env.OPEN_SIMULATOR_ANNOTATE) tell(err);
    return exitCode;
  }
}

async function command(argv) {
  const { values, positionals } = parse(argv);
  // Workflow inputs that were left empty arrive as empty strings.
  const opt = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== ''));
  const [name, arg, ...extra] = positionals;
  if (opt.version) {
    console.log(VERSION);
    return EXIT.ok;
  }
  if (opt.help || !name) {
    console.log(HELP);
    return EXIT.ok;
  }
  if (extra.length && !['run', 'validate'].includes(name)) throw new UsageError(`unexpected argument "${extra[0]}". Quote inline steps`);
  const flowArgs = ['run', 'validate', 'setup'].includes(name) ? await flowsIn([arg, ...extra]) : [arg];
  // A folder keeps the same layout of reports when only one file is in it.
  const manyFlows = flowArgs.length > 1 || isFolder(arg);
  const outDir = opt.out ?? 'open-simulator-out';
  // With --json, the result is the only thing on standard output.
  const log = opt.json ? (s) => console.error(s) : (s) => console.log(s);
  const print = (result) => opt.json && console.log(JSON.stringify(result));

  /** Work that writes a report, which no other run may do in the same folder meanwhile. */
  const reporting = async (work) => {
    const release = holdFolder(outDir);
    try {
      return await cancellable(work);
    } finally {
      release();
    }
  };

  /** The flow with the options from the command line, checked together: one request for each device. */
  const requestsOf = async (from) => {
    const source = await readFlow(from);
    const flow = parseFlow(source);
    const target = opt.target ?? flow.target ?? 'browser';
    const steps = opt.app ? [{ action: 'install', path: opt.app }, ...flow.steps] : flow.steps;
    if (opt.serial && target !== 'android') throw new UsageError('--serial works with the android target only');
    const devices = devicesOf(opt.device, flow);
    if (opt.serial && devices.length > 1) throw new UsageError('--serial is one device, so name only one');
    return devices.map((device) => {
      const chosen = { target, device, engine: opt.engine ?? flow.engine, api: opt.api ?? flow.api };
      checkRequest({ ...chosen, steps, runner: opt.runner, allowPaid: opt['allow-paid'] });
      if (target === 'browser') new BrowserDriver(chosen); // Checks the device name, and starts nothing.
      return { source, flow: { ...flow, steps }, chosen };
    });
  };

  /** Every flow is checked before the first one starts, and a mistake names its file. */
  const requests = async () => {
    const labels = foldersFor(flowArgs.map((from, i) => labelOf(String(from), i)));
    const checked = [];
    for (const [i, from] of flowArgs.entries()) {
      try {
        const found = await requestsOf(from);
        if (name === 'run') {
          checkOpens(found[0].chosen.target, found[0].flow.steps);
          checkSecrets(found[0].flow.steps);
          checkFiles(found[0].flow.steps);
        }
        for (const each of found) {
          const onDevice = found.length > 1 && folderName(each.chosen.device);
          checked.push({ ...each, name: [manyFlows || !onDevice ? labels[i] : '', onDevice].filter(Boolean).join('-') });
        }
      } catch (err) {
        if (manyFlows && err instanceof UsageError) throw new UsageError(`${existsSync(from) ? from : labels[i]}: ${err.message}`, { cause: err });
        throw err;
      }
    }
    const folders = foldersFor(checked.map((each) => each.name));
    return {
      checked: checked.map((each, i) => ({ ...each, name: folders[i] })),
      several: manyFlows || checked.length > 1,
      // What the runs are, to count them.
      noun: checked.length === flowArgs.length ? 'flows' : manyFlows ? 'runs' : 'devices',
    };
  };

  const show = (report, where = '', dir = outDir) => {
    if (!report.ok && report.failedStep !== undefined) log(`On screen at the end:\n${report.finalElements ?? report.captureError}`);
    if (report.startError) log(`The simulator did not start: ${report.startError}`);
    if (timeSpent(report)) log(`Time: ${timeSpent(report)}`);
    log(`${report.ok ? '✅ Passed' : report.state === 'cancelled' ? '❌ Cancelled' : '❌ Failed'}${where}. Report: ${join(dir, 'index.html')}`);
    return report.ok ? EXIT.ok : report.state === 'cancelled' ? EXIT.cancelled : EXIT.failed;
  };

  const finish = (report, where) => {
    const code = show(report, where);
    print(report);
    return code;
  };

  const collect = async ({ warnings, ...run }) => {
    let result;
    try {
      result = await collectCloudRun({ ...run, outDir, onStatus: log });
    } catch (err) {
      if (stoppedWaiting(run.signal)) log(`The run goes on. Get its result with: ${COMMAND} result ${run.id}`);
      throw err;
    }
    if (result.pending) {
      log(`Not finished: ${result.progress}${result.url ? `. ${result.url}` : ''}`);
      print({ ok: null, state: 'pending', version: VERSION, id: result.id, repo: result.repo, url: result.url, progress: result.progress });
      return EXIT.pending;
    }
    result.steps.forEach((entry) => log(say(entry)));
    if (result.run.sha) log(`Tested ${result.run.branch} at ${result.run.sha.slice(0, 7)}`);
    return finish(warnings?.length ? { ...result, warnings } : result, ` on ${result.device}`);
  };

  switch (name) {
    case 'validate': {
      const { checked, several } = await requests();
      const flows = checked.map(({ name: label, flow, chosen }) => ({ ...(several && { flow: label }), target: chosen.target, ...(several && chosen.device && { device: chosen.device }), steps: flow.steps.length }));
      for (const f of flows) log(`✅ ${several ? `${f.flow}: ` : ''}${f.steps} ${f.steps === 1 ? 'step' : 'steps'} for ${f.target}`);
      print({ ok: true, version: VERSION, ...(several ? { flows } : flows[0]) });
      return EXIT.ok;
    }
    case 'run': {
      const { checked, several, noun } = await requests();
      // Each flow gets a new simulator, so that none depends on what an earlier one left behind.
      const runOne = async ({ flow, chosen, name: label }, signal) => {
        const dir = several ? join(outDir, label) : outDir;
        const options = { ...chosen, serial: opt.serial, allowPhysical: opt['allow-physical'] };
        const summarize = async () => {
          if (process.env.GITHUB_STEP_SUMMARY) {
            await appendFile(process.env.GITHUB_STEP_SUMMARY, `${several ? `**${label}**\n\n` : ''}${await readFile(join(dir, 'report.md'), 'utf8')}`);
          }
        };
        // If the simulator does not start, the report of an earlier run must not pass for this one.
        await clearReport(dir);
        let driver;
        try {
          driver = await createDriver(chosen.target, options, { signal });
        } catch (err) {
          if (!signal.aborted) {
            await reportFailedStart(err, { ...chosen, flow, outDir: dir });
            await summarize();
          }
          throw err;
        }
        let report;
        try {
          log(`Ready: ${driver.device}`);
          report = await runFlow(driver, flow, { outDir: dir, signal, deviceName: chosen.device, onStep: (entry) => log(say(entry)) });
          await summarize();
        } finally {
          await driver.stop();
        }
        return { report, code: show(report, several ? ` ${label}` : '', dir) };
      };
      return reporting(async (signal) => {
        const done = [];
        // What an earlier run of one flow left here must not pass for the result of these.
        if (several) await clearReport(outDir);
        for (const each of checked) {
          if (several) log(`\n▶ ${each.name}`);
          try {
            done.push({ name: each.name, ...(await runOne(each, signal)) });
          } catch (err) {
            if (!several) throw err;
            // Such as a simulator that did not start. The other flows can still run.
            tell(err, `${each.name}: `);
            done.push({ name: each.name, report: { ok: false, error: problemOf(err) }, code: err.exitCode ?? EXIT.failed });
          }
          if (signal.aborted) break;
        }
        if (!several) {
          print(done[0].report);
          return done[0].code;
        }
        const passed = done.filter((d) => d.report.ok).length;
        const failed = done.filter((d) => !d.report.ok).map((d) => d.name);
        log(`\n${passed === checked.length ? '✅' : '❌'} ${passed} of ${checked.length} ${noun} passed${failed.length ? `. Not passed: ${failed.join(', ')}` : ''}. Report: ${join(outDir, 'index.html')}`);
        await mkdir(outDir, { recursive: true });
        await writeOverview(outDir, { flows: done, planned: checked.length, noun });
        print({ ok: passed === checked.length, version: VERSION, planned: checked.length, flows: done.map((d) => ({ flow: d.name, folder: join(outDir, d.name), ...d.report })) });
        if (signal.aborted) return EXIT.cancelled;
        const codes = new Set(done.filter((d) => !d.report.ok).map((d) => d.code));
        return codes.size > 1 ? EXIT.failed : ([...codes][0] ?? EXIT.ok);
      });
    }
    case 'cloud': {
      const [{ source, chosen }, another] = await requestsOf(arg);
      if (another) throw new UsageError('a cloud run takes one device. Start one run for each, with --no-wait to have them at the same time');
      return (opt['no-wait'] ? cancellable : reporting)(async (signal) => {
        const run = await startCloudRun({
          ...opt,
          flow: source,
          target: chosen.target,
          device: chosen.device,
          engine: chosen.engine,
          allowPaid: opt['allow-paid'],
          signal,
          onStatus: log,
        });
        if (opt['no-wait']) {
          log(`Get the result with: ${COMMAND} result ${run.id} --repo ${run.repo}`);
          print({ ok: null, state: 'requested', version: VERSION, ...run });
          return EXIT.ok;
        }
        return collect({ ...run, cancelRun: true, signal });
      });
    }
    case 'result': {
      if (!arg) throw new UsageError('pass the id that the cloud command printed');
      return reporting((signal) => collect({ id: arg, repo: opt.repo, signal, ...(opt['no-wait'] && { waitMs: 0 }) }));
    }
    case 'init': {
      const { file, state } = await init(process.cwd(), { upgrade: opt.upgrade });
      const messages = {
        created: `✅ Created ${file}. Commit and push it to your default branch.`,
        upgraded: `✅ Upgraded ${file}. Look at the change, then commit and push it.`,
        current: `✅ ${file} is up to date.`,
        outdated: `✅ ${file} already exists. It comes from an earlier version and you did not change it; --upgrade replaces it.`,
        edited: `✅ ${file} already exists and has your own changes, so it stays as it is. Compare it with the current one:\n   ${new URL('../templates/open-simulator.yml', import.meta.url).pathname}`,
      };
      console.log(messages[state]);
      if (!existsSync(join(file, '../../../.git'))) console.log('❌ This folder is no git repository yet. The workflow only runs from a public repository on GitHub.');
      if (state === 'created') console.log(`Then run a flow there, free of charge: ${COMMAND} cloud https://example.com --target ios`);
      return EXIT.ok;
    }
    case 'setup': {
      let engines = [arg];
      if (!arg) engines = new Set(devicesOf(opt.device, {}).map((device) => new BrowserDriver({ ...opt, device }).engine));
      else if (!ENGINES.includes(arg) && (existsSync(arg) || INLINE.test(arg))) {
        const chosen = (await requests()).checked.map((r) => r.chosen);
        const browsers = chosen.filter((c) => c.target === 'browser');
        if (!browsers.length) throw new UsageError(`this flow is for ${chosen[0].target}, which needs no browser`);
        engines = new Set(browsers.map((c) => new BrowserDriver(c).engine));
      }
      return cancellable(async (signal) => {
        for (const engine of engines) {
          log(`Installing ${engine}`);
          const other = await setupBrowser(engine, { signal, onStatus: log });
          if (other) log(`✅ Nothing could be installed, but ${other} is here and works`);
        }
        return EXIT.ok;
      });
    }
    case 'doctor': {
      const result = await doctor();
      for (const [target, problem] of Object.entries(result)) log(`${problem ? '❌' : '✅'} ${target}${problem ? `: ${problem}` : ''}`);
      if (result.android || result.ios) log(`What is missing here runs free of charge on GitHub's machines, from a public repository: ${COMMAND} init`);
      print({
        ok: true,
        version: VERSION,
        node: process.versions.node,
        platform: `${process.platform}-${process.arch}`,
        targets: Object.fromEntries(Object.entries(result).map(([target, problem]) => [target, { ready: !problem, ...(problem && { problem }) }])),
      });
      return EXIT.ok;
    }
    case 'mcp': {
      const { serve } = await import('./mcp.js');
      await serve();
      return EXIT.ok;
    }
    default:
      throw new UsageError(`unknown command "${name}". Run open-simulator --help`);
  }
}
