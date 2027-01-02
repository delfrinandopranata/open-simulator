const NUMBER = /\+?\(?\d[\d\s()./\u2010-\u2015-]{4,25}\d/g;
const MAIL = /[^\s@<>()[\],;:"]{1,64}@[^\s@<>()[\],;:"]{1,190}\.[a-z]{2,24}/gi;
/** What stands in templates until somebody fills in the real one. Where it shows, it can be a customer in a test, and people see it. */
const SAMPLE_MAIL = /@(.+\.)?(example\.(com|org|net)|(your|my)-?(domain|company|site|website|email|mail)\.\w+)$/i;
const SAMPLE_NUMBER = /^1?\d{3}55501\d\d$|^(\d{1,3})?(1234567890?|123456789|0?123456789)$|^(\d)\3{6,}$/;
/** From this many digits at the end on, two numbers are the same one, with or without the codes of a country and a town. */
const SAME = 7;

const readable = (text) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};
/** The digits that count: without the 0 that people leave out behind the code of a country, and without an extension. */
const digitsOf = (number) => number.replace(/\(0\)/g, '').split(/[,;pw]/i)[0].replace(/\D/g, '').replace(/^0+/, '');
const isSame = (a, b) => a.endsWith(b) || b.endsWith(a) || a.slice(-SAME) === b.slice(-SAME);
const numbersIn = (text) => (text.match(NUMBER) ?? []).filter((number) => number.replace(/\D/g, '').length >= SAME);

/** What is wrong with a link that calls `number` and shows `text`, or nothing. */
function wrongNumber(number, text) {
  if (!/\d/.test(number)) return 'calls nobody, as its address holds no number';
  if (/[^\d+*#().\s,;=pw/-]/i.test(number)) return `calls "${number}", which is no number`;
  if (/^(\+|00)/.test(number.trim()) && /\(0\)/.test(number)) return `calls "${number}" with the 0 in brackets, which nobody reaches from a mobile phone. Leave it out`;
  const shown = numbersIn(text);
  if (shown.length && !shown.some((one) => isSame(digitsOf(one), digitsOf(number)))) return `calls ${number}, another number than it shows`;
  return !shown.length && SAMPLE_NUMBER.test(digitsOf(number)) ? `calls ${number}, which looks like one from a template` : undefined;
}

function wrongMail(addresses, text) {
  const broken = addresses.find((one) => !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(one.endsWith('>') ? one.slice(one.lastIndexOf('<') + 1, -1) : one));
  if (broken !== undefined) return `writes to "${broken}", which is no mail address`;
  const shown = text.match(MAIL) ?? [];
  const has = (one) => addresses.some((address) => address.toLowerCase().includes(one.toLowerCase()));
  if (shown.length && !shown.some(has)) return `writes to ${addresses.join(', ')}, another address than it shows`;
  const sample = !shown.length && addresses.find((one) => SAMPLE_MAIL.test(one));
  return sample ? `writes to ${sample}, which looks like one from a template` : undefined;
}

/** What is wrong with the contact details of a page, each with the words that people see. */
export function judgeContacts({ links, texts }) {
  const wrong = [];
  let numbers = 0;
  let mails = 0;
  for (const { href, text, name } of links) {
    const say = (what) => what && wrong.push({ name: text || name || href, what });
    if (/^tel:/i.test(href)) {
      numbers++;
      say(wrongNumber(readable(href.slice(4)), text));
    } else if (/^mailto:/i.test(href)) {
      const [to, query = ''] = href.slice(7).split('?');
      const addresses = readable(to).split(/[,;]/).map((one) => one.trim()).filter(Boolean);
      // A button that shares a page by mail leaves it to people whom they write to.
      if (!addresses.length && query) continue;
      mails++;
      say(addresses.length ? wrongMail(addresses, text) : 'writes to nobody, as its address is empty');
    } else {
      const url = new URL(href, 'https://wa.me');
      const number = url.hostname === 'wa.me' ? readable(url.pathname.slice(1)) : (url.searchParams.get('phone') ?? '');
      // Without a number it shares something, and letters are a link that a company made.
      if (!/^[+\d\s()-]+$/.test(number)) continue;
      numbers++;
      say(/^0/.test(number) ? `opens WhatsApp with ${number}, which has no code of a country, so nobody is found. Write it as in wa.me/6281234567890` : wrongNumber(number, text)?.replace(/^calls/, 'opens WhatsApp with'));
    }
  }
  const linked = links.filter(({ href }) => !/^mailto:/i.test(href)).map(({ href }) => digitsOf(readable(href.replace(/^tel:/i, '').replace(/^.*(wa\.me\/|phone=)/, ''))));
  for (const number of new Set(texts.flatMap(numbersIn).filter((one) => one.startsWith('+')))) {
    if (!linked.some((one) => one && isSame(one, digitsOf(number)))) wrong.push({ name: number, what: 'is no link, so people with a phone have to copy it. Use <a href="tel:...">' });
  }
  const unique = wrong.filter((one, i) => wrong.findIndex((other) => other.name === one.name && other.what === one.what) === i);
  return { wrong: unique, numbers, mails };
}
