import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { pickOther } from '../src/saves.js';

test('the other person changes a field that this one left alone', () => {
  const field = (label, value, more) => ({ label, value, kind: 'text', name: '', nth: 1, isOff: false, takes: 'words', most: 0, max: '', ...more });
  const pick = (theirs, mine = theirs, wanted) => {
    const found = pickOther(theirs, mine, wanted);
    return found && `${found.field.label}: ${found.text}`;
  };
  assert.equal(pick([field('Name', 'Ada'), field('Notes', 'Tea', { takes: 'lines' })]), 'Notes: Tea2');
  assert.equal(pick([field('City', ''), field('Name', 'Ada')]), 'Name: Ada2', 'a field that holds something shows better whether it was loaded');
  assert.equal(pick([field('City', '')]), 'City: Two');
  assert.equal(pick([field('Name', 'Ada'), field('City', 'Bonn')], [field('Name', 'Ada Lee'), field('City', 'Bonn')]), 'City: Bonn2');
  assert.equal(pick([field('Name', 'Ada')], [field('Name', 'Ada Lee')]), undefined);
  assert.equal(pick([field('Code', 'AB', { most: 2 }), field('Pieces', '9', { takes: 'number', max: '9' })]), 'Pieces: 8');
  assert.equal(pick([field('Mail', 'a@b.example', { takes: '' }), field('Id', '7', { isOff: true })]), undefined);
  assert.equal(pick([field('Mail', 'a@b.example', { takes: '' })], [], { name: 'Mail', value: 'c@d.example' }), 'Mail: c@d.example');
});

/** A contact in a form. `save` sends it, and `more` is what else the page does. */
const app = (save, more = '') => `<!doctype html><title>Contact</title><h1>Contact</h1><form><label>Name <input name="who"></label><label>City <input name="city"></label><label>Notes <textarea name="notes"></textarea></label><button>Save</button></form><p id="p"></p><script>
  const form = document.querySelector('form');
  let seen = {};
  const values = () => Object.fromEntries(new FormData(form));
  const send = async (address, data) => { const answer = await fetch(address, { method: 'PUT', body: JSON.stringify(data) }); return answer.ok; };
  const load = async () => {
    seen = await (await fetch('/api/contact')).json();
    setTimeout(() => { for (const name of ['who', 'city', 'notes']) form[name].value = seen[name]; }, 300);
  };
  form.onsubmit = async (event) => { event.preventDefault(); ${save} };
  ${more || 'load();'}
</script>`;
const ALL = "await send('/api/all', values()); p.textContent = 'Saved';";
const PAGES = new Map(Object.entries({
  '/all': app(ALL),
  '/changed': app("await send('/api/all', Object.fromEntries(Object.entries(values()).filter(([name, value]) => value !== seen[name]))); p.textContent = 'Saved';"),
  '/version': app("p.textContent = (await send('/api/version', { ...values(), version: seen.version })) ? 'Saved' : 'Somebody else changed this contact';"),
  '/silent': app("await send('/api/version', { ...values(), version: seen.version });"),
  '/dialog': app(ALL, "form.remove(); document.body.insertAdjacentHTML('beforeend', '<button id=e>Edit</button>'); e.onclick = () => { document.body.append(form); load(); };"),
  '/add': app("await send('/api/new', values()); form.reset();", ' '),
  '/refuses': app("await send('/api/no', values());"),
  // Like many apps: words around the name of a field, a long way down, and a button that is off until something changed.
  '/long': app(ALL, "for (const label of document.querySelectorAll('label')) { label.firstChild.data += ': *'; label.style = 'display: block; margin: 0 0 900px'; } const save = document.querySelector('button'); save.disabled = true; form.oninput = () => { save.disabled = false; }; load();"),
  '/one': '<!doctype html><title>One</title><form><label>Name <input name="who" value="Ada"></label><button>Save</button></form>',
  '/none': '<!doctype html><title>Tea</title><button>Save</button>',
}));
let contact;
let server;
let base;
let driver;
before(async () => {
  server = createServer(async (req, res) => {
    const say = (status, body, type = 'application/json') => res.writeHead(status, { 'content-type': type }).end(body);
    let body = '';
    for await (const part of req) body += part;
    if (req.url === '/api/contact') return say(200, JSON.stringify(contact));
    if (req.url === '/api/no') return say(422, '{}');
    if (req.url === '/api/version' && JSON.parse(body).version !== contact.version) return say(409, '{}');
    if (['/api/all', '/api/version'].includes(req.url)) contact = { ...contact, ...JSON.parse(body), version: contact.version + 1 };
    if (req.method === 'PUT') return say(200, '{}');
    return say(200, PAGES.get(req.url) ?? '', 'text/html');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.close();
});
beforeEach(() => {
  contact = { who: 'Ada', city: 'Bonn', notes: 'Likes tea', version: 1 };
});

const run = (step) => runStep(driver, normalizeStep(step));
/** Changes the city, and saves with the step. */
const save = async (path, step = 'Save', { edit } = {}) => {
  await run({ open: base + path });
  if (edit) await run({ tap: 'Edit' });
  if (path !== '/add') await driver.page.waitForFunction(() => document.querySelector('form')?.who.value === 'Ada');
  await run({ scrollTo: 'City' });
  await run({ type: { text: 'Kiel', into: 'City', reveal: true } });
  await run({ scrollTo: 'Save' });
  return (await run({ assertNoOverwrite: step })).text;
};

test('assertNoOverwrite names what the later save wipes out', async () => {
  await assert.rejects(save('/all'), { message: '"Save" wiped out what somebody else saved while this form was open:\n"Notes" was "Likes tea 2" after the other person saved, and is "Likes tea" again\nSend only the fields that this person changed, or send along which version they saw, such as its number or If-Match, and let the server answer 409 or 412 if there is a newer one' });
  assert.equal(contact.city, 'Kiel');
  assert.equal(driver.page.url(), `${base}/all`, 'the flow goes on in its own tab');
  assert.equal(driver.context.pages().length, 1);
  contact.city = 'Bonn';
  await assert.rejects(save('/all', { text: 'Save', with: { City: 'Ulm' } }), /"City" was "Ulm" after the other person saved, and is "Kiel" now/);
  await assert.rejects(save('/all', { text: 'Save', with: { Name: 'Ben' } }), /"Name" was "Ben" after the other person saved, and is "Ada" again/);
  contact.notes = 'Likes tea';
  await assert.rejects(save('/long'), /"Notes" was "Likes tea 2" after the other person saved/);
  await assert.rejects(save('/dialog', { text: 'Save', steps: [{ tap: 'Edit' }] }, { edit: true }), /"Notes" was "Likes tea 2"/);
});

test('assertNoOverwrite passes a page that keeps both changes, or that refuses the later one', async () => {
  assert.equal(await save('/changed'), 'what somebody else saved while this form was open is still there, "Likes tea 2" in "Notes", and so is the change of this flow');
  assert.deepEqual([contact.city, contact.notes], ['Kiel', 'Likes tea 2']);
  contact.city = 'Bonn';
  driver.takeErrors();
  const kept = 'what somebody else saved while this form was open is still there, "Likes tea 2 2" in "Notes". The later change was refused: PUT /api/version answered 409';
  assert.equal((await save('/version')).replace(base, ''), kept);
  assert.deepEqual(driver.takeErrors(), [], 'the answer that the step hopes for is no error');
  assert.match(await save('/silent'), /answered 409, and the page shows no word about it$/);
});

test('assertNoOverwrite says why it cannot tell', async () => {
  await assert.rejects(save('/dialog', 'Save', { edit: true }), /a second tab at the same address does not show the form that "Save" saves\. Add the steps/);
  await assert.rejects(save('/add'), /does not show when the page is opened again\. If the form refused it, .+ A form for something new does not work here/);
  await assert.rejects(save('/refuses'), /the server did not save the change of the other person, "Likes tea 2" in "Notes": PUT .*\/api\/no answered 422\. Name another field/);
  await assert.rejects(save('/all', { text: 'Save', with: { Street: 'Ring' } }), /no field for text is called "Street"\. These are there: "Name", "City", "Notes"/);
  await run({ open: `${base}/none` });
  await assert.rejects(run({ assertNoOverwrite: 'Save' }), /no field belongs to "Save"/);
  await run({ open: `${base}/one` });
  await run({ type: { text: 'Ben', into: 'Name' } });
  await assert.rejects(run({ assertNoOverwrite: 'Save' }), /the form has no second field for text that this flow left as it was/);
});

test('assertNoOverwrite takes one field for the other person, and steps that lead to the form', () => {
  assert.throws(() => normalizeStep({ assertNoOverwrite: { text: 'Save', with: { a: 1, b: 2 } } }), /with must name one field/);
  assert.throws(() => normalizeStep({ assertNoOverwrite: { text: 'Save', with: 'Notes' } }), /with must name one field/);
  assert.throws(() => normalizeStep({ assertNoOverwrite: { text: 'Save', steps: [] } }), /steps must be the way back to the form/);
  assert.throws(() => normalizeStep({ assertNoOverwrite: { text: 'Save', steps: [{ open: '/' }] } }), /assertNoOverwrite cannot take open/);
});
