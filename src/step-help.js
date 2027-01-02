/**
 * The help about the steps, for agents and for the command `steps`. mcp.js holds it in full, one line for each step.
 * All of it is some 9,000 words, so an agent first gets the steps that most tests are made of, and one line about each
 * of the others. It asks for the rest by name when it needs it.
 */
import { ACTIONS } from './flow.js';
import { closest } from './help.js';
import { ABOUT } from './schema.js';

/** What a test of any page or app is made of. An agent gets these in full from the start. */
const COMMON = [
  'open', 'launch', 'install', 'tap', 'type', 'clear', 'select', 'upload', 'key', 'swipe', 'scrollTo', 'back', 'reload',
  'wait', 'waitFor', 'assertVisible', 'assertNotVisible', 'assertAddress', 'assertSent', 'screenshot', 'tree',
];
const MOST = 12;

/** The help as it stands in the source, as a list: one text for each step, then sentences about several. */
export function linesOf(raw) {
  const lines = [];
  // A new line goes on with the same step if words follow, or if a bracket is still open.
  let joined = false;
  for (const line of raw.replace(/\\([\\$`])/g, '$1').split('\n')) {
    const text = line.replace(/ ?\\$/, '');
    const last = lines.at(-1);
    if (/^[a-z]/.test(text) || (joined && count(last, '(') > count(last, ')'))) lines.push(`${lines.pop()} ${text}`);
    else lines.push(text);
    joined = line.endsWith('\\');
  }
  return lines.map((line) => line.replace(/,$/, ''));
}
/** How often a sign stands in a text, outside of its quotes. */
const count = (text, sign) => text.replace(/"[^"]*"/g, '').split(sign).length - 1;

const isStep = (name) => Object.hasOwn(ACTIONS, name);

/** The steps that a line is about: those that stand on their own in it, not in brackets or as part of another step. */
function namesIn(line) {
  const names = new Set();
  let depth = 0;
  for (const { 0: found, 1: inBraces, 2: bare } of line.matchAll(/(?<!:)\{"(\w+)"|"([^"]*)"|[(){}[\]]/g)) {
    const name = inBraces ?? bare;
    if (depth === 0 && name !== undefined && Object.hasOwn(ACTIONS, name)) names.add(name);
    if (/^[({[]/.test(found)) depth += 1;
    else if (/^[)}\]]/.test(found)) depth -= 1;
  }
  return [...names];
}
/** Whether a line shows one step, as the most do, and is not a sentence. */
const isEntry = (line) => /^[{"]/.test(line) && !/[.:]$/.test(line);

/** How long a line about a step is before it is cut where a part of it ends. The list grows with each step, and an agent reads all of it. */
const MOST_WORDS = 80;
/** What is shorter than this after a cut says too little. */
const LEAST_WORDS = 53;
function brief(text) {
  const about = text.replace(', and fail if ', ': fails if ');
  if (about.length <= MOST_WORDS) return about;
  // What is left is still a sentence: a list loses its last part, and never ends at "fails".
  const ends = [...about.matchAll(/,? (?:and|or|if|such|also|because|when|while|so that|which|although|until) /g)].map(({ index }) => index).filter((index) => index > LEAST_WORDS && !/: fails(?: if .{0,9})?$/.test(about.slice(0, index)));
  return about.slice(0, ends.filter((index) => index <= MOST_WORDS).at(-1) ?? ends[0]);
}

/** What an agent reads before its first step. */
export function shortHelp(lines) {
  const common = lines.filter((line) => (isEntry(line) ? namesIn(line) : namesIn(line).slice(0, 1)).some((name) => COMMON.includes(name)));
  const others = Object.keys(ACTIONS).filter((name) => !COMMON.includes(name)).sort();
  return [
    lines[0],
    ...common,
'The other steps, by name. Before you use one for the first time, call simulator_steps with its name, which says how it is written:',
    ...others.map((name) => `${name}: ${brief(ABOUT[name])}`),
  ].join('\n');
}

/** Every step with its line, for people. */
export const allSteps = () => Object.keys(ACTIONS).sort().map((name) => [name, `${ABOUT[name]}`]);

/** What the help says about these steps. A word that is no step finds the steps that deal with it. */
export function helpFor(lines, words) {
  const about = new Map(lines.slice(1).filter((line) => !line.startsWith('Actions: ')).map((line) => [line, namesIn(line)]));
  return words.map((word) => {
    const name = Object.keys(ACTIONS).find((action) => action.toLowerCase() === word.trim().toLowerCase());
    if (name) return [`${name}: ${ABOUT[name]}`, ...[...about].filter(([, names]) => names.includes(name)).map(([line]) => line)].join('\n');
    const wanted = word.toLowerCase().split(/\s+/).filter(Boolean);
    const found = Object.keys(ACTIONS).filter((action) => {
      const text = [action, ABOUT[action], ...[...about].filter(([line, names]) => isEntry(line) && names.includes(action)).map(([line]) => line)].join(' ').toLowerCase();
      return wanted.length && wanted.every((part) => text.includes(part));
    });
    // A step whose own line says the word comes before one that only mentions it.
    const near = (action) => Number(!wanted.every((part) => `${action} ${ABOUT[action]}`.toLowerCase().includes(part)));
    found.sort((a, b) => near(a) - near(b));
    const meant = !found.length && closest(word.trim(), Object.keys(ACTIONS));
    if (!found.length) return `No step is about "${word}".${meant ? ` Did you mean ${meant}?` : ''}`;
    return [`Steps about "${word}":`, ...found.slice(0, MOST).map((action) => `${action}: ${ABOUT[action]}`), found.length > MOST && `And ${found.length - MOST} more, such as with another word beside it.`].filter(Boolean).join('\n');
  });
}

/** What the help says about the step that an error is about, for an agent that wrote it wrongly. */
export function helpAfter(lines, message) {
  const [, name, rest] = /^step \d+: (?:unknown action "\w+")?(\w*)(.*)/.exec(message) ?? [];
  const step = name || /Did you mean (\w+)\?/.exec(rest)?.[1];
  return Object.hasOwn(ACTIONS, step ?? '') ? helpFor(lines, [step])[0] : '';
}
