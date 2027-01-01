import { existsSync, readFileSync, statSync } from 'node:fs';
import { appendFile, mkdir, readdir, readFile } from 'node:fs/promises';
import { basename, dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { checkCloudRequest, collectCloudRun, startCloudRun, stoppedWaiting } from './cloud.js';
import { forgetDevice, listDevices, savedDevice, savedFor, useDevice } from './devices.js';
import { createDriver } from './drivers/index.js';
import { BrowserDriver } from './drivers/browser.js';
import { connectedDevices, usableDevices } from './drivers/android.js';
import { EXIT, UsageError } from './errors.js';
import { checkOpens, checkRequest, inOneFile, normalizeStep, oneForEach, parseFlow, placesOf } from './flow.js';
import { baseUrlOf, movedTo } from './base-url.js';
import { help, isCommand, ISSUES, shortHelp, unknownCommand, unknownOption } from './help.js';
import { holdFolder } from './hold.js';
import { clearJunit, writeJunit } from './junit.js';
import { clearPart, mergeParts, writePart } from './merge.js';
import { inFile } from './lines.js';
import { fromOthers, toYaml } from './others.js';
import { checkSecrets } from './redact.js';
import { cell, timeSpent, writeOverview, writeSummary } from './report.js';
import { clearReport, folderName, reportFailedStart, runFlow } from './runner.js';
import { doctor, init, setupBrowser } from './setup.js';
import { commentOnPullRequest } from './pr-comment.js';
import { prove } from './proof.js';
import { MOST_PAGES } from './check.js';
import { taggedAs, tagsOf } from './tags.js';
import { countOf, partOf, reasonOf, repeated, shareOf, steadiness, together, verdict } from './repeat.js';
import { ENGINES, idOf, TARGETS } from './targets.js';
import { COMMAND, PROGRAM, VERSION } from './version.js';
import { expected, fairShare, readTimes, startOrder, writeTimes } from './times.js';
import { collectCloudRuns, MOST_CLOUD_RUNS, readCloudRuns, startCloudRuns } from './cloud-runs.js';
import { addTries, clearTries, keepTry, unsteady } from './tries.js';
import { inOrder, missingIn } from './needs.js';
import { savedIn, takePictures } from './saved-pictures.js';
import { SETTINGS_FILE, withSettings } from './settings.js';
import { localServers, startServer } from './server.js';
import { runOnChange } from './watch.js';

const TEXT = ['target', 'device', 'use', 'engine', 'api', 'serial', 'app', 'repeat', 'retries', 'parallel', 'pages', 'known', 'before', 'shard', 'times', 'tag', 'start', 'base-url', 'max-failures', 'out', 'repo', 'ref', 'runner'];
const FLAGS = ['allow-paid', 'allow-physical', 'push', 'no-wait', 'json', 'film', 'failed', 'update-pictures', 'upgrade', 'version', 'watch'];
const OPTIONS = {
  ...Object.fromEntries(TEXT.map((name) => [name, { type: 'string' }])),
  ...Object.fromEntries(FLAGS.map((name) => [name, { type: 'boolean' }])),
  out: { type: 'string', short: 'o' },
  help: { type: 'boolean', short: 'h' },
};

/** The example that comes with the program, whatever folder it is started in. */
async function demoFlow() {
  const file = (name) => fileURLToPath(new URL(`../examples/${name}`, import.meta.url));
  return (await readFile(file('first-run.yaml'), 'utf8')).replace('examples/demo.html', () => JSON.stringify(file('demo.html').replaceAll('\\', '/')));
}

/** Steps instead of a file name. */
const INLINE = /^\s*[-[{]|\n/;

/** A file with steps, whose lines a report can name. */
const FLOW_FILE = /\.(ya?ml|json)$/i;

/** An app instead of a flow. */
const APP = /\.(apk|app|zip)\/?$/i;

/** A page instead of a flow, such as https://example.com, localhost:3000 or index.html. */
const PAGE = /^https?:\/\/\S+$|^(localhost|127\.0\.0\.1)(:\d+)?(\/\S*)?$|\.html?$/i;

const isFolder = (path) => Boolean(path) && existsSync(path) && statSync(path).isDirectory();

/** A folder stands for the flow files in it, by name. */
async function flowsIn(args) {
  const all = [];
  for (const arg of args) {
    if (!isFolder(arg) || APP.test(arg)) { // an iPhone app is a folder
      all.push(arg);
      continue;
    }
    const files = (await readdir(arg, { withFileTypes: true })).filter((f) => !f.isDirectory() && /\.(ya?ml|json)$/i.test(f.name));
    if (!files.length) throw new UsageError(`the folder ${arg} has no .yaml, .yml or .json file`);
    all.push(...files.map((f) => join(arg, f.name)).sort());
  }
  return all;
}

/** The steps with `explore`, `check` or `suggest` at the end, if it is not one of them. For an address alone, it stands in place of the list of what shows. */
function endingWith(action, steps) {
  if (steps.some((step) => step.action === action)) return steps;
  return [...steps.filter((step, i) => step.action !== 'tree' || i < steps.length - 1), normalizeStep(action)];
}

async function readInput() {
  // Nobody pipes anything in, so waiting would look like a program that hangs.
  if (process.stdin.isTTY) throw new UsageError(`- reads the steps from standard input, so pipe them in: cat flow.yaml | ${PROGRAM} run -`);
  let text = '';
  for await (const chunk of process.stdin.setEncoding('utf8')) text += chunk;
  if (!text.trim()) throw new UsageError('standard input holds no steps');
  return text;
}

async function readFlow(arg) {
  if (arg === '-') return fromOthers(await readInput(), '.');
  if (!arg) throw new UsageError(`pass a flow file or inline steps, or name your flows in ${SETTINGS_FILE}`);
  if (isFolder(arg)) throw new UsageError(`${arg} is a folder. Pass one flow file`);
  if (!INLINE.test(arg) && PAGE.test(arg) && (existsSync(arg) || !/^[^:]*\.html?$/i.test(arg))) return JSON.stringify([{ open: arg }, 'tree']);
  if (existsSync(arg)) return fromOthers(await readFile(arg, 'utf8'), dirname(arg));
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

/** Whether the last run that left its report in this folder passed. */
function passedBefore(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8')).ok === true;
  } catch {
    return false; // It never ran, or was stopped.
  }
}

/** The devices to run on, from the command line ("iPhone 17, Pixel 9") or else from the flow. */
function devicesOf(option, flow) {
  const named = option === undefined ? [flow.device].flat() : option.split(',').map((name) => name.trim()).filter(Boolean);
  const devices = [...new Set(named)];
  if (!devices.length) throw new UsageError('device must name at least one device');
  return devices;
}

/** The connected devices that `--serial` names: one, several with commas, all that may be used, or "any" for a free one. */
async function serialsOf(option, allowPhysical, api, log) {
  const named = [...new Set(option.split(',').map((name) => name.trim()).filter(Boolean))];
  if (!named.length) throw new UsageError('--serial must name a connected device, or all');
  const word = ['all', 'any'].find((each) => named.includes(each));
  if (word && named.length > 1) throw new UsageError(`--serial ${word} already means ${word === 'all' ? 'every' : 'one free'} connected device, so leave out the others`);
  if (word !== 'all') return named;
  const { usable, leftOut } = await usableDevices(allowPhysical, api);
  for (const line of leftOut) log(`Left out: ${line}`);
  log(`Connected: ${usable.map((d) => `${d.serial} (${nameOf(d)})`).join(', ')}`);
  return usable.map((d) => d.serial);
}

const nameOf = ({ model, version }) => `${model}, Android ${version}`;

const say = (entry) =>
  `${entry.ok ? '✅' : entry.retried ? '🔁' : '❌'} ${entry.person ? `${entry.person}: ` : ''}${entry.action}${entry.retried ? ', tried again' : ''}${entry.error ? `: ${entry.error}` : entry.output ? `\n${entry.output}` : ''}${(entry.notes ?? []).map((n) => `\n  note: ${n}`).join('')}`;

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
    if (err.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION') throw unknownOption(/'(-[^']*)'/.exec(err.message)?.[1] ?? '', err);
    throw new UsageError(err.message.split('. ')[0], { cause: err });
  }
}

/** The reason of a failure for whoever reads standard error, and for GitHub. */
function tell(err, where = '') {
  console.error(`${PROGRAM}: ${where}${err.message}`);
  // A mistake in this program, not in what it was asked to do. A failed connection is a TypeError too, with a cause.
  if ([TypeError, ReferenceError, RangeError].includes(err.constructor) && !err.cause) console.error(`${err.stack}\nThis is a mistake in open-simulator. Please report it with the lines above: ${ISSUES}/new`);
  // GitHub keeps this with the job, where a cloud run finds the reason when there is no report.
  if (process.env.OPEN_SIMULATOR_ANNOTATE) {
    annotate('error', 'open-simulator', `${where}${err.message}`);
  }
}

/** A note on the job in GitHub, which a pull request also shows at the line of the file, if it has one. */
function annotate(level, title, text, { file, line } = {}) {
  const plain = (s) => String(s).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  const value = (s) => plain(s).replaceAll(':', '%3A').replaceAll(',', '%2C');
  // GitHub counts from the top of the repository, wherever the command runs.
  const path = file && relative(process.env.GITHUB_WORKSPACE || '.', file).replaceAll('\\', '/');
  const fields = { ...(path && !path.startsWith('..') && { file: path, ...(line && { line }) }), title };
  console.error(`::${level} ${Object.entries(fields).map(([name, s]) => `${name}=${value(s)}`).join(',')}::${plain(text)}`);
}

/** Notes on the job for the flows that failed, and for those that passed only on a later try. */
function annotateFlows(done, shaky) {
  if (!process.env.OPEN_SIMULATOR_ANNOTATE) return;
  // What did not start said so already.
  for (const { name, report } of done.filter((each) => !each.report.ok && each.report.state !== 'cancelled')) {
    const at = report.steps?.findIndex((s) => !s.ok && !s.retried) ?? -1;
    if (at >= 0) annotate('error', `${name} failed at step ${at + 1}, ${report.steps[at].action}`, report.steps[at].error, report.failedAt);
  }
  for (const { verdict: text, reasons } of shaky) annotate('warning', 'open-simulator', [text, ...reasons].join('\n'));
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
  let opt = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== ''));
  // "opensim --use iphone-17-pro" is the command "opensim use iphone-17-pro".
  if (opt.use && positionals.length) throw new UsageError(`--use saves the device for later runs, so it stands alone. For this run only: --device ${opt.use}`);
  let [name, arg, ...extra] = opt.use ? ['use', opt.use] : positionals;
  if (opt.version) {
    console.log(VERSION);
    return EXIT.ok;
  }
  if (opt.help || !name || name === 'help') {
    const about = name === 'help' ? arg : name;
    if (name === 'help' && about && !isCommand(about)) throw unknownCommand(about);
    console.log(opt.help || name ? help(about) : shortHelp());
    return EXIT.ok;
  }
  if (!isCommand(name)) throw unknownCommand(name);
  if (extra.length && !['run', 'cloud', 'explore', 'check', 'suggest', 'validate', 'proof', 'merge', 'steps'].includes(name)) throw new UsageError(`unexpected argument "${extra[0]}". Quote inline steps`);
  if (name === 'demo') {
    if (arg) throw new UsageError(`demo takes no flow. For your own: ${PROGRAM} run ${arg}`);
    if ((opt.target ?? 'browser') !== 'browser') throw new UsageError('demo runs in a browser only, on any device of list-devices --target browser');
  }
  const settings = await withSettings(name, opt, positionals.slice(1));
  opt = settings.opt;
  if (settings.flows.length) [arg, ...extra] = settings.flows;
  const flowArgs = ['run', 'cloud', 'explore', 'check', 'suggest', 'validate', 'setup'].includes(name) ? await flowsIn([arg, ...extra]) : [arg];
  // A folder keeps the same layout of reports when only one file is in it.
  const manyFlows = flowArgs.length > 1 || isFolder(arg);
  const isRun = ['demo', 'run', 'explore', 'check', 'suggest'].includes(name);
  for (const both of ['repeat', 'failed']) if (opt[both] !== undefined && !['run', 'cloud'].includes(name)) throw new UsageError(`--${both} works with the commands run and cloud only`);
  for (const only of ['retries', 'parallel', 'shard', 'times', 'max-failures', 'watch']) if (opt[only] !== undefined && name !== 'run') throw new UsageError(`--${only} works with the command run only`);
  if (opt['update-pictures'] && !['run', 'cloud', 'result'].includes(name)) throw new UsageError('--update-pictures works with the commands run, cloud and result only');
  if (opt.tag !== undefined && !['run', 'cloud', 'validate'].includes(name)) throw new UsageError('--tag works with the commands run, cloud and validate only');
  if (opt['base-url'] !== undefined && !['run', 'explore', 'check'].includes(name)) throw new UsageError('--base-url works with the commands run, explore and check only');
  const baseUrl = opt['base-url'] && baseUrlOf(opt['base-url']);
  const replaced = new Set();
  if (opt.start !== undefined && !['run', 'explore', 'check', 'suggest'].includes(name)) throw new UsageError('--start works with the commands run, explore, check and suggest only');
  if (opt.pages !== undefined && name !== 'check') throw new UsageError('--pages works with the command check only');
  if (opt.known !== undefined && !['explore', 'check'].includes(name)) throw new UsageError('--known works with the commands check and explore only');
  if (opt.known !== undefined && !/\.txt$/i.test(opt.known)) throw new UsageError('--known needs the list of known problems, a txt file such as known-problems.txt');
  const pages = countOf('pages', opt.pages, { most: MOST_PAGES, example: 20 });
  const times = countOf('repeat', opt.repeat, { most: 100, example: 10 });
  const retries = opt.retries === undefined ? 0 : countOf('retries', opt.retries, { most: 5, example: 2 });
  if (retries && times > 1) throw new UsageError('--repeat asks how often a flow fails, and --retries passes over that. Leave out one of them');
  const atOnce = countOf('parallel', opt.parallel, { most: 20, example: 4 });
  const mostFailures = opt['max-failures'] === undefined ? Infinity : countOf('max-failures', opt['max-failures'], { most: 1000, example: 3 });
  shareOf([], opt.shard); // Checks it before anything is read.
  const took = opt.times === undefined ? undefined : await readTimes(opt.times);
  const isWanted = taggedAs(opt.tag);
  const outDir = opt.out ?? (name === 'proof' ? 'open-simulator-proof' : 'open-simulator-out');
  // With --json, the result is the only thing on standard output.
  const log = opt.json ? (s) => console.error(s) : (s) => console.log(s);
  const print = (result) => opt.json && console.log(JSON.stringify(result));

  if (settings.used.length) log(`Settings from ${SETTINGS_FILE}: ${settings.used.join(', ')}`);

  if (opt.watch) {
    if (opt.json) throw new UsageError('--json prints one result, and --watch runs without end. Leave out one of them');
    if (flowArgs.includes('-')) throw new UsageError('--watch reads the flow again each time, so pass a file instead of -');
    const end = argv.includes('--') ? argv.indexOf('--') : argv.length;
    return cancellable((signal) =>
      runOnChange(argv.filter((a, i) => a !== '--watch' || i > end), {
        bin: fileURLToPath(new URL('../bin/open-simulator.js', import.meta.url)),
        flows: flowArgs.filter((flow) => flow && existsSync(flow)),
        outDir,
        signal,
        log,
      }),
    );
  }

  /** Work that writes a report, which no other run may do in the same folder meanwhile. */
  const reporting = async (work) => {
    const release = holdFolder(outDir, { ignored: !opt.out && name !== 'proof' });
    try {
      return await cancellable(work);
    } finally {
      release();
    }
  };

  /** The flow with the options from the command line, checked together: one request for each device, and for each row of `each`. */
  const requestsOf = async (from) => {
    const source = ['explore', 'check'].includes(name) && APP.test(from) ? JSON.stringify({ target: /\.apk$/i.test(from) ? 'android' : 'ios', steps: [{ install: from }] }) : name === 'demo' ? await demoFlow() : await readFlow(from);
    const rows = oneForEach(source);
    return (await Promise.all(rows.map(({ source: own, row, place }) => naming(place, () => requestsFor(from, own, row, place))))).flat();
  };
  const naming = async (what, work) => {
    try {
      return await work();
    } catch (err) {
      throw what && err instanceof UsageError ? new UsageError(`${what}: ${err.message}`, { cause: err }) : err;
    }
  };
  const requestsFor = async (from, source, row, place) => {
    const flow = parseFlow(source);
    if (baseUrl) {
      const { from: site, steps } = movedTo(baseUrl, flow.steps);
      flow.steps = steps;
      if (!replaced.has(site)) log(`Testing ${baseUrl} instead of ${site}`);
      replaced.add(site);
    }
    if (['explore', 'check', 'suggest'].includes(name)) flow.steps = endingWith(name, flow.steps);
    if (opt.pages !== undefined) flow.steps = flow.steps.map((step) => (step.action === 'check' ? { ...step, pages } : step));
    if (opt.known !== undefined) flow.steps = flow.steps.map((step) => (step.action === name ? { ...step, known: opt.known } : step));
    if (opt.film) flow.film = true;
    const engine = opt.engine ?? flow.engine;
    const saved = await savedDevice();
    const target = opt.target ?? flow.target ?? (engine ? undefined : saved.target) ?? 'browser';
    // A connected Android device is already one.
    const usual = opt.device ?? flow.device ?? opt.serial ? undefined : savedFor(target, saved);
    const steps = opt.app ? [{ action: 'install', path: opt.app }, ...flow.steps] : flow.steps;
    if (opt.serial && target !== 'android') throw new UsageError('--serial works with the android target only');
    const places = FLOW_FILE.test(from) && existsSync(from) ? [...(opt.app ? [undefined] : []), ...placesOf(from)] : [];
    const devices = devicesOf(opt.device ?? usual, flow);
    if (opt.serial && devices.length > 1) throw new UsageError('--serial says which devices to use, so leave out the list in --device or in the flow');
    return devices.map((device) => {
      const chosen = { target, device, engine, api: opt.api ?? flow.api };
      checkRequest({ ...chosen, steps, runner: opt.runner, allowPaid: opt['allow-paid'] });
      if (target === 'browser') new BrowserDriver(chosen); // Checks the device name, and starts nothing.
      return { source, row, place, isOneOfDevices: devices.length > 1, flow: { ...flow, steps }, chosen, usual, places };
    });
  };

  /** Every flow is checked before the first one starts, and a mistake names its file. */
  const requests = async () => {
    let serials;
    const labels = foldersFor(flowArgs.map((from, i) => labelOf(String(from), i)));
    const checked = [];
    const tags = new Set();
    const wanted = [];
    const others = [];
    const inFlow = (i, work) => naming(manyFlows && (existsSync(flowArgs[i]) ? flowArgs[i] : labels[i]), work);
    const take = (i, found) =>
      inFlow(i, async () => {
        if (isRun) {
          for (const { place, chosen, flow } of found.filter((each, at) => each.row !== found[at - 1]?.row)) {
            await naming(place, () => {
              checkOpens(chosen.target, flow.steps);
              checkSecrets(flow.steps);
              checkFiles(flow.steps);
            });
          }
        }
        serials ??= isRun && opt.serial ? await serialsOf(opt.serial, opt['allow-physical'], opt.api, log) : [opt.serial];
        for (const each of found) {
          for (const serial of serials) {
            const onDevice = (each.isOneOfDevices && folderName(each.chosen.device)) || (serials.length > 1 && folderName(serial));
            checked.push({ ...each, serial, isOneOfSeveral: serials.length > 1, label: labels[i], name: [manyFlows || each.row || !onDevice ? labels[i] : '', each.row, onDevice].filter(Boolean).join('-') });
          }
        }
      });
    for (const [i, from] of flowArgs.entries()) {
      const found = await inFlow(i, () => requestsOf(from));
      const own = await inFlow(i, () => tagsOf(found[0].flow.tags));
      for (const tag of own) tags.add(tag);
      // What does not run needs no secrets and no files either.
      if (!isWanted(own)) {
        others.push({ i, found, flow: found[0].flow });
        continue;
      }
      wanted.push(labels[i]);
      await take(i, found);
    }
    if (!wanted.length) throw new UsageError(`no flow fits --tag "${opt.tag}". ${tags.size ? `The tags here are ${[...tags].sort().join(', ')}` : 'None has tags. Write them at the top of a flow, such as tags: [smoke]'}`);
    if (opt.tag) log(`Tag ${opt.tag}: ${wanted.length} of ${flowArgs.length} ${flowArgs.length === 1 ? 'flow' : 'flows'}: ${wanted.join(', ')}`);
    /** Flows that nobody chose, but that sign in for a chosen one. */
    const alsoRuns = (name, by) => log(`Also running ${name}, because ${by} starts with the session that it keeps`);
    for (const { run: { i, found }, by } of missingIn([...checked], [...checked, ...others])) {
      alsoRuns(labels[i], by.label ?? labels[by.i]);
      await take(i, found);
    }
    const phone = atOnce > 1 && opt.serial !== 'any' && checked.find((each) => each.chosen.target !== 'browser');
    if (phone) throw new UsageError(`--parallel works with browsers only, and ${phone.name} runs on ${phone.chosen.target}. New phones run one after the other, because one keeps a computer busy. Connected ones share the flows with --serial any`);
    const usual = checked.find((each) => each.usual)?.usual;
    if (usual && (isRun || name === 'cloud')) log(`Device: ${usual}, saved with "${PROGRAM} use"`);
    const folders = foldersFor(checked.map((each) => each.name));
    const all = checked.map((each, i) => ({ ...each, name: folders[i], at: i }));
    // Parts share the flows, so every connected phone of a part runs all of its flows.
    const phones = serials?.length || 1;
    const firsts = all.filter((_, i) => i % phones === 0);
    const planned = took && expected(firsts.map((each) => each.name), took);
    if (planned?.missing.length && (opt.shard || atOnce > 1)) log(`${opt.times} has no time for ${planned.missing.join(', ')}, so ${planned.missing.length === 1 ? 'it counts' : 'they count'} as ${planned.middle}s`);
    const { part, parts } = opt.shard ? partOf(opt.shard) : {};
    const fair = planned && opt.shard && fairShare(firsts, planned.seconds, part, parts);
    const share = (fair ? fair.share : shareOf(firsts, opt.shard)).flatMap((first) => all.slice(first.at, first.at + phones));
    if (opt.shard) log(`Part ${opt.shard}: ${share.length} of ${all.length} ${all.length === 1 ? 'flow' : 'flows'}${fair && share.length ? `, about ${Math.round(fair.total)}s` : ''}${share.length ? `: ${share.map((each) => each.name).join(', ')}` : ''}`);
    // The parts of a run have the same layout, also one with a single flow.
    const hasRows = all.some((each) => each.row);
    const several = manyFlows || hasRows || all.length * times > 1 || Boolean(opt.shard);
    const chosen = opt.failed ? share.filter(({ name: folder }) => !passedBefore(manyFlows || hasRows || all.length > 1 || opt.shard ? join(outDir, folder) : outDir)) : share;
    if (opt.failed && chosen.length) log(`${chosen.length} of ${share.length} did not pass last time: ${chosen.map((each) => each.name).join(', ')}`);
    // What a part of its own signs in stays with that part. After --failed, the session of the last time is still there.
    const helpers = opt.failed ? [] : missingIn(chosen, all);
    for (const { run, by } of helpers) alsoRuns(run.name, by.name);
    const { runs, needs } = inOrder(repeated([...chosen, ...helpers.map(({ run }) => run)], times));
    return {
      checked: runs,
      needs,
      several,
      names: all.map((each) => each.name),
      part: opt.shard && { shard: opt.shard, times, planned: all.length * times, flows: repeated(share, times) },
      // What the runs are, to count them.
      noun: times > 1 ? 'runs' : checked.length === new Set(checked.map((each) => each.label)).size ? 'flows' : manyFlows || hasRows ? 'runs' : 'devices',
    };
  };

  const show = (report, where = '', dir = outDir, write = log) => {
    if (!report.ok && report.failedStep !== undefined) write(`On screen at the end:\n${report.finalElements ?? report.captureError}`);
    if (report.failedAt) write(`The step that failed: ${inFile(report.failedAt)}`);
    if (report.startError) write(`The simulator did not start: ${report.startError}`);
    if (timeSpent(report)) write(`Time: ${timeSpent(report)}`);
    write(`${report.ok ? '✅ Passed' : report.state === 'cancelled' ? '❌ Cancelled' : '❌ Failed'}${where}. Report: ${join(dir, 'index.html')}`);
    return report.ok ? EXIT.ok : report.state === 'cancelled' ? EXIT.cancelled : EXIT.failed;
  };

  const finish = (report, where) => {
    const code = show(report, where);
    print(report);
    return code;
  };

  const showSaved = (files) => {
    const [what, them] = files.length === 1 ? ['1 picture', 'it'] : [`${files.length} pictures`, 'them'];
    log(files.length ? `📷 Saved ${what}: ${files.join(', ')}. Look at ${them} before you commit ${them}` : '📷 No picture had to be saved');
  };

  const collect = async ({ warnings, name: flow = 'flow', ...run }) => {
    let result;
    await clearJunit(outDir);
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
    await writeJunit(outDir, [{ name: flow, report: result }]);
    if (opt['update-pictures']) showSaved(await takePictures(result, outDir));
    if (result.run.sha) log(`Tested ${result.run.branch} at ${result.run.sha.slice(0, 7)}`);
    return finish(warnings?.length ? { ...result, warnings } : result, ` on ${result.device}`);
  };

  /** What the runs of each flow say together, also in the log. */
  const judge = (done) => {
    const flows = steadiness(done).map((flow) => ({ ...flow, verdict: verdict(flow) }));
    for (const flow of flows) log([`${flow.runs && flow.passed === flow.runs ? '✅' : '❌'} ${flow.verdict}`, ...flow.failures.map((failure) => `   ${reasonOf(failure)}`)].join('\n'));
    return flows;
  };
  const nothingFailed = 'every flow passed last time. To run them all again, leave out --failed';
  const showUnsteady = (flows) => flows.forEach(({ verdict: line, reasons }) => log([`🔁 ${line}`, ...reasons.map((reason) => `   ${reason}`)].join('\n')));
  const inWords = (flow) => ({ verdict: flow.verdict, reasons: flow.failures.map(reasonOf) });

  /** The command that gets the runs of several flows, whose ids are in the report folder. */
  const again = `${COMMAND} result${opt.out ? ` --out ${opt.out}` : ''}${opt['update-pictures'] ? ' --update-pictures' : ''}`;
  /** Wait for several cloud runs, and make one report of them. */
  const collectAll = async (cloud, { signal, cancel }) => {
    await clearJunit(outDir);
    await clearReport(outDir);
    const saved = [];
    let results;
    try {
      results = await collectCloudRuns(cloud, {
        dir: outDir,
        ...(opt['no-wait'] && { waitMs: 0 }),
        cancel,
        signal,
        onStatus: log,
        onResult: async (flow, report) => {
          // Runs end at the same time, so their lines come together.
          const lines = [`\n▶ ${flow}`, ...report.steps.map(say)];
          show(report, ` ${flow} on ${report.device}`, join(outDir, flow), (line) => lines.push(line));
          log(lines.join('\n'));
          if (opt['update-pictures']) saved.push(...(await takePictures(report, join(outDir, flow))));
        },
      });
    } catch (err) {
      if (stoppedWaiting(signal)) log(`The runs go on. Get their results with: ${again}`);
      throw err;
    }
    const waiting = results.filter(({ report }) => report.pending);
    const done = results.filter(({ report }) => !report.pending);
    const passed = done.filter(({ report }) => report.ok).length;
    const failed = done.filter(({ report }) => !report.ok).map((each) => each.name);
    if (opt['update-pictures']) showSaved([...new Set(saved)]);
    const flows = results.map(({ name: flow, report }) => ({ flow, folder: join(outDir, flow), ...(report.pending ? { ok: null, state: 'pending', url: report.url, progress: report.progress } : report) }));
    if (waiting.length) {
      for (const each of waiting) log(`Not finished: ${each.name}, ${each.report.progress}${each.report.url ? `. ${each.report.url}` : ''}`);
      log(`${done.length} of ${results.length} have ended${failed.length ? `. Not passed: ${failed.join(', ')}` : ''}. Look again with: ${again}`);
      print({ ok: null, state: 'pending', version: VERSION, planned: results.length, flows });
      return EXIT.pending;
    }
    const isRepeated = cloud.runs.some((run) => run.of);
    const noun = isRepeated ? 'runs' : 'flows';
    const result = `${passed === results.length ? '✅' : '❌'} ${passed} of ${results.length} ${noun} passed${failed.length ? `. Not passed: ${failed.join(', ')}` : ''}`;
    log(`\n${result}. Report: ${join(outDir, 'index.html')}`);
    await writeJunit(outDir, results.map((each) => ({ name: each.name, folder: each.name, device: each.report.device, report: each.report })));
    // Where GitHub brought no report, nobody knows how the flow would have ended.
    const lost = results.filter(({ code }) => code === EXIT.cloud).map((each) => each.name);
    const repeats = isRepeated ? judge(results.flatMap((each, i) => (each.code === EXIT.cloud ? [] : [{ ...each, of: cloud.runs[i].of ?? each.name }]))) : undefined;
    if (repeats && lost.length) log(`❌ No report came from ${lost.join(', ')}, so ${lost.length === 1 ? 'this run does' : 'these runs do'} not count for or against the flow`);
    await writeOverview(outDir, { flows: results, planned: results.length, noun, repeats: (repeats ?? []).map(inWords) });
    print({ ok: passed === results.length, version: VERSION, planned: results.length, ...(repeats && { repeats }), flows });
    const codes = new Set(results.filter(({ report }) => !report.ok).map(({ code }) => code));
    return codes.size > 1 ? EXIT.failed : ([...codes][0] ?? EXIT.ok);
  };

  /** Each flow on a machine of its own, all at the same time. */
  const runAllInCloud = async ({ checked, needs }) => {
    if (opt.push) throw new UsageError('--push starts one run, with one commit. Pass one flow and one device, or leave it out');
    if (checked.length > MOST_CLOUD_RUNS) throw new UsageError(`these are ${checked.length} runs, and the cloud command starts up to ${MOST_CLOUD_RUNS} at once. Choose some with --tag${times > 1 ? ', take a lower number for --repeat' : ''}, or let several jobs share them with shard in the GitHub action`);
    const bound = checked[needs.findIndex((others) => others.length)];
    if (bound) throw new UsageError(`${bound.name} starts with a session that another flow keeps, and in the cloud each flow has a machine of its own. Let it sign in itself, or use the GitHub action, which runs a folder on one machine`);
    const options = { app: opt.app, runner: opt.runner, repo: opt.repo, ref: opt.ref, allowPaid: opt['allow-paid'] };
    const asked = checked.map(({ name: flow, of, source, chosen, flow: { steps } }) => ({ name: flow, of, flow: source, target: chosen.target, device: chosen.device, engine: chosen.engine, ...options, updatePictures: opt['update-pictures'] && steps.some((step) => step.action === 'compare') }));
    if (opt['update-pictures'] && !asked.some((each) => each.updatePictures)) throw new UsageError('--update-pictures saves what compare steps look at, and these flows have none');
    // A mistake in the last one has to show before the first machine starts.
    for (const each of asked) {
      try {
        checkCloudRequest({ ...each, flow: inOneFile(each.flow) });
      } catch (err) {
        throw err instanceof UsageError ? new UsageError(`${each.name}: ${err.message}`, { cause: err }) : err;
      }
    }
    return reporting(async (signal) => {
      const cloud = await startCloudRuns(asked, { dir: outDir, signal, onStatus: log });
      if (!opt['no-wait']) return collectAll(cloud, { signal, cancel: true });
      const wrong = cloud.runs.filter((run) => run.error).length;
      log(`Started ${cloud.runs.length - wrong} of ${cloud.runs.length} runs. Get the results with: ${again}`);
      print({ ok: null, state: 'requested', version: VERSION, repo: cloud.repo, flows: cloud.runs.map(({ name: flow, ...run }) => ({ flow, ...run })) });
      return wrong ? EXIT.cloud : EXIT.ok;
    });
  };

  switch (name) {
    case 'merge': {
      if (!arg) throw new UsageError(`merge takes the report folders of run --shard, or the folder that they are in: ${PROGRAM} merge parts`);
      return reporting(async () => {
        const { runs, missing, parts, planned, times: repeats } = await mergeParts([arg, ...extra], outDir);
        const done = runs.filter((run) => run.report);
        const passed = done.filter((run) => run.report.ok).length;
        const ok = passed === planned && !missing.length;
        const noun = repeats > 1 ? 'runs' : 'flows';
        const gone = missing.map((part) => `Part ${part} of ${parts} is missing, so nobody knows how its flows ended`);
        const others = runs.filter((run) => !run.report?.ok).map((run) => `${run.name}${run.report ? '' : ' (never ran)'}`);
        const result = `${ok ? '✅' : '❌'} ${passed} of ${planned} ${noun} passed${others.length ? `. Not passed: ${others.join(', ')}` : ''}`;
        log(`${result}. Report: ${join(outDir, 'index.html')}`);
        for (const line of gone) log(`❌ ${line}`);
        const flows = repeats > 1 ? judge(done) : undefined;
        const shaky = unsteady(done);
        showUnsteady(shaky);
        // A CI server that reads only this file must not take a run that is not whole for a good one.
        const never = (message) => ({ ok: false, error: { message } });
        await writeJunit(outDir, [
          ...runs.map((run) => ({ name: run.name, folder: run.name, report: run.report ?? never('It did not end: its machine stopped, or --max-failures was reached') })),
          ...missing.map((part, i) => ({ name: `Part ${part} of ${parts}`, report: never(gone[i]) })),
        ]);
        await writeOverview(outDir, { flows: done, planned, noun, repeats: [...gone.map((verdict) => ({ verdict, reasons: [] })), ...shaky, ...(flows ?? []).map(inWords)] });
        await writeTimes(outDir, done, runs.map((run) => run.of ?? run.name));
        if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `### open-simulator: ${cell(result)}\n\n${gone.map((line) => `❌ ${line}\n\n`).join('')}`);
        print({ ok, version: VERSION, planned, ...(missing.length && { missing }), ...(flows && { repeats: flows }), flows: runs.map((run) => ({ flow: run.name, folder: join(outDir, run.name), ...(run.report ?? { ok: false, state: 'missing' }) })) });
        return ok ? EXIT.ok : EXIT.failed;
      });
    }
    case 'proof': {
      if (!arg || extra.length !== 1) throw new UsageError(`proof takes two report folders: ${PROGRAM} proof before after`);
      const proof = await prove(arg, extra[0], outDir);
      log(proof.ok ? `✅ Repaired: step ${proof.failedStep} failed before, and all ${proof.planned} steps pass now` : `❌ Not proven: ${proof.reason}`);
      if (proof.picture && !proof.film) log('The picture shows the final screens only. With --film, both runs show every step');
      log(`For a pull request: ${join(outDir, 'proof.md')}${proof.picture ? ` and ${join(outDir, proof.picture)}` : ''}. Page: ${join(outDir, 'index.html')}`);
      print(proof);
      return proof.ok ? EXIT.ok : EXIT.failed;
    }
    case 'comment': {
      const comment = await cancellable((signal) => commentOnPullRequest(arg ?? outDir, { before: opt.before, signal }));
      log(comment ? `✅ The pull request has the result: ${comment.url}` : '✅ This job is for no pull request, so there is nothing to comment on');
      print({ ok: true, version: VERSION, ...(comment ?? { state: 'none' }) });
      return EXIT.ok;
    }
    case 'convert': {
      if (!arg) throw new UsageError(`convert takes a file: ${PROGRAM} convert recording.json > flow.yaml`);
      if (!existsSync(arg) || isFolder(arg)) throw new UsageError(`no such file: ${arg}`);
      const text = await readFile(arg, 'utf8');
      const flow = fromOthers(text, dirname(arg));
      if (flow === text) throw new UsageError(`${arg} is no recording of Chrome and no Maestro file. A flow of ${PROGRAM} needs no converting`);
      parseFlow(flow); // What it prints has to run.
      console.log(toYaml(flow).trimEnd());
      return EXIT.ok;
    }
    case 'validate': {
      const { checked, several } = await requests();
      const flows = checked.map(({ name: label, flow, chosen }) => ({ ...(several && { flow: label }), target: chosen.target, ...(several && chosen.device && { device: chosen.device }), steps: flow.steps.length }));
      for (const f of flows) log(`✅ ${several ? `${f.flow}: ` : ''}${f.steps} ${f.steps === 1 ? 'step' : 'steps'} for ${f.target}`);
      print({ ok: true, version: VERSION, ...(several ? { flows } : flows[0]) });
      return EXIT.ok;
    }
    case 'demo':
    case 'explore':
    case 'check':
    case 'suggest':
    case 'run': {
      const { checked, needs, several, names, noun, part } = await requests();
      if (!checked.length) {
        if (part) await reporting(() => writePart(outDir, part));
        log(`✅ Nothing to run: ${opt.failed ? nothingFailed : 'there are more parts than flows'}`);
        print({ ok: true, version: VERSION, planned: 0, flows: [] });
        return EXIT.ok;
      }
      // Each flow gets a new simulator, so that none depends on what an earlier one left behind.
      const runOne = async ({ flow, places, chosen, serial, isOneOfSeveral, name: label }, signal, write, tries) => {
        const dir = several ? join(outDir, label) : outDir;
        const options = { ...chosen, serial, allowPhysical: opt['allow-physical'], onStatus: log };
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
            await addTries(dir, await reportFailedStart(err, { ...chosen, flow, outDir: dir }), tries);
            await summarize();
          }
          throw err;
        }
        let report;
        try {
          write(`Ready: ${driver.device}`);
          report = await runFlow(driver, flow, { outDir: dir, signal, places, updatePictures: opt['update-pictures'] || flow.updatePictures, deviceName: isOneOfSeveral ? serial : chosen.device, onStep: (entry) => write(say(entry)) });
          await addTries(dir, report, tries);
          await summarize();
        } finally {
          await driver.stop();
        }
        return { report, code: show(report, several ? ` ${label}` : '', dir, write) };
      };
      return reporting(async (signal) => {
        const results = [];
        // What an earlier run of one flow left here must not pass for the result of these.
        if (several) for (const dir of ['', ...checked.map((each) => each.name)]) await clearReport(join(outDir, dir));
        for (const dir of ['', ...(several ? checked.map((each) => each.name) : [])]) await clearTries(join(outDir, dir));
        await clearJunit(outDir);
        await clearPart(outDir);
        if (part) await writePart(outDir, part);
        const summary = process.env.GITHUB_STEP_SUMMARY;
        const before = several && summary && existsSync(summary) ? await readFile(summary, 'utf8') : '';
        const junit = () =>
          writeJunit(outDir, checked.map(({ name: label, flow, chosen, serial }, i) => ({ name: flow.name ?? label, folder: several ? label : '', device: (serial === 'any' ? results[i]?.report?.device : serial) ?? chosen.device ?? chosen.target, report: results[i]?.report })));
        // Each connected phone does its own runs one after the other, and all phones work at the same time.
        const phones = [...new Set(checked.map((each) => each.serial).filter(Boolean))];
        const queues = phones.length > 1 ? phones.map((serial) => checked.flatMap((each, i) => (each.serial === serial ? [i] : []))) : (took && atOnce > 1 ? startOrder(expected(checked.map((each) => each.of ?? each.name), took).seconds, needs) : checked.map((_, i) => i)).map((i) => [i]);
        const lanes = phones.length > 1 ? phones.length : atOnce;
        const doOne = async (i) => {
          const each = checked[i];
          // The lines of flows that run at the same time come when each has ended, so that they do not mix.
          const lines = [];
          const write = lanes > 1 ? (line) => lines.push(line) : log;
          if (several) write(`\n▶ ${each.name}`);
          const tries = [];
          /** Whether another try makes sense after this one, whose report then goes into a folder of its own. */
          const goesAgain = async (report, err) => {
            // A program that is missing is still missing on the next try. An emulator that hung may start.
            const isHopeless = err?.exitCode === EXIT.usage || (err?.exitCode === EXIT.unavailable && !err.isStuck);
            if (report.ok || isHopeless || signal.aborted || tries.length >= retries) return false;
            tries.push(await keepTry(several ? join(outDir, each.name) : outDir, tries.length + 1, report));
            if (err) write(`The simulator did not start: ${err.message}`);
            write(`🔁 This failed, so it runs again: try ${tries.length + 1} of ${retries + 1}`);
            return true;
          };
          try {
            for (;;) {
              let done;
              try {
                done = await runOne(each, signal, write, tries);
              } catch (err) {
                if (await goesAgain({ ok: false, error: problemOf(err) }, err)) continue;
                throw err;
              }
              if (await goesAgain(done.report)) continue;
              results[i] = { name: each.name, of: each.of, ...done };
              break;
            }
          } catch (err) {
            results[i] = { name: each.name, of: each.of, report: { ok: false, error: problemOf(err), ...(tries.length && { earlierTries: tries }) }, code: err.exitCode ?? EXIT.failed };
            if (!several) {
              await junit();
              throw err;
            }
            // Such as a simulator that did not start. The other flows can still run.
            tell(err, `${each.name}: `);
          } finally {
            if (lines.length) log(lines.join('\n'));
          }
        };
        // A flow that takes a session begins when those that keep it have ended.
        const ended = checked.map(() => {
          let done;
          return { promise: new Promise((resolve) => (done = resolve)), done };
        });
        const failures = () => results.filter((result) => result && !result.report.ok).length;
        const addresses = localServers(checked.flatMap((each) => each.flow.steps));
        const isSaved = settings.used.includes('start');
        // A project can also have flows that need no server of its own.
        const server = opt.start && (addresses.length || !isSaved) ? await startServer(opt.start, addresses, { signal, log, reuse: isSaved && !process.env.CI }) : undefined;
        try {
          await together(queues, lanes, signal, async (queue) => {
            for (const i of queue) {
              await Promise.all(needs[i].map((other) => ended[other].promise));
              if (!signal.aborted && failures() < mostFailures) await doOne(i);
              ended[i].done();
            }
          });
        } finally {
          await server?.stop();
          // Mostly it says there why a page failed.
          if (server?.last() && !signal.aborted && !results.every((result) => result?.report.ok)) log(`\nThe last that your server wrote:\n${server.last()}`);
        }
        const done = results.filter(Boolean);
        await junit();
        if (opt['update-pictures']) {
          showSaved([...new Set(done.flatMap((d) => savedIn(d.report)))]);
        }
        if (!several) {
          if (name === 'demo' && done[0].report.ok) log(`Now your own page: ${PROGRAM} run index.html, or its address such as localhost:3000`);
          const shaky = unsteady([{ ...done[0], name: 'The flow' }]);
          showUnsteady(shaky);
          annotateFlows(done, shaky);
          print(done[0].report);
          return done[0].code;
        }
        const passed = done.filter((d) => d.report.ok).length;
        const failed = done.filter((d) => !d.report.ok).map((d) => d.name);
        const result = `${passed === checked.length ? '✅' : '❌'} ${passed} of ${checked.length} ${noun} passed${failed.length ? `. Not passed: ${failed.join(', ')}` : ''}`;
        log(`\n${result}. Report: ${join(outDir, 'index.html')}`);
        const left = checked.length - done.length;
        if (left && !signal.aborted) log(`✋ ${failures()} ${failures() === 1 ? 'failure is' : 'failures are'} enough (--max-failures ${mostFailures}), so ${left} ${left === 1 ? 'more was' : 'more were'} not started`);
        const repeats = times > 1 ? judge(done) : undefined;
        const shaky = unsteady(done);
        showUnsteady(shaky);
        annotateFlows(done, shaky);
        await mkdir(outDir, { recursive: true });
        const verdicts = [...shaky, ...(repeats ?? []).map(inWords)];
        await writeOverview(outDir, { flows: done, planned: checked.length, noun, repeats: verdicts });
        await writeTimes(outDir, done, names);
        if (summary) await writeSummary(summary, before, outDir, { flows: done, title: result, repeats: verdicts });
        print({ ok: passed === checked.length, version: VERSION, planned: checked.length, ...(repeats && { repeats }), flows: done.map((d) => ({ flow: d.name, folder: join(outDir, d.name), ...d.report })) });
        if (signal.aborted) return EXIT.cancelled;
        const codes = new Set(done.filter((d) => !d.report.ok).map((d) => d.code));
        return codes.size > 1 ? EXIT.failed : ([...codes][0] ?? EXIT.ok);
      });
    }
    case 'cloud': {
      const all = await requests();
      if (!all.checked.length) {
        log(`✅ Nothing to run: ${nothingFailed}`);
        print({ ok: true, version: VERSION, planned: 0, flows: [] });
        return EXIT.ok;
      }
      if (all.several) return runAllInCloud(all);
      const [{ source, chosen }] = all.checked;
      return (opt['no-wait'] ? cancellable : reporting)(async (signal) => {
        const run = await startCloudRun({
          ...opt,
          flow: source,
          target: chosen.target,
          device: chosen.device,
          engine: chosen.engine,
          allowPaid: opt['allow-paid'],
          updatePictures: opt['update-pictures'],
          signal,
          onStatus: log,
        });
        if (opt['no-wait']) {
          log(`Get the result with: ${COMMAND} result ${run.id} --repo ${run.repo}${opt['update-pictures'] ? ' --update-pictures' : ''}`);
          print({ ok: null, state: 'requested', version: VERSION, ...run });
          return EXIT.ok;
        }
        return collect({ ...run, name: labelOf(String(arg), 0), cancelRun: true, signal });
      });
    }
    case 'list-devices': {
      if (opt.target && !TARGETS.includes(opt.target)) throw new UsageError(`unknown target "${opt.target}". Use ${TARGETS.join(', ')}`);
      const saved = await savedDevice();
      const about = {
        browser: 'Browser, on every machine, with the screen and the touch of the device:',
        ios: ['iOS simulators on this Mac:', "iOS simulators, on GitHub's free Macs with: cloud <flow> --target ios"],
        android: ['Android emulators:', "Android emulators, on GitHub's free machines with: cloud <flow> --target android"],
      };
      const targets = Object.entries(await listDevices()).filter(([target]) => !opt.target || target === opt.target);
      for (const [target, { here, names }] of targets) {
        const usual = savedFor(target, saved);
        const width = Math.max(...names.map((each) => idOf(each).length)) + 2;
        log(`${[about[target]].flat().at(here ? 0 : -1)}\n${names.map((each) => `  ${idOf(each).padEnd(width)}${each}${usual && idOf(each) === idOf(usual) ? '  ✅ in use' : ''}`).join('\n')}\n`);
      }
      const connected = targets.some(([target]) => target === 'android') ? (await connectedDevices().catch(() => [])).filter((d) => !d.isOfRun) : [];
      if (connected.length) {
        const width = Math.max(...connected.map((d) => d.serial.length)) + 2;
        log(`Android devices connected to this computer, for run <flow> --serial <id>, or --serial all:\n${connected.map((d) => `  ${d.serial.padEnd(width)}${d.model ? `${d.name === d.model ? '' : `${d.name}: `}${nameOf(d)}${d.isEmulator ? '' : ', a real device: add --allow-physical'}` : d.state}`).join('\n')}\n`);
      }
      log(`Choose one for later runs: ${PROGRAM} use iphone-17-pro\nFor one run: ${PROGRAM} run <flow> --device iphone-17-pro`);
      print({
        ok: true,
        version: VERSION,
        saved: saved.device ? saved : null,
        connected,
        targets: Object.fromEntries(targets.map(([target, { here, names }]) => [target, { here, devices: names.map((each) => ({ id: idOf(each), name: each })) }])),
      });
      return EXIT.ok;
    }
    case 'use': {
      if (arg === 'none') {
        await forgetDevice();
        log('✅ No device is saved. Runs use Desktop Chrome, or what the flow names');
        print({ ok: true, version: VERSION, saved: null });
        return EXIT.ok;
      }
      const { file, ...saved } = arg ? await useDevice(arg, opt.target) : await savedDevice();
      if (!saved.device) log(`❌ No device is saved. Choose one: ${PROGRAM} use iphone-17-pro`);
      else {
        log(`✅ ${saved.device} is the device for later runs${file ? `, saved in ${file}` : ''}`);
        if (savedFor('browser', saved)) log(`In a browser: ${PROGRAM} run <flow> (uses ${new BrowserDriver({ device: saved.device }).engine}; to install it: ${PROGRAM} setup)`);
        if (savedFor('ios', saved)) log(`As an iOS simulator: ${PROGRAM} run <flow> --target ios on a Mac, or ${PROGRAM} cloud <flow> --target ios`);
        if (savedFor('android', saved)) log(`As an Android emulator: ${PROGRAM} run <flow> --target android, or ${PROGRAM} cloud <flow> --target android`);
      }
      print({ ok: true, version: VERSION, saved: saved.device ? saved : null });
      return EXIT.ok;
    }
    case 'result': {
      if (!arg) {
        const cloud = await readCloudRuns(outDir);
        if (!cloud) throw new UsageError('pass the id that the cloud command printed. Without an id, result gets the runs of several flows, from the folder where cloud was started');
        return reporting((signal) => collectAll(cloud, { signal }));
      }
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
      if (!arg) engines = new Set(devicesOf(opt.device ?? savedFor('browser', await savedDevice()), {}).map((device) => new BrowserDriver({ ...opt, device }).engine));
      else if (!ENGINES.includes(arg) && (arg === '-' || existsSync(arg) || INLINE.test(arg))) {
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
    case 'steps': {
      const { allSteps, helpFor } = await import('./step-help.js');
      if (!arg) {
        const steps = allSteps();
        const width = Math.max(...steps.map(([step]) => step.length)) + 2;
        console.log(`${steps.map(([step, about]) => `${step.padEnd(width)}${about}`).join('\n')}\n\nHow one is written: ${PROGRAM} steps mock\nFind one: ${PROGRAM} steps cookies`);
        return EXIT.ok;
      }
      const { STEP_LINES } = await import('./mcp.js');
      console.log(helpFor(STEP_LINES, [arg, ...extra]).join('\n\n'));
      return EXIT.ok;
    }
    case 'mcp': {
      const { serve } = await import('./mcp.js');
      await serve();
      return EXIT.ok;
    }
    default:
      throw unknownCommand(name);
  }
}
