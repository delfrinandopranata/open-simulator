import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** A checkout of two steps that is drawn anew with each of them. Each name in `wrong` takes one thing away that a good one has. */
const checkout = (...wrong) => `<!doctype html><html lang="en"><title>Shop</title><meta name="viewport" content="width=device-width"><h1>Checkout</h1><form id="f"></form><script>
const wrong = new Set('${wrong.join(' ')}'.split(' ')), answers = {};
const STEPS = [
  '<label>Name <input name="name"></label><label>Country <select name="country"><option value="">Choose</option><option>Japan</option><option>Peru</option></select></label><label><input type="checkbox" name="gift"> As a gift</label><button>Continue</button>',
  '<label>Street <input name="street"></label><button type="button" id="back">${wrong.includes('name') ? 'Change who' : 'Back'}</button><button>Continue</button>',
];
let at = 0;
const keep = () => { for (const el of f.elements) if (el.name && !(wrong.has('street') && el.name === 'street') && !(wrong.has('list') && el.name === 'country')) answers[el.name] = el.type === 'checkbox' ? el.checked : el.value; };
const draw = (i) => { at = i; f.innerHTML = STEPS[i]; for (const el of f.elements) if (el.name in answers) el.type === 'checkbox' ? el.checked = answers[el.name] : el.value = answers[el.name]; if (i) back.onclick = () => { if (wrong.has('dead')) return; keep(); wrong.has('entry') ? draw(0) : history.back(); }; };
f.onsubmit = (e) => { e.preventDefault(); if (at) return; if (!f.elements.name.value) return; keep(); if (!wrong.has('entry')) history.pushState(1, '', '#street'); draw(1); };
onpopstate = () => { if (at) keep(); if (wrong.has('browser')) for (const name in answers) delete answers[name]; draw(history.state ?? 0); };
draw(0);
</script></html>`;
const PAGES = new Map([
  ['/', '<!doctype html><title>Shop</title><h1>Teas</h1>'],
  ...[[], ['list'], ['street'], ['browser'], ['entry'], ['dead'], ['name']].map((wrong) => [`/${wrong.join('-')}-form`, checkout(...wrong)]),
  // Two pages that the server sends, with no button back.
  ['/pages', '<!doctype html><title>Shop</title><form action="/pages2"><label>Name <input name="name"></label><button>Continue</button></form>'],
  ['/pages2?name=Ada', '<!doctype html><title>Shop</title><form><label>Street <input></label><button>Continue</button></form>'],
  ['/stuck', '<!doctype html><title>Shop</title><label>Name <input></label><button>Continue</button>'],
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
const check = async (path, more = {}, isFilled = true) => {
  await driver.open(`${home}/`);
  await driver.open(home + path);
  if (isFilled) await run({ type: { text: 'Ada', into: 'Name' } });
  if (path.endsWith('form') && isFilled) {
    await run({ select: { text: 'Country', option: 'Peru' } });
    await run({ tap: 'As a gift' });
  }
  return run({ assertWizard: { text: 'Continue', timeout: 1500, ...more } }).then(({ text }) => text, ({ message }) => message);
};
const WRONG = 'the form does not keep its answers on the way back:\n';

test('a form that keeps its answers passes, and its next step is open then', async () => {
  assert.equal(await check('/-form'), '3 answers are still there after going back');
  const { fields } = await driver.fieldsNow();
  assert.deepEqual(fields.map(({ label, value }) => [label, value]), [['Street', '']]);
  assert.equal(await check('/name-form', { back: 'Change who' }), '3 answers are still there after going back');
  assert.equal(await check('/pages'), '1 answer is still there after going back with the browser');
});

test('a form that loses answers on the way back fails', async () => {
  const lost = '"Country" does not hold what was filled in any more';
  assert.equal(await check('/list-form'), `${WRONG}after "Back", ${lost}\nafter the Back of the browser or the phone, ${lost}`);
  assert.equal(await check('/street-form'), `${WRONG}what somebody writes into "Street" is gone when they go back once and on again`);
  assert.match(await check('/browser-form'), /after the Back of the browser or the phone, "Name", "Country", "As a gift" do not hold|after "Back", "Name", "Country", "As a gift" do not hold/);
  assert.equal(await check('/entry-form'), `${WRONG}the Back of the browser or the phone leads out of the form and not to the step before, so the answers are gone for whoever presses it. Give each step an entry of its own, with history.pushState or an address`);
  assert.equal(await check('/entry-form', { except: 'Back of the browser' }), '3 answers are still there after going back');
});

test('a form that cannot be tried says why', async () => {
  assert.match(await check('/-form', {}, false), /^no field of this step is filled in/);
  assert.match(await check('/stuck'), /^"Continue" does not lead to the next step: "Name" still shows/);
  assert.match(await check('/dead-form'), /^"Back" does not lead back to the step before: "Name" does not show/);
  assert.throws(() => normalizeStep({ assertWizard: { text: 'Continue', back: [] } }), /back must be the text/);
});
