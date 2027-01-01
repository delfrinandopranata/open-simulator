/** A table in a file: the rows that `each` in a flow names, as `[{email: 'ada@example.com'}]`. */
import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { UsageError } from './errors.js';

/** The cells of a CSV text by line, as RFC 4180 writes them. A cell in quotes can hold the separator, quotes and line breaks. */
function cellsOf(text, separator) {
  const lines = [[]];
  let cell = '';
  let isQuoted = false;
  const end = () => {
    lines.at(-1).push(cell);
    cell = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (isQuoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else isQuoted = false;
    } else if (c === '"' && cell === '') isQuoted = true;
    else if (c === separator) end();
    else if (c === '\n') {
      end();
      lines.push([]);
    } else cell += c;
  }
  if (isQuoted) throw new UsageError('a quote is not closed');
  end();
  return lines.filter((cells) => cells.some((one) => one.trim()));
}

function fromCsv(source) {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  // Excel writes a semicolon where a comma is part of numbers.
  const [first] = text.trimStart().split('\n');
  const separator = [',', ';', '\t'].map((c) => ({ c, count: first.split(c).length })).sort((a, b) => b.count - a.count)[0].c;
  const [names = [], ...lines] = cellsOf(text, separator);
  const columns = names.map((name) => name.trim());
  const twice = columns.find((name, i) => columns.indexOf(name) !== i);
  if (twice !== undefined) throw new UsageError(`two columns are called "${twice}"`);
  return lines.map((cells, i) => {
    if (cells.length !== columns.length) throw new UsageError(`row ${i + 1} has ${cells.length} cells, and the first line names ${columns.length} columns`);
    return Object.fromEntries(columns.map((name, at) => [name, cells[at]]));
  });
}

/** Read the rows of a .csv, .yaml or .json file. */
export function readRows(file) {
  if (!/\.(csv|ya?ml|json)$/i.test(file)) throw new UsageError(`each needs a list of values or a file with them, such as people.csv, not "${file}"`);
  if (!existsSync(file)) throw new UsageError(`each needs a file that is not there: ${file} (looked in ${process.cwd()})`);
  const text = readFileSync(file, 'utf8');
  try {
    return /\.csv$/i.test(file) ? fromCsv(text) : parse(text, { maxAliasCount: 20 });
  } catch (err) {
    throw new UsageError(`${file}: ${err instanceof UsageError ? err.message : 'this is not valid YAML or JSON'}`, { cause: err });
  }
}
