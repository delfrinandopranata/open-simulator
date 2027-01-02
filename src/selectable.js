/** What `assertSelectable` finds: texts that people cannot copy, or that bring something else along. */
const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
const HIDDEN = /[\u00ad\u200b\u200e\u200f\u2060\ufeff]/g;
const plain = (text) => words(text.replace(HIDDEN, ''));
const hasHidden = (text) => text.search(HIDDEN) >= 0;

/** Whether each line of a code begins with its number, or numbers stand alone between the lines. */
export function hasLineNumbers(text) {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const numbers = lines.map((line) => /^(\d{1,5})(?=\D|$)/.exec(line)?.[1]).filter(Boolean).map(Number);
  // A list of numbers is no code with line numbers, so something else has to stand there too.
  if (numbers.length < 3 || numbers.length < lines.length / 2 - 1 || lines.every((line) => /^\d+$/.test(line))) return false;
  return numbers.every((n, i) => !i || n === numbers[i - 1] + 1);
}

/** What is wrong with one of them, or undefined. */
function judge({ kind, text, isStopped, barrier, selected = '', copied = '' }) {
  if (barrier) return `cannot be selected, because ${barrier} has user-select: none`;
  if (isStopped) return 'cannot be selected, because a script of the page stops it';
  if (!words(copied)) return 'can be selected, but a script of the page stops copying it';
  if (kind !== 'text' && plain(copied) === plain(selected) && hasHidden(copied)) {
    return 'brings signs along that nobody sees, such as a soft hyphen or a space without width, so a form or a search that gets it does not know it';
  }
  if (kind === 'code' && hasLineNumbers(copied)) return 'brings the line numbers along. Give them user-select: none, or write them with CSS';
  const [all, own] = [plain(copied), plain(selected)];
  if (all !== own && all.includes(own)) return { adds: words(all.replace(own, ' ')) };
  if (all !== own) return { becomes: all };
  return undefined;
}

/** The problems, each once with an example and how many more there are. */
export function judgeSelectable(results) {
  const problems = new Map();
  for (const one of results) {
    const what = judge(one);
    if (!what) continue;
    const key = typeof what === 'string' ? what : what.adds ?? 'becomes';
    const known = problems.get(key);
    if (known) known.more++;
    else problems.set(key, { text: words(one.text), what, more: 0 });
  }
  return [...problems.values()];
}
