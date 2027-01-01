import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const DRAW = "const draw = () => { knob.style.background = on ? 'green' : 'gray'; knob.ariaChecked = String(on); };";
const SEND = "fetch('/set', { method: 'POST', body: String(on) })";
/** A settings page with one switch, made in different ways. */
const page = (on, { draw = DRAW, tap = `const was = !on; ${SEND}.then((answer) => { if (!answer.ok) { on = was; draw(); } });`, role = 'role="switch"' } = {}) => `<!doctype html><html lang="en"><title>Settings</title><meta name="viewport" content="width=device-width"><h1>Settings</h1>
<button id="knob" ${role}>Mails</button><script>let on = ${on}; const knob = document.querySelector('#knob'); ${draw} knob.onclick = () => { on = !on; draw(); ${tap} }; draw();</script></html>`;
const PAGES = {
  '/good': {},
  '/hopes': { tap: `${SEND}.catch(() => {});` },
  '/mute': { role: '', draw: DRAW.replace('knob.ariaChecked = String(on);', '') },
  '/stuck': { draw: DRAW.replace('knob.ariaChecked = String(on);', "knob.ariaChecked = 'false';") },
  '/form': { tap: '' },
  '/wrong': { tap: "fetch('/forgotten', { method: 'POST' });" },
};
let server, base, driver, on;
before(async () => {
  server = createServer((req, res) => {
    if (req.method === 'POST') return req.on('data', (data) => { if (req.url === '/set') on = String(data) === 'true'; }).on('end', () => res.end());
    res.setHeader('content-type', 'text/html');
    if (req.url === '/div') return res.end(`<!doctype html><html lang="en"><title>S</title><div id="knob" style="background:gray;width:90px;height:40px">Mails</div><script>let on = localStorage.on === '1'; const draw = () => { knob.style.background = on ? 'green' : 'gray'; }; knob.onclick = () => { on = !on; localStorage.on = on ? 1 : 0; draw(); }; draw();</script>`);
    if (req.url === '/box') return res.end('<!doctype html><html lang="en"><title>S</title><label><input type="checkbox" id="b"> Mails</label><script>b.checked = localStorage.on === "1"; b.onchange = () => { localStorage.on = b.checked ? 1 : 0; };</script>');
    res.end(page(on, PAGES[req.url]));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.close();
  server?.closeAllConnections();
});
const run = async (path, more = {}) => {
  on = false;
  await driver.open(base + path);
  return (await runStep(driver, normalizeStep({ assertSwitch: { text: 'Mails', ...more } }))).text;
};
const wrong = (...lines) => ({ message: `the switch "Mails" does not tell the truth:\n${lines.join('\n')}` });
const MUTE = 'screen readers do not hear whether it is on. Use role="switch" with aria-checked, or an <input type="checkbox">';

test('a switch that tells the truth passes, and is left as it was', async () => {
  assert.equal(await run('/good'), 'it is the same once the page is opened anew');
  assert.equal(on, false);
  assert.equal(await run('/box'), 'it is the same once the page is opened anew');
  assert.equal(await driver.page.evaluate(() => document.querySelector('input').checked), false);
  assert.equal(await run('/form'), 'it sends and keeps nothing by itself');
});

test('a switch that stays on although the server refused is found', async () => {
  await assert.rejects(run('/hopes'), wrong('it shows off although the server did not take it. Turn it back when the request fails'));
});

test('a switch that is back after a while is found', async () => {
  await assert.rejects(run('/wrong'), wrong('it is off again once the page is opened anew'));
});

test('a switch that only eyes and fingers can use is found', async () => {
  assert.equal(await run('/mute', { except: 'screen readers' }), 'it is the same once the page is opened anew');
  await assert.rejects(run('/stuck'), wrong('it looks different after a tap, and screen readers still hear that it is off'));
  await assert.rejects(run('/div'), wrong(MUTE, 'the Tab key does not reach it, so nobody can turn it without a mouse or a finger'));
});

test('something that is no switch says so', async () => {
  await driver.open('data:text/html,<button>Mails</button>');
  await assert.rejects(runStep(driver, normalizeStep({ assertSwitch: 'Mails' })), /nothing changes at "Mails" after a tap/);
  await driver.open('data:text/html,<style>button:focus { background: red }</style><button>Mails</button>');
  await assert.rejects(runStep(driver, normalizeStep({ assertSwitch: 'Mails' })), /nothing changes at "Mails" from one tap to the next, so it is no switch/);
});

test('a label beside its switch with the same name is not taken for a second switch', async () => {
  await driver.open(`data:text/html,${encodeURIComponent('<!doctype html><html lang="en"><title>S</title><label for="k" id="w">Mails</label><button id="k" role="switch" aria-checked="false" aria-labelledby="w" style="width:60px;height:30px" onclick="this.ariaChecked = String(this.ariaChecked !== \'true\')"></button>')}`);
  await runStep(driver, normalizeStep({ tap: { text: 'Mails', exact: true, timeout: 1000 } }));
  await runStep(driver, normalizeStep({ assertVisible: { text: 'Mails', state: 'checked', timeout: 1000 } }));
});
