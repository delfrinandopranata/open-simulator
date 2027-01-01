/** Reads the first sheet of an Excel file, for the step `assertExports`. */
import { filesInZip } from './zip.js';

/** More than any sheet that people export, so that a small file cannot fill the memory. */
const MOST_BYTES = 200_000_000;
const SIGNS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
/** The number formats of Excel itself that stand for dates and times. */
const DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

const decode = (text) => text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, code, sign) => (sign ? (SIGNS[sign] ?? all) : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(code))));
const valueOf = (attributes, name) => attributes.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];
/** The elements of this name, each with its attributes and what is in it. None of those that are read here holds another of its name. */
function elements(xml, name) {
  const found = [];
  const open = `<${name}`;
  const close = `</${name}>`;
  for (let at = xml.indexOf(open); at >= 0; at = xml.indexOf(open, at)) {
    const start = at + open.length;
    const end = xml.indexOf('>', start);
    if (end < 0) break;
    at = end + 1;
    if (!/[\s/>]/.test(xml[start])) continue; // one whose name only begins like it
    const isEmpty = xml[end - 1] === '/';
    const last = isEmpty ? at : xml.indexOf(close, at);
    if (last < 0) break;
    found.push({ attributes: xml.slice(start, isEmpty ? end - 1 : end), inner: xml.slice(at, last) });
    at = last;
  }
  return found;
}
/** What stands in a cell. The reading aid of Japanese words, `rPh`, is none of it. */
const textIn = (xml) => {
  const own = xml.split('<rPh').map((part, i) => (i ? (part.split('</rPh>')[1] ?? '') : part)).join('');
  return elements(own, 't').map(({ inner }) => decode(inner)).join('');
};
const columnOf = (place) => [...place.match(/^[A-Z]+/)[0]].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;

/** The rows of the first sheet, as texts. `texts` holds the columns of each row whose cell is a text. Nothing if this is no Excel file. */
export function readWorkbook(content) {
  let files;
  try {
    files = new Map(filesInZip(content, MOST_BYTES).map((file) => [file.name, file.read]));
  } catch {
    return undefined; // a part of a file, for example
  }
  // Some programs write <x:row> for <row>.
  const read = (name) => files.get(name)?.().toString('utf8').replace(/<(\/?)\w{1,20}:(?=\w)/g, '<$1');
  const book = read('xl/workbook.xml');
  if (!book) return undefined;
  const [first] = elements(book, 'sheet').filter(({ attributes }) => !/state="(veryH|h)idden"/.test(attributes));
  const link = elements(read('xl/_rels/workbook.xml.rels') ?? '', 'Relationship').find(({ attributes }) => valueOf(attributes, 'Id') === valueOf(first?.attributes ?? '', '\\w+:id'));
  const place = valueOf(link?.attributes ?? '', 'Target')?.replace(/^\/?(xl\/)?/, 'xl/') ?? 'xl/worksheets/sheet1.xml';
  const sheet = read(place);
  if (sheet === undefined) return undefined;
  const shared = elements(read('xl/sharedStrings.xml') ?? '', 'si').map(({ inner }) => textIn(inner));
  const styles = read('xl/styles.xml') ?? '';
  const own = new Map(elements(styles, 'numFmt').map(({ attributes }) => [Number(valueOf(attributes, 'numFmtId')), decode(valueOf(attributes, 'formatCode') ?? '')]));
  const isDate = (id) => DATE_FORMATS.has(id) || /[dy]/i.test((own.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''));
  const dated = elements(elements(styles, 'cellXfs')[0]?.inner ?? '', 'xf').map(({ attributes }) => isDate(Number(valueOf(attributes, 'numFmtId') ?? 0)));
  const since = /date1904="(1|true)"/.test(book) ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const records = elements(sheet, 'row').map(({ attributes, inner }, i) => {
    const cells = [];
    const texts = new Set();
    for (const { attributes: about, inner: held } of elements(inner, 'c')) {
      const at = valueOf(about, 'r') ? columnOf(valueOf(about, 'r')) : cells.length;
      const kind = valueOf(about, 't') ?? 'n';
      const value = decode(elements(held, 'v')[0]?.inner ?? '');
      let text = value;
      if (kind === 's') text = shared[Number(value)] ?? '';
      else if (kind === 'inlineStr') text = textIn(held);
      else if (kind === 'b') text = value === '1' ? 'TRUE' : 'FALSE';
      else if (kind === 'n' && value && dated[Number(valueOf(about, 's') ?? 0)]) text = new Date(since + Math.round(Number(value) * 86_400) * 1000).toISOString().replace('T00:00:00.000Z', '');
      else if (kind === 'n' && value) text = String(Number(value));
      if (/^(s|str|inlineStr)$/.test(kind)) texts.add(at);
      cells[at] = text;
    }
    return { line: Number(valueOf(attributes, 'r') ?? i + 1), cells: Array.from(cells, (cell) => cell ?? ''), texts };
  });
  return records.filter(({ cells }) => cells.some((cell) => cell.trim()));
}
