import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { nextAction, summarize } from './report.js';

const FILE = 'junit.xml';
const OWN = '<testsuites name="open-simulator"';

/** XML has no way at all to write most control characters. */
const NOT_IN_XML = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\t': '&#9;', '\n': '&#10;', '\r': '&#13;' };
const text = (s) => String(s).replace(NOT_IN_XML, '\uFFFD').replace(/[&<>]/g, (c) => ENTITIES[c]);
const attributes = (all) =>
  Object.entries(all)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => ` ${name}="${String(value).replace(NOT_IN_XML, '\uFFFD').replace(/[&<>"\t\n\r]/g, (c) => ENTITIES[c])}"`)
    .join('');
const seconds = (ms) => ((ms ?? 0) / 1000).toFixed(3);

function whyItFailed(report) {
  const at = (report.steps ?? []).findIndex((s) => !s.ok && !s.retried);
  if (at >= 0) return { tag: 'failure', message: `Step ${at + 1}, ${report.steps[at].action}: ${report.steps[at].error}`, next: nextAction(report) };
  // No step is to blame, such as when the simulator did not start.
  return { tag: 'error', message: report.startError ?? report.error?.message ?? (report.state === 'cancelled' ? 'The run was cancelled' : 'The flow did not finish') };
}

function testCase(dir, { name, folder = '', device, report }) {
  const start = `<testcase${attributes({ name, classname: report?.device ?? device ?? 'open-simulator', time: seconds(report?.ms) })}>`;
  if (!report) return `${start}<skipped message="The run ended before it"/></testcase>`;
  const lines = (report.steps ?? []).map((s) => `${s.ok ? '✅' : s.retried ? '🔁' : '❌'} ${summarize(s)} (${(s.ms / 1000).toFixed(1)}s)${(s.notes ?? []).map((n) => `\n  note: ${n}`).join('')}`);
  for (const [i, { step, action, error }] of (report.earlierTries ?? []).entries()) lines.unshift(`🔁 Try ${i + 1} failed${step ? ` at step ${step}, ${action}` : ''}: ${error}`);
  const screen = report.finalScreenshot && join(dir, folder, report.finalScreenshot);
  if (!report.ok && report.finalElements) lines.push('', 'On screen at the end:', report.finalElements);
  // GitLab and Jenkins show a file that is named like this beside the test.
  if (!report.ok && screen && existsSync(screen)) lines.push(`[[ATTACHMENT|${screen}]]`);
  const { tag, message, next } = report.ok ? {} : whyItFailed(report);
  const problem = tag ? `\n<${tag}${attributes({ message: message.split('\n')[0] })}>${text([message, next].filter(Boolean).join('\n\n'))}</${tag}>` : '';
  return `${start}${problem}${lines.length ? `\n<system-out>${text(lines.join('\n'))}</system-out>` : ''}\n</testcase>`;
}

/**
 * The result in the form that CI servers read, one test for each flow. `flows` holds `{name, folder, device, report}`,
 * without a report for one that never started.
 */
export async function writeJunit(dir, flows) {
  const cases = flows.map((flow) => testCase(dir, flow));
  const count = (tag) => cases.filter((c) => c.includes(`<${tag} `)).length;
  const totals = attributes({
    tests: cases.length,
    failures: count('failure'),
    errors: count('error'),
    skipped: count('skipped'),
    time: seconds(flows.reduce((sum, { report }) => sum + (report?.ms ?? 0), 0)),
  });
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, FILE), `<?xml version="1.0" encoding="UTF-8"?>\n${OWN}${totals}>\n<testsuite name="open-simulator"${totals}>\n${cases.join('\n')}\n</testsuite>\n</testsuites>\n`);
}

/** Remove the one of an earlier run, so that it cannot pass for the result of this one. */
export async function clearJunit(dir) {
  const old = await readFile(join(dir, FILE), 'utf8').catch(() => '');
  if (old.includes(OWN)) await rm(join(dir, FILE), { force: true });
}

const CODES = { amp: '&', lt: '<', gt: '>', quot: '"', '#9': '\t', '#10': '\n', '#13': '\r' };
const plain = (s = '') => s.replace(/&(amp|lt|gt|quot|#9|#10|#13);/g, (_, code) => CODES[code]);

/**
 * The tests in the file that `writeJunit` left in `dir`, as `{name, device, seconds, state, message, tries}`.
 * `state` is passed, failed or skipped. Undefined if there is none.
 */
export async function readJunit(dir) {
  const xml = await readFile(join(dir, FILE), 'utf8').catch(() => '');
  if (!xml.includes(OWN)) return undefined;
  return [...xml.matchAll(/<testcase name="([^"]*)" classname="([^"]*)" time="([^"]*)">([^]*?)<\/testcase>/g)].map(([, name, device, time, inside]) => {
    const [, tag, message] = /<(failure|error)[^>]*>([^]*?)<\/\1>/.exec(inside) ?? [];
    const out = plain(/<system-out>([^]*?)<\/system-out>/.exec(inside)?.[1]);
    const tries = out.split('\n').filter((line) => /^🔁 Try \d+ failed/.test(line)).join('\n');
    return { name: plain(name), device: plain(device), seconds: Number(time), state: tag ? 'failed' : /^<skipped /.test(inside) ? 'skipped' : 'passed', ...(tag && { message: plain(message) }), ...(tries && { tries }) };
  });
}
