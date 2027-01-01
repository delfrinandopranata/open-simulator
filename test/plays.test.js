import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** Two seconds of a tone, as a WAV file. */
function tone() {
  const rate = 8_000;
  const data = Buffer.alloc(rate * 2);
  for (let i = 0; i < data.length; i++) data[i] = 128 + Math.round(60 * Math.sin((i * 440 * 2 * Math.PI) / rate));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}
const CAPTIONS = 'WEBVTT\n\n00:00.000 --> 00:02.000\nHello\n';
const page = (body) => `<!doctype html><html lang="en"><title>Films</title><meta name="viewport" content="width=device-width"><h1>Films</h1>${body}</html>`;
const film = (more = 'controls', inside = '<track kind="captions" srclang="en" src="/lines.vtt">') => `<video id="film" width="200" height="120" src="/tone.wav" ${more}>${inside}</video>`;
const PAGES = new Map([
  ['/right', page(`${film()}<audio controls src="/tone.wav"></audio>`)],
  ['/button', page(`<div>${film('')}<button>Play</button></div>`)],
  ['/quiet', page(film('autoplay muted playsinline loop', ''))],
  ['/gone', page('<video id="film" width="200" height="120" controls src="/gone.webm"></video>')],
  ['/web', page('<audio controls><source src="/right" type="audio/wav"></audio>')],
  ['/empty', page('<video id="film" width="200" height="120" controls></video>')],
  ['/licence', page('<video id="film" width="200" height="120" controls><source src="/film.avi" type="video/x-msvideo"></video>')],
  ['/alone', page(film(''))],
  ['/deaf', page(film('controls', ''))],
  ['/nolines', page(film('controls', '<track kind="captions" src="/no.vtt">'))],
  ['/blank', page(film('controls', '<track kind="captions" src="/blank.vtt">'))],
  ['/loud', page(film('autoplay controls playsinline'))],
  ['/phone', page(film('autoplay muted', ''))],
  ['/none', page('<p>Nothing</p>')],
]);

let server, home, driver;
before(async () => {
  const sound = tone();
  const files = new Map([['/tone.wav', ['audio/wav', sound]], ['/lines.vtt', ['text/vtt', CAPTIONS]], ['/blank.vtt', ['text/vtt', 'WEBVTT\n']], ['/film.avi', ['video/x-msvideo', 'RIFF']]]);
  server = createServer((req, res) => {
    const [type, body] = files.get(req.url) ?? ['text/html; charset=utf-8', PAGES.get(req.url)];
    res.writeHead(body === undefined ? 404 : 200, { 'content-type': type });
    res.end(body);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.closeAllConnections();
  server?.close();
});
const run = async (path, more = {}) => {
  await driver.open(`${home}${path}`);
  return runStep(driver, normalizeStep({ assertPlays: more }));
};

test('assertPlays passes where everybody can play everything, and leaves it as it was', async () => {
  assert.equal((await run('/right')).text, '2 play');
  assert.deepEqual(await driver.page.evaluate(() => [...document.querySelectorAll('video, audio')].map(({ paused, muted, currentTime }) => [paused, muted, currentTime])), [[true, false, 0], [true, false, 0]]);
  assert.equal((await run('/button')).text, '1 plays');
  assert.equal((await run('/quiet')).text, '1 plays', 'decoration without sound needs no captions');
  assert.equal(await driver.page.evaluate(() => document.querySelector('video').paused), false);
  assert.equal((await run('/none')).text, 'there is no video and no sound on this page');
});

test('assertPlays finds what does not play, and says why', async () => {
  await assert.rejects(run('/gone'), /video #film: it does not play, because its file is not there: the server answers 404/);
  await assert.rejects(run('/web'), /audio right: it does not play, because the server sends a web page in place of its file/);
  await assert.rejects(run('/empty'), /video #film: it does not play, because it has no file/);
  assert.match((await run('/licence')).text, /^0 play; this browser lacks the format of video #film \(video\/x-msvideo\)/);
});

test('assertPlays finds what some people cannot start or hear', async () => {
  await assert.rejects(run('/alone'), /nothing starts it: it has no controls/);
  await assert.rejects(run('/deaf'), /it has sound and no captions/);
  await assert.rejects(run('/nolines'), /its captions do not load: http:.*\/no\.vtt/);
  await assert.rejects(run('/blank'), /its captions hold no line: http:.*\/blank\.vtt/);
  await assert.rejects(run('/loud'), /browsers do not start anything with sound/);
  await assert.rejects(run('/phone'), /Add playsinline/);
  assert.equal((await run('/deaf', { except: '#film' })).text, '1 plays');
});
