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

test('the website has a page for every part of the README, and none of its links leads nowhere', async () => {
  const pages = await addresses();
  assert.ok(pages.includes('/docs/write-a-flow') && pages.includes('/docs/build-your-app'), pages.join());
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
    for (const [, file] of text.matchAll(/open-simulator\/blob\/main\/([^"#]+)/g)) {
      await assert.doesNotReject(readFile(new URL(file, root)).catch((err) => err.code === 'EISDIR' || Promise.reject(err)), `${path} links to ${file}`);
    }
  }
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
  assert.equal(split('Hi. More.\n\n## One\n```\n## not a heading\n```\n## Two\n').pages.length, 2);
});

test('the website serves no other file, and says so when GitHub does not answer', async () => {
  for (const path of ['/package.json', '/docs/images', '/docs/__proto__', '/constructor', '/docs/nothing']) assert.equal((await get(path)).status, 404, path);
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
  for (const path of ['/', '/docs/write-a-flow']) {
    const picture = /<meta property="og:image" content="https:\/\/[^/]+(.+?)">/.exec(await (await get(path)).text())?.[1];
    const answer = await get(picture);
    assert.equal(answer.status, 200, path);
    const png = Buffer.from(await answer.arrayBuffer());
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  }
});
