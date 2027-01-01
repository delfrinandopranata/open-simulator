import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer as createHttp } from 'node:http';
import { createServer as createHttps } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { createDriver } from '../src/drivers/index.js';
import { parseFlow } from '../src/flow.js';
import { nextAction } from '../src/report.js';
import { runFlow } from '../src/runner.js';
import { VERSION } from '../src/version.js';

const PAGE = `<!doctype html><meta name="viewport" content="width=device-width"><title>Demo</title>
<label for="name">Name</label><input id="name" placeholder="Your name"><input type="password" value="hunter2">
<button onclick="document.querySelector('#out').textContent='Hello '+document.querySelector('#name').value">Greet</button>
<p id="out"></p><p style="display:none">Hidden words</p><div style="height:3000px"></div><p>Bottom</p>`;

let http;
let url;
before(async () => {
  http = createHttp((_, res) => res.setHeader('content-type', 'text/html').end(PAGE));
  await new Promise((resolve) => http.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${http.address().port}/`;
});
after(() => http.close());

const steps = () => [
  { open: url },
  { tap: { id: 'name' } },
  { type: 'Ada' },
  { tap: 'Greet' },
  { assertVisible: 'Hello Ada' },
  { assertNotVisible: 'Hidden words' },
  { assertNotVisible: 'hunter2' },
];

for (const device of ['Desktop Chrome', 'Pixel 9']) {
  test(`a flow passes on ${device} and leaves a report`, async () => {
    const driver = await createDriver('browser', { device });
    const outDir = await mkdtemp(join(tmpdir(), 'os-test-'));
    try {
      const flow = parseFlow([...steps(), { screenshot: '../../evil' }, { swipe: 'up' }, { assertNotVisible: 'Greet' }]);
      const report = await runFlow(driver, flow, { outDir });
      assert.deepEqual(report.steps.filter((s) => !s.ok), []);
      const { width, scale } = report.screen;
      assert.equal((await readFile(join(outDir, 'final.png'))).readUInt32BE(16), Math.round(width * scale), 'the report keeps the sharp picture');
      const shot = await readFile(join(outDir, report.steps.find((s) => s.screenshot).screenshot));
      assert.equal(shot.subarray(1, 4).toString(), 'PNG');
      assert.ok(existsSync(join(outDir, 'index.html')));
    } finally {
      await driver.stop();
    }
  });
}

test('a failed step stops the flow and says what was on screen', async () => {
  const driver = await createDriver('browser');
  const outDir = await mkdtemp(join(tmpdir(), 'os-test-'));
  try {
    const flow = parseFlow([{ open: url }, { tap: { text: 'Missing', timeout: 600 } }, 'back']);
    const report = await runFlow(driver, flow, { outDir });
    assert.equal(report.ok, false);
    assert.equal(report.steps.length, 2);
    assert.match(report.steps[1].error, /"Missing" not on screen.*Greet/);
    assert.ok(report.finalScreenshot);
  } finally {
    await driver.stop();
  }
});

test('a page shows the language and time zone of the flow, and what was set before them stays', async (t) => {
  const asked = [];
  const site = createHttp((req, res) => {
    asked.push(req.headers['accept-language']);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<p id=a></p><p id=b></p><p id=c></p><script>
      a.textContent = new Date(Date.UTC(2026, 0, 1, 20)).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' });
      b.textContent = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      navigator.geolocation.getCurrentPosition((at) => (c.textContent = 'at ' + at.coords.latitude), (err) => (c.textContent = err.message));</script>`);
  });
  await new Promise((resolve) => site.listen(0, 'localhost', resolve));
  const driver = await createDriver('browser');
  t.after(async () => {
    await driver.stop();
    site.close();
  });
  const outDir = await mkdtemp(join(tmpdir(), 'os-test-'));
  const steps = [{ appearance: 'dark' }, { location: { latitude: 5, longitude: 5 } }, { language: 'id-id' }, { timezone: 'asia/jakarta' }, { open: `localhost:${site.address().port}` }];
  const report = await runFlow(driver, parseFlow([...steps, { waitFor: 'Jumat, ' }, { assertVisible: 'Januari 2026' }, { assertVisible: '03.00' }, { assertVisible: 'dark' }, { waitFor: 'at 5' }]), { outDir });
  assert.ok(report.ok, `${report.steps.at(-1).error} ${report.finalElements}`);
  assert.match(asked[0], /^id-ID/);
  const late = await runFlow(driver, parseFlow([{ language: 'ar' }]), { outDir });
  assert.match(late.steps[0].error, /language has to come before the first open/);
});

test('a flow checks where a link leads, and the report leaves out what follows the question mark', async (t) => {
  const site = createHttp((req, res) => {
    if (req.url === '/pay') return void res.writeHead(302, { location: '/caf%C3%A9/thanks?token=synthetic#/order' }).end();
    res.writeHead(200, { 'content-type': 'text/html' }).end('<button onclick="setTimeout(() => (location.href = \'/pay\'), 400)">Pay</button>');
  });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  const driver = await createDriver('browser');
  t.after(async () => {
    await driver.stop();
    site.closeAllConnections();
    site.close();
  });
  const outDir = await mkdtemp(join(tmpdir(), 'os-test-'));
  const run = (...steps) => runFlow(driver, parseFlow(steps), { outDir });
  const host = `127.0.0.1:${site.address().port}`;
  const good = await run({ open: host }, { tap: 'Pay' }, { assertAddress: '/café/thanks' }, { assertAddress: '#/order' }, { assertAddress: 'token=' });
  assert.ok(good.ok, good.steps.at(-1).error);
  const wrong = await run({ assertAddress: { address: '/login', timeout: 0 } });
  assert.equal(wrong.steps[0].error, `the address does not hold "/login" after 0s. It is http://${host}/café/thanks#/order`);
});

test('a page finds a camera that shows the picture of the flow, and the next one after it changes', async (t) => {
  // Its rules forbid pictures from data addresses, as many sites do.
  const site = createHttp((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': "img-src 'self'" }).end(`<p id=size></p><p id=seen></p><video muted playsinline width=200></video>
      <button onclick="start()">Scan</button><script>
      async function start() {
        const cameras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').length;
        const video = document.querySelector('video');
        video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: 480 }, audio: true });
        await video.play();
        size.textContent = [cameras + ' camera', video.videoWidth, video.videoHeight, video.srcObject.getAudioTracks().length + ' sound'].join(' ');
        const canvas = document.createElement('canvas');
        const paint = canvas.getContext('2d', { willReadFrequently: true });
        canvas.width = 640; canvas.height = 480;
        setInterval(() => {
          paint.drawImage(video, 0, 0);
          const [r, g, b] = paint.getImageData(320, 240, 1, 1).data;
          seen.textContent = r > 200 && b < 60 ? 'red' : b > 200 && r < 60 ? 'blue' : [r, g, b].join();
        }, 100);
      }</script>`);
  });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  const driver = await createDriver('browser');
  t.after(async () => {
    await driver.stop();
    site.closeAllConnections();
    site.close();
  });
  const outDir = await mkdtemp(join(tmpdir(), 'os-test-'));
  const [red, blue] = [join(outDir, 'red.png'), join(outDir, 'blue.png')];
  for (const [file, color] of [[red, 'red'], [blue, 'blue']]) {
    await driver.page.setContent(`<body style="background:${color}">`);
    await writeFile(file, await driver.page.screenshot());
  }
  const steps = [{ camera: red }, { open: `127.0.0.1:${site.address().port}` }, { tap: 'Scan' }, { waitFor: '1 camera 640 480 1 sound' }, { waitFor: 'red' }];
  const report = await runFlow(driver, parseFlow([...steps, { camera: blue }, { waitFor: 'blue' }, 'back', { open: `127.0.0.1:${site.address().port}` }, { tap: 'Scan' }, { waitFor: 'blue' }]), { outDir });
  assert.ok(report.ok, `${report.steps.at(-1).error} ${report.finalElements}`);
});

test('a page hears the sound of the flow each time it starts to listen, and the next one while it listens', async (t) => {
  const site = createHttp((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' }).end(`<p id=state>Idle</p><p id=heard></p><button onclick="talk().catch((err) => (state.textContent = err.name))">Talk</button><button onclick="track.stop()">Stop</button><script>
      let track;
      async function talk() {
        const found = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput').length;
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true } });
        [track] = stream.getTracks();
        state.textContent = found + ' microphone ' + stream.getTracks().map((t) => t.kind);
        const studio = new AudioContext();
        const ear = new AnalyserNode(studio, { fftSize: 4096, smoothingTimeConstant: 0 });
        studio.createMediaStreamSource(stream).connect(ear);
        const levels = new Float32Array(ear.frequencyBinCount);
        let before = 'quiet';
        const timer = setInterval(() => {
          if (track.readyState === 'ended') return clearInterval(timer);
          ear.getFloatFrequencyData(levels);
          const top = levels.indexOf(Math.max(...levels));
          const now = levels[top] < -50 ? 'quiet' : Math.abs((top * studio.sampleRate) / 4096 - 440) < 30 ? 'tone' : 'noise';
          if (now !== before) heard.textContent += ' ' + now;
          before = now;
        }, 30);
      }</script>`);
  });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  const driver = await createDriver('browser');
  t.after(async () => {
    await driver.stop();
    site.closeAllConnections();
    site.close();
  });
  const outDir = await mkdtemp(join(tmpdir(), 'os-test-'));
  const run = (...steps) => runFlow(driver, parseFlow(steps), { outDir });
  const tone = { microphone: 'test/fixtures/tone.wav' };
  const none = await run({ open: `127.0.0.1:${site.address().port}` }, { tap: 'Talk' }, { waitFor: 'NotFoundError' });
  assert.ok(none.ok, none.steps.at(-1).error);
  assert.match(JSON.stringify(none.steps), /the page asked for a microphone, and none is here; the microphone step gives it one/);
  const report = await run(tone, { tap: 'Talk' }, { waitFor: '1 microphone audio' }, { waitFor: 'tone quiet' }, tone, { waitFor: 'tone quiet tone quiet' }, { tap: 'Stop' }, { tap: 'Talk' }, { waitFor: 'tone quiet tone quiet tone quiet' });
  assert.ok(report.ok, `${report.steps.at(-1).error} ${report.finalElements}`);
  await writeFile(join(outDir, 'broken.wav'), 'no sound');
  assert.match((await run({ microphone: join(outDir, 'broken.wav') })).steps[0].error, /cannot play broken\.wav/);
});

test('a step in a browser waits for as long as the README says, however long a page may take to answer', async () => {
  const driver = await createDriver('browser');
  const outDir = await mkdtemp(join(tmpdir(), 'os-test-'));
  try {
    const report = await runFlow(driver, parseFlow([{ open: url }, { assertNotVisible: 'Greet' }]), { outDir });
    const [, step] = report.steps;
    assert.match(step.error, /"Greet" is still on screen/);
    assert.ok(step.ms < 15_000, `it took ${step.ms} ms`);
  } finally {
    await driver.stop();
  }
});

test('a site behind a browser password opens, and no report shows the password', async (t) => {
  process.env.OPEN_SIMULATOR_SECRET_SITE = 'synthetic-secret';
  t.after(() => delete process.env.OPEN_SIMULATOR_SECRET_SITE);
  const site = (page, got = []) => createHttp((req, res) => {
    const [, code = ''] = (req.headers.authorization ?? '').split(' ');
    got.push(Buffer.from(code, 'base64').toString());
    if (!/^ada:(synthetic-secret|p@ss word)$/.test(got.at(-1))) res.writeHead(401, { 'www-authenticate': 'Basic realm="Staging"' }).end('Locked');
    else res.writeHead(200, { 'content-type': 'text/html' }).end(page);
  }).listen(0, '127.0.0.1');
  const gotElsewhere = [];
  const other = site('', gotElsewhere);
  await once(other, 'listening');
  const locked = site(`<p>Welcome</p><img src="http://127.0.0.1:${other.address().port}/"><a href="/next">Next</a>`);
  await once(locked, 'listening');
  t.after(() => (locked.close(), other.close()));
  const { port } = locked.address();
  const run = async (step) => {
    const driver = await createDriver('browser');
    const outDir = await mkdtemp(join(tmpdir(), 'os-test-'));
    try {
      const report = await runFlow(driver, parseFlow([step, { assertVisible: 'Welcome' }, { tap: 'Next' }, { assertVisible: 'Welcome' }, { open: 'http://ada:p%40ss%20word@127.0.0.1:1/' }]), { outDir });
      return { report, files: (await Promise.all(['report.json', 'report.md', 'index.html'].map((f) => readFile(join(outDir, f), 'utf8')))).join() };
    } finally {
      await driver.stop();
    }
  };
  for (const step of [{ open: { url: `127.0.0.1:${port}`, user: 'ada', secret: 'site' } }, { open: `http://ada:p%40ss%20word@127.0.0.1:${port}/` }]) {
    const { report, files } = await run(step);
    assert.equal(report.failedStep, 5, JSON.stringify(report.steps));
    assert.doesNotMatch(files, /synthetic-secret|p@ss word|p%40ss/);
    assert.ok(report.finalScreenshot, 'a page never shows this password, so the screen stays');
  }
  assert.ok(gotElsewhere.length, 'the picture was asked for');
  assert.ok(gotElsewhere.every((login) => ['', ':'].includes(login)), 'another site gets no password');
});

test('an agent can drive a simulator over MCP', async () => {
  const client = new Client({ name: 'test', version: '1' });
  const bin = fileURLToPath(new URL('../bin/open-simulator.js', import.meta.url));
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [bin, 'mcp'], env: process.env }));
  try {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ['simulator_cloud_result', 'simulator_cloud_run', 'simulator_do', 'simulator_save', 'simulator_start', 'simulator_steps', 'simulator_stop']);
    const early = await client.callTool({ name: 'simulator_do', arguments: { steps: ['tree'] } });
    assert.ok(early.isError);
    await client.callTool({ name: 'simulator_start', arguments: { target: 'browser' } });
    const result = await client.callTool({ name: 'simulator_do', arguments: { steps: steps() } });
    assert.ok(!result.isError, result.content[0].text);
    assert.match(result.content[0].text, /Hello •••/);
    assert.equal(result.content[1].mimeType, 'image/png');
    assert.equal(client.getServerVersion().version, VERSION);
    const again = await client.callTool({ name: 'simulator_do', arguments: { steps: [{ assertVisible: 'Hello Ada' }] } });
    assert.ok(!again.isError, 'the simulator keeps its state between calls');
    const wrong = await client.callTool({ name: 'simulator_do', arguments: { steps: [{ tap: { text: 'Greet', colour: 'red' } }] } });
    assert.match(wrong.content[0].text, /no field "colour"/);
    await client.callTool({ name: 'simulator_stop', arguments: {} });
    const late = await client.callTool({ name: 'simulator_do', arguments: { steps: ['tree'] } });
    assert.match(late.content[0].text, /call simulator_start first/);
    // A page brings its own browser, also when an agent sends the steps as text or one step alone.
    for (const given of [JSON.stringify([{ open: 'data:text/html,<p>Own' }, { assertVisible: 'Own' }]), { assertVisible: 'Own' }]) {
      const alone = await client.callTool({ name: 'simulator_do', arguments: { steps: given } });
      assert.ok(!alone.isError, alone.content[0].text);
    }
    assert.equal(tools.find((t) => t.name === 'simulator_do').inputSchema.properties.steps.type, 'array');
    const { isError, content } = await client.callTool({ name: 'simulator_do', arguments: { steps: 'Tap the button' } });
    assert.ok(isError && /expected array/.test(content[0].text), content[0].text);
  } finally {
    await client.close();
  }
});

/** Run steps in a new browser on `html`. */
async function onPage(html, steps) {
  const server = createHttp((req, res) => {
    const slow = req.url.startsWith('/slow');
    setTimeout(() => res.setHeader('content-type', 'text/html').end(slow ? '<h1>Arrived</h1>' : req.url === '/popup' ? '<title>p</title><button onclick="window.close()">Allow</button>' : html), slow ? 1500 : 0);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const driver = await createDriver('browser');
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const flow = parseFlow([{ open: `${base}/` }, ...steps.map((s) => (s.open === 'BASE/slow' ? { open: `${base}/slow` } : s))]);
    return await runFlow(driver, flow, { outDir: await mkdtemp(join(tmpdir(), 'os-test-')) });
  } finally {
    await driver.stop();
    server.closeAllConnections();
    server.close();
  }
}

test('after a popup closes, the flow goes on in the page that opened it', async () => {
  const report = await onPage('<h1>Main page</h1><button onclick="window.open(\'/popup\')">Sign in</button>', [
    { tap: 'Sign in' },
    { tap: 'Allow' },
    { assertVisible: 'Main page' },
  ]);
  assert.deepEqual(report.steps.filter((s) => !s.ok), []);
  assert.match(report.finalElements, /Main page/);
});

test('open shows its page, also when a tab from before arrives while it loads', async () => {
  const report = await onPage(`<button onclick="setTimeout(() => window.open('/popup'), 500)">Later</button>`, [
    { tap: 'Later' },
    { open: 'BASE/slow' },
    { assertVisible: { text: 'Arrived', timeout: 1000 } },
  ]);
  assert.deepEqual(report.steps.filter((s) => !s.ok), []);
});

test('a slow navigation is waited for', async () => {
  const report = await onPage('<a href="/slow">Next</a>', [{ tap: 'Next' }, { assertVisible: 'Arrived' }]);
  assert.deepEqual(report.steps.filter((s) => !s.ok), []);
});

/** Steps in a new browser on a page whose links lead to a server that never answers. */
async function withoutAnswer(steps, patience) {
  const server = createHttp((req, res) => {
    if (req.url !== '/never') res.setHeader('content-type', 'text/html').end('<h1>Shop</h1><a href="/never">Pay</a>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const driver = await createDriver('browser');
  if (patience) driver.answerPatience = patience;
  let timer;
  try {
    const flow = parseFlow(steps(`http://127.0.0.1:${server.address().port}`));
    const run = runFlow(driver, flow, { outDir: await mkdtemp(join(tmpdir(), 'os-test-')) });
    return await Promise.race([run, new Promise((_, reject) => (timer = setTimeout(reject, 20_000, new Error('the run hangs'))))]);
  } finally {
    clearTimeout(timer);
    await driver.stop();
    server.closeAllConnections();
    server.close();
  }
}

test('open gives up on a server that never answers, and the run ends with the page before', async () => {
  const report = await withoutAnswer((base) => [{ open: base }, { open: { url: `${base}/never`, timeout: 500 } }]);
  assert.match(report.steps[1].error, /Timeout 500ms/);
  assert.match(report.finalElements, /Shop/);
});

test('a link to a server that never answers does not hold the run for ever', async () => {
  const report = await withoutAnswer((base) => [{ open: base }, { tap: 'Pay' }, { assertVisible: { text: 'Paid', timeout: 500 } }], 1_000);
  assert.equal(report.ok, false);
  assert.match(report.finalElements, /Shop/);
  assert.match(JSON.stringify(report.steps), /the next page did not answer within 1s, so its loading was stopped/);
});

test('open takes a timeout of its own', async () => {
  const report = await onPage('<p>x</p>', [{ open: { url: 'http://127.0.0.1:9/', timeout: 500 } }]);
  assert.equal(report.ok, false);
});

test('a control under a closing dialog is tapped once the dialog is gone', async () => {
  const report = await onPage(
    `<button onclick="this.textContent='Bought'" style="position:absolute;top:50px;left:50px">Buy</button>
     <div id="cookies" style="position:fixed;inset:0;background:#fff">Cookies</div>
     <script>setTimeout(() => document.querySelector('#cookies').remove(), 800)</script>`,
    [{ tap: 'Buy' }, { assertVisible: 'Bought' }],
  );
  assert.deepEqual(report.steps.filter((s) => !s.ok), []);
  assert.doesNotMatch(report.steps[1].output, /covered/);
});

test('a label over its own field, and a link stretched over a card, can still be tapped', async () => {
  const report = await onPage(
    `<div style="position:relative"><p>Card text</p><a href="#done" onclick="document.querySelector('h1').textContent='Opened'"
      style="position:absolute;inset:0" aria-label="Open"></a></div><h1>Closed</h1>`,
    [{ tap: 'Card text' }, { assertVisible: 'Opened' }],
  );
  assert.deepEqual(report.steps.filter((s) => !s.ok), []);
});

test('open says that a file is missing, and what to do', async () => {
  const report = await onPage('<p>x</p>', [{ open: 'dist/missing.html' }]);
  assert.match(report.steps[1].error, /^no such file: dist\/missing\.html/);
  assert.match(nextAction(report), /Fix the path/);
});

test('a phone turned before the first page stays turned, also in another language', async () => {
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  try {
    const size = async () => (await driver.page.evaluate(() => innerWidth > innerHeight)) && driver.screenSize();
    await driver.rotate('landscape');
    await driver.setLanguage('id-ID');
    await driver.open(url);
    const wide = await size();
    assert.ok(wide.width > wide.height);
    await driver.rotate('portrait');
    assert.equal(await size(), false);
  } finally {
    await driver.stop();
  }
});

test('a server of your own opens with a certificate that nobody signed, and says so', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'os-cert-'));
  const [key, cert] = [join(dir, 'key.pem'), join(dir, 'cert.pem')];
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=localhost'], { stdio: 'ignore' });
  } catch {
    return t.skip('openssl makes the certificate');
  }
  const https = createHttps({ key: await readFile(key), cert: await readFile(cert) }, (_, res) => res.setHeader('content-type', 'text/html').end(PAGE));
  await new Promise((resolve) => https.listen(0, '127.0.0.1', resolve));
  t.after(() => https.close());
  const own = `https://localhost:${https.address().port}/`;
  const run = async (list) => {
    const driver = await createDriver('browser', {});
    try {
      return await runFlow(driver, parseFlow(list), { outDir: dir });
    } finally {
      await driver.stop();
    }
  };
  const report = await run([{ appearance: 'dark' }, { open: own }, { assertVisible: 'Greet' }, { open: url }, { open: own }]);
  assert.ok(report.ok, JSON.stringify(report.steps));
  assert.match(report.steps[1].notes.join(), /certificate of this address is not trusted/);
  const later = await run([{ open: url }, { open: own }]);
  assert.match(later.steps[1].error, /is not trusted\. .* works when the flow opens it before any other site/);
});

test('a page finds the cookie and the localStorage that the flow left for it', async (t) => {
  process.env.OPEN_SIMULATOR_SECRET_SESSION = 'synthetic-token';
  const site = createHttp((req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(`<p>${req.headers.cookie?.includes('sid=synthetic-token') ? 'Hello Ada' : 'Please sign in'}</p><p id="own"></p><button onclick="localStorage.clear(); location.reload()">Sign out</button>
      <script>own.textContent = [localStorage.cart, localStorage.jwt, navigator.language, /tour=done/.test(document.cookie)].join(' / ')</script>`);
  });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    delete process.env.OPEN_SIMULATOR_SECRET_SESSION;
    site.close();
  });
  const address = `127.0.0.1:${site.address().port}`;
  const outDir = await mkdtemp(join(tmpdir(), 'os-store-'));
  const driver = await createDriver('browser', {});
  t.after(() => driver.stop());
  const flow = parseFlow([
    { cookie: { name: 'sid', secret: 'session', address } },
    { localStorage: { name: 'cart', value: { items: 2 }, address } },
    { localStorage: { name: 'jwt', secret: 'session', address: `http://${address}/some/page` } },
    { language: 'id-ID' }, // a new window, which has to get them again
    { open: address },
    { assertVisible: 'Hello Ada' },
    { assertVisible: '{"items":2} / synthetic-token / id-ID / false' },
    { tap: 'Sign out' },
    { assertVisible: ' /  / id-ID' }, // what the page deleted stays deleted
    { cookie: { name: 'tour', value: 'done' } },
    { localStorage: { name: 'cart', value: 'empty' } },
    { key: 'f5' },
    { assertVisible: 'empty /  / id-ID / true' },
  ]);
  const report = await runFlow(driver, flow, { outDir });
  assert.ok(report.ok, JSON.stringify(report.steps.filter((s) => s.error)));
  assert.doesNotMatch(JSON.stringify(report), /synthetic-token/);
  const step = (s) => runFlow(driver, parseFlow([s]), { outDir }).then((r) => r.steps[0].error);
  assert.match(await step({ localStorage: { name: 'a', value: 'b', address: 'https://other.example' } }), /has to come before the first open/);
  await driver.open('about:blank');
  assert.match(await step({ cookie: { name: 'a', value: 'b' } }), /cookie needs the address of the site/);
});

test('a page sees the time that the flow sets', async (t) => {
  const site = createHttp((_, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(`<p id="now"></p><p id="state">Signed in</p><button onclick="this.textContent = 'Tapped'">Tap</button><script>
      setTimeout(() => (state.textContent = 'Signed out'), 600_000);
      setInterval(() => (now.textContent = new Date().toISOString().slice(0, 16) + ' is ' + new Date().getHours() + ' here'), 50);
    </script>`);
  });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  t.after(() => site.close());
  const open = { open: `127.0.0.1:${site.address().port}` };
  const outDir = await mkdtemp(join(tmpdir(), 'os-clock-'));
  const play = async (steps) => {
    const driver = await createDriver('browser', {});
    t.after(() => driver.stop());
    const report = await runFlow(driver, parseFlow(steps), { outDir });
    return report.steps.find((s) => s.error)?.error;
  };
  assert.equal(
    await play([
      { clock: '2020-01-01' },
      { clock: '2026-12-31T23:59' },
      { timezone: 'Asia/Jakarta' }, // a new window, whose own zone counts
      open,
      { assertVisible: '2026-12-31T16:59 is 23 here' },
      { assertVisible: 'Signed in' },
      { clock: { forward: '11m' } },
      { assertVisible: 'Signed out' },
      { assertVisible: '2026-12-31T17:10 is 0 here' },
      { tap: 'Tap' },
      { assertVisible: 'Tapped' },
      { clock: '2030-02-01T10:00Z' },
      { assertVisible: '2030-02-01T10:00 is 17 here' },
      open,
      { assertVisible: '2030-02-01T10:00 is 17 here' },
    ]),
    undefined,
  );
  assert.match(await play([open, { clock: '2030-02-01T10:00Z' }, { clock: '2031-02-01T10:00Z' }, { assertVisible: '2031-02-01T10:00' }, { clock: { forward: '11m' } }]), /^forward needs a clock from the start/);
});

test('a simulator can end while requests that mock looks at are on their way', async () => {
  const lost = [];
  const note = (err) => lost.push(err.message);
  const server = createHttp((req, res) => {
    if (req.url === '/') res.setHeader('content-type', 'text/html').end('<title>Tea</title>Hi');
    else setTimeout(() => res.end(), 50);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.on('unhandledRejection', note);
  try {
    for (const wait of [2, 10, 20, 40]) {
      const driver = await createDriver('browser', { device: 'Pixel 9' });
      await driver.mock({ address: 'nothing', status: 204 });
      await driver.page.goto(`http://127.0.0.1:${server.address().port}/`);
      driver.page.evaluate(() => { for (let i = 0; i < 300; i++) fetch(`/a${i}`).catch(() => {}); }).catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, wait));
      await driver.stop();
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  } finally {
    process.off('unhandledRejection', note);
    server.close();
  }
  assert.deepEqual([...new Set(lost)], []);
});
