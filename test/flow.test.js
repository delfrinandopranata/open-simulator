import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkRequest, inOneFile, MAX_TIMEOUT, parseFlow } from '../src/flow.js';
import { FREE_RUNNERS } from '../src/targets.js';

test('mistakes are refused before anything starts', () => {
  const bad = [
    ['- tap: {text: a, colour: red}', /no field "colour"/],
    ['- tap: {action: type, text: a}', /no field "action"/],
    ['- {action: back, text: a}', /back has no field "text"/],
    ['- tap: {x: -1, y: 2}', /both x and y/],
    ['- tap: {x: 101%, y: 2}', /parts of the screen, such as 50%/],
    ['- tap: {matches: "a("}', /must be a regular expression/],
    ['- tap: {matches: a, text: a}', /instead of text and exact/],
    ['- remember: Total', /remember needs text or id/],
    ['- remember: {text: Total}', /remember needs as/],
    ['- click: Buy', /unknown action "click"\. Use tap$/],
    ['- tapOn: Buy', /unknown action "tapOn"\. Use tap$/],
    ['- asertvisible: Buy', /Did you mean assertVisible\?$/],
    ['- type: {text: a, into: [b]}', /into must be the text of the field/],
    ['- type: {text: a, into: {text: b, timeout: 5}}', /timeout belongs to the type step/],
    ['- type: {text: a, timeout: 5}', /timeout is for finding the field/],
    ['- fill: a', /unknown action "fill"\. Use type, with the field as into$/],
    ['- tap Buy', /"tap" needs a colon after it, and a space: "tap: \.\.\."$/],
    ['- press Buy now', /"press" needs a colon after it, and a space: "tap: \.\.\."$/],
    ['{foo: 1}', /a flow needs a list of steps, such as: \[/],
    ['- tap: {txt: Buy}', /has no field "txt"\. Did you mean text\?$/],
    ['- tap: {color: red}', /has no field "color"\. Use text, id/],
    ['- wait: 11m', /milliseconds/],
    ['- wait: 601s', /milliseconds/],
    ['- run: {steps: [back], file: a.yaml}', /either a file or a list of steps/],
    ['- run: {steps: [back], retry: 0}', /retry must be a number from 1/],
    ['- run: {steps: [back], when: {}}', /when needs a text on screen/],
    ['- run: {steps: [back], when: {target: windows}}', /target must be/],
    ['- tap: {x: .inf, y: 2}', /both x and y/],
    ['- tap: {x: 1, y: 2, text: a}', /not both/],
    [`- waitFor: {text: a, timeout: ${MAX_TIMEOUT + 1}}`, /milliseconds/],
    ['- wait: 1e99', /milliseconds/],
    ['- tap: [a]', /not a list/],
    ['- tap: {text: {a: 1}}', /must be text/],
    ['- type: {text: a, secret: b}', /not both/],
    ['- type: {secret: "a b"}', /secret must be a name/],
    ['- tap: {text: a, exact: yes please}', /true or false/],
    ['- scrollTo: {text: a, direction: north}', /direction must be/],
    ['- scrollTo: {direction: up}', /needs text or id/],
    ['- scrollTo: {text: a, in: {x: 1}}', /needs both x and y/],
    ['- scrollTo: {text: a, in: {id: b, timeout: 5}}', /timeout belongs to the scrollTo/],
    ['- open: {url: "a.com", user: ada}', /both user and secret/],
    ['- open: {url: "a.com", user: ada, secret: "hunter 2"}', /secret must be a name/],
    ['- select: Indonesia', /select needs text or id/],
    ['- select: {id: country}', /select needs option/],
    ['- assertAddress: /', /a part of the address, such as/],
    ['- assertAddress', /needs address/],
    ['- assertSent: /', /a part of the address that the page sent something to/],
    ['- assertSent: { address: /api, contains: {} }', /contains is empty/],
    ['- assertSent: { address: /api, contains: " " }', /contains must be a text/],
    ['- assertSent: { address: /api, count: -1 }', /count must be a whole number/],
    ['- assertSent: { address: /api, method: 5 }', /method must be one/],
    ['- cookie: { name: a }', /cookie needs either value or secret/],
    ['- localStorage: { name: a, value: b, secret: c }', /needs either value or secret/],
    ['- cookie: { name: "a b", value: c }', /its name no = or space/],
    ['- cookie: { name: a, value: "b; path=/x" }', /cannot hold a ;/],
    ['- localStorage: { name: a, value: b, address: [5] }', /address must be the site/],
    ['- clock: tomorrow', /clock needs a time such as/],
    ['- clock: 2026-02-30', /clock needs a time such as/],
    ['- clock: { at: now, forward: 5m }', /or forward: 10m/],
    ['- clock: { forward: 5 }', /30s, 10m, 2h or 7d/],
    ['- clock: { forward: 99999d }', /30s, 10m, 2h or 7d/],
    ['- assertVisible: { text: Row, count: 0 }', /use assertNotVisible/],
    ['- assertVisible: { text: Row, count: 1.5 }', /count must be a whole number/],
    ['- waitFor: { text: Row, count: 2, nth: 1 }', /leave out nth/],
    ['- assertShared: " "', /needs a text that was shared/],
    ['- assertCopied: " "', /needs a text that was copied/],
    ['- openNotification: " "', /needs a text that the notification shows/],
    ['- assertNoErrors: analytics', /takes no value/],
    ['- sms: " "', /needs the text of the message/],
    ['- sms: "a\\nsms send 1 b"', /on one line/],
    ['- sms: { text: a, from: Bank }', /from must be a phone number/],
    ['- compare: home.jpg', /a png file/],
    ['- compare: { file: home.png, allow: 100 }', /percentage of the screen/],
    ['- compare: { file: home.png, whole: true, of: Cart }', /leave out one of them/],
    ['- compare: { file: home.png, whole: false }', /whole must be true/],
    ['- compare: { file: home.png, of: { x: 1, y: 2 } }', /of must be the text of the part/],
    ['- compare: { file: home.png, except: [] }', /except must be the text of something on screen/],
    ['- compare: { file: home.png, except: { x: 1, y: 2 } }', /except must be the text of something on screen/],
    ['- assertLabels: { except: [] }', /except must be a part of the lines/],
    ['- assertCleanText: { except: [] }', /except must be a part of the lines/],
    ['- assertContrast: { except: [] }', /except must be a part of the lines/],
    ['- assertInstallable: { except: [] }', /except must be a part of the lines/],
    ['- assertSecure: { except: [] }', /except must be a part of the lines/],
    ['- assertScreenReader: { except: [] }', /except must be a part of the lines/],
    ['- assertLinksShow: { except: [] }', /except must be a part of the lines/],
    ['- explore: { screens: 0 }', /screens must be a whole number from 1 to 200/],
    ['- explore: { time: 20m }', /explore needs milliseconds from 0 to 600000 for time/],
    ['- check: { without: assertVisible }', /without must be one of the checks, or a list of them, not "assertVisible"\. They are assertFast/],
    ['- check: { pages: 0 }', /pages must be a whole number from 1 to 100/],
    ['- check: { without: [] }', /without must be one of the checks/],
    ['- explore: { except: [] }', /except must be a part of the problems/],
    ['- assertFits: { except: [] }', /except must be a part of the lines/],
    ['- assertTapSize: 0', /min must be a number of pixels from 1 to 200/],
    ['- mock: { address: /a, body: x, file: a.json }', /mock takes either body or file/],
    ['- mock: { address: /a, status: 500, times: 0 }', /times in mock must be a whole number from 1 up/],
    ['- mock: { address: /a, times: 1 }', /mock needs the answer/],
    ['- socket: { address: "/" }', /socket needs a part of the address to answer for, such as \/live/],
    ['- socket: { address: /live, on: join }', /on in socket needs the answer: send/],
    ['- socket: { address: /live, on: {}, send: hi }', /on must be a text that the page sends/],
    ['- socket: { address: /live, send: [] }', /send must be a message/],
    ['- socket: { address: /live, send: [[1]] }', /send must be a message/],
    ['- socket: { address: /live, closed: true, send: hi }', /closed in socket stands alone/],
    ['- socket: { address: /live, off: 1 }', /off must be true or false/],
    ['- assertFindable: { except: [] }', /except must be a part of the lines/],
    ['- assertNoTracking: { except: [] }', /except must be a part of the lines/],
    ['- assertFields: { except: [] }', /except must be a part of the lines/],
    ['- assertTapSize: { except: [] }', /except must be a part of the lines/],
    ['- assertKeyboard: { except: [] }', /except must be a part of the lines/],
    ['- assertNoLeak', /assertNoLeak needs steps that end where they began/],
    ['- assertNoLeak: Close', /assertNoLeak needs steps/],
    ['- assertNoLeak: { steps: [back], times: 1 }', /times must be a number from 3 to 50/],
    ['- assertNoLeak: [{ type: hello }]', /assertNoLeak cannot repeat type\. It takes tap, /],
    ['- assertNoLeak: [{ run: a.yaml }]', /cannot repeat run/],
    ['- assertNoLeak: [{ tap: { txt: Open } }]', /txt/],
    ['- assertFast: soon', /assertFast needs milliseconds from 0 to 600000 for within/],
    ['- assertFast: { jumps: some }', /jumps must be a number/],
    ['- assertReacts: 50ms', /within must be 104ms or more/],
    ['- assertNoErrors: { except: [] }', /except must be a part of the errors/],
    ['- assertTranslated', /assertTranslated needs the steps that switch the language/],
    ['- assertTranslated: Deutsch', /assertTranslated needs the steps/],
    ['- assertTranslated: [{ type: hello }]', /assertTranslated cannot take type\. It takes tap, /],
    ['- assertTranslated: [{ run: a.yaml }]', /cannot take run/],
    ['- assertTranslated: [{ open: { url: "https://a.example", user: ada, secret: pass } }]', /cannot sign in/],
    ['- assertLight: heavy', /max must be a size such as 500KB or 2MB/],
    ['- assertLinks: { except: [] }', /except must be a part of the lines/],
    ['- assertPrints: { except: [] }', /except must be a part of the lines/],
    ['- assertEscapes: {}', /assertEscapes needs/],
    ['- assertEscapes: { into: Comment, steps: [{ type: hello }] }', /assertEscapes cannot take type\. Fill in the other fields before it/],
    ['- assertSendsOnce', /assertSendsOnce needs/],
    ['- assertBack: []', /assertBack needs the steps that lead away/],
    ['- assertBack: [{ tap: Shoes }, back]', /assertBack cannot take back\. It goes back by itself/],
    ['- assertBack: [{ swipe: up }]', /needs a step that leads away/],
    ['- assertCalm: { except: [] }', /except must be a part of the lines/],
    ['- assertPreview: { except: [] }', /except must be a part of the lines/],
    ['- assertNoSecrets: { except: [] }', /except must be a part of the lines/],
    ['- launch: { app: a, permissions: camera }', /names with their answer/],
    ['- launch: { app: a, permissions: { kamera: allow } }', /no permission "kamera"\. Use all, camera/],
    ['- launch: { app: a, permissions: { camera: never } }', /camera in permissions must be allow, deny, ask/],
    ['- launch: { app: a, restart: false, permissions: { camera: deny } }', /leave out restart/],
    ['- clipboard', /clipboard needs text/],
    ['- clipboard: { text: a, secret: b }', /either text or secret/],
    ['- clipboard: { secret: b, as: code }', /as is for a text/],
    ['- clipboard: { text: a, as: "1" }', /as must be a name/],
    ['- assertCopied: [a]', /takes one value/],
    ['- download: { text: Export, contains: [1] }', /contains must be a text/],
    ['- download', /needs text or id/],
    ['- camera', /camera needs the picture/],
    ['- camera: film.mp4', /camera needs the picture to show: a png/],
    ['- upload: {id: photo}', /upload needs file/],
    ['- upload: {id: photo, file: []}', /upload needs file/],
    ['- upload: {id: photo, file: [a.png, 1]}', /upload needs file/],
    ['- upload: a.png', /upload needs text or id/],
    ['- clear: name', /takes no value/],
    ['- longPress: {x: 1}', /longPress needs both x and y/],
    ['- tap: {text: a, near: {x: 1, y: 2}}', /near must be the text/],
    ['- tap: {text: a, near: ""}', /needs text or id/],
    ['- tap: {text: a, inside: {x: 1, y: 2}}', /inside must be the text/],
    ['- tap: {inside: a}', /needs text or id/],
    ['- tap: {text: a, inside: [b]}', /inside must be the text/],
    ['- tap: {has: {x: 1, y: 2}}', /has must be the text .* or a list of these/],
    ['- tap: {has: []}', /has needs at least one/],
    ['- tap: {has: [a, {gone: b}]}', /no field "gone"/],
    ['- tap: {x: 1, y: 2, below: a}', /not both/],
    ['- tap: {text: a, nth: 0}', /-1 the last/],
    ['- tap: {idMatches: "("}', /for the whole id/],
    ['- tap: {x: 1, y: 2, near: a}', /not both/],
    ['- tap: {x: 1, y: 2, optional: true}', /a position is always there/],
    ['- tap: {text: a, optional: maybe}', /true or false/],
    ['- assertVisible: {text: a, state: ticked}', /state must be checked, not checked/],
    ['- assertNotVisible: {text: a, near: b}', /has no field "near"/],
    ['- longPress: {exact: true}', /longPress needs text or id, or x and y/],
    ['- microphone', /microphone needs the sound/],
    ['- microphone: talk.mp4', /microphone needs the sound to hear: a wav/],
    ['- allow: camera', /allow needs notifications, clipboard, passkeys\. .* the camera or microphone step/],
    ['- mock: /api/cart', /needs the answer: status, body or file/],
    ['- mock: {address: /, status: 500}', /a part of the address/],
    ['- mock: {address: /api, delay: 2m}', /delay/],
    ['- mock: {address: /api, delay: 90s}', /one minute at most/],
    ['- mock: {address: /api, status: 99}', /from 200 to 599/],
    ['- mock: {address: /api, status: 500, method: 7}', /such as GET or POST/],
    ['- network: weak', /online, offline, slow/],
    ['- call: hello', /call needs ring, answer, end/],
    ['- call: { state: end, from: "5551234" }', /from belongs to call: ring/],
    ['- call: { state: ring, from: Bank }', /from must be a phone number/],
    ['- background: soon', /background needs milliseconds from 0/],
    ['- background: { ended: maybe }', /ended must be true or false/],
    ['- battery: 101', /a level from 0 to 100/],
    ['- battery: low', /a level from 0 to 100/],
    ['- battery: { level: 5, saver: yes please }', /saver must be true or false/],
    ['- battery: { level: 5, saver: true, charging: true }', /leave out one of saver and charging/],
    ['- push: {title: a}', /push needs body/],
    ['- push: {body: a, data: 7}', /data must be fields/],
    ['- push: {body: a, data: {aps: {}}}', /without aps/],
    ['- push: {body: a, app: 7}', /name of an app/],
    ['- textSize: 20', /normal, large, largest/],
    ['- addMedia: notes.txt', /photo or video/],
    ['- addMedia', /./],
    ['- appearance: blue', /light or dark/],
    ['- cpu: slower', /cpu needs normal, slow, slowest/],
    ['- forget: me', /forget needs cookies or everything/],
    ['- vision: green', /vision needs no red, no green, no blue, no colors, blurred, normal/],
    ['- prefers: dark', /prefers needs reduced motion, .*Dark mode has the appearance step/],
    ['- rotate: sideways', /portrait or landscape/],
    ['- fold: twice', /fold needs closed, half, open/],
    ['- biometrics: yes', /enrolled, match, noMatch/],
    ['- language: id_ID', /needs a code such as id-ID/],
    ['- language', /needs a code such as id-ID/],
    ['- language: klingon', /needs a code such as id-ID/],
    ['- language: english', /needs a code such as id-ID/],
    ['- timezone: Jakarta', /name of a zone, such as Asia\/Jakarta/],
    ['- timezone: "+07:00"', /name of a zone, such as Asia\/Jakarta/],
    ['- location: { route: ["1, 2"] }', /two or more places/],
    ['- location: { route: ["1, 2", "91, 2"] }', /first the latitude/],
    ['- location: { route: ["1, 2", "1,"] }', /first the latitude/],
    ['- location: { route: ["1, 2", "1, 2.001"], speed: 50 }', /a number and its unit/],
    ['- location: { route: ["1, 2", "1, 2.001"], speed: 0 km/h }', /a number and its unit/],
    ['- location: { route: ["1, 2", "1, 3"] }', /takes 134 minutes at 50 km\/h, and a step can take 10/],
    ['- location: { latitude: 1, longitude: 2, speed: 5 m/s }', /speed goes with a route/],
    ['- location: { latitude: 1, route: ["1, 2", "1, 2.001"] }', /either latitude and longitude, or a route/],
    ['- location: 5', /needs latitude and longitude/],
    ['- location: { latitude: 91, longitude: 0 }', /-90 to 90/],
    ['- location: { latitude: 0, longitude: east }', /-180 to 180/],
    ['- launch: {app: a, fresh: 1}', /true or false/],
    ['- launch: {app: a, restart: 1}', /true or false/],
    ['- launch: {app: a, fresh: true, restart: false}', /always restarts the app/],
    ['- open: {url: "a://b", app: 5}', /name of an app/],
    ['- dialog: maybe', /accept or dismiss/],
    ['- dialog', /accept or dismiss/],
    ['{steps: [back], extra: 1}', /no field "extra"/],
    ['{steps: [back]', /not valid YAML/],
  ];
  for (const [flow, message] of bad) assert.throws(() => parseFlow(flow), (e) => message.test(e.message) && e.exitCode === 2, flow);
  assert.throws(() => parseFlow(Array(501).fill('back')), /at most 500/);
});

test('a broken flow is reported without quoting it', () => {
  assert.throws(() => parseFlow('- type: "synthetic-value\n- ]'), (e) => !e.message.includes('synthetic'));
});

test('documented forms keep working', () => {
  const { steps } = parseFlow('- waitFor: {text: Welcome, timeout: 30000}\n- tap: {x: 0, y: 2.5}\n- screenshot\n- screenshot: 7\n- wait: 0\n- type: true');
  assert.deepEqual(steps.at(-1), { action: 'type', text: 'true' });
  assert.deepEqual(steps[2], { action: 'screenshot' });
});

test('the target, its options and the steps must fit together', () => {
  const check = (request) => () => checkRequest(request);
  assert.throws(check({ target: 'android', engine: 'webkit' }), /browser target only/);
  assert.throws(check({ target: 'browser', api: 35 }), /android target only/);
  assert.throws(check({ target: 'browser', steps: parseFlow([{ install: 'a.apk' }]).steps }), /step 1: install works on/);
  assert.throws(check({ target: 'ios', steps: parseFlow([{ dialog: 'accept' }]).steps }), /browsers only/);
  assert.throws(check({ target: 'ios', steps: parseFlow(['back', { key: 'home' }]).steps }), /step 2: unknown key/);
  assert.throws(check({ target: 'ios', steps: parseFlow([{ network: 'offline' }]).steps }), /network works on browser and android only/);
  assert.throws(check({ target: 'android', steps: parseFlow([{ network: 'slow' }]).steps }), /step 1: network: slow works in browsers only/);
  check({ target: 'browser', steps: parseFlow([{ network: 'slow' }]).steps })();
  assert.deepEqual(parseFlow([{ assertNoLeak: ['back'] }]).steps, [{ action: 'assertNoLeak', steps: [{ action: 'back' }], times: 5 }]);
  assert.throws(check({ target: 'ios', steps: parseFlow([{ assertNoLeak: ['back'] }]).steps }), /assertNoLeak works on browser and android only/);
  assert.throws(check({ target: 'ios', steps: parseFlow([{ assertTranslated: [{ hover: 'Deutsch' }] }]).steps }), /hover works on browser only/);
  assert.throws(check({ target: 'android', steps: parseFlow([{ vision: 'no red' }]).steps }), /vision works on browser only/);
  for (const target of ['browser', 'android']) check({ target, steps: parseFlow(['assertFast', { assertFast: '4s' }]).steps })();
  assert.throws(check({ target: 'android', steps: parseFlow([{ assertFast: { jumps: 1 } }]).steps }), /jumps in assertFast works on browser only/);
  assert.throws(check({ target: 'ios', steps: parseFlow(['assertFast']).steps }), /assertFast works on browser and android only/);
  assert.throws(check({ target: 'browser', steps: parseFlow(['logs']).steps }), /logs works on ios and android only/);
  assert.throws(check({ target: 'browser', steps: parseFlow([{ install: { path: 'a', grant: true } }]).steps }), /works on ios and android only/);
  for (const target of ['browser', 'android', 'ios']) check({ target, steps: parseFlow([{ textSize: 'large' }]).steps })();
  assert.throws(check({ target: 'browser', steps: parseFlow([{ biometrics: 'match' }]).steps }), /biometrics works on ios and android only/);
  for (const target of ['browser', 'android', 'ios']) check({ target, steps: parseFlow(['assertContrast']).steps })();
  assert.throws(check({ target: 'browser', steps: parseFlow([{ addMedia: 'photo.png' }]).steps }), /addMedia works on ios and android only/);
  assert.throws(check({ target: 'android', steps: parseFlow([{ push: 'a' }]).steps }), /push works on ios only/);
  const launch = (permissions) => parseFlow([{ launch: { app: 'a', permissions } }]).steps;
  assert.throws(check({ target: 'browser', steps: launch({ camera: 'deny' }) }), /permissions in launch works on ios and android only/);
  assert.throws(check({ target: 'ios', steps: launch({ camera: 'deny', location: 'deny' }) }), /step 1: camera in permissions cannot be refused on ios/);
  assert.throws(check({ target: 'android', steps: launch({ siri: 'ask' }) }), /siri in permissions cannot be refused on android/);
  check({ target: 'ios', steps: launch({ notifications: 'allow', all: 'deny' }) })();
  for (const target of ['android', 'ios']) {
    assert.throws(check({ target, steps: parseFlow([{ open: { url: 'a.com', user: 'a', secret: 'b' } }]).steps }), /user in open works on browser only/);
    assert.throws(check({ target, steps: parseFlow([{ hover: 'a' }]).steps }), /hover works on browser only/);
    assert.doesNotThrow(check({ target, steps: parseFlow([{ assertCopied: 'a' }]).steps }));
  }
  for (const target of ['browser', 'ios']) check({ target, steps: parseFlow([{ rotate: 'landscape' }]).steps })();
  check({ target: 'ios', steps: parseFlow([{ push: 'a' }]).steps })();
  check({ target: 'ios', steps: parseFlow([{ install: { path: 'a.app', grant: true } }]).steps })();
  check({ target: 'ios', steps: parseFlow(['logs', { launch: { app: 'a', fresh: true } }]).steps })();
  assert.throws(check({ target: 'browser', steps: parseFlow([{ open: { url: 'a', app: 'b' } }]).steps }), /app in open works on android only/);
  check({ target: 'ios', steps: parseFlow([{ open: 'a://b' }, { launch: 'a' }]).steps })();
  for (const target of ['browser', 'ios']) assert.throws(check({ target, steps: parseFlow([{ fold: 'closed' }]).steps }), /step 1: fold works on android only/);
  check({ target: 'android', steps: parseFlow([{ fold: 'closed' }, 'logs', { rotate: 'landscape' }, { launch: { app: 'a', fresh: true } }]).steps })();
});

test('a text message comes from a number, and goes to Android only', () => {
  assert.deepEqual(parseFlow('- battery: 5%\n- call: ring').steps, [{ action: 'battery', level: 5 }, { action: 'call', state: 'ring', from: '5551234' }]);
  assert.throws(() => checkRequest({ target: 'ios', steps: parseFlow([{ battery: 5 }]).steps }), /battery works on android only/);
  assert.deepEqual(parseFlow('- background: 10s\n- background').steps.map((s) => s.time), [10000, 3000]);
  assert.throws(() => checkRequest({ target: 'ios', steps: parseFlow([{ background: { ended: true } }]).steps }), /ended in background works on android only/);
  assert.throws(() => checkRequest({ target: 'browser', steps: parseFlow(['background']).steps }), /background works on ios and android only/);
  const [step] = parseFlow([{ sms: 123456 }]).steps;
  assert.deepEqual(step, { action: 'sms', text: '123456', from: '5551234' });
  checkRequest({ target: 'android', steps: [step] });
  assert.throws(() => checkRequest({ target: 'browser', steps: parseFlow([{ assertNotified: 'a' }]).steps }), /assertNotified works on ios and android only/);
  assert.throws(() => checkRequest({ target: 'ios', steps: [step] }), /sms works on android only/);
});

test('only free standard machines are accepted without allow-paid', () => {
  for (const runner of ['ubuntu-latest-16-cores', 'macos-26-xlarge', 'macos-latest', '']) {
    assert.throws(() => checkRequest({ target: 'android', runner }), /not a free standard/);
  }
  checkRequest({ target: 'android', runner: 'my-big-one', allowPaid: true });
  for (const target of ['ios', 'android', 'browser']) checkRequest({ target, runner: 'self-hosted' });
  for (const [target, runners] of Object.entries(FREE_RUNNERS)) for (const runner of runners) checkRequest({ target, runner });
});

test('run gives its steps values, and runs them for each of several', () => {
  const dir = mkdtempSync(join(tmpdir(), 'os-with-'));
  const login = join(dir, 'login.yaml');
  writeFileSync(login, "steps:\n  - type: { text: '${email}', into: Email }\n  - type: { secret: '${who}_password' }\n  - assertVisible: Hello ${name}\n");
  const steps = (list) => parseFlow({ steps: list }).steps;
  assert.deepEqual(steps([{ run: { file: login, with: { email: 'ada@example.com', who: 'ada' } } }]), [
    { action: 'type', text: 'ada@example.com', into: { text: 'Email' } },
    { action: 'type', secret: 'ada_password' },
    { action: 'assertVisible', text: 'Hello ${name}' }, // for a remember step
  ]);
  // Numbers stay numbers, patterns take a value as it is written, and each entry has a condition and tries of its own.
  const both = steps([{ run: { with: [{ n: 2, word: 'a.b' }, { n: 3, word: 'c' }], when: '${word}', retry: 1, steps: [{ tap: { matches: '${word}+', nth: '${n}' } }] } }]);
  assert.deepEqual(both.map(({ nth, matches, when }) => [nth, matches, when[0].visible.text]), [[2, 'a\\.b+', 'a.b'], [3, 'c+', 'c']]);
  assert.notEqual(both[0].retry[0], both[1].retry[0]);
  // An inner step goes by its own values first, which can hold outer ones.
  const inner = { run: { with: { a: '${a}${b}' }, steps: [{ tap: '${a} ${b}' }] } };
  assert.deepEqual(steps([{ run: { with: { a: 1, b: 2 }, steps: [inner, { tap: '${a}' }] } }]).map((s) => s.text), ['12 2', '1']);
  assert.throws(() => steps([{ wait: 1 }, { run: { file: login, with: [] } }]), /^UsageError: step 2: with needs names and their values/);
  assert.throws(() => steps([{ run: { file: login, with: { 'a b': 1 } } }]), /"a b" in with must be a name/);
  assert.throws(() => steps([{ run: { file: login, with: { a: {} } } }]), /a in with must be a text or a number/);
  assert.throws(() => steps([{ run: { with: Array(501).fill({ a: 1 }), steps: ['back'] } }]), /at most 500 steps/);
  assert.equal(JSON.parse(inOneFile(JSON.stringify({ steps: [{ run: { file: login, with: { email: 'x', who: 'ada' } } }] }))).steps[0].type.text, 'x');
});

test('run puts the steps of a file in its place, and names that file in a mistake', () => {
  const dir = mkdtempSync(join(tmpdir(), 'os-flow-'));
  const file = (name, text) => {
    writeFileSync(join(dir, name), text);
    return join(dir, name);
  };
  const fields = file('fields.yaml', '- tap: Email\n- type: { secret: email }');
  const login = file('login.yaml', `target: browser\nsteps:\n  - open: example.com\n  - run: ${fields}\n  - key: enter`);
  const source = `target: browser\nsteps:\n  - run: ${login}\n  - assertVisible: Welcome`;
  const flow = parseFlow(source);
  assert.deepEqual(flow.steps.map((s) => s.action), ['open', 'tap', 'type', 'key', 'assertVisible']);
  // A machine on GitHub gets it all, also what is not committed.
  assert.deepEqual(parseFlow(inOneFile(source)), flow);
  assert.doesNotMatch(inOneFile(source), /login\.yaml/);
  assert.equal(inOneFile('- back # as it was'), '- back # as it was');

  const again = join(dir, 'again.yaml');
  file('again.yaml', `- back\n- run: ${again}`);
  assert.throws(() => parseFlow([{ run: again }]), /again\.yaml: step 2: .*again\.yaml runs itself/);
  assert.throws(() => parseFlow([{ run: file('wrong.yaml', '- back\n- tap: { colour: red }') }]), /wrong\.yaml: step 2: tap has no field "colour"/);
  assert.throws(() => parseFlow([{ run: join(dir, 'gone.yaml') }]), /step 1: run needs a file that is not there/);
  assert.throws(() => parseFlow([{ run: 'login' }]), /run needs a file with steps, such as login\.yaml/);
  const [ten, all] = [file('ten.yaml', '- back\n'.repeat(10)), file('all.yaml', '')];
  writeFileSync(all, `- run: ${ten}\n`.repeat(51));
  assert.throws(() => parseFlow([{ run: all }]), /at most 500 steps/);
});

test('steps under a condition stay together, also for a machine without their files', () => {
  const source = "- run: { when: { target: android }, steps: [{ sms: Hi }, { run: { when: Menu, steps: [back] } }] }\n- tap: Next";
  const { steps } = parseFlow(source);
  assert.deepEqual(steps.map((s) => [s.action, s.when?.length]), [['sms', 1], ['back', 2], ['tap', undefined]]);
  assert.deepEqual(parseFlow(inOneFile(source)).steps, steps);
  checkRequest({ target: 'ios', steps }); // the sms step does not run there
  assert.throws(() => checkRequest({ target: 'browser', steps: parseFlow("- run: { when: Menu, steps: [{ sms: Hi }] }").steps }), /sms works on android only/);
});

test('a time can be written in seconds', () => {
  const { steps } = parseFlow('- wait: 1.5s\n- wait: 300 ms\n- waitFor: {text: a, timeout: 30s}\n- wait: 20');
  assert.deepEqual(steps.map((step) => step.ms ?? step.timeout), [1500, 300, 30_000, 20]);
});

test('one step alone needs no list', () => {
  assert.deepEqual(parseFlow('{"open": "https://example.com"}').steps, parseFlow('- open: https://example.com').steps);
  assert.equal(parseFlow('run: {steps: [back, home]}').steps.length, 2);
});
