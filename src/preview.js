/** What apps such as WhatsApp and Slack show when somebody shares the address of a page, for the step `assertPreview`. */

const NAMES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (text) =>
  text.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w{2,6}));/gi, (all, hex, number, name) => {
    if (name) return NAMES[name.toLowerCase()] ?? all;
    const code = hex ? parseInt(hex, 16) : Number(number);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
export const tidy = (text) => decode(text).replace(/\s+/g, ' ').trim();

/** What only looks like tags: the text in these goes on until they close. */
const CLOSED = /^(script|style|template|svg|textarea|noscript|title)$/;

/** The tags of a page, in order, each with its name, its attributes as written, and the text of a title. Reads each letter once. */
export function* tagsIn(html) {
  for (let at = html.indexOf('<'); at >= 0; at = html.indexOf('<', at)) {
    if (html.startsWith('<!--', at)) {
      at = html.indexOf('-->', at);
      if (at < 0) return;
      continue;
    }
    const start = /[a-z][a-z\d-]*/iy;
    start.lastIndex = at + 1;
    const name = start.exec(html)?.[0].toLowerCase();
    if (!name) {
      at++;
      continue;
    }
    const from = start.lastIndex;
    // To the end of the tag. One can stand in quotes before.
    let end = from;
    while (end < html.length && html[end] !== '>') {
      if ((html[end] === '"' || html[end] === "'") && /=\s?$/.test(html.slice(end - 2, end))) end = html.indexOf(html[end], end + 1);
      if (end < 0) return;
      end++;
    }
    const inside = html.slice(from, end);
    at = end + 1;
    if (!CLOSED.test(name) || inside.endsWith('/')) {
      yield { name, inside };
      continue;
    }
    const close = new RegExp(`</${name}`, 'gi');
    close.lastIndex = at;
    const last = close.exec(html)?.index;
    if (last === undefined) return;
    yield { name, inside, text: html.slice(at, last) };
    at = last + 1;
  }
}

/** The attributes of a tag. Of two with the same name, the first counts. */
export function fieldsOf(inside) {
  const fields = {};
  for (const [, name, double, single, bare] of inside.matchAll(/([\w:-]{1,40})\s{0,9}=\s{0,9}(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) fields[name.toLowerCase()] ??= tidy(double ?? single ?? bare);
  return fields;
}

/** The title, description and picture that a page names in the text that the server sends. No script has run. */
export function tagsOf(html) {
  const tags = {};
  let title;
  for (const { name: tag, inside, text } of tagsIn(html)) {
    if (tag === 'title') title ??= tidy(text);
    if (tag !== 'meta') continue;
    const fields = fieldsOf(inside);
    const name = (fields.property ?? fields.name ?? '').toLowerCase();
    if (name && fields.content) tags[name] ??= fields.content; // apps take the first
  }
  return {
    title: tags['og:title'] || tags['twitter:title'] || title || undefined,
    description: tags['og:description'] || tags['twitter:description'] || tags.description,
    picture: tags['og:image'] || tags['og:image:url'] || tags['og:image:secure_url'] || tags['twitter:image'],
  };
}

/** The size of a JPEG stands behind other parts of the file, each of which says how long it is. */
function sizeOfJpeg(data) {
  for (let at = 2; at + 9 < data.length; ) {
    if (data[at] !== 0xff) return undefined;
    const mark = data[at + 1];
    if (mark === 0xff) at++;
    else if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return { width: data.readUInt16BE(at + 7), height: data.readUInt16BE(at + 5) };
    else at += 2 + data.readUInt16BE(at + 2);
  }
  return undefined;
}

function sizeOfWebp(data) {
  const kind = data.toString('latin1', 12, 16);
  if (kind === 'VP8X') return { width: data.readUIntLE(24, 3) + 1, height: data.readUIntLE(27, 3) + 1 };
  if (kind === 'VP8 ') return { width: data.readUInt16LE(26) & 0x3fff, height: data.readUInt16LE(28) & 0x3fff };
  if (kind !== 'VP8L') return undefined;
  const bits = data.readUInt32LE(21);
  return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
}

/** The kind of a picture and its size, as far as its first bytes tell. */
export function pictureKind(data) {
  const start = data.toString('latin1', 0, 12);
  if (start.startsWith('\x89PNG') && data.length > 24) return { kind: 'PNG', width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  if (/^GIF8[79]a/.test(start)) return { kind: 'GIF', width: data.readUInt16LE(6), height: data.readUInt16LE(8) };
  if (start.startsWith('\xff\xd8')) return { kind: 'JPEG', ...sizeOfJpeg(data) };
  if (/^RIFF....WEBP/s.test(start) && data.length > 30) return { kind: 'WebP', ...sizeOfWebp(data) };
  const text = data.toString('utf8', 0, 2_000).trimStart();
  if (/^<(\?xml|!--|!DOCTYPE svg|svg\b)/i.test(text) && /<svg\b/i.test(text)) return { kind: 'SVG' };
  return undefined;
}

/** What the tools that begin a project write there, for somebody to replace. */
export const LEFT_OVER = /^(vite( app)?|vite \+ .+|react app|create next app|nuxt app|webpack app|v0 app|lovable app|document|untitled( document)?|generated by create next app|web site created using create-react-app|lovable generated project)$/i;

// WhatsApp asks for 300 pixels of width, at most four times as wide as high, and under 600 KB; Facebook for 200 by 200.
const MIN_WIDTH = 300;
const MIN_HEIGHT = 200;
const MAX_SHAPE = 4;
const MAX_BYTES = 600_000;

function pictureProblem({ status, error, data }) {
  if (error) return `could not be loaded: ${error}`;
  if (status !== 200) return `answers ${status}`;
  const found = pictureKind(data);
  if (!found) return 'is no picture that these apps know. Use a PNG or a JPEG';
  if (found.kind === 'SVG') return 'is an SVG, which these apps do not show. Use a PNG or a JPEG';
  const { width, height } = found;
  if (width < MIN_WIDTH || height < MIN_HEIGHT) return `is only ${width} x ${height}. 1200 x 630 looks good everywhere, and ${MIN_WIDTH} x ${MIN_HEIGHT} is the least`;
  if (width > height * MAX_SHAPE) return `is ${width} x ${height}, and WhatsApp shows none that is more than four times as wide as high`;
  if (data.length >= MAX_BYTES) return `has ${Math.round(data.length / 1000)} KB, and WhatsApp wants less than ${MAX_BYTES / 1000}`;
  return undefined;
}

/** Whether a stranger only gets to the page to sign in, so that the page is for those who have done so. */
export const isBehindSignIn = ({ status, leadsTo }) => status === 401 || status === 403 || (leadsTo !== undefined && /(^|[^a-z])((log|sign)[_-]?(in|on)|auth(orize|entication)?|sso|sessions?)([^a-z]|$)/i.test(new URL(leadsTo).pathname));

/**
 * What is wrong with the preview of a page, a line for each, and what it shows.
 * `written` is what the page itself says once its scripts have run, to tell what only they add.
 */
export async function judgePreview({ status, leadsTo, html, written }, load) {
  const isPrivate = isBehindSignIn({ status, leadsTo });
  if (leadsTo) return { isPrivate, problems: [`the page leads somebody who is not signed in to ${leadsTo}, so the preview is of that one`] };
  if (status !== 200) return { isPrivate, problems: [`the page answers ${status} to somebody who is not signed in, so there is nothing to show`] };
  const tags = tagsOf(html);
  const later = tagsOf(written);
  const problems = [];
  const missing = (what, tag) => problems.push(later[what] ? `the ${what} comes from a script, and the apps that show previews run none. Write ${tag} into the page that the server sends` : `there is no ${what}. Add ${tag}`);
  if (!tags.title) missing('title', '<meta property="og:title" content="...">');
  else if (LEFT_OVER.test(tags.title)) problems.push(`the title is still "${tags.title}", which the tool that began this project wrote`);
  if (!tags.description) missing('description', '<meta property="og:description" content="...">');
  else if (LEFT_OVER.test(tags.description)) problems.push(`the description is still "${tags.description}", which the tool that began this project wrote`);
  let size;
  if (!tags.picture) missing('picture', '<meta property="og:image" content="https://...">');
  else if (!/^https?:\/\//i.test(tags.picture)) problems.push(`the picture ${tags.picture.slice(0, 80)} needs its full address, with https:// and the name of the site`);
  else {
    const picture = await load(tags.picture);
    const problem = pictureProblem(picture);
    if (problem) problems.push(`the picture ${picture.address} ${problem}`);
    else {
      const { width, height } = pictureKind(picture.data);
      if (width) size = `${width} x ${height}`;
    }
  }
  return { problems, tags, size };
}
