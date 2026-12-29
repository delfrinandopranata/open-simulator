import { UsageError } from './errors.js';

const MOST = 100;

/** How often `--repeat` runs each flow. */
export function timesOf(option) {
  if (option === undefined) return 1;
  const times = Number(option);
  if (!/^\d+$/.test(option) || times < 1 || times > MOST) throw new UsageError(`--repeat takes a number from 1 to ${MOST}, such as --repeat 10`);
  return times;
}

/** The same flow `times` over, as `{...run, of, name}`: run-01, run-02 and so on, so that they stand in order. */
export const repeated = (runs, times) =>
  times === 1 ? runs : runs.flatMap((run) => Array.from({ length: times }, (_, i) => ({ ...run, of: run.name, name: `${run.name}-run-${String(i + 1).padStart(String(times).length, '0')}` })));

/** Why a run failed. Two runs failed alike if only numbers differ, such as a time or a place. */
function failureOf(report) {
  const step = report.steps?.findLast((s) => !s.ok && !s.retried);
  const error = (step?.error ?? report.startError ?? report.error?.message ?? 'the flow did not finish').split('\n')[0];
  return { ...(step && { step: report.failedStep, action: step.action }), error };
}

/** What the runs of each flow say together. `done` holds `{name, of, report}`. Runs that were cancelled say nothing. */
export function steadiness(done) {
  const flows = new Map();
  for (const run of done) flows.set(run.of, [...(flows.get(run.of) ?? []), run]);
  return [...flows].map(([flow, all]) => {
    const runs = all.filter(({ report }) => report.state !== 'cancelled');
    const failures = new Map();
    for (const { name, report } of runs.filter((run) => !run.report.ok)) {
      const why = failureOf(report);
      const key = [why.step, why.action, why.error.replace(/\d+/g, '#')].join('|');
      if (!failures.has(key)) failures.set(key, { times: 0, ...why, runs: [] });
      const failure = failures.get(key);
      failure.times++;
      failure.runs.push(name);
    }
    return { flow, runs: runs.length, passed: runs.filter((run) => run.report.ok).length, failures: [...failures.values()].sort((a, b) => b.times - a.times) };
  });
}

/** One line that says how far to trust the flow. */
export function verdict({ flow, runs, passed }) {
  if (!runs) return `${flow} did not finish a single run`;
  if (passed === runs) return `${flow} passed each of ${runs} runs`;
  return passed ? `${flow} is not reliable: it passed ${passed} of ${runs} runs` : `${flow} failed each of ${runs} runs, so this is not bad luck`;
}

export const reasonOf = ({ times, step, action, error, runs }) => `${times} ${times === 1 ? 'time' : 'times'}${step ? `, step ${step}, ${action}` : ''}: ${error} (${runs.length > 3 ? `${runs.slice(0, 3).join(', ')} and ${runs.length - 3} more` : runs.join(', ')})`;
