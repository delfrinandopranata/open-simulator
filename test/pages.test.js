import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let driver;
let server;
let site;
const NAMES = Array.from({ length: 23 }, (_, i) => `Tea ${String.fromCharCode(65 + i)}`);
const page = (body) => `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Teas</title><nav><a href="/">Home</a> <a href="/about">About</a></nav><h1>Teas</h1>${body}`;
const row = (name) => `<tr style="height: 90px"><td>${name}</td><td>$4.00</td></tr>`;
/** A list that the server cuts into pages. `slip` is how many entries it sends once more, `isOpen` keeps the link to the next page. */
const paged = (query) => {
  const at = Number(query.get('page') ?? 1);
  const slip = Number(query.get('slip') ?? 0);
  const from = (at - 1) * (10 - slip);
  const rows = NAMES.slice(from, from + 10);
  const isLast = from + 10 >= NAMES.length;
  if (query.has('numbers')) return page(`<table>${rows.map(row).join('')}</table><p>${[1, 2, 3].map((n) => (n === at ? `<b>${n}</b>` : `<a href="?numbers&page=${n}">${n}</a>`)).join(' ')}</p>`);
  const next = !isLast || query.has('open') ? `<a href="?slip=${slip}${query.has('open') ? '&open' : ''}&page=${at + 1}">Next</a>` : '<span>Next</span>';
  return page(`<table><tr><th>Name</th><th>Price</th></tr>${rows.length ? rows.map(row).join('') : '<tr><td colspan="2">No teas</td></tr>'}</table><p>${from + 1}–${Math.min(from + 10, NAMES.length)} of ${NAMES.length}</p>${next}`);
};
/** A list in a script: \`skip\` entries are lost between two pages, \`end\` is what the button does on the last page. */
const scripted = (query) => page(`<ul id="teas"></ul><p id="says"></p><button id="more">${query.get('grows') ? 'Load more' : 'Next'}</button><script>
  const names = ${JSON.stringify(query.has('alike') ? NAMES.map((_, i) => `Tea for ${i % 3}`) : NAMES)}, grows = ${query.has('grows')}, step = 10 + ${Number(query.get('skip') ?? 0)}, end = '${['gone', 'still', 'again'].find((end) => end === query.get('end')) ?? 'off'}';
  let from = 0;
  const draw = () => {
    const rows = names.slice(from, from + 10).map((name) => '<li><b>' + name + '</b> <i>new</i></li>').join('');
    if (grows) teas.insertAdjacentHTML('beforeend', rows); else teas.innerHTML = rows;
    says.textContent = grows ? 'Showing ' + teas.children.length + ' of ' + names.length : from + 1 + ' to ' + Math.min(from + 10, names.length) + ' of ' + names.length;
    const isLast = from + step >= names.length;
    if (isLast && end === 'off') more.disabled = true;
    if (isLast && end === 'gone') more.remove();
  };
  more.onclick = () => setTimeout(() => { const isLast = from + step >= names.length; if (isLast && end === 'still') return; from = isLast ? 0 : from + step; draw(); }, 100);
  draw();
</script>`);
/** Asks the server for more once its end comes into view. */
const endless = (query) => page(`<div id="teas"></div><div id="end" style="height: 20px"></div><script>
  const names = ${JSON.stringify(NAMES)}, slip = ${Number(query.get('slip') ?? 0)};
  let from = 0;
  const more = async () => { if (from >= names.length) return; const part = names.slice(Math.max(0, from - slip), from + 10); from += 10; await fetch('/slow'); teas.insertAdjacentHTML('beforeend', part.map((name) => '<article style="height: 150px"><h2>' + name + '</h2></article>').join('')); };
  more().then(() => new IntersectionObserver(([end]) => { if (end.isIntersecting) more(); }).observe(document.querySelector('#end')));
</script>`);

before(async () => {
  driver = await createDriver('browser', { device: 'Pixel 9' });
  server = createServer(({ url }, res) => {
    const { pathname, searchParams } = new URL(url, 'http://localhost');
    const answer = { '/paged': paged, '/scripted': scripted, '/endless': endless }[pathname];
    res.setHeader('content-type', 'text/html; charset=utf-8');
    setTimeout(() => res.end(answer ? answer(searchParams) : page('<p>Hello</p>')), pathname === '/slow' ? 300 : 0);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  site = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await driver?.stop();
  server?.close();
});
const check = async (path, step) => {
  await driver.open(`${site}/${path}`);
  try {
    return (await runStep(driver, normalizeStep(step === undefined ? 'assertPages' : { assertPages: step }))).text;
  } catch (err) {
    return err.message;
  }
};
const next = { text: 'Next', exact: true, timeout: '1s' };

test('a list with every entry on one page passes', async () => {
  assert.equal(await check('paged', next), '23 entries on 3 pages');
  assert.equal(await check('scripted', next), '23 entries on 3 pages');
  assert.equal(await check('scripted?end=gone', next), '23 entries on 3 pages');
  assert.equal(await check('scripted?grows=1', { text: 'Load more', timeout: '1s' }), '23 entries on 3 pages');
  assert.equal(await check('paged', { ...next, pages: 2 }), '20 entries on 2 pages, and there are more');
  assert.equal(await check('paged?numbers', { text: '2', exact: true }), '23 entries on 3 pages');
  assert.equal(await check('endless'), '23 entries on 3 pages');
});

test('entries that come twice are named with their pages', async () => {
  assert.match(await check('paged?slip=1', next), /^the list is not right:\n"Tea J \$4\.00" stands on page 1 and again on page 2\n"Tea S \$4\.00" stands on page 2 and again on page 3\nEntries come twice if/);
  assert.match(await check('endless?slip=1'), /"Tea J" stands on page 1 and again on page 2/);
  assert.equal(await check('paged?slip=1', { ...next, except: ['stands on page'] }), '23 entries on 3 pages');
});

test('entries that never show are counted', async () => {
  assert.equal(await check('scripted?skip=1', next), 'the list is not right:\nthe page counts 23 entries, but only 21 different ones show');
});

test('a button that leads nowhere at the end is found', async () => {
  assert.match(await check('paged?open', next), /^the list is not right:\nafter page 3, "Next" leads to a page without entries$/);
  assert.match(await check('scripted?end=still', next), /^the list is not right:\non page 3, the last one, "Next" can still be tapped and nothing changes$/);
  assert.match(await check('scripted?end=again', next), /after page 3, "Next" leads back to a page that was there before$/);
});

test('entries with the same words are not taken for one', async () => {
  assert.equal(await check('scripted?alike', next), '23 entries on 3 pages');
});

test('without a list that changes, the step says so', async () => {
  assert.match(await check('about'), /^no list gets longer at the end of the page\. If a button leads to more entries, name it/);
  assert.match(await check('scripted?end=still&skip=90', next), /^no list changes after a tap on "Next"$/);
});
