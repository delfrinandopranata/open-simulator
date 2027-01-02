import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { asAnotherSite, asSomebodyElse, changed, judgeOther } from '../src/forbids.js';
import { runStep } from '../src/runner.js';

const html = (body) => `<!doctype html><html lang="en"><title>Tea shop</title><meta name="viewport" content="width=device-width"><h1>Tea shop</h1>${body}`;
/** A list with a button for each entry, whose requests go to an API. Keys are in localStorage for `key`, and in the cookie otherwise. */
const app = (kind, { ask = false, key = false } = {}) => html(`<p id="clock"></p><ul id="list"></ul><script>
  clock.textContent = 'Made in ' + Math.round(performance.now() * 1000) + ' ms';
  const headers = { ${key ? "authorization: 'Bearer ' + localStorage.getItem('who')," : ''} 'content-type': 'application/json' };
  const load = () => fetch('/api/${kind}', { headers }).then((answer) => answer.json()).then((all) => {
    list.replaceChildren(...all.map((name) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      item.textContent = name + ' ';
      button.textContent = 'Delete ' + name;
      const remove = () => fetch('/api/${kind}/' + name, { method: 'DELETE', headers }).then(load);
      button.onclick = ${ask ? "() => { const sure = document.createElement('button'); sure.textContent = 'Yes'; sure.onclick = remove; item.append(sure); }" : 'remove'};
      item.append(button);
      return item;
    }));
  });
  load();
</script>`);
const PAGES = { '/right': app('right'), '/wrong': app('wrong'), '/open': app('open'), '/silent': app('silent'), '/asks': app('wrong', { ask: true }), '/key': app('key', { key: true }), '/never': app('never'), '/still': app('still') };
let server;
let base;
let driver;
let orders;
let asked;
before(async () => {
  server = createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    const session = /who=(\w+)/.exec(req.headers.cookie)?.[1];
    const say = (status, text, type = 'text/html', more) => res.writeHead(status, { 'content-type': type, ...more }).end(text);
    const [, area, kind, name] = req.url.split('/');
    if (area === 'api') {
      const who = kind === 'key' ? /Bearer (\w+)/.exec(req.headers.authorization)?.[1] : session;
      const isKnown = who === 'ada' || who === 'ben';
      if (req.method === 'GET') return say(200, JSON.stringify(orders), 'application/json');
      asked.push(`${req.method} ${req.url} ${who}`);
      const isAllowed = { right: who === 'ada', wrong: isKnown, open: true, silent: who === 'ada', key: isKnown }[kind];
      if (isAllowed) orders = orders.filter((one) => one !== name);
      if (kind === 'never') return say(403, '{}', 'application/json');
      if (isAllowed || kind === 'silent' || kind === 'still') return say(204);
      return say(isKnown ? 403 : 401, '{}', 'application/json');
    }
    if (area === 'note') {
      // A form without a script, with a token that belongs to the session.
      if (req.method === 'POST') {
        const sent = new URLSearchParams(body);
        asked.push(`${req.method} ${req.url} ${session} ${sent.get('_token')}${req.headers.origin === base ? '' : ` ${req.headers.origin}`}`);
        if (kind !== 'forged' && sent.get('_token') !== `token-${session}`) return say(419, 'Page expired');
        if (kind !== 'wrong' && session !== 'ada') return say(302, '', 'text/html', { location: '/login' });
        orders = [sent.get('name')];
        return say(302, '', 'text/html', { location: req.url });
      }
      return say(200, html(`<p>${orders.join(', ')}</p><form method="post"><input type="hidden" name="_token" value="token-${session}"><label>Name <input name="name"></label><button>Save</button></form>`));
    }
    return say(200, PAGES[req.url] ?? html('<p>Welcome</p>'));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
  for (const name of ['Ada', 'Ben']) {
    await run({ person: name });
    await run({ open: base });
    await driver.front.page.evaluate((who) => {
      document.cookie = `who=${who}; path=/`;
      localStorage.setItem('who', who);
    }, name.toLowerCase());
    await run({ open: `${base}/key` });
  }
  await run({ person: 'Ada' });
});
after(async () => {
  await driver?.stop();
  server?.close();
});
const run = (step) => runStep(driver.front ?? driver, normalizeStep(step), {});
const check = async (path, step = [{ tap: 'Delete Assam' }]) => {
  orders = ['Assam', 'Sencha'];
  asked = [];
  await run({ open: base + path });
  if (path.startsWith('/note')) await run({ type: { text: 'Darjeeling', into: 'Name' } });
  try {
    return (await run({ assertForbids: step })).text.replaceAll(base, '');
  } catch (err) {
    return err.message.replaceAll(base, '');
  }
};

test('a server that looks whose it is passes, and the person who may do it does it in the end', async () => {
  assert.equal(await check('/right'), 'DELETE /api/right/Assam does nothing for somebody who is not signed in (401) and Ben (403)');
  assert.deepEqual(asked, ['DELETE /api/right/Assam undefined', 'DELETE /api/right/Assam ben', 'DELETE /api/right/Assam ada']);
  assert.deepEqual(orders, ['Sencha']);
  assert.equal(await check('/silent'), 'DELETE /api/silent/Assam does nothing for somebody who is not signed in (204, but nothing changes) and Ben (204, but nothing changes)');
});

test('a server that lets others do it is found, with what they changed', async () => {
  assert.match(await check('/wrong'), /^the server lets others do this:\nDELETE \/api\/wrong\/Assam from Ben: "Assam Delete Assam|^the server lets others do this:\nDELETE \/api\/wrong\/Assam from Ben: "Assam" is gone\nHiding a button is not enough/);
  assert.match(await check('/open'), /\nDELETE \/api\/open\/Assam from somebody who is not signed in: "/);
  assert.equal(asked.length, 2, 'nobody else tries what is done already');
  assert.match(await check('/asks', [{ tap: 'Delete Assam' }, { tap: 'Yes' }]), /\nDELETE \/api\/wrong\/Assam from Ben: "/);
  assert.match(await check('/key'), /\nDELETE \/api\/key\/Assam from Ben: "/, 'a key that scripts send');
});

test('a form gets the token of the person who sends it', async () => {
  const save = { steps: [{ tap: 'Save' }], from: 'ben' };
  assert.match(await check('/note/wrong', save), /\nPOST \/note\/wrong from Ben: "Assam, Sencha" is gone, and what was typed is there\n/);
  assert.match(await check('/note/right', save), /^POST \/note\/right does nothing for somebody who is not signed in \(419\) and a page of another site, through the browser of this person \(419\) and Ben \(302\)\. The only reason for the answer to somebody who is not signed in can be a missing token against forged requests$/);
  assert.deepEqual(asked.map((one) => one.split(' ').slice(2).join(' ')), ['undefined token-ada', 'ada  https://another-site.example', 'ben token-ben', 'ada token-ada']);
  assert.deepEqual(orders, ['Darjeeling']);
});

test('a request that any other site can have sent is found', async () => {
  assert.match(await check('/note/forged', [{ tap: 'Save' }]), /\nPOST \/note\/forged from a page of another site, through the browser of this person: "Assam, Sencha" is gone, .*\nAny site that somebody opens/);
  const form = { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer x', 'user-agent': 'Chrome' }, parts: [], hasBody: true };
  const cookie = (sameSite) => [{ name: 'sid', value: '1', sameSite }];
  const { headers } = asAnotherSite(form, [...cookie('None'), { name: 'csrftoken', value: 'a' }]);
  assert.deepEqual([headers['content-type'], headers.authorization, headers['user-agent'], headers.cookie], ['text/plain', undefined, 'Chrome', 'sid=1; csrftoken=a']);
  assert.ok(asAnotherSite(form, cookie()), 'a cookie that says nothing goes along in Firefox and Safari');
  for (const [how, cookies] of [[{}, cookie('Lax')], [{}, cookie('Strict')], [{}, [{ name: 'csrftoken', value: 'a' }]], [{ method: 'DELETE' }, cookie('None')]]) assert.equal(asAnotherSite({ ...form, ...how }, cookies), undefined);
});

test('it says when it cannot tell', async () => {
  assert.match(await check('/never'), /^the server also refuses DELETE \/api\/never\/Assam from the person who may do it, with 403/);
  assert.match(await check('/still'), /^the server answers somebody who is not signed in with 204, and the page shows no change/);
  assert.match(await check('/right', [{ tap: 'Tea shop' }]), /^these steps sent nothing that changes something/);
  assert.match(await check('/right', { steps: [{ tap: 'Delete Assam' }], except: '/api/right' }), /^these steps sent nothing that changes something/);
  await assert.rejects(run({ assertForbids: { steps: [{ tap: 'Delete Sencha' }], from: 'Cleo' } }), /Cleo has not opened a page in this flow yet/);
  assert.throws(() => normalizeStep({ assertForbids: [] }), /needs the steps that only this person may do/);
  assert.throws(() => normalizeStep({ assertForbids: [{ open: '/' }] }), /cannot take open/);
});

test('tokens, answers and changes', () => {
  const asked = { headers: { cookie: 'sid=1; csrftoken=aa', 'x-csrftoken': 'aa' }, parts: [] };
  assert.deepEqual(asSomebodyElse(asked, { keys: { cookie: 'sid=2; csrftoken=bb' } }), { headers: { cookie: 'sid=2; csrftoken=bb', 'x-csrftoken': 'bb' }, others: new Map(), isBorrowed: false });
  assert.deepEqual(asSomebodyElse(asked, { keys: { cookie: 'sid=2' } }), { headers: { cookie: 'sid=2; csrftoken=aa', 'x-csrftoken': 'aa' }, others: new Map(), isBorrowed: true });
  assert.deepEqual(asSomebodyElse({ headers: { cookie: 'sid=1' }, parts: [] }, {}).headers, {}, 'somebody who is not signed in sends no session');
  const verdicts = [{ error: 'x' }, { status: 429 }, { status: 404 }, { status: 200, text: '{"errors":[{"message":"no"}]}' }, { status: 302, location: '/users/sign_in?next=/a' }, { status: 302, location: '/orders' }, { status: 204 }];
  assert.deepEqual(verdicts.map(judgeOther), ['unclear', 'busy', 'refused', 'refused', 'refused', 'maybe', 'maybe']);
  assert.deepEqual(changed(['a', 'a', 'at 1'], ['a', 'a', 'at 2'], ['a', 'b', 'at 3']), { went: ['a'], came: ['b'] });
  assert.deepEqual(changed(['a', 'at 1'], ['a', 'at 1'], ['at 3'], ['at 4']), { went: ['a'], came: [] }, 'two looks can show the same time by chance');
  assert.deepEqual(changed(['1 left'], ['1 left'], ['0 left'], ['0 left']), { went: ['1 left'], came: ['0 left'] });
});
