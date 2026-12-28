import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import site, { excerpt, inline, markdown, split } from '../site/worker.js';

const root = new URL('../', import.meta.url);
const real = globalThis.fetch;
let github;

before(() => {
  globalThis.fetch = async (url) => {
    const file = /^https:\/\/raw\.githubusercontent\.com\/delfrinandopranata\/open-simulator\/main\/(.+)$/.exec(url)?.[1];
    return github ? github(file) : new Response(await readFile(new URL(file, root)));
  };
});
after(() => {
  globalThis.fetch = real;
});

const get = (path, init) => site.fetch(new Request(`https://simulator.example${path}`, init), {});
const addresses = async () => [...(await (await get('/sitemap.xml')).text()).matchAll(/<loc>https:\/\/[^/]+(.*?)<\/loc>/g)].map((m) => m[1]);

test('the website has every page of the list in docs/README.md, and none of its links leads nowhere', async () => {
  const pages = await addresses();
  assert.ok(pages.includes('/docs/steps') && pages.includes('/docs/build-your-app'), pages.join());
  const html = Object.fromEntries(await Promise.all(pages.map(async (path) => {
    const answer = await get(path);
    assert.equal(answer.status, 200, path);
    return [path, await answer.text()];
  })));
  for (const [path, text] of Object.entries(html)) {
    const prose = text.replace(/<code>[^]*?<\/code>/g, '');
    assert.doesNotMatch(prose, /\*\*|```|\]\(|&lt;\w|undefined/, `${path} shows Markdown or HTML as text`);
    for (const [, href] of text.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (href.startsWith('https://')) continue;
      const [to, id] = href.replaceAll('&amp;', '&').split('#');
      if (to && !html[to]) assert.equal((await get(to)).status, 200, `${path} links to ${href}`);
      if (id) assert.ok((html[to || path] ?? '').includes(`id="${id}"`), `${path} links to ${href}`);
    }
    for (const [, file] of text.matchAll(/open-simulator\/blob\/main\/([^"#<]+)/g)) {
      await assert.doesNotReject(readFile(new URL(file, root)).catch((err) => err.code === 'EISDIR' || Promise.reject(err)), `${path} links to ${file}`);
    }
  }
});

test('addresses from before the documentation was split lead to a page that is there', async () => {
  for (const [from, to] of [['write-a-flow', '/docs/steps'], ['exit-codes', '/docs/command-line#exit-codes'], ['private-repositories', '/docs/use-a-private-repository'], ['develop', '/docs/contributing']]) {
    const answer = await get(`/docs/${from}`);
    assert.deepEqual([answer.status, answer.headers.get('location')], [301, to]);
    const [path, id] = to.split('#');
    const html = await (await get(path)).text();
    if (id) assert.ok(html.includes(`id="${id}"`), to);
  }
});

test('every table has a name, headings follow each other, and white text on the buttons can be read', async () => {
  for (const path of await addresses()) {
    const html = await (await get(path)).text();
    for (const [table] of html.matchAll(/<table[^]*?<\/table>/g)) assert.match(table, /<caption>\w[^]*<th scope="col"[^]*<th scope="row"/, path);
    const levels = [...html.matchAll(/<h(\d)/g)].map((m) => Number(m[1]));
    assert.equal(levels.filter((level) => level === 1).length, 1, path);
    levels.forEach((level, i) => assert.ok(level <= (levels[i - 1] ?? 0) + 1, `${path}: heading ${i + 1} skips a level`));
  }
  const css = await readFile(new URL('site/style.css', root), 'utf8');
  const [r, g, b] = /--touch: #(..)(..)(..)/.exec(css).slice(1).map((c) => parseInt(c, 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  assert.ok(1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) >= 4.5);
});

test('the front page shows each example flow up to its screenshot, with the text that is marked on it', async () => {
  const home = await (await get('/')).text();
  assert.equal(home.match(/<mark>/g).length, 3);
  for (const last of ['about', 'settings', 'greeting']) assert.match(home, new RegExp(`- screenshot: ${last}</code></pre>`));
  assert.deepEqual(excerpt('steps:\n  - back\n  - screenshot: a\n  - home\n', 'a'), ['steps:', '  - back', '  - screenshot: a']);
});

test('the website shows HTML and code from the documentation as text', () => {
  const link = (href) => href;
  assert.equal(inline('a <b> `x | <i>` **c** [`d`](https://e.f)', link), 'a &lt;b&gt; <code>x | &lt;i&gt;</code> <strong>c</strong> <a href="https://e.f"><code>d</code></a>');
  assert.match(markdown('| A | B |\n|---|---|\n| `x|y` | 1 \\| 2 |', link), /<code>x\|y<\/code><\/th><td>1 \| 2<\/td>/);
  assert.equal(markdown('1. a\n   1. b\n   2. c\n2. d', link), '<ol><li>a<ol><li>b</li><li>c</li></ol></li><li>d</li></ol>');
  assert.equal(markdown('[![A](https://a.b/c.svg)](https://a.b)\n\nText', link), '<p>Text</p>');
  assert.equal(split('Hi. More.\n\n## One\n```\n## not a heading\n```\n## Two\n').pages.length, 2);
});

test('the website serves no other file, and says so when GitHub does not answer', async () => {
  for (const path of ['/package.json', '/docs/images', '/docs/__proto__', '/constructor', '/docs/nothing']) assert.equal((await get(path)).status, 404, path);
  assert.equal((await get('/docs/nothing')).headers.get('cache-control'), 'public, max-age=60');
  const moved = await get('//evil.example/');
  assert.equal(moved.headers.get('location'), '/evil.example');
  assert.equal((await get('/', { method: 'POST' })).status, 405);
  const { error } = console;
  console.error = () => {};
  github = () => new Response('', { status: 500 });
  try {
    const answer = await get('/');
    assert.equal(answer.status, 503);
    assert.equal(answer.headers.get('cache-control'), 'no-store');
  } finally {
    github = undefined;
    console.error = error;
  }
});

test('a shared link to any page shows a picture that the website has', async () => {
  for (const path of ['/', '/docs/steps']) {
    const picture = /<meta property="og:image" content="https:\/\/[^/]+(.+?)">/.exec(await (await get(path)).text())?.[1];
    const answer = await get(picture);
    assert.equal(answer.status, 200, path);
    const png = Buffer.from(await answer.arrayBuffer());
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  }
});
