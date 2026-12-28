/**
 * The website. It holds no documentation of its own: every page is made from README.md, docs/ and examples/
 * on the main branch, and docs/README.md lists them, so a change that lands there shows on the site within minutes.
 */
const REPO = 'delfrinandopranata/open-simulator';
const GITHUB = `https://github.com/${REPO}`;
const SITE = 'https://simulator.delfrinando.workers.dev';

/** Files that are passed on as they are. Nothing else of the repository can be asked for. */
const FILES = {
  '/style.css': ['site/style.css', 'text/css; charset=utf-8'],
  '/site.js': ['site/site.js', 'text/javascript; charset=utf-8'],
  '/font.woff2': ['site/font.woff2', 'font/woff2'],
  '/icon.svg': ['site/icon.svg', 'image/svg+xml'],
  '/images/ios.png': ['docs/images/ios.png', 'image/png'],
  '/images/android.png': ['docs/images/android.png', 'image/png'],
  '/images/browser.png': ['docs/images/browser.png', 'image/png'],
  '/images/card.png': ['docs/images/card.png', 'image/png'],
  '/llms.txt': ['README.md', 'text/plain; charset=utf-8'],
};

/** The list of all pages, in groups. What it links to becomes a page of the site. */
const INDEX = 'docs/README.md';

/** Addresses of the site before the README was split into pages. Links to them are out there. */
const MOVED = {
  'try-it': '/#try-it',
  'where-each-simulator-runs': '/docs/how-it-works',
  'turn-on-ios-and-android-in-the-cloud': '/docs/run-in-the-cloud',
  'write-a-flow': '/docs/steps',
  'run-your-maestro-tests': '/docs/run-maestro-tests',
  'test-your-own-android-app': '/docs/test-an-android-app',
  'test-your-own-ios-app': '/docs/test-an-iphone-app',
  'private-repositories': '/docs/use-a-private-repository',
  'exit-codes': '/docs/command-line#exit-codes',
  'use-it-as-a-test-in-github-actions': '/docs/test-in-github-actions',
  'if-something-fails': '/docs/fix-a-problem',
  'support-the-project': `https://github.com/sponsors/${REPO.split('/')[0]}`,
  develop: '/docs/contributing',
};

/** The example flows on the front page, each up to the screenshot next to it, and the text marked on it. */
const DEMOS = [
  { target: 'ios', name: 'iPhone', shot: 'about', found: 'Model Name', alt: 'The About page in the Settings app of an iPhone 17 Pro simulator' },
  { target: 'android', name: 'Android', shot: 'settings', found: 'Network & internet', alt: 'The Settings app on an Android emulator' },
  { target: 'browser', name: 'Browser', shot: 'greeting', found: 'Hello Ada', alt: 'A page in a phone-sized Chrome that says Hello Ada' },
];

const HEADERS = {
  'cache-control': 'public, max-age=300, stale-while-revalidate=86400, stale-if-error=604800',
  'content-security-policy': "default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'referrer-policy': 'strict-origin-when-cross-origin',
  'strict-transport-security': 'max-age=31536000',
  'x-content-type-options': 'nosniff',
};

export const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** The same names that GitHub gives headings, so that links into the README keep working. */
export const slug = (title) => title.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-');

const INLINE = /(`+)(.+?)\1(?!`)|\[((?:`[^`]*`|[^[\]`])*)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|(?<!\w)_(\S.*?\S)_(?!\w)|<(https:[^\s>]+)>/g;

export function inline(text, link) {
  let out = '';
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    out += escape(text.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1]) out += `<code>${escape(m[2])}</code>`;
    else if (m[4]) out += `<a href="${escape(link(m[4]))}">${inline(m[3], link)}</a>`;
    else if (m[5]) out += `<strong>${inline(m[5], link)}</strong>`;
    else if (m[7]) out += `<a href="${escape(link(m[7]))}">${escape(m[7])}</a>`;
    else out += `<em>${inline(m[6], link)}</em>`;
  }
  return out + escape(text.slice(at));
}

/** Cells end at a bar, but not at one inside code or after a backslash. */
const cells = (row) => row.trim().replace(/^\||\|$/g, '').match(/(?:`[^`]*`|\\\||[^|])+/g).map((c) => c.trim().replaceAll('\\|', '|'));

/** `title` is the heading above the table, which names it for a screen reader. */
function table(rows, link, title) {
  const [head, , ...body] = rows.map(cells);
  const steps = head[0] === 'Step';
  // The style shows the steps as blocks. Without these roles, some browsers would then no longer call it a table.
  const role = (name) => (steps ? ` role="${name}"` : '');
  const line = (row) => {
    const id = steps ? ` id="step-${slug(row[0].match(/`(\w+)`/)?.[1] ?? row[0])}"` : '';
    return `<tr${id}${role('row')}>${row.map((c, i) => (i ? `<td${role('cell')}>${inline(c, link)}</td>` : `<th scope="row"${role('rowheader')}>${inline(c, link)}</th>`)).join('')}</tr>`;
  };
  const name = escape(title.replaceAll('`', ''));
  return `<div class="table${steps ? ' steps' : ''}"${steps ? '' : ` tabindex="0" role="region" aria-label="Table: ${name}"`}><table${role('table')}><caption>${name}</caption><thead${role('rowgroup')}><tr${role('row')}>${head.map((c) => `<th scope="col"${role('columnheader')}>${inline(c, link)}</th>`).join('')}</tr></thead><tbody${role('rowgroup')}>${body.map(line).join('')}</tbody></table></div>`;
}

/** The Markdown that this repository uses: headings, paragraphs, lists, quotes, tables and code. HTML shows as text. */
export function markdown(source, link, title = 'Overview') {
  // Badges are pictures from other sites, which these pages do not load.
  const lines = source.split('\n').filter((line) => !line.startsWith('[!['));
  const out = [];
  let i = 0;
  const take = (test) => {
    const from = i;
    while (i < lines.length && test(lines[i])) i++;
    return lines.slice(from, i);
  };
  while (i < lines.length) {
    const line = lines[i];
    const heading = /^(#{1,6}) (.+)/.exec(line);
    const list = /^(-|\d+\.) /.exec(line);
    if (!line.trim()) i++;
    else if (line.startsWith('```')) {
      i++;
      const code = take((l) => !l.startsWith('```'));
      i++;
      out.push(`<div class="code"><pre tabindex="0"><code>${escape(code.join('\n'))}</code></pre></div>`);
    } else if (heading) {
      i++;
      title = heading[2];
      out.push(`<h${heading[1].length} id="${slug(heading[2])}">${inline(heading[2], link)}</h${heading[1].length}>`);
    } else if (line.startsWith('|')) out.push(table(take((l) => l.startsWith('|')), link, title));
    else if (line.startsWith('>')) out.push(`<blockquote>${markdown(take((l) => l.startsWith('>')).map((l) => l.replace(/^> ?/, '')).join('\n'), link)}</blockquote>`);
    else if (list) {
      const tag = list[1] === '-' ? 'ul' : 'ol';
      const items = [];
      for (const l of take((l) => /^(-|\d+\.) |^\s+\S/.test(l))) {
        const item = /^(?:-|\d+\.) (.*)/.exec(l);
        if (item) items.push({ text: item[1], inner: [] });
        // A list inside this item, or the rest of its text.
        else if (items.at(-1).inner.length || /^\s+(-|\d+\.) /.test(l)) items.at(-1).inner.push(l);
        else items.at(-1).text += ` ${l.trim()}`;
      }
      const within = (lines) => (lines.length ? markdown(lines.map((l) => l.slice(/^\s*/.exec(lines[0])[0].length)).join('\n'), link) : '');
      out.push(`<${tag}>${items.map((t) => `<li>${inline(t.text, link)}${within(t.inner)}</li>`).join('')}</${tag}>`);
    } else out.push(`<p>${inline(take((l) => l.trim() && !/^(#{1,6} |```|\||>|- |\d+\. )/.test(l)).join(' ') || lines[i++], link)}</p>`);
  }
  return out.join('\n');
}

/** Splits the README into its introduction and one page for each `##`. */
export function split(readme) {
  const pages = [];
  let intro = '';
  let code = false;
  for (const line of readme.split('\n')) {
    if (line.startsWith('```')) code = !code;
    const title = !code && /^## (.+)/.exec(line)?.[1];
    if (title) pages.push({ title, slug: slug(title), body: '' });
    else if (pages.length) pages.at(-1).body += `${line}\n`;
    else intro += `${line}\n`;
  }
  const blocks = intro.split(/\n\s*\n/).map((b) => b.trim());
  const [first, ...rest] = (blocks.find((b) => /^[A-Z]/.test(b)) ?? '').split(/(?<=\.) /);
  return { headline: first, lead: rest.join(' '), points: blocks.find((b) => b.startsWith('- ')) ?? '', pages };
}

/** The groups of docs/README.md: `{title, pages}`, and each page with its address and its file. */
export function groups(index) {
  const found = [];
  for (const line of index.split('\n')) {
    const title = /^## (.+)/.exec(line)?.[1];
    const page = /^- \[(.+?)\]\(([\w./-]+)\.md\)/.exec(line);
    if (title) found.push({ title, pages: [] });
    else if (page && found.length) {
      const file = new URL(`${page[2]}.md`, `https://x/${INDEX}`).pathname.slice(1);
      found.at(-1).pages.push({ title: page[1], file, slug: file.split('/').at(-1).slice(0, -3).toLowerCase().replaceAll('_', '-') });
    }
  }
  return found.filter((g) => g.pages.length);
}

/** Turns a link of the Markdown file `from` into one of the site, or into one to GitHub if the site has no such page. */
export const linker = (pages, from) => (href) => {
  if (/^https:\/\//.test(href)) {
    if (!href.startsWith(`${GITHUB}#`)) return href;
    href = `/README.md${href.slice(GITHUB.length)}`;
  }
  if (href.startsWith('#')) return href;
  const { pathname, hash } = new URL(href, `https://x/${from}`);
  const file = pathname.slice(1);
  if (file === INDEX) return '/#contents';
  const page = pages.find((p) => p.file === file);
  return page ? `/docs/${page.slug}${hash}` : `${GITHUB}/blob/main/${file}${hash}`;
};

/** An example flow up to the named screenshot. */
export function excerpt(flow, shot) {
  const lines = flow.trimEnd().split('\n');
  const end = lines.findIndex((l) => l.trim() === `- screenshot: ${shot}`);
  return lines.slice(0, end < 0 ? undefined : end + 1);
}

function layout({ title, description, path, main, here = '' }) {
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:type" content="website">
<meta property="og:image" content="${SITE}/images/card.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="An iPhone and an Android phone beside the words: Free iOS, Android and browser simulators for your coding agent">
<meta name="twitter:card" content="summary_large_image">
<meta name="color-scheme" content="light dark">
${path ? `<link rel="canonical" href="${SITE}${path}">\n<meta property="og:url" content="${SITE}${path}">` : '<meta name="robots" content="noindex">'}
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="preload" href="/font.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
<script src="/site.js" defer></script>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top"><a class="name" href="/">open-simulator</a><nav aria-label="Main"><a href="/docs/first-flow"${here === 'docs' ? ' aria-current="true"' : ''}>Docs</a><a href="${GITHUB}">GitHub</a></nav></header>
${main}
<footer><p>open-simulator is free and <a href="${GITHUB}/blob/main/LICENSE">MIT licensed</a>. <a href="${GITHUB}">Star it on GitHub</a>, <a href="https://github.com/sponsors/${REPO.split('/')[0]}">sponsor its development</a> or <a href="${GITHUB}/issues">report a problem</a>.</p></footer>
</body>
</html>
`;
}

/** The list of pages. Beside a page its groups are no headings, because they would come before that of the page. */
const contents = (all, here, level = 0) =>
  all.map((g) => `<div>${level ? `<h${level}>${escape(g.title)}</h${level}>` : `<p class="group">${escape(g.title)}</p>`}<ul aria-label="${escape(g.title)}">${g.pages.map((p) => `<li><a href="/docs/${p.slug}"${p.slug === here ? ' aria-current="page"' : ''}>${inline(p.title, String)}</a></li>`).join('')}</ul></div>`).join('');

async function home(read, readme, all) {
  const { headline, lead, points, pages } = split(readme);
  const link = linker(all.flatMap((g) => g.pages), 'README.md');
  const flows = await Promise.all(DEMOS.map((d) => read(`examples/${d.target}${d.target === 'browser' ? '' : '-settings'}.yaml`)));
  const section = (name) => {
    const page = pages.find((p) => p.slug === name);
    return page ? `<section class="prose"><h2 id="${page.slug}">${escape(page.title)}</h2>${markdown(page.body, link, page.title)}</section>` : '';
  };
  const demo = (d, i) => `<div class="demo ${d.target}">
<pre tabindex="0" aria-label="Flow for ${d.name}"><code>${excerpt(flows[i], d.shot).map((l) => (l.includes(d.found) ? `${/^\s*/.exec(l)[0]}<mark>${escape(l.trim())}</mark>` : escape(l))).join('\n')}</code></pre>
<figure><img src="/images/${d.target}.png" alt="${escape(d.alt)}" width="720" height="645"><span class="found"></span></figure>
</div>`;
  const main = `<main id="main" class="home">
<div class="hero"><h1>${escape(headline)}</h1><div><p>${inline(lead, link)}</p><p class="actions"><a class="button" href="/docs/connect-your-agent">Connect your agent</a> <a href="#try-it">Try it in a terminal</a></p></div></div>
<section class="stage" aria-label="Example flows and the screens they end on">
<fieldset><legend>Example flow for</legend>${DEMOS.map((d, i) => `<label><input type="radio" name="demo" value="${d.target}"${i ? '' : ' checked'}>${d.name}</label>`).join('')}</fieldset>
${DEMOS.map(demo).join('\n')}
</section>
<section class="points">${markdown(points, link)}</section>
${section('try-it')}
${section('where-each-simulator-runs')}
<nav class="contents" aria-labelledby="contents"><h2 id="contents">Documentation</h2><div class="groups">${contents(all, '', 3)}</div></nav>
</main>`;
  return layout({ title: 'open-simulator: free iOS, Android and browser simulators', description: `${headline} ${lead}`, path: '/', main });
}

function doc(page, source, all) {
  const pages = all.flatMap((g) => g.pages);
  const next = pages[pages.indexOf(page) + 1];
  const [, title, text] = /^# (.+)\n([^]*)/.exec(source);
  const body = markdown(text, linker(pages, page.file), title);
  // The first paragraph without its Markdown. layout() escapes it.
  const first = text.replace(/^```[^]*?^```$/gm, '').split(/\n{2,}/).map((part) => part.trim()).find((part) => /^[\w`["*]/.test(part) && !part.startsWith('[![') && !/^\*\*[^*]+\*\*$/.test(part))?.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '').replace(/\s+/g, ' ');
  const main = `<div class="docs">
<nav class="side" aria-label="Documentation">${contents(all, page.slug)}</nav>
<main id="main" class="prose">
<details class="menu"><summary>All pages</summary><nav aria-label="All pages">${contents(all, page.slug)}</nav></details>
<h1>${inline(title, String)}</h1>
${body}
<p class="after">${next ? `<a href="/docs/${next.slug}">Next: ${inline(next.title, String)}</a>` : ''}<a href="${GITHUB}/blob/main/${page.file}">Edit this page on GitHub</a></p>
</main></div>`;
  return layout({ title: `${title.replaceAll('`', '')} | open-simulator`, description: (first ?? title).slice(0, 200), path: `/docs/${page.slug}`, main, here: 'docs' });
}

export default {
  async fetch(request, env) {
    if (!['GET', 'HEAD'].includes(request.method)) return new Response('Only GET works here.\n', { status: 405, headers: { ...HEADERS, 'cache-control': 'no-store', allow: 'GET, HEAD' } });
    const path = new URL(request.url).pathname;
    const get = async (file) => {
      const answer = await fetch(`https://raw.githubusercontent.com/${REPO}/${env?.REF ?? 'main'}/${file}`, { signal: AbortSignal.timeout(8000) });
      if (!answer.ok) throw new Error(`GitHub answered ${answer.status} for ${file}`);
      return answer;
    };
    const read = async (file) => (await get(file)).text();
    const page = (body, status = 200) => new Response(body, { status, headers: { ...HEADERS, 'content-type': 'text/html; charset=utf-8',
      // A page that is new soon after must not go on missing in a browser for a day.
      ...(status === 404 && { 'cache-control': 'public, max-age=60' }) } });
    try {
      if (Object.hasOwn(FILES, path)) {
        const [file, type] = FILES[path];
        return new Response((await get(file)).body, { headers: { ...HEADERS, 'content-type': type } });
      }
      if (path === '/robots.txt') return new Response(`User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`, { headers: { ...HEADERS, 'content-type': 'text/plain' } });
      if (path.length > 1 && path.endsWith('/')) return new Response(null, { status: 301, headers: { ...HEADERS, location: `/${path.replace(/^\/+|\/+$/g, '')}` } });

      const all = groups(await read(INDEX));
      const pages = all.flatMap((g) => g.pages);
      if (path === '/') return page(await home(read, await read('README.md'), all));
      if (path === '/docs') return new Response(null, { status: 302, headers: { ...HEADERS, location: `/docs/${pages[0].slug}` } });
      if (path === '/sitemap.xml') {
        const urls = ['/', ...pages.map((p) => `/docs/${p.slug}`)];
        return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${SITE}${u}</loc></url>`).join('')}</urlset>\n`, { headers: { ...HEADERS, 'content-type': 'application/xml' } });
      }
      const name = /^\/docs\/([\w-]+)$/.exec(path)?.[1] ?? '';
      const found = pages.find((p) => p.slug === name);
      if (found) return page(doc(found, await read(found.file), all));
      if (Object.hasOwn(MOVED, name)) return new Response(null, { status: 301, headers: { ...HEADERS, location: MOVED[name] } });
      return page(layout({ title: 'Page not found | open-simulator', description: 'This page does not exist.', main: `<main id="main" class="home"><div class="hero"><h1>There is no page at this address</h1></div><nav class="contents" aria-label="Documentation"><div class="groups">${contents(all, '', 2)}</div></nav></main>` }), 404);
    } catch (err) {
      console.error(err);
      return new Response(`The documentation could not be loaded from GitHub just now. Read it there: ${GITHUB}\n`, { status: 503, headers: { ...HEADERS, 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8', 'retry-after': '60' } });
    }
  },
};
