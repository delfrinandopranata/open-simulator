/** Whether a CSV or Excel file holds what a table on the page shows, for the step `assertExports`. */
import { numberIn } from './order.js';
import { readWorkbook } from './workbook.js';
import { dayAs, monthsIn } from './same-day.js';

const DAY = 86_400_000;
/** The share of a column's values that have to be the same before a file's column counts as the one on the page. */
const ENOUGH = 0.6;

const words = (text) => text.replace(/\s+/g, ' ').trim();
const plain = (text) => words(text).toLowerCase().replace(/[_-]/g, ' ');

/** The text of a file, and whether a spreadsheet can tell how it is written. */
export function readText(content) {
  if (content[0] === 0xff && content[1] === 0xfe) return { text: content.subarray(2).toString('utf16le'), isMarked: true };
  const isMarked = content[0] === 0xef && content[1] === 0xbb && content[2] === 0xbf;
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(content), isMarked };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(content), isOld: true };
  }
}

/** The lines of a CSV file with their cells. `open` is the line of a quote that never ends. */
export function readCsv(text, mark) {
  const records = [];
  let cells = [];
  let cell = '';
  let line = 1;
  let start = 1;
  let quoted = 0;
  const endCell = () => { cells.push(cell); cell = ''; };
  const endLine = () => { endCell(); if (cells.some((one) => one.trim())) records.push({ line: start, cells }); cells = []; };
  for (let i = 0; i < text.length; i++) {
    const letter = text[i];
    if (letter === '\n') line++;
    if (quoted) {
      if (letter !== '"') cell += letter;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = 0;
    } else if (letter === '"' && !cell) quoted = line;
    else if (letter === mark) endCell();
    else if (letter === '\n') { endLine(); start = line; } else if (letter !== '\r') cell += letter;
  }
  if (cell || cells.length) endLine();
  return { records, ...(quoted && { open: quoted }) };
}

/** What parts the cells: the sign that the first lines have most of, outside of quotes. */
function markOf(text) {
  const said = text.match(/^sep=(.)\r?\n/i);
  if (said) return { mark: said[1], rest: text.slice(said[0].length) };
  const start = text.slice(0, 20_000).replace(/"[^"]*"/g, '');
  const lines = start.split('\n').slice(0, 10);
  const countOf = (mark) => lines.reduce((sum, line) => sum + line.split(mark).length - 1, 0);
  const [mark] = [',', ';', '\t', '|'].map((one) => [one, countOf(one)]).sort((a, b) => b[1] - a[1])[0];
  return { mark, rest: text };
}

const decimals = (text) => text.match(/[.,](\d+)\D*$/)?.[1].length ?? 0;

/** Without the sign that keeps a spreadsheet from running a cell as a formula. */
const unguarded = (text) => text.replace(/^['\t](?=[=@+-])/, '');

/** Compares a cell of the page with one of the file, which mostly holds the bare value. */
function comparer(language) {
  const months = monthsIn(new Set([language, 'en']));
  const known = new Map();
  const read = (text) => {
    if (!known.has(text)) {
      const numbers = ['.', ','].map((point) => numberIn(words(text), point)).filter(Boolean);
      const isDate = /\d{1,4}\s?[./\-年]\s?\d{1,2}\s?[./\-月]\s?\d{1,4}/.test(text) || (/\p{L}{3}/u.test(text) && /\d/.test(text));
      const days = isDate && text.length < 60 ? ['dmy', 'mdy'].map((way) => dayAs(text, months, way)).filter((day) => day !== undefined) : [];
      known.set(text, { plain: plain(text), numbers, days, hasTime: /\d:\d\d/.test(text), isCode: /^0\d+$/.test(text.trim()) });
    }
    return known.get(text);
  };
  const isSameLine = (shown, held) => {
    const [a, b] = [read(shown), read(unguarded(held))];
    if (a.plain === b.plain) return true;
    if (a.isCode) return false; // 00123 is a code, and not 123
    const rounded = (one, other) => Math.abs(one - other) <= 0.5000001 * 10 ** -decimals(words(shown));
    if (a.numbers.some(({ number, unit }) => b.numbers.some((other) => rounded(number, other.number) || (unit === '%' && rounded(number, other.number * 100))))) return true;
    // The page shows a time in the place where somebody is.
    return a.days.some((day) => b.days.some((other) => Math.abs(day - other) <= (b.hasTime ? DAY : 0)));
  };
  const isSame = (shown, held) => isSameLine(shown, held) || (shown.includes('\n') && shown.split('\n').some((line) => line.trim() && isSameLine(line, held)));
  const isLoose = (text) => read(text).numbers.length > 0 || read(text).days.length > 0;
  return {
    isSame,
    /** Tells quickly whether one of many cells is the same: only numbers and dates can be written in several ways. */
    oneOf: (cells) => {
      const exact = new Set(cells.map((cell) => plain(unguarded(cell))));
      const loose = cells.filter(isLoose);
      return (shown) => [shown, ...shown.split('\n')].some((line) => line.trim() && (exact.has(plain(line)) || (isLoose(line) && loose.some((cell) => isSameLine(line, cell)))));
    },
    /** What people add up, and no number that is a name, such as 00123 or a year. */
    isAmount: (shown) => read(shown).numbers.length > 0 && !read(shown).isCode && /\p{Sc}|\d[.,]\d/u.test(shown),
    // 1.2K and "3 days ago" stand for a value that nobody can tell from them.
    isVague: (shown) => !shown || /(…|\.\.\.)$/.test(shown) || /\bago$/i.test(shown) || read(shown).numbers.some(({ unit }) => /^\p{L}/u.test(unit)),
  };
}

const mangled = (text) => new TextDecoder('windows-1252').decode(Buffer.from(text));
const escaped = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** The ways in which a program can break a text on its way into the file. */
const changes = (text) => [{ why: 'mangled', text, as: mangled(text) }, { why: 'escaped', text, as: escaped(text) }].filter(({ as }) => as !== text);

/** Which column of the file is which on the page: first by its head, and else by its values. */
function pairColumns({ head, rows }, records, oneOf) {
  const names = records[0].cells.map(plain);
  const width = Math.max(...rows.map((row) => row.length));
  const columns = names.map((_, at) => oneOf([...new Set(records.map(({ cells }) => cells[at] ?? ''))].filter(Boolean)));
  const share = (column, at) => {
    const values = [...new Set(rows.map((row) => row[column]).filter(Boolean))].slice(0, 30);
    return values.length ? values.filter(columns[at]).length / values.length : 0;
  };
  const pairs = [];
  for (let column = 0; column < width; column++) {
    const values = new Set(rows.map((row) => row[column]).filter(Boolean)).size;
    if (!values) continue;
    const named = head[column] ? names.indexOf(plain(head[column])) : -1;
    const options = named >= 0 ? [named] : names.map((_, at) => at);
    const [best] = options.map((at) => ({ column, at, values, share: share(column, at), isNamed: named >= 0 })).sort((a, b) => b.share - a.share);
    if (best && best.share > 0) pairs.push(best);
  }
  return pairs;
}

/** The lines of the file, or what keeps anybody from reading them. */
function readFile(content) {
  if (content.subarray(0, 2).toString() === 'PK') {
    const records = readWorkbook(content);
    return records ? { records, isBook: true } : { isOther: true };
  }
  const { text, isMarked, isOld } = readText(content);
  if (/^\s*<(!doctype|html)\b/i.test(text)) return { problems: [{ why: 'page' }] };
  if (/^(%PDF|\{|\[)/.test(text) || text.includes('\0')) return { isOther: true };
  const { mark, rest } = markOf(text);
  const { records, open } = readCsv(rest.replace(/^\uFEFF/, ''), mark);
  if (open) return { problems: [{ why: 'open', line: open }] };
  const foreign = text.match(/[^\s",;|]*[^\x00-\x7f\uFEFF][^\s",;|]*/)?.[0];
  const signs = isOld ? { why: 'old', text: foreign } : foreign && !isMarked && { why: 'unmarked', text: foreign, as: mangled(foreign) };
  return { records, mark, signs };
}

/** What is wrong with the file, compared with what the page shows. `read` is how many rows it holds. */
export function judgeExport({ name, content }, { tables, hasMore, total, language }) {
  const { records, mark, signs, isBook, ...unread } = readFile(content);
  if (!records) return unread;
  const problems = [];
  const { isSame, oneOf, isVague, isAmount } = comparer(language);

  // Some files begin with a title, so the head is the line that holds most of the page's heads.
  const heads = new Set(tables.flatMap(({ head }) => head).filter(Boolean).map(plain));
  const known = records.slice(0, 10).map(({ cells }) => cells.filter((cell) => heads.has(plain(cell))).length);
  const most = Math.max(0, ...known);
  const first = most > 1 ? known.indexOf(most) : 0;
  const lines = records.slice(first);
  const body = lines.slice(1);
  if (!lines.length || !body.length) return { problems: [{ why: 'empty' }], read: 0 };
  const width = lines[0].cells.length;
  const torn = isBook ? [] : body.filter(({ cells }) => cells.slice(width).some((cell) => cell.trim()));
  if (torn.length) problems.push({ why: 'torn', line: torn[0].line, cells: torn[0].cells.length, width, count: torn.length, mark });

  // A text in an Excel file is never run.
  const runs = isBook ? [] : body.flatMap(({ line, cells }) => cells.filter((cell) => /^[=@]/.test(cell) || /^[-+].*[(!|]/.test(cell)).map((cell) => ({ line, cell })));
  if (runs.length) problems.push({ why: 'formula', ...runs[0], count: runs.length });

  if (signs) problems.push(signs);

  const whole = body.filter((one) => !torn.includes(one));
  const fits = tables.map((table) => {
    const pairs = whole.length ? pairColumns(table, [lines[0], ...whole], oneOf) : [];
    return { ...table, pairs, score: pairs.reduce((sum, { share, values }) => sum + share * values, 0) };
  }).sort((a, b) => b.score - a.score);
  const [table] = fits;
  if (!table) return { problems, read: body.length };
  // The column that tells the rows apart best.
  const [key] = table.pairs.filter(({ share }) => share >= ENOUGH).sort((a, b) => b.share * b.values - a.share * a.values);
  if (!key) return { problems: torn.length ? problems : [...problems, { why: 'other' }], read: body.length };

  const rows = table.rows.filter((row) => row[key.column] && !isVague(row[key.column]));
  const held = (row) => whole.filter(({ cells }) => isSame(row[key.column], cells[key.at] ?? ''));
  const columns = table.pairs.filter((pair) => pair !== key);
  const found = rows.map((row) => {
    const options = held(row).map(({ line, cells, texts }) => ({ line, cells, texts, same: columns.filter(({ column, at }) => isSame(row[column] ?? '', cells[at] ?? '')).length }));
    return { row, best: options.sort((a, b) => b.same - a.same)[0] };
  });
  const missing = [];
  for (const { row } of found.filter(({ best }) => !best)) {
    const shown = row[key.column];
    const changed = changes(shown).find(({ as }) => whole.some(({ cells }) => words(cells[key.at] ?? '') === words(as)));
    if (changed) problems.push(changed);
    else if (!torn.some(({ cells }) => cells.join(mark).includes(words(shown)) || isSame(shown, cells[key.at] ?? ''))) missing.push(shown);
  }
  if (missing.length) problems.push({ why: 'missing', texts: missing, of: rows.length });
  for (const { column, at } of isBook ? columns : []) {
    const both = found.filter(({ row, best }) => best && row[column] && best.cells[at]);
    const texted = both.filter(({ best }) => best.texts.has(at));
    if (texted.length > 0 && both.every(({ row }) => isAmount(row[column]))) problems.push({ why: 'text', head: table.head[column] || lines[0].cells[at], as: texted[0].best.cells[at], count: texted.length });
  }
  for (const { column, at } of columns) {
    const both = found.filter(({ row, best }) => best && row[column] && !isVague(row[column]));
    const wrong = both.filter(({ row, best }) => !isSame(row[column], best.cells[at] ?? ''));
    // A column with other values all along is another one, or shows them in a way of its own.
    if (!wrong.length || wrong.length > both.length * (1 - ENOUGH)) continue;
    const [{ row, best }] = wrong;
    const as = words(best.cells[at] ?? '');
    problems.push(changes(row[column]).find((one) => words(one.as) === as) ?? { why: 'differs', row: row[key.column], head: table.head[column] || lines[0].cells[at], text: row[column], as, count: wrong.length });
  }
  if (!missing.length && body.length <= table.rows.length && hasMore) problems.push({ why: 'page only', count: body.length });
  else if (total > table.rows.length && body.length < total) problems.push({ why: 'fewer', count: body.length, total });
  if (!(isBook ? /\.xls[xm]$/i : /\.(csv|tsv|tab|txt)$/i).test(name)) problems.push({ why: 'name', end: isBook ? '.xlsx' : '.csv' });
  return { problems, read: body.length, shown: rows.length };
}
