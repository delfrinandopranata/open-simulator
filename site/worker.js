/**
 * The website. It holds no documentation of its own: every page is made from README.md, docs/ and examples/
 * on the main branch, so a change that lands there shows on the site within minutes.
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

/** Longer guides with a file of their own. */
const GUIDES = { 'build-your-app': 'docs/build-your-app.md' };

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

const INLINE = /(`+)(.+?)\1(?!`)|\[((?:`[^`]*`|[^[\]`])*)\]\(([^)\s]+)\)|\*\*(.+?)\*\*/g;

export function inline(text, link) {
  let out = '';
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    out += escape(text.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1]) out += `<code>${escape(m[2])}</code>`;
    else if (m[4]) out += `<a href="${escape(link(m[4]))}">${inline(m[3], link)}</a>`;
    else out += `<strong>${inline(m[5], link)}</strong>`;
  }
  return out + escape(text.slice(at));
}

/** Cells end at a bar, but not at one inside code or after a backslash. */
const cells = (row) => row.trim().replace(/^\||\|$/g, '').match(/(?:`[^`]*`|\\\||[^|])+/g).map((c) => c.trim().replaceAll('\\|', '|'));

function table(rows, link) {
  const [head, , ...body] = rows.map(cells);
  const steps = head[0] === 'Step';
  const line = (row) => {
    const id = steps ? ` id="step-${slug(row[0].match(/`(\w+)`/)?.[1] ?? row[0])}"` : '';
    return `<tr${id}>${row.map((c, i) => (i ? `<td>${inline(c, link)}</td>` : `<th scope="row">${inline(c, link)}</th>`)).join('')}</tr>`;
  };
  return `<div class="table${steps ? ' steps' : ''}"><table><thead><tr>${head.map((c) => `<th scope="col">${inline(c, link)}</th>`).join('')}</tr></thead><tbody>${body.map(line).join('')}</tbody></table></div>`;
}

/** The Markdown that this repository uses: headings, paragraphs, lists, quotes, tables and code. HTML shows as text. */
export function markdown(source, link) {
  const lines = source.split('\n');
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
      out.push(`<h${heading[1].length} id="${slug(heading[2])}">${inline(heading[2], link)}</h${heading[1].length}>`);
    } else if (line.startsWith('|')) out.push(table(take((l) => l.startsWith('|')), link));
    else if (line.startsWith('>')) out.push(`<blockquote>${markdown(take((l) => l.startsWith('>')).map((l) => l.replace(/^> ?/, '')).join('\n'), link)}</blockquote>`);
    else if (list) {
      const tag = list[1] === '-' ? 'ul' : 'ol';
      const items = [];
      for (const l of take((l) => /^(-|\d+\.) |^\s+\S/.test(l))) {
        const item = /^(?:-|\d+\.) (.*)/.exec(l);
        if (item) items.push(item[1]);
        else items[items.length - 1] += ` ${l.trim()}`;
      }
      out.push(`<${tag}>${items.map((t) => `<li>${inline(t, link)}</li>`).join('')}</${tag}>`);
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

/** Turns a link of a Markdown file into one of the site, or into one to GitHub if the site has no such page. */
export const linker = (pages, folder = '') => (href) => {
  if (/^https:\/\//.test(href)) {
    if (!href.startsWith(`${GITHUB}#`)) return href;
    href = href.slice(GITHUB.length);
  }
  if (href.startsWith('#')) {
    const id = href.slice(1);
    const page = folder ? null : pages.find((p) => p.slug === id || p.body.split('\n').some((l) => /^#{3,6} /.test(l) && slug(l.replace(/^#+ /, '')) === id));
    return !page ? href : page.slug === id ? `/docs/${id}` : `/docs/${page.slug}#${id}`;
  }
  const url = new URL(href, `https://x/${folder}`);
  const path = url.pathname.slice(1);
  const guide = Object.keys(GUIDES).find((name) => GUIDES[name] === path);
  return guide ? `/docs/${guide}${url.hash}` : `${GITHUB}/blob/main/${path}${url.hash}`;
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
<header class="top"><a class="name" href="/">open-simulator</a><nav aria-label="Main"><a href="/docs/connect-your-agent"${here === 'docs' ? ' aria-current="true"' : ''}>Docs</a><a href="${GITHUB}">GitHub</a></nav></header>
${main}
<footer><p>open-simulator is free and <a href="${GITHUB}/blob/main/LICENSE">MIT licensed</a>. <a href="${GITHUB}">Star it on GitHub</a>, <a href="https://github.com/sponsors/${REPO.split('/')[0]}">sponsor its development</a> or <a href="${GITHUB}/issues">report a problem</a>.</p></footer>
</body>
</html>
`;
}

const contents = (pages, guides, here) =>
  `<ul>${[...pages, ...guides].map((p) => `<li><a href="/docs/${p.slug}"${p.slug === here ? ' aria-current="page"' : ''}>${inline(p.title, String)}</a></li>`).join('')}</ul>`;

async function home(read, readme, guides) {
  const { headline, lead, points, pages } = split(readme);
  const link = linker(pages);
  const flows = await Promise.all(DEMOS.map((d) => read(`examples/${d.target}${d.target === 'browser' ? '' : '-settings'}.yaml`)));
  const section = (name) => {
    const page = pages.find((p) => p.slug === name);
    return page ? `<section class="prose"><h2 id="${page.slug}">${escape(page.title)}</h2>${markdown(page.body, link)}</section>` : '';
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
<nav class="contents" aria-labelledby="contents"><h2 id="contents">Documentation</h2>${contents(pages, guides)}</nav>
</main>`;
  return layout({ title: 'open-simulator: free iOS, Android and browser simulators', description: `${headline} ${lead}`, path: '/', main });
}

function doc(page, pages, guides, folder) {
  const all = [...pages, ...guides];
  const next = all[all.findIndex((p) => p.slug === page.slug) + 1];
  const body = markdown(page.body, linker(pages, folder));
  const text = body.match(/<p>(.*?)<\/p>/)?.[1].replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt|quot);/g, (_, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"' })[n]);
  const nav = contents(pages, guides, page.slug);
  const main = `<div class="docs">
<nav class="side" aria-label="Documentation">${nav}</nav>
<main id="main" class="prose">
<details class="menu"><summary>All pages</summary>${nav}</details>
<h1>${inline(page.title, String)}</h1>
${body}
<p class="after">${next ? `<a href="/docs/${next.slug}">Next: ${inline(next.title, String)}</a>` : ''}<a href="${GITHUB}/blob/main/${folder ? GUIDES[page.slug] : 'README.md'}">Edit this page on GitHub</a></p>
</main></div>`;
  return layout({ title: `${page.title.replaceAll('`', '')} | open-simulator`, description: (text ?? page.title).slice(0, 200), path: `/docs/${page.slug}`, main, here: 'docs' });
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
    const page = (body, status = 200) => new Response(body, { status, headers: { ...HEADERS, 'content-type': 'text/html; charset=utf-8' } });
    try {
      if (Object.hasOwn(FILES, path)) {
        const [file, type] = FILES[path];
        return new Response((await get(file)).body, { headers: { ...HEADERS, 'content-type': type } });
      }
      if (path === '/robots.txt') return new Response(`User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`, { headers: { ...HEADERS, 'content-type': 'text/plain' } });
      if (path.length > 1 && path.endsWith('/')) return new Response(null, { status: 301, headers: { ...HEADERS, location: `/${path.replace(/^\/+|\/+$/g, '')}` } });

      const [readme, ...files] = await Promise.all([read('README.md'), ...Object.values(GUIDES).map(read)]);
      const { pages } = split(readme);
      const guides = Object.keys(GUIDES).map((name, i) => {
        const [, title, body] = /^# (.+)\n([^]*)/.exec(files[i]);
        return { slug: name, title, body };
      });
      if (path === '/') return page(await home(read, readme, guides));
      if (path === '/docs') return new Response(null, { status: 302, headers: { ...HEADERS, location: `/docs/${pages[0].slug}` } });
      if (path === '/sitemap.xml') {
        const urls = ['/', ...[...pages, ...guides].map((p) => `/docs/${p.slug}`)];
        return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${SITE}${u}</loc></url>`).join('')}</urlset>\n`, { headers: { ...HEADERS, 'content-type': 'application/xml' } });
      }
      const name = path.replace(/^\/docs\//, '');
      const guide = guides.find((g) => g.slug === name);
      const found = guide ?? pages.find((p) => p.slug === name);
      if (found && path.startsWith('/docs/')) return page(doc(found, pages, guides, guide ? 'docs/' : ''));
      return page(layout({ title: 'Page not found | open-simulator', description: 'This page does not exist.', main: `<main id="main" class="home"><div class="hero"><h1>There is no page at this address</h1></div><nav class="contents" aria-label="Documentation">${contents(pages, guides)}</nav></main>` }), 404);
    } catch (err) {
      console.error(err);
      return new Response(`The documentation could not be loaded from GitHub just now. Read it there: ${GITHUB}\n`, { status: 503, headers: { ...HEADERS, 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8', 'retry-after': '60' } });
    }
  },
};
