import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const page = (body, script = '') => `<!doctype html><html lang="en"><title>Notes</title><meta name="viewport" content="width=device-width"><h1>Notes</h1>${body}<script>${script}</script></html>`;
const FORM = '<p><a href="/home">Home</a></p><label>Note <textarea></textarea></label><button>Save</button>';
/** An app that draws its pages itself, so going back brings an empty form. `leave` is what its link does first. */
const app = (leave, draft = '') => page('<main></main>', `
const main = document.querySelector('main');
const go = () => { history.pushState({}, '', '/app/home'); draw(); };
const draw = () => {
  main.innerHTML = location.pathname.endsWith('home') ? '<p>Welcome</p>' : '<button id="home">Home</button> <label>Note <textarea></textarea></label><div id="ask" role="alertdialog" hidden>Discard your changes? <button>Stay</button></div>';
  const note = document.querySelector('textarea');
  if (!note) return;
  ${draft}
  document.querySelector('#home').onclick = () => { ${leave} };
};
onpopstate = draw;
draw();`);
const PAGES = new Map([
  ['/home', page('<p>Welcome</p>')],
  ['/plain', page(FORM)],
  ['/asks', page(FORM, "const note = document.querySelector('textarea'); addEventListener('beforeunload', (e) => { if (note.value) e.preventDefault(); });")],
  ['/draft', page(FORM, "const note = document.querySelector('textarea'); note.value = localStorage.draft ?? ''; note.oninput = () => { localStorage.draft = note.value; };")],
  ['/app/loses', app('go();')],
  ['/app/confirms', app("if (confirm('Leave without saving?')) go();")],
  ['/app/dialog', app("document.querySelector('#ask').hidden = false;")],
  ['/app/returns', page('<main></main>', `
    const main = document.querySelector('main');
    main.innerHTML = '<button>Home</button> <label>Note <textarea></textarea></label><p></p>';
    document.querySelector('button').onclick = () => {
      history.pushState({}, '', '/app/home');
      setTimeout(() => { history.back(); document.querySelector('p').textContent = 'You have unsaved changes'; }, 300);
    };`)],
  ['/app/draft', app('go();', "note.value = sessionStorage.note ?? ''; note.oninput = () => { sessionStorage.note = note.value; };")],
  ['/app/still', app('')],
  ['/modal', page('<button id="new">New note</button><dialog aria-label="New note"><label>Note <textarea></textarea></label><button>Close</button></dialog>', "const dialog = document.querySelector('dialog'); document.querySelector('#new').onclick = () => { dialog.querySelector('textarea').value = ''; dialog.showModal(); }; dialog.querySelector('button').onclick = () => dialog.close();")],
]);

let server;
let base;
let driver;
before(async () => {
  server = createServer((req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(PAGES.get(req.url) ?? '');
  }).listen(0);
  await new Promise((done) => server.once('listening', done));
  base = `http://localhost:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server.closeAllConnections();
  server.close();
});

const run = async (path, step, first = []) => {
  for (const one of [{ open: base + path }, ...first, { type: { into: 'Note', text: 'Two bags of tea' } }]) await runStep(driver, normalizeStep(one));
  return runStep(driver, normalizeStep(step));
};
const home = { assertUnsaved: [{ tap: 'Home' }] };
const noteNow = () => driver.page.evaluate(() => document.querySelector('textarea').value);

test('assertUnsaved finds a form that a reload empties', async () => {
  await assert.rejects(run('/plain', 'assertUnsaved'), /^Error: a reload leaves the form without a question, and what was not saved is lost:\n"Note" was filled in, and is not there any more/);
});

test('assertUnsaved passes a page that asks, and stays there', async () => {
  for (const step of ['assertUnsaved', home]) {
    assert.match((await run('/asks', step)).text, /^the page asks before it leaves$/);
    assert.equal(await noteNow(), 'Two bags of tea');
    assert.ok(driver.page.url().endsWith('/asks'));
  }
  assert.match((await run('/app/confirms', home)).text, /asks before it leaves: "Leave without saving\?"/);
  assert.match((await run('/app/returns', home)).text, /"You have unsaved changes"/);
  assert.match((await run('/app/dialog', home)).text, /asks before it leaves: "Discard your changes\?/);
});

test('assertUnsaved passes a page that keeps a draft', async () => {
  assert.match((await run('/draft', 'assertUnsaved')).text, /^1 field is still filled in after a reload$/);
  assert.match((await run('/app/draft', home)).text, /after the person left and came back$/);
});

test('assertUnsaved finds links and dialogs that lose the text', async () => {
  await assert.rejects(run('/app/loses', home), /these steps leave the form without a question.*\n"Note" was filled in, and is not there any more/);
  const open = [{ tap: 'New note' }];
  await assert.rejects(run('/modal', { assertUnsaved: [{ tap: 'Close' }] }, open), /"Note" was filled in, and is gone\n.*again: \[/);
  await assert.rejects(run('/modal', { assertUnsaved: { steps: [{ tap: 'Close' }], again: open } }, open), /not there any more when the person comes back/);
});

test('assertUnsaved needs a form that is filled in, and steps that leave it', async () => {
  await assert.rejects(run('/app/still', home), /do not leave the form/);
  await runStep(driver, normalizeStep({ open: `${base}/plain` }));
  await assert.rejects(runStep(driver, normalizeStep('assertUnsaved')), /no field for text is filled in/);
  assert.throws(() => normalizeStep({ assertUnsaved: { again: [{ tap: 'New' }] } }), /again needs steps/);
});
