/** What keeps people from reading a mail in their mail program, for the step `assertMailReads`. */
import { slipIn } from './slips.js';

/** Gmail cuts a mail off after so many bytes, and leaves out a <style> block with more letters than that. */
const MOST_BYTES = 102 * 1024;
const MOST_STYLE = 8192;
/** How wide the screen of a small phone is, in pixels. */
export const PHONE_WIDTH = 375;

/** Runs in the page of a mail: what its links, pictures and styles are. It brings all that it needs. */
export function readParts() {
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const isShown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const tag = (el) => `<${el.localName}${el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : ''}>`;
  const all = [...document.body.querySelectorAll('*')].filter(isShown);
  const nameOf = (el) => words(el.innerText) || words(el.getAttribute('aria-label')) || [...el.querySelectorAll('img')].map((img) => words(img.alt)).filter(Boolean).join(' ');
  return {
    links: all.filter((el) => el.matches('a[href], a:not([name]):not([id])')).map((el) => ({ name: nameOf(el), href: el.getAttribute('href') })),
    pictures: all.filter((el) => el.matches('img')).map((el) => {
      const { width, height } = el.getBoundingClientRect();
      // A picture of one point only tells the sender that the mail was opened.
      const isTiny = [el.getAttribute('width') ?? width, el.getAttribute('height') ?? height].every((size) => parseFloat(size) <= 2);
      return { src: el.getAttribute('src') ?? '', alt: el.getAttribute('alt'), isTiny, isAlone: Boolean(el.closest('a[href]')) && !nameOf(el.closest('a[href]')) };
    }),
    drawings: all.filter((el) => el.matches('svg')).length,
    styles: [...document.querySelectorAll('style')].map((el) => el.textContent.length),
    sheets: [...document.querySelectorAll('link[rel~="stylesheet" i][href]')].map((el) => el.getAttribute('href')).filter((href) => !/^https:\/\/(fonts\.googleapis\.com|use\.typekit\.net|fonts\.bunny\.net)\//.test(href)),
    grids: all.filter((el) => /grid$/.test(getComputedStyle(el).display) && el.children.length > 1 && words(el.innerText)).map((el) => ({ tag: tag(el), text: words(el.innerText) })),
    placed: all.filter((el) => /^(absolute|fixed)$/.test(getComputedStyle(el).position) && words(el.innerText) && el.getBoundingClientRect().width > 2).map((el) => ({ tag: tag(el), text: words(el.innerText) })),
    lines: words(document.body.innerText) ? document.body.innerText.split('\n').map(words).filter(Boolean) : [],
    width: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    widest: all.filter((el) => el.getBoundingClientRect().right > innerWidth + 8).map((el) => ({ tag: tag(el), width: Math.round(el.getBoundingClientRect().width) })).sort((a, b) => b.width - a.width)[0],
  };
}

const isLocal = (host) => /^(localhost|127(\.\d{1,3}){3}|\[::1\]|0\.0\.0\.0)$/.test(host) || host.endsWith('.localhost');

/** The local servers that links and pictures of a mail lead to, as `{host, port}`. */
export function localServers({ links, pictures }) {
  const found = new Map();
  for (const address of [...links.map(({ href }) => href), ...pictures.map(({ src }) => src)]) {
    if (!/^https?:/i.test(address ?? '') || !URL.canParse(address)) continue;
    const { host, hostname, port, protocol } = new URL(address);
    if (isLocal(hostname)) found.set(host, { host, port: Number(port) || (protocol === 'https:' ? 443 : 80) });
  }
  return [...found.values()];
}

/**
 * What is wrong with a mail, as lines. `html` is what the app sent, `parts` what `readParts` found, and `silent` the local servers that do not
 * answer. `say` shortens and cleans a text of the mail.
 */
export function judgeMail({ subject, from, html, parts, silent = [] }, say) {
  const { links, pictures, drawings, styles, sheets, grids, placed, lines, width, widest } = parts;
  const problems = [];
  const add = (line) => problems.includes(line) || problems.push(line);
  if (!subject.trim()) add('it has no subject');
  if (!from.trim()) add('it does not say who sent it');
  const slip = (text) => {
    const { part, why } = slipIn(text) ?? {};
    return part && `${say(text)}: ${why}`;
  };
  if (slip(subject)) add(`the subject ${slip(subject)}`);
  for (const line of lines) if (slip(line)) add(slip(line));
  if (!lines.length && !pictures.length) add('it is empty');

  const nameOf = ({ name, href }) => (name ? `the link ${say(name)}` : `a link to ${say(href || 'nowhere')}`);
  for (const link of links) {
    const href = (link.href ?? '').trim();
    if (!href || href === '#') add(`${nameOf(link)} leads nowhere`);
    else if (!/^([a-z][a-z\d+.-]*:|\/\/|#)/i.test(href)) add(`${nameOf(link)} leads to ${say(href)}, and in a mail nobody knows on which site that is. Write the whole address, beginning with https://`);
    else if (/^https?:\/\/(undefined|null)?(?=[/:?#]|$)/i.test(href)) add(`${nameOf(link)} leads to ${say(href)}, which has no site in it`);
    else if (URL.canParse(href) && silent.includes(new URL(href).host)) add(`${nameOf(link)} leads to ${new URL(href).host}, where nothing answers. Set the address of your app where it sends its mails`);
  }

  for (const { src, alt, isTiny, isAlone } of pictures) {
    if (isTiny) continue;
    const which = alt ? `the picture ${say(alt)}` : `the picture ${say(src.startsWith('data:') ? src.slice(0, 30) : src.split(/[?#]/)[0].split('/').at(-1) || src)}`;
    if (/^data:/i.test(src)) {
      if (html?.includes(src.slice(0, 100))) add(`${which} stands in the mail as a data: address, which Gmail and Outlook do not show. Attach it and name it with cid:, or link to it`);
    } else if (/\.svg([?#]|$)/i.test(src)) add(`${which} is an SVG, which Gmail and Outlook do not show. Send a PNG`);
    else if (/^cid:/i.test(src)) add(`${which} names a file that is not in the mail`);
    else if (!/^(https?:)?\/\//i.test(src)) add(`${which} has ${src ? `the address ${say(src)}` : 'no address'}, and a mail needs a whole one, beginning with https://`);
    else if (URL.canParse(src) && silent.includes(new URL(src).host)) add(`${which} lies on ${new URL(src).host}, where nothing answers`);
    if (alt === null) add(`${which} has no alt. Outlook shows pictures only once people allow it, and until then they see its alt. Use alt="" for one that says nothing`);
    else if (isAlone) add(`${which} is a link and has an empty alt, so nobody knows where it leads while pictures are off`);
  }
  if (drawings) add(`${drawings === 1 ? 'a drawing stands' : `${drawings} drawings stand`} in the mail as <svg>, which Gmail and Outlook leave out. Send a PNG`);

  const size = html ? Buffer.byteLength(html) : 0;
  if (size > MOST_BYTES) add(`its HTML has ${Math.round(size / 1024)} KB, and Gmail cuts a mail off after 102 KB, so the end is missing there, often with the link to unsubscribe`);
  for (const letters of styles) if (letters > MOST_STYLE) add(`a <style> has ${letters} letters, and Gmail leaves out one with more than ${MOST_STYLE}. Split it, or write the styles into the elements`);
  if (sheets.length) add(`its styles come from ${say(sheets[0])}, which mail programs do not load. Write them into the mail`);
  for (const { tag, text } of grids.slice(0, 1)) add(`${say(text)} in ${tag} is laid out with display: grid, which Gmail and Outlook do not know, so its columns fall apart. Use a table`);
  for (const { tag, text } of placed.slice(0, 1)) add(`${say(text)} in ${tag} is put in its place with position, which Gmail leaves out, so it stands elsewhere there`);
  if (width > PHONE_WIDTH + 8) add(`it is ${width} wide on a phone with ${PHONE_WIDTH}, so people have to push it aside to read${widest ? `. The widest is ${widest.tag} with ${widest.width}` : ''}. Use max-width in place of width`);
  return problems;
}
