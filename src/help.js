import { UsageError } from './errors.js';
import { PROGRAM } from './version.js';

const SITE = 'https://simulator.delfrinando.workers.dev/docs';
export const ISSUES = 'https://github.com/delfrinandopranata/open-simulator/issues';

/** Every option: how it is written, and what it does. */
const OPTIONS = {
  target: ['--target ios|android|browser', "Default: the flow's target, then browser"],
  device: ['--device <name>', '"iPhone 17", "Pixel 9", "Desktop Chrome", or in short iphone-17.\nAlso watch, tv, foldable, car, desktop and headset with the android target.\nrun, explore, check, suggest: "iPhone 17, Pixel 9" runs the flow on each, one after the other'],
  use: ['--use <device>', 'Save the device for later runs, the same as the command use'],
  engine: ['--engine <name>', 'chromium, webkit or firefox (browser only)'],
  api: ['--api <level>', 'Android API level, default 35, 36 for a watch or a TV, 36.1 for a car, 34 for a desktop or a headset (run only).\nWith --serial all or any, only connected devices with it'],
  serial: ['--serial <id>', 'run, explore: use this connected Android device instead of a new emulator, by its serial number, name or model.\n"PHONE1, PHONE2" runs the flow on each, at the same time, and all on every one that is connected. any takes one that no other run uses'],
  'allow-physical': ['--allow-physical', 'run, explore: let --serial name a real phone. Flows can change what is on it'],
  film: ['--film', 'run: also save film.png, an animated picture with the screen after each step.\nIn the cloud, put film: true into the flow'],
  repeat: ['--repeat <times>', 'run, cloud: run each flow this often, each time on a new simulator, and say whether it passes every time. In the cloud, all at once'],
  retries: ['--retries <count>', 'run: run a flow that failed again, up to this often, each time on a new simulator. The report still says that it is not reliable'],
  pages: ['--pages <count>', 'check: check this many pages of the site, following its links, such as 20'],
  known: ['--known <file>', 'check, explore: fail only for problems that are not in this list, a problems.txt from an earlier report'],
  before: ['--before <folder>', 'comment: also say which flows failed in this earlier report already, such as one of the main branch. A folder without a result changes nothing'],
  parallel: ['--parallel <count>', 'run: run this many browser flows at the same time, such as 4. With --serial any, that many connected Android devices share the flows'],
  shard: ['--shard <part/parts>', 'run: run only this part of the flows, such as 1/3, to share them between machines'],
  times: ['--times <file>', 'run: with --shard, share the flows so that all machines need about the same time, by the times.json of an earlier report.\nWith --parallel, start the longest first'],
  tag: ['--tag <tags>', 'run, cloud, validate: only the flows with one of these tags, such as smoke or "smoke, checkout". "not slow" leaves out those with a tag.\nA flow names its own at the top: tags: [smoke]'],
  failed: ['--failed', 'run, cloud: run only the flows that did not pass last time, as their reports in the report folder say'],
  'update-pictures': ['--update-pictures', 'run, cloud: save the pictures of compare steps that are missing, and replace those that the screen differs from. Look at them before you commit them.\nresult: save those of a cloud run that is over'],
  'max-failures': ['--max-failures <count>', 'run: start no more flows once this many failed, such as 1 to stop at the first'],
  start: ['--start <command>', 'run, explore, check, suggest: start your server with this command, such as "npm run dev", wait until it answers, and stop it at the end'],
  'base-url': ['--base-url <address>', 'run, explore, check: test this site instead of the one that the flows open first, such as https://preview.example.com instead of http://localhost:3000'],
  app: ['--app <path>', '.apk, .app or zipped .app to install first'],
  out: ['-o, --out <dir>', 'Report folder, default open-simulator-out'],
  repo: ['--repo <owner/name>', 'cloud, result: default is this repository'],
  ref: ['--ref <branch>', 'cloud: default is the default branch'],
  runner: ['--runner <label>', 'cloud: a free GitHub machine, such as macos-latest for an Apple silicon Mac.\ncloud: in a private repository, self-hosted means your own computer, free of charge'],
  push: ['--push', 'cloud: start by pushing a commit to your branch, if you may not start workflows'],
  'no-wait': ['--no-wait', 'cloud: only start the run and print its id\nresult: look once, do not wait'],
  'allow-paid': ['--allow-paid', 'cloud: allow a private repository or another machine, which GitHub charges for'],
  upgrade: ['--upgrade', 'init: replace a workflow that an earlier version made and you did not change'],
  json: ['--json', 'demo, run, explore, check, suggest, merge, comment, proof, cloud, result, validate, doctor, list-devices, use: print one JSON result'],
  help: ['-h, --help', 'Show help, also for one command'],
  version: ['--version', 'Print the version'],
  watch: ['--watch', 'run: run again each time a file in this folder changes, until Ctrl-C'],
};

const FLOW = `<flow> is a YAML or JSON file, the steps themselves, or - to read them from standard input.
An address or an .html file works too: it opens the page and says what is on it.`;
const FOLDER = 'A folder stands for all flow files in it.';

/** Every command: the one to begin with, then the most used first. */
const COMMANDS = {
  demo: {
    usage: 'demo',
    what: 'Try it out: run the example that comes with it on a simulated phone',
    more: 'It opens a small page that is already on this computer, types a name, taps a button and takes a screenshot.\nIt needs no internet and no files of yours. Without a browser, run setup chromium first.',
    examples: ['demo', 'demo --device "iPhone 17" --engine chromium', 'demo --json'],
    options: ['device', 'engine', 'out', 'json'],
    page: 'first-flow',
  },
  run: {
    usage: 'run <flow>...',
    what: 'Run one or more flows on this machine',
    more: `${FLOW}\n${FOLDER}\nIn a project with open-simulator.yaml, run alone takes the flows and the options from there.`,
    examples: ['run https://example.com --device "Pixel 7"', 'run flow.yaml --device "iPhone 17, Pixel 9"', 'run flow.yaml --repeat 10', 'run flows --retries 2', 'run flows --parallel 4', 'run flows --shard 1/3', 'run flows --shard 1/3 --times flow-times.json', 'run flows --tag smoke', 'run flows --start "npm run dev"', 'run flows --base-url https://preview.example.com', 'run flows --failed', 'run flows --update-pictures', 'run flow.yaml --watch', 'run flows --serial all --allow-physical', `run '[{"open":"localhost:3000"},{"tap":"Log in"}]' --json`],
    options: ['target', 'device', 'engine', 'app', 'out', 'film', 'repeat', 'retries', 'parallel', 'shard', 'times', 'tag', 'failed', 'max-failures', 'update-pictures', 'start', 'base-url', 'json', 'api', 'serial', 'allow-physical', 'watch'],
    page: 'steps',
  },
  merge: {
    usage: 'merge <folder>...',
    what: 'Make one report from the parts that run --shard left on several machines',
    more: '<folder> is the report folder of one part, or a folder that holds them. It answers 1 if a flow failed or a part is missing.',
    examples: ['merge parts', 'merge part-1 part-2 part-3 --out whole --json'],
    options: ['out', 'json'],
    page: 'test-in-github-actions',
  },
  comment: {
    usage: 'comment [folder]',
    what: 'Write the result of a run on the pull request that this GitHub job is for',
    more: '[folder] is a report folder, default open-simulator-out. Each later run of the job replaces the comment.\nThe job needs the permission pull-requests: write, and GITHUB_TOKEN in its environment.',
    examples: ['comment', 'comment whole', 'comment --before report-of-main'],
    options: ['before', 'json'],
    page: 'test-in-github-actions',
  },
  proof: {
    usage: 'proof <before> <after>',
    what: 'Show that a repair works: a flow that failed before passes now',
    more: '<before> and <after> are the report folders of the same flow, on the same device. It writes an animated picture with\nboth runs side by side and the text for a pull request, and answers 1 if the runs prove nothing.',
    examples: ['proof before after', 'proof before after --out proof --json'],
    options: ['out', 'json'],
    page: 'prove-a-repair',
  },
  explore: {
    usage: 'explore <flow>...',
    what: 'Go through a web app or a phone app by itself, and say what is broken',
    more: `<flow> is an address, an .apk, .app or zipped .app, or a flow that runs first, for example to sign in. A web app is explored from where the flow
ends, and a phone app from its first screen.
What could change something on the server is held back, and in a phone app buttons such as "Buy" and "Delete" stay untapped. The step "explore" in a flow can allow it.`,
    examples: ['explore https://example.com', 'explore localhost:3000 --device "iPhone 17, Desktop Chrome"', 'explore build/app.apk', 'explore sign-in.yaml --json'],
    options: ['known', 'start', 'base-url', 'target', 'device', 'engine', 'app', 'out', 'json', 'api', 'serial', 'allow-physical'],
    page: 'explore-a-web-app',
  },
  check: {
    usage: 'check <flow>...',
    what: 'Run every check of a page or an app at once, and list what fails',
    more: `<flow> is an address, or a flow that runs first, for example to sign in. The checks look at the page that is open where the flow ends: speed, errors,
layout, texts, contrast, screen readers, links, keys, search engines, printing and more. The step "check" in a flow can leave some out.`,
    examples: ['check https://example.com', 'check localhost:3000 --device "iPhone 17, Desktop Chrome"', 'check https://example.com --pages 20', 'check https://example.com --known known-problems.txt', 'check sign-in.yaml --json'],
    options: ['pages', 'known', 'start', 'base-url', 'target', 'device', 'engine', 'app', 'out', 'json', 'api', 'serial', 'allow-physical'],
    page: 'check-a-page',
  },
  suggest: {
    usage: 'suggest <flow>...',
    what: 'Try what a page can do, and write a test with the steps that fit it',
    more: `<flow> is an address, or a flow that runs first, for example to sign in. On the page where the flow ends, it tries the search, the heads of
tables, the list with more pages, dialogs, tooltips, suggestions, totals, dates, text fields and empty forms, says what does not work, and leaves suggested.yaml in the report folder.
What could change something on the server is held back.`,
    examples: ['suggest https://example.com', 'suggest localhost:3000 --device "iPhone 17"', 'suggest sign-in.yaml --json'],
    options: ['start', 'target', 'device', 'engine', 'out', 'json'],
    page: 'write-a-test-from-a-page',
  },
  cloud: {
    usage: 'cloud <flow>...',
    what: 'Run one or more flows on free GitHub machines in your public repository',
    more: `${FLOW}\n${FOLDER} Several flows or devices run at the same time, each on a machine of its own.\nThe repository needs the workflow that init adds.`,
    examples: ['cloud flow.yaml --target ios', 'cloud flow.yaml --target android --app build/app.apk', 'cloud flow.yaml --target ios --no-wait', 'cloud flows', 'cloud flow.yaml --device "iPhone 17, iPad Pro 11-inch (M5)"', 'cloud flow.yaml --repeat 10'],
    options: ['target', 'device', 'engine', 'app', 'tag', 'repeat', 'failed', 'out', 'json', 'update-pictures', 'no-wait', 'push', 'repo', 'ref', 'runner', 'allow-paid'],
    page: 'run-in-the-cloud',
  },
  'list-devices': {
    usage: 'list-devices',
    what: 'List the phones, tablets and browsers to choose from',
    examples: ['list-devices', 'list-devices --target ios', 'list-devices --json'],
    options: ['target', 'json'],
    page: 'choose-a-device',
  },
  use: {
    usage: 'use <device>',
    what: 'Save the device for later runs',
    more: `Runs take the device of --device first, then the flow's own, then this one.
It counts on every target that has such a device. With --target, later runs go to that target too.
use alone shows the saved device, and use none forgets it.`,
    examples: ['use iphone-17-pro', '--use iphone-17-pro', 'use pixel_7 --target android', 'use none'],
    options: ['target', 'json'],
    page: 'choose-a-device',
  },
  result: {
    usage: 'result [id]',
    what: 'Get the result of a cloud run that you did not wait for',
    more: 'Without an id, it gets those of the several flows that cloud started last with the same report folder.',
    examples: ['result 676b1f2a9c01d3e4-5', 'result 676b1f2a9c01d3e4-5 --no-wait --json'],
    options: ['no-wait', 'update-pictures', 'repo', 'out', 'json'],
    page: 'run-in-the-cloud',
  },
  validate: {
    usage: 'validate <flow>...',
    what: 'Check one or more flows without starting anything',
    more: `${FLOW}\n${FOLDER}`,
    examples: ['validate flow.yaml', 'validate flows', 'validate flows --tag smoke', 'validate - < flow.yaml'],
    options: ['tag', 'target', 'device', 'engine', 'app', 'json'],
    page: 'steps',
  },
  steps: {
    usage: 'steps [name]...',
    what: 'List the steps of a flow, say how one is written, or find those about a word',
    more: 'The examples are in JSON, which a YAML file takes as well.',
    examples: ['steps', 'steps mock', 'steps assertConsent assertSaves', 'steps cookies'],
    options: [],
    page: 'steps',
  },
  convert: {
    usage: 'convert <file>',
    what: 'Print a recording of Chrome or a Maestro file as a flow that you can edit',
    more: 'Such files also run as they are. Convert one to add checks to it.',
    examples: ['convert recording.json > flow.yaml', 'convert .maestro/login.yaml > login.yaml'],
    options: [],
    page: 'run-a-chrome-recording',
  },
  init: {
    usage: 'init',
    what: 'Add the cloud workflow to this repository',
    examples: ['init', 'init --upgrade'],
    options: ['upgrade'],
    page: 'run-in-the-cloud',
  },
  mcp: { usage: 'mcp', what: 'Start the MCP server for an agent', examples: ['mcp'], options: [], page: 'connect-your-agent' },
  setup: {
    usage: 'setup [engine]',
    what: 'Install chromium, webkit or firefox, or the browser that a <flow> needs',
    examples: ['setup chromium', 'setup --device "iPhone 17"', 'setup flow.yaml'],
    options: ['device', 'engine', 'target'],
    page: 'first-flow',
  },
  doctor: { usage: 'doctor', what: 'Show what this machine can run', examples: ['doctor', 'doctor --json'], options: ['json'], page: 'fix-a-problem' },
};

const EXIT_CODES = `Exit codes: 0 passed, 1 the flow failed, 2 the request is wrong, 3 this machine cannot run it,
4 GitHub or its report failed, 5 the cloud run has not finished, 130 cancelled.`;

const TITLE = 'open-simulator: free iOS, Android and browser simulators for coding agents';

/** Two columns, with the lines of a longer text below each other. */
const columns = (rows) => {
  const width = Math.max(...rows.map(([left]) => left.length)) + 2;
  return rows.map(([left, right]) => `  ${left.padEnd(width)}${right.replaceAll('\n', `\n${' '.repeat(width + 2)}`)}`).join('\n');
};
const PREFIX = /^([a-z]+(?:, [a-z]+)*): /;
/** What an option does, without what it does for other commands. */
const forCommand = (text, command) =>
  text.split('\n').filter((line) => !PREFIX.test(line) || PREFIX.exec(line)[1].split(', ').includes(command)).map((line) => line.replace(/^[a-z, ]+: (.)/, (_, first) => first.toUpperCase())).join('\n');
const optionList = (names, command) => columns(names.map((name) => [OPTIONS[name][0], command ? forCommand(OPTIONS[name][1], command) : OPTIONS[name][1]]));
const examples = (list) => `Examples:\n${list.map((e) => `  ${PROGRAM} ${e}`).join('\n')}`;
const commandList = () => columns(Object.values(COMMANDS).map(({ usage, what }) => [`${PROGRAM} ${usage}`, what]));
const STARTERS = ['setup chromium', 'demo', 'run https://example.com --device "Pixel 7"', 'cloud flow.yaml --target ios'];

/** What to show for no command at all. */
export const shortHelp = () => [TITLE, examples(STARTERS), `Commands:\n${commandList()}`, `All options: ${PROGRAM} --help. One command: ${PROGRAM} run --help`].join('\n\n');

export function help(name) {
  const command = Object.hasOwn(COMMANDS, name ?? '') && COMMANDS[name];
  if (command) {
    return [
      `${command.what}.`,
      `Usage: ${PROGRAM} ${command.usage}${command.options.length ? ' [options]' : ''}`,
      examples(command.examples),
      ...(command.more ? [command.more] : []),
      ...(command.options.length ? [`Options:\n${optionList(command.options, name)}`] : []),
      `More: ${SITE}/${command.page}`,
    ].join('\n\n');
  }
  return [
    TITLE,
    examples(STARTERS),
    `Commands:\n${commandList()}`,
    `${FLOW}\nrun, cloud, explore, check, suggest, validate and setup also take a folder of such files.`,
    `Options:\n${optionList(Object.keys(OPTIONS))}`,
    EXIT_CODES,
    `Documentation: ${SITE}/first-flow\nProblems and ideas: ${ISSUES}`,
  ].join('\n\n');
}

/** How many letters have to be added, left out, changed or swapped with the next. */
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** The name that was probably meant, if one is close. */
export function closest(word, names) {
  const [best] = names.map((name) => [distance(word.toLowerCase(), name), name]).sort((a, b) => a[0] - b[0]);
  return best[0] <= Math.max(1, Math.floor(best[1].length / 3)) ? best[1] : null;
}

export function unknownCommand(name) {
  const meant = closest(name, [...Object.keys(COMMANDS), 'help']);
  return new UsageError(`unknown command "${name}". ${meant ? `Did you mean "${meant}"?` : `Run ${PROGRAM} --help`}`);
}

export function unknownOption(name, cause) {
  const meant = closest(name.replace(/^-+/, ''), Object.keys(OPTIONS));
  return new UsageError(`unknown option "${name}". ${meant ? `Did you mean "--${meant}"?` : `Run ${PROGRAM} --help`}`, { cause });
}

export const isCommand = (name) => Object.hasOwn(COMMANDS, name);
export const optionNames = Object.keys(OPTIONS);
