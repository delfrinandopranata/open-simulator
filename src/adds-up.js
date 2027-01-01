/** Whether a total is the sum of its amounts, for the step `assertAddsUp`. */

const CURRENCY = String.raw`(?:\p{Sc}|[A-Z]{1,2}\p{Sc}|\b[A-Z]{3}\b|Rp\.?|kr\.?|zł|Kč|Ft|lei|₫)`;
const AMOUNT = new RegExp(String.raw`(?<![\p{L}\d.,])([-−–(]?)\s?(${CURRENCY})?\s?([-−–]?)(\d(?:[\d.,'’\u00a0\u202f]|\s(?=\d{3}(?!\d)))*)\s?(%|${CURRENCY}(?!\d))?`, 'gu');
const NOTHING = /^(free|gratis|kostenlos|gratuit|gratuito|grátis|included|無料|免费|[-–—]+)$/i;
const MOST_SHOWN = 12;

const plain = (text) => text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

/** The amounts in a text, such as "2 × $4.50", without percentages and what stands in brackets after words. */
export function amountsIn(text) {
  const clean = text.replace(/\([^()]*\)/g, (part) => (!/\p{L}{2}|%/u.test(part) || new RegExp(`^\\([-−]?\\s?${CURRENCY}?\\s?\\d[\\d.,]*\\s?${CURRENCY}?\\)$`, 'u').test(part) ? part : ' '));
  // "Rp 5 Rp 8": what stands before the first amount does not stand behind it as well.
  const own = clean.replace(new RegExp(String.raw`(${CURRENCY}\s?\d[\d.,]*) (?=${CURRENCY}\s?\d)`, 'gu'), '$1 | ');
  return [...own.matchAll(AMOUNT)].filter((found) => found[5] !== '%').map((found) => {
    const digits = found[4].replace(/(?<![.,'’\s])[.,'’\s]+$/, '');
    // "10 - 5" is no negative number, and "(5)" is one.
    const isNegative = /[-−(]/.test(found[1] === '(' && !own.slice(found.index).match(/^\([^)]*\)/) ? found[3] : found[1] + found[3]);
    const [before, behind] = found[2] ? [`${found[2]}${/\p{L}\.?$/u.test(found[2]) ? ' ' : ''}`, ''] : ['', found[5] ? ` ${found[5]}` : ''];
    return { shown: `${isNegative ? '-' : ''}${before}${digits}${behind}`, digits, isNegative, currency: found[2] ?? found[5] };
  });
}

/** What the digits stand for with this sign before the decimals, or nothing if they cannot be read so. */
export function valueWith({ digits, isNegative }, point) {
  const other = point === '.' ? ',' : '.';
  const [whole, ...rest] = digits.replace(/['’\s]/g, '').split(point);
  if (rest.length > 1 || rest[0]?.includes(other)) return undefined;
  if (whole.includes(other) && !(other === ',' ? /^\d{1,3}(,\d{2,3})*,\d{3}$/ : /^\d{1,3}(\.\d{3})+$/).test(whole)) return undefined;
  const number = Number(`${whole.replaceAll(other, '')}.${rest[0] || 0}`);
  return { number: isNegative ? -number : number, decimals: rest[0]?.length ?? 0 };
}

const middle = ({ y, height }) => y + height / 2;
const isOnLine = (a, b) => (middle(a) > b.y && middle(a) < b.y + b.height) || (middle(b) > a.y && middle(b) < a.y + a.height);
const overlap = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);

/** The texts that name something, best first: all of the text, then its start, then a part of it. */
function named(texts, name) {
  const want = plain(name).replace(/:$/, '');
  const own = (text) => plain(text).replace(/:$/, '').trim();
  // "Total (3 items)" and "Total: $12" are named so as well.
  const start = (text) => own(text.split(/[(:]/)[0]);
  const label = (text) => own(amountsIn(text).length ? text.split(/[\d\p{Sc}(:]/u)[0] : text);
  const edge = (text) => text.startsWith(want) && !/[\p{L}\p{N}]/u.test(text.slice(want.length, want.length + 1));
  for (const fits of [(text) => own(text) === want, (text) => start(text) === want || label(text) === want, (text) => edge(plain(text)), (text) => plain(text).split(/[^\p{L}\p{N}]+/u).join(' ').includes(` ${want}`)]) {
    const found = texts.filter(({ text, isField }) => !isField && fits(text));
    if (found.length) return found;
  }
  return [];
}

/** The amount that a label names: in its own text, beside it, or below it. `column` is where it has to stand if a line holds several. */
function amountOf(texts, label, { column, isLeftwards }) {
  const inside = amountsIn(label.text);
  const priced = inside.findLast(({ currency }) => currency);
  if (priced) return priced;
  const beside = texts.filter((one) => one !== label && isOnLine(one, label) && one.table === label.table && (isLeftwards ? one.x < label.x : one.x > label.x)).sort((a, b) => (isLeftwards ? b.x - a.x : a.x - b.x));
  const amounts = beside.flatMap((one) => amountsIn(one.text).map((amount) => ({ ...amount, at: one })));
  const inColumn = column && amounts.findLast(({ at }) => overlap(at, column) > 0);
  if (inColumn) return inColumn;
  const [under] = texts.filter((one) => one !== label && overlap(one, label) > 0 && one.y >= label.y + label.height - 2 && one.y < label.y + 3 * label.height).sort((a, b) => a.y - b.y);
  const below = under && amountsIn(under.text).at(-1);
  const gapTo = (one) => Math.max(one.x - label.x - label.width, label.x - one.x - one.width);
  // In a row of figures, each with its name above it, what stands far beside the name belongs to another.
  if (below && under.text.length <= below.shown.length + 2 && !(amounts.length && gapTo(amounts[0].at) < 4 * label.height)) return below;
  if (amounts.length) return amounts.find(({ currency }) => currency) ?? amounts[0];
  if (beside.length && NOTHING.test(beside[0].text)) return { shown: beside[0].text, digits: '0' };
  if (inside.length) return inside.at(-1);
  // Some lists have the amounts first.
  const [before] = texts.filter((one) => one !== label && isOnLine(one, label) && one.table === label.table && gapTo(one) >= 0 && gapTo(one) < 3 * label.height && amountsIn(one.text).length).sort((a, b) => gapTo(a) - gapTo(b));
  return before ? amountsIn(before.text).at(-1) : below;
}

/** The amounts below the head of a column, from top to bottom, with the texts that they stand in. */
function columnBelow(texts, head, end) {
  const heads = texts.filter((one) => one !== head && isOnLine(one, head) && one.table === head.table);
  const isIn = (one) => overlap(one, head) > 0 && !heads.some((other) => overlap(one, other) > overlap(one, head));
  const isPast = (one) => end && end.y >= head.y + head.height - 1 && (one.y >= end.y - 1 || isOnLine(one, end));
  return texts
    .filter((one) => one.table === head.table && !one.isHead && !one.isFoot && one.y >= head.y + head.height - 2 && !isPast(one) && isIn(one))
    .map((at) => ({ at, amount: amountsIn(at.text).at(-1) }))
    .filter(({ amount }) => amount)
    // A cell can hold the price of one piece as well, in a line of its own.
    .filter(({ at, amount }, i, all) => !all.some((other, j) => other.at.x === at.x && other.at.y === at.y && (amount.currency ? j > i && other.amount.currency : j > i || other.amount.currency)))
    .sort((a, b) => a.at.y - b.at.y);
}

/**
 * What stands on the page for this step: the `total` and its `parts`, or `lacks`, what was not found.
 * `texts` are those of `textsNow`.
 */
export function partsOfSum({ texts, named: wanted, isLeftwards }, { text, of, minus = [], times }) {
  const total = (column) => {
    // The head of a column can have the same name, and a sum stands at the end.
    const labels = named(texts, text).filter((one) => one !== column);
    const label = labels.filter(({ isHead }) => !isHead).at(-1) ?? labels.at(-1);
    return { label, amount: label && amountOf(texts, label, { column, isLeftwards }) };
  };
  const single = (name) => {
    // The same name can stand elsewhere too, so the one closest to the total is meant.
    const far = (one) => Math.hypot(one.x - sum.label.x, one.y - sum.label.y);
    const labels = named(texts, name).filter((one) => one !== sum.label).sort((a, b) => a.isHead - b.isHead || far(a) - far(b));
    const [label] = labels;
    return { name, label, amount: label && amountOf(texts, label, { isLeftwards }) };
  };
  const lack = ({ name, label }) => (label ? `no amount stands beside "${name}"` : `"${name}" is not on the page`);
  let head;
  const parts = [];
  if (typeof of === 'string') {
    const heads = named(texts, of);
    head = heads.find(({ isHead }) => isHead) ?? heads[0];
    if (!head) return { lacks: `no column "${of}" is on the page` };
  }
  const sum = total(head);
  if (!sum.amount) return { lacks: lack({ name: text, label: sum.label }) };
  if (head) {
    const cells = columnBelow(texts, head, sum.label);
    if (!cells.length) return { lacks: `no amount stands below "${of}"` };
    let counts;
    if (times) {
      const other = named(texts, times).find((one) => one.table === head.table && isOnLine(one, head));
      if (!other) return { lacks: `no column "${times}" stands beside "${of}"` };
      counts = columnBelow(texts, other, sum.label);
    }
    for (const { at, amount } of cells) {
      const count = counts?.find((one) => isOnLine(one.at, at))?.amount;
      if (times && !count) return { lacks: `no number stands below "${times}" beside ${amount.shown}` };
      parts.push({ amount, times: count });
    }
  } else if (Array.isArray(of)) {
    for (const name of of) {
      const part = single(name);
      if (!part.amount) return { lacks: lack(part) };
      parts.push(part);
    }
  } else {
    const entries = new Map();
    // A total can be a line of the list itself, below its entries or above them.
    const end = sum.label.entry;
    for (const one of texts) {
      if (one.entry === undefined || one.entry === end || (end !== undefined && one.entry > end !== wanted > end)) continue;
      const amount = amountsIn(one.text).at(-1);
      const before = entries.get(one.entry);
      // Its price, and not how many are left.
      if (amount && (amount.currency || !before?.currency)) entries.set(one.entry, amount);
    }
    if (!entries.size) return { lacks: `no list with "${of.list}" and amounts is on the page` };
    for (const amount of entries.values()) parts.push({ amount });
  }
  for (const name of minus) {
    const part = single(name);
    if (!part.amount) return { lacks: lack(part) };
    parts.push({ ...part, amount: { ...part.amount, isNegative: true, shown: part.amount.isNegative ? part.amount.shown : `-${part.amount.shown}` } });
  }
  return { total: sum.amount, parts };
}

/** Whether the parts give the total. `offBy` is how much it may differ. */
export function judgeSum({ total, parts }, language, offBy = 0) {
  let first = '.';
  try {
    first = new Intl.NumberFormat(language).formatToParts(1.5).find(({ type }) => type === 'decimal').value === ',' ? ',' : '.';
  } catch {
    // a page can name a language that does not exist
  }
  const all = [total, ...parts.flatMap(({ amount, times }) => (times ? [amount, times] : [amount]))];
  const currencies = new Set([total, ...parts.map(({ amount }) => amount)].map(({ currency }) => currency?.replace(/\.$/, '')).filter(Boolean));
  // "USD 5" and "$5" can be the same.
  const kinds = [...currencies].filter((one) => /\p{Sc}/u.test(one));
  const codes = [...currencies].filter((one) => !/\p{Sc}/u.test(one));
  const mixed = [kinds, codes].find((some) => some.length > 1) ?? [];
  const show = (number, decimals, point) => {
    const [whole, rest] = number.toFixed(decimals).split('.');
    return `${whole.replace(/\B(?=(\d{3})+$)/g, point === '.' ? ',' : '.')}${rest ? point + rest : ''}`;
  };
  const readings = [first, first === '.' ? ',' : '.'].flatMap((point) => {
    const values = new Map(all.map((amount) => [amount, valueWith(amount, point)]));
    if ([...values.values()].includes(undefined)) return [];
    const decimals = Math.max(...[total, ...parts.map(({ amount }) => amount)].map((amount) => values.get(amount).decimals));
    // Counted in the smallest coin, since 0.1 + 0.2 is not 0.3 for a computer.
    const unit = 10 ** decimals;
    const sum = parts.reduce((so, { amount, times }) => so + Math.round(values.get(amount).number * (times ? values.get(times).number : 1) * unit), 0);
    const off = Math.round(values.get(total).number * unit) - sum;
    return [{ sum: show(sum / unit, decimals, point), off: show(Math.abs(off) / unit, decimals, point), isMore: off > 0, isRight: Math.abs(off) <= Math.round(offBy * unit), isRounding: off !== 0 && Math.abs(off) <= parts.length / 2 && decimals > 0 }];
  });
  return { currencies: mixed, ...(readings.find(({ isRight }) => isRight) ?? readings[0]) };
}

/** The sum as a person would write it down. */
export function written(parts) {
  const shown = parts.map(({ amount, times }) => `${amount.shown}${times ? ` × ${times.shown}` : ''}`);
  const some = shown.length > MOST_SHOWN ? [...shown.slice(0, MOST_SHOWN - 1), `${shown.length - MOST_SHOWN + 1} more`] : shown;
  return some.join(' + ').replaceAll('+ -', '- ');
}

const TOTAL = /^(grand |order |cart |estimated |invoice )?(total|subtotal|sub-total|sum)( due| price| amount| cost)?$|^(amount|balance) due$|^(gesamt|gesamtsumme|gesamtbetrag|summe|zwischensumme)$|^(sous-)?total( ttc| ht)?$|^(importe )?total$|^(total (harga|belanja|bayar)|jumlah)$|^(totaal|subtotaal|totale|totalt|summa)$|^(合計|小計|总计|小计|합계)$/i;
/** What shops take off, which many write without a minus. */
const TAKEN_OFF = /discount|coupon|voucher|promo|savings|gift card|rabatt|gutschein|remise|réduction|descuento|desconto|sconto|korting|diskon|割引|折扣|할인/i;
/** More lines than this above a total are no summary. */
const MOST_LINES = 6;

/** The sums that are right on this page today, as fields of the step: each total that a column, or the lines right above it, add up to. */
export function sumsIn(look) {
  const { texts, language } = look;
  const nameOf = (text) => text.split(/[(:]/)[0].trim();
  const isRight = (step) => {
    const { lacks, total, parts } = partsOfSum(look, step);
    if (lacks || parts.length < 2) return false;
    const judged = judgeSum({ total, parts }, language);
    // Zeros add up to zero whatever they stand for.
    return Boolean(judged.isRight) && !judged.currencies.length && /[1-9]/.test(total.digits) && parts.filter(({ amount }) => /[1-9]/.test(amount.digits)).length > 1;
  };
  const totals = [...new Set(texts.filter(({ isField, isHead }) => !isField && !isHead).map(({ text }) => nameOf(text)).filter((text) => TOTAL.test(text)))];
  const heads = [...new Set(texts.filter(({ isHead, text }) => isHead && text.length <= 40).map(({ text }) => text))];
  return totals.flatMap((text) => {
    const label = named(texts, text).filter(({ isHead }) => !isHead).at(-1);
    if (!label) return [];
    // "3" below "Quantity" can be right as well, but the money matters more.
    const columns = heads.flatMap((of) => [{ text, of }, ...heads.filter((times) => times !== of).map((times) => ({ text, of, times }))]).filter(isRight);
    const isMoney = (step) => Boolean(partsOfSum(look, step).total.currency);
    const column = columns.find((step) => isMoney(step) && !step.times) ?? columns.find(isMoney) ?? columns.find((step) => !step.times) ?? columns[0];
    if (column) return [column];
    // "Subtotal", "Shipping" and "Tax" begin at the same place as "Total", right above it.
    const lines = texts.filter((one) => !one.isField && !one.isHead && one !== label && one.y < label.y && Math.abs(one.x - label.x) < 3 && /\p{L}/u.test(one.text)).sort((a, b) => b.y - a.y).slice(0, MOST_LINES).map((one) => nameOf(one.text)).filter(Boolean);
    for (let i = 2; i <= lines.length; i++) {
      const names = lines.slice(0, i).reverse();
      if (new Set(names).size < names.length) break;
      const minus = names.filter((name) => TAKEN_OFF.test(name));
      const of = names.filter((name) => !minus.includes(name));
      const step = [{ text, of: names }, ...(minus.length && of.length ? [{ text, of, minus }] : [])].find(isRight);
      if (step) return [step];
    }
    return [];
  });
}
