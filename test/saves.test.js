import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { isKept, judgeSaved } from '../src/saves.js';

test('a value counts as kept although the server writes it in its own way', () => {
  for (const [one, other] of [['Ada ', 'ada'], ['2.50', '2.5'], ['+49 228 123', '+49228123'], ['a\r\nb', 'a\nb']]) assert.ok(isKept(one, other), one);
  for (const [one, other] of [['Ada', ''], ['2.5', '25'], ['', '0'], ['2026-12-31', '2026-12-30']]) assert.ok(!isKept(one, other), one);
});

test('what is not in its field is looked for in the text of the page', () => {
  const field = (label, value, more) => ({ label, value, kind: 'text', name: '', nth: 1, ...more });
  const judge = (before, fields, text = '') => {
    const { lost, unknown, kept, hasForm } = judgeSaved(before, { fields, text });
    return [lost.map(({ label, now }) => `${label}:${now}`).join(), unknown.map(({ label }) => label).join(), kept, hasForm];
  };
  assert.deepEqual(judge([field('Name', 'Ada')], [field('Name', 'Ada')]), ['', '', 1, true]);
  assert.deepEqual(judge([field('Name', 'Ada')], [field('Name', '')]), ['Name:', '', 0, true]);
  assert.deepEqual(judge([field('Name', 'Ada')], [field('Name', '')], 'Hello ADA'), ['', '', 1, true]);
  assert.deepEqual(judge([field('Name', 'Ada'), field('Pieces', '2')], [], 'Hello'), ['Name:undefined', 'Pieces', 0, false]);
  assert.deepEqual(judge([field('Name', 'Ada', { nth: 2 })], [field('Name', 'Ben'), field('Name', 'Ada', { nth: 2 })]), ['', '', 1, true]);
});

const FORM = `<label>Name <input name="who"></label><label>City <input name="city"></label><label>Notes <textarea name="notes"></textarea></label>
  <label>Tea <select name="tea"><option value="">Choose<option value="a">Assam<option value="s">Sencha</select></label>
  <label><input type="checkbox" name="news"> News</label><label>Password <input type="password" name="password" value="tea-1"></label>`;
/** An app that shows a profile in a form, sends it to `to`, and says "Saved". */
const app = (to, { body = FORM, late = 0, start = 'load()' } = {}) => `<!doctype html><title>Profile</title><h1>Profile</h1><form>${body}<button>Save</button></form><p id="p"></p><script>
  const form = document.querySelector('form');
  const load = async () => {
    const data = await (await fetch('/api/me')).json();
    setTimeout(() => { for (const [name, value] of Object.entries(data)) if (form[name]) form[name][form[name].type === 'checkbox' ? 'checked' : 'value'] = value; }, ${late});
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    const data = { ...Object.fromEntries(new FormData(form)), news: form.news?.checked };
    ${to ? `await fetch('${to}', { method: 'PUT', body: JSON.stringify(data) });` : ''}
    p.textContent = 'Saved';
  };
  ${start};
</script>`;
const PAGES = {
  '/right': app('/api/all'), '/late': app('/api/all', { late: 1200 }), '/drops': app('/api/some'), '/refuses': app('/api/no'), '/nothing': app(''),
  '/dialog': app('/api/all', { start: "form.hidden = true; document.body.insertAdjacentHTML('beforeend', '<button id=e>Edit</button>'); const box = form; box.remove(); e.onclick = () => { document.body.append(box); box.hidden = false; load(); }" }),
  '/new': app('/api/all', { start: "fetch('/api/me').then((a) => a.json()).then((me) => { if (me.who) p.textContent = `${me.who} from ${me.city}, ${me.notes}, Sencha`; })" }),
  '/add': app('/api/all', { start: '' }).replace("p.textContent = 'Saved'", "location = '/right'"),
  '/usual': app('/api/all', { start: '', body: `${FORM}<label>Size <select name="size"><option>Large</select></label>` }).replace("p.textContent = 'Saved'", "location = '/shows'"),
  '/shows': app('', { body: `${FORM}<label>Size <select name="size"><option>Large</select></label>` }),
  '/thanks': app('/api/all', { start: '' }),
  '/none': '<!doctype html><title>Tea</title><button>Save</button>',
};
let me = {};
let server;
let base;
let driver;
before(async () => {
  server = createServer(async (req, res) => {
    const say = (status, body, type = 'application/json') => res.writeHead(status, { 'content-type': type }).end(body);
    let body = '';
    for await (const part of req) body += part;
    if (req.url === '/api/me') return say(200, JSON.stringify(me));
    if (req.url === '/api/no') return say(500, '{}');
    if (req.url === '/api/all') me = JSON.parse(body);
    if (req.url === '/api/some') me = { ...JSON.parse(body), city: me.city, notes: '', news: false };
    if (req.method === 'PUT') return say(200, '{}');
    return say(200, PAGES[req.url] ?? '', 'text/html');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.closeAllConnections();
  server?.close();
});

const run = (step) => runStep(driver, normalizeStep(step), {});
const check = async (path, step = 'Save', { open, isEmpty } = {}) => {
  me = { city: 'Bonn' };
  await run({ open: base + path });
  if (open) await run({ tap: open });
  if (!isEmpty) {
    await driver.page.locator('[name=who]').fill('Ada Lee ');
    await driver.page.locator('[name=city]').fill('Cologne');
    await driver.page.locator('[name=notes]').fill('No milk');
    await driver.page.locator('[name=tea]').selectOption('s');
    await driver.page.locator('[name=news]').check();
  }
  return run({ assertSaves: step }).then(({ text }) => text, (err) => err.message.replaceAll(base, ''));
};

test('a form that saves everything passes', async () => {
  for (const path of ['/right', '/late']) assert.equal(await check(path), '5 of 5 fields are there after the page was opened again', path);
  assert.equal(await check('/new'), '4 of 5 fields are there after the page was opened again. Not seen: News', 'what it made shows as text');
});

test('a form for something new is empty again, and what it made shows where it leads', async () => {
  assert.equal(await check('/add'), '5 of 5 fields are there after the page was opened again');
  assert.equal(await check('/usual'), '6 of 6 fields are there after the page was opened again', 'a choice that is always made there says nothing');
  assert.match(await check('/thanks'), /^nothing that was filled in shows again after "Save": the form is empty/);
});

test('fields that are dropped are named', async () => {
  assert.equal(await check('/drops'), 'not all that "Save" saves is there when the page is opened again:\n"City" was "Cologne" and is "Bonn" now\n"Notes" was "No milk" and is empty now\n"News" was on and is off now');
  assert.match(await check('/drops', { text: 'Save', except: ['City', 'News'] }), /again:\n"Notes" was [^\n]+$/);
  assert.match(await check('/nothing'), /"Name" was "Ada Lee" and is empty now[^]*\nThe tap sent nothing to a server$/);
  assert.equal(await check('/refuses'), 'the server did not save it: PUT /api/no answered 500');
});

test('steps lead back to a form, and what cannot be checked is said', async () => {
  assert.match(await check('/dialog', 'Save', { open: 'Edit' }), /shows neither the form nor what was in it/);
  assert.equal(await check('/dialog', { text: 'Save', steps: [{ tap: 'Edit' }] }, { open: 'Edit' }), '5 of 5 fields are there after the page was opened again');
  assert.match(await check('/none', 'Save', { isEmpty: true }), /no field belongs to "Save"/);
  assert.throws(() => normalizeStep({ assertSaves: { text: 'Save', steps: [] } }), /way back to the form/);
  assert.throws(() => normalizeStep({ assertSaves: { text: 'Save', steps: ['screenshot'] } }), /cannot take screenshot/);
});
