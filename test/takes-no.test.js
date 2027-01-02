import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { parseFlow } from '../src/flow.js';
import { runFlow } from '../src/runner.js';

const page = (script, more = '') => `<!doctype html><title>Shops</title><h1>Shops</h1><button id="go">Near me</button>${more}<p id="out"></p><script>
const go = document.getElementById('go'); const say = (text) => { document.getElementById('out').textContent = text; }; const { geolocation } = navigator;
go.onclick = async () => { ${script} };</script>`;
const PAGES = {
  '/good': page("say('Loading...'); geolocation.getCurrentPosition(() => say('3 shops'), () => say('We cannot see where you are. Type a postcode.'));"),
  '/field': page("geolocation.getCurrentPosition(() => say('3 shops'), () => { const field = document.createElement('input'); field.placeholder = 'Postcode'; document.body.append(field); });"),
  '/alert': page("geolocation.getCurrentPosition(() => say('3 shops'), (error) => alert(error instanceof GeolocationPositionError && error.code === error.PERMISSION_DENIED ? 'Not allowed' : ''));"),
  '/asks': page("const { state } = await navigator.permissions.query({ name: 'geolocation' }); if (state === 'prompt') geolocation.watchPosition(() => say('3 shops'), async () => say('It is ' + (await navigator.permissions.query({ name: 'geolocation' })).state));"),
  '/moves': page("geolocation.getCurrentPosition(() => say('3 shops'), () => { location.href = '/by-postcode'; });"),
  '/silent': page("geolocation.getCurrentPosition(() => say('3 shops'));"),
  '/loads': page("say('Loading...'); geolocation.getCurrentPosition(() => say('3 shops'));"),
  '/off': page("go.disabled = true; geolocation.getCurrentPosition(() => say('3 shops'), () => say('No location'));"),
  '/camera': page('await navigator.mediaDevices.getUserMedia({ video: true });'),
  '/passkey': page("await navigator.credentials.get({ publicKey: { challenge: new Uint8Array(8) } }).catch(() => {});"),
  '/told': page("if (Notification.permission === 'default') say((await Notification.requestPermission()) + ', so we send a mail');"),
  '/plain': page("say('3 shops');"),
  '/switch': page('', '<label><input type="checkbox" role="switch" id="news" onchange="Notification.requestPermission()"> Tell me</label>'),
};

test('people can say no to what a page asks for', async (t) => {
  const server = createServer((req, res) => res.setHeader('content-type', 'text/html').end(PAGES[req.url] ?? page('')));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const outDir = await mkdtemp(join(tmpdir(), 'takes-no-'));
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const others = await Promise.all(['Pixel 9', 'Desktop Chrome'].map((device) => createDriver('browser', { device })));
  t.after(async () => {
    await Promise.all([driver, ...others].map((one) => one.stop()));
    await rm(outDir, { recursive: true });
    server.close();
    server.closeAllConnections();
  });
  const check = async (path, target = 'Near me', more = [], own = driver) => {
    const { steps } = await runFlow(own, parseFlow({ steps: [{ open: `http://127.0.0.1:${server.address().port}${path}` }, ...more, { assertTakesNo: target }] }), { outDir });
    return steps.at(-1);
  };
  const passes = async (wanted, ...args) => {
    const { error, output } = await check(...args);
    assert.equal(error, undefined);
    assert.match(output, wanted, args[0]);
  };
  const fails = async (wanted, ...args) => assert.match((await check(...args)).error ?? 'passed', wanted, args[0]);

  await passes(/^people can say no to the location, and the page says "We cannot see where you are\. Type a postcode\."$/, '/good');
  await passes(/^people can say no to the location$/, '/field');
  await passes(/^people can say no to the location$/, '/alert', 'Near me', [{ dialog: 'accept' }]);
  await passes(/the page says "It is denied"$/, '/asks');
  await passes(/, and land on \S+\/by-postcode$/, '/moves');
  await passes(/^people can say no to a passkey$/, '/passkey');
  await passes(/^people can say no to notifications, and the page says "denied, so we send a mail"$/, '/told');
  await passes(/says "We cannot/, '/good', 'Near me', [{ location: { latitude: 1, longitude: 2 } }]);
  await fails(/^when somebody taps "Near me" and says no to the location:\nthe page does not say a word.*Let people type a place/, '/silent');
  await Promise.all([
    fails(/the page goes on loading for more than 15 seconds$/, '/loads', 'Near me', [], others[0]),
    fails(/:\nthe button stays switched off$/, '/off', 'Near me', [], others[1]),
  ]);
  await fails(/says no to the camera:\nthe page does not say a word.*The page has an error: .*Permission denied/, '/camera');
  await fails(/says no to notifications:\nthe switch stays on/, '/switch', 'Tell me');
  await fails(/the page does not ask for the location, the camera/, '/plain');
  // Afterwards the page has the browser's own answers again.
  const { steps } = await runFlow(driver, parseFlow({ steps: [{ location: { latitude: 1, longitude: 2 } }, { open: `http://127.0.0.1:${server.address().port}/good` }, { assertTakesNo: 'Near me' }, { tap: 'Near me' }, { assertVisible: '3 shops' }] }), { outDir });
  assert.equal(steps.at(-1).error, undefined);
});
