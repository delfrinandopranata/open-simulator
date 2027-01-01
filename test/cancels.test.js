import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** A tea with a form in a dialog. `input` runs while somebody types, `cancel` with the button, and `open` before the dialog opens. */
const dialog = ({ input = '', cancel = 'box.close()', open = 'field.value = tea.name', more = '' } = {}) => `<!doctype html><html lang="en"><title>Tea</title><meta name="viewport" content="width=device-width"><h1></h1><button id="edit">Edit</button>
<dialog id="box"><label>Name <input id="field"></label><button id="cancel">Cancel</button><button>Save</button></dialog>${more}<script>
const tea = { name: localStorage.getItem(location.pathname) ?? 'Sencha' };
const field = document.querySelector('#field'), box = document.querySelector('#box');
const draw = () => (document.querySelector('h1').textContent = tea.name);
const keep = () => localStorage.setItem(location.pathname, field.value);
document.querySelector('#edit').onclick = () => { ${open}; box.showModal(); };
field.oninput = () => { ${input} };
document.querySelector('#cancel').onclick = () => { ${cancel} };
draw();</script></html>`;
const PAGES = new Map([
  ['/right', dialog()],
  ['/shows', dialog({ input: 'tea.name = field.value', cancel: 'draw(); box.close()' })],
  ['/again', dialog({ open: 'field.value ||= tea.name' })],
  ['/saves', dialog({ cancel: 'keep(); box.close()' })],
  ['/nothing', dialog({ cancel: '' })],
  ['/asks', dialog({ cancel: 'sure.showModal()', more: '<dialog id="sure">Discard your changes?<button onclick="sure.close(); box.close()">Discard</button></dialog>' })],
  ['/confirms', dialog({ cancel: "if (confirm('Discard?')) box.close()" })],
  // A form that is a page of its own, and one that goes back to what it held.
  ['/form', '<!doctype html><html lang="en"><title>Tea</title><label>Name <input value="Sencha"></label><a href="/list">Cancel</a></html>'],
  ['/list', '<!doctype html><html lang="en"><title>Teas</title><h1>Teas</h1><p>Sencha</p></html>'],
  ['/reset', '<!doctype html><html lang="en"><title>Tea</title><form><label>Name <input value="Sencha"></label><button type="reset">Cancel</button></form></html>'],
]);
let server, home, driver;
before(async () => {
  server = createServer((req, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(PAGES.get(req.url) ?? ''));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  await new Promise((done) => server.close(done));
});
const run = (step) => runStep(driver, normalizeStep(step));
const change = async (path) => {
  await driver.open(home + path);
  if (!/form|reset/.test(path)) await run({ tap: 'Edit' });
  await run({ type: { text: 'Matcha', into: 'Name', reveal: true } });
};
const check = async (path, more = { steps: [{ tap: 'Edit' }] }) => {
  await change(path);
  return run({ assertCancels: { text: 'Cancel', exact: true, ...more } });
};

test('Cancel gives up the change', async () => {
  for (const [path, more] of [['/right'], ['/confirms'], ['/asks', { steps: [{ tap: 'Edit' }], confirm: 'Discard' }], ['/form', {}], ['/reset', {}]]) assert.match(await check(path, more).then(({ text }) => text, String), /^1 change is gone after "Cancel"$/, path);
});

test('Cancel keeps the change', async () => {
  await assert.rejects(check('/shows'), /^Error: "Cancel" does not give up the change:\nthe page shows "Matcha", which was given up in "Name"\n"Name" holds "Matcha" again when the form is opened again/);
  await assert.rejects(check('/again'), /^Error: "Cancel" does not give up the change:\n"Name" holds "Matcha" again when the form is opened again\. [^\n]*$/);
  await assert.rejects(check('/saves'), /^Error: "Cancel" does not give up the change:\n"Name" holds "Matcha" and not "Sencha" after the page was opened anew, so the change was kept$/);
  await assert.rejects(check('/nothing'), /"Name" still holds "Matcha" right after the tap/);
});

test('where nothing can be told', async () => {
  await assert.rejects(check('/asks'), /the page asks "Discard your changes\? ?Discard" after "Cancel"\. Name the button/);
  await assert.rejects(check('/right', {}), /Add the steps that lead to it/);
  await driver.open(`${home}/right`);
  await run({ tap: 'Edit' });
  await assert.rejects(run({ assertCancels: { text: 'Cancel', steps: [{ tap: 'Edit' }] } }), /Change one before this step/);
});
