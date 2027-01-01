/** What a page shows while its data is still on the way, for the step `assertLoading`. */
import { isData, LOADING, readLines } from './failures.js';

/** How long the answers are held back, and how long the page then has to show them, in milliseconds. */
export const HOLD_TIME = 4_000;
const SHOW_TIME = 15_000;
const QUIET_TIME = 700;
/** How often the page is looked at. */
const LOOK = 150;
/** From how much of a page on people see that something is missing, and want to know that it comes. */
const MAIN_PART = 1 / 3;

/** Runs in the page: how much there says that something is coming. */
export function signsOfWork() {
  const isSeen = (el) => {
    const { width, height } = el.getBoundingClientRect();
    return width > 1 && height > 1 && (el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true);
  };
  const names = ['skeleton', 'spinner', 'loading', 'loader', 'shimmer', 'busy', 'placeholder-glow', 'placeholder-wave'];
  const named = names.flatMap((name) => [`[class*="${name}" i]`, `[id*="${name}" i]`, `[data-testid*="${name}" i]`, `[aria-label*="${name}" i]`, `img[src*="${name}" i]`]);
  const all = document.querySelectorAll(['[aria-busy="true"]', '[role="progressbar"]', 'progress', ...named].join(','));
  // An animation that never ends, such as a circle that turns.
  const moving = (document.getAnimations?.() ?? []).filter((one) => one.playState === 'running' && one.effect?.getTiming().iterations === Infinity && one.effect.target && isSeen(one.effect.target));
  return [...all].filter((el) => el !== document.body && el !== document.documentElement && isSeen(el)).length + moving.length;
}

const look = async (tab) => {
  const [now, signs] = await Promise.all([tab.evaluate(readLines), tab.evaluate(signsOfWork)]).catch(() => []); // it can go on to another page
  return now && { ...now, signs };
};
const pause = () => new Promise((resolve) => setTimeout(resolve, LOOK));

/**
 * Opens the page in this new tab while `gate` holds its data back. Resolves to what it shows `during` that and `after`, whether it
 * asked for the data at all, and the errors of its scripts meanwhile.
 */
export async function watchHeld(tab, address, gate) {
  const errors = [];
  let open = 0;
  tab.on('pageerror', (err) => errors.push(String(err.message ?? err).split('\n')[0]));
  tab.on('dialog', (dialog) => dialog.dismiss().catch(() => {})); // the flow may have answered it
  tab.on('request', (request) => (open += isData(request)));
  for (const end of ['requestfinished', 'requestfailed']) tab.on(end, (request) => (open -= isData(request)));
  await tab.goto(address, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  for (const until = Date.now() + SHOW_TIME; !gate.heldAt && Date.now() < until; ) await pause();
  if (!gate.heldAt) return { asked: false };
  let during;
  while (Date.now() - gate.heldAt < HOLD_TIME || !during) {
    during = (await look(tab)) ?? during;
    await pause();
  }
  const broke = [...errors];
  gate.release();
  let after = during;
  let last = Date.now();
  for (const until = Date.now() + SHOW_TIME; Date.now() < until; await pause()) {
    const now = await look(tab);
    if (!now) continue;
    if (open || now.lines.join('\n') !== after.lines.join('\n')) last = Date.now();
    after = now;
    if (Date.now() - last > QUIET_TIME) break;
  }
  return { asked: true, during, after, errors: broke };
}

/** Words that say that there is nothing, or that something went wrong. */
const NOTHING_THERE = /^(sorry, )?(no|none|nothing|empty|not found|there (is|are) (no|nothing)|there (isn|aren)['’]t|you (have no|have nothing|don['’]t have|haven['’]t)|(we )?(could not|couldn['’]t|can['’]t find)|kein|nichts|leer|aucun|rien|pas de|no hay|nada|sin|nessun|niente|nenhum|geen|niets|tidak ada|belum ada|kosong)(e|en|a|e[rs])?\b|\b(is|are) empty\b|\bnot found\b|\bno (results|data|items|entries|matches)\b|\b(something went wrong|failed to load)\b|ありません|没有|暂无|없습니다/i;
const NO_VALUE = /\b(null|undefined|NaN|Invalid Date)\b/;
const isZero = (line) => /\d/.test(line) && !/[1-9]/.test(line);
const withoutNumbers = (line) => line.replace(/\d+([.,]\d+)*/g, '0');

/** What is wrong with a page that waits for its data, as `{kind, text}`. */
export function judgeWait({ during, after, errors = [] }) {
  const later = new Set(after.lines);
  const numbers = new Set(after.lines.filter((line) => !isZero(line)).map(withoutNumbers));
  const gone = [...new Set(during.lines)].filter((line) => !later.has(line));
  const problems = [
    ...errors.slice(0, 1).map((text) => ({ kind: 'breaks', text })),
    ...gone.filter((line) => NO_VALUE.test(line)).map((text) => ({ kind: 'value', text })),
    ...gone.filter((line) => !NO_VALUE.test(line) && !LOADING.test(line) && (NOTHING_THERE.test(line) || (isZero(line) && numbers.has(withoutNumbers(line))))).map((text) => ({ kind: 'untrue', text })),
  ];
  if (problems.length) return problems;
  const says = during.signs > after.signs || during.lines.some((line) => !later.has(line) && (LOADING.test(line) || /(…|\.\.\.)$/.test(line)));
  const before = new Set(during.lines);
  const missing = after.lines.filter((line) => !before.has(line));
  if (says || missing.length < after.lines.length * MAIN_PART) return [];
  return [{ kind: during.lines.length || during.pictures ? 'silent' : 'blank' }];
}
