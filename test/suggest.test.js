import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseFlow } from '../src/flow.js';
import { filterToTry, stepsFor, SUGGESTED, suggestSteps, wordToFind } from '../src/suggest.js';

const BIN = fileURLToPath(new URL('../bin/open-simulator.js', import.meta.url));
const TEAS = [['Jasmine', 12], ['Assam', 9], ['Darjeeling', 104], ['Oolong', 31], ['Rooibos', 7], ['Sencha', 58]];

/** A shop with a search, a table, a dialog and a form. `sorts` is how its script orders the prices. */
const shop = (sorts) => `<!doctype html><html lang="en"><title>Teas</title><meta name="viewport" content="width=device-width">
<main><h1>Teas</h1><label>Search <input type="search" id="q"></label><p id="none" role="status"></p>
<table><thead><tr><th>Tea</th><th aria-sort="none"><button id="price">Price</button></th></tr></thead><tbody></tbody></table>
<button id="help" aria-haspopup="dialog">Delivery</button>
<dialog aria-label="Delivery"><p>Two days</p><button>Close</button></dialog>
<form action="/order" method="post"><label>Mail <input type="email" name="mail" required></label><button>Order</button></form>
<button id="count">Count visit</button></main>
<script>
const teas = ${JSON.stringify(TEAS)};
let up;
const draw = () => {
  const word = q.value.trim().toLowerCase();
  const rows = teas.filter(([name]) => name.toLowerCase().includes(word));
  document.querySelector('tbody').innerHTML = rows.map(([name, price]) => '<tr><td>' + name + '</td><td>' + price + '</td></tr>').join('');
  none.textContent = rows.length ? '' : 'No tea found';
};
q.oninput = draw;
price.onclick = () => {
  up = !up;
  teas.sort((a, b) => (${sorts}) * (up ? 1 : -1));
  price.parentElement.ariaSort = up ? 'ascending' : 'descending';
  draw();
};
const dialog = document.querySelector('dialog');
help.onclick = () => dialog.showModal();
dialog.querySelector('button').onclick = () => dialog.close();
draw();
</script></html>`;

let server;
let base;
const sent = [];
before(async () => {
  server = createServer((req, res) => {
    if (req.method === 'POST') sent.push(req.url);
    res.setHeader('content-type', 'text/html');
    if (req.url === '/deutsch') return res.end(`<!doctype html><html lang="en"><title>Teas</title><p>Fresh teas</p><button>Deutsch</button><script>
      document.querySelector('button').onclick = () => { document.querySelector('p').textContent = 'Frische Tees'; };
    </script></html>`);
    if (req.url === '/right') return res.end(shop('a[1] - b[1]'));
    if (req.url === '/wrong') return res.end(shop('String(a[1]) < String(b[1]) ? -1 : 1'));
    if (req.url === '/kept') return res.end(`<!doctype html><html lang="en"><title>Kept</title><h1>Kept</h1><button aria-haspopup="dialog">Help</button><dialog aria-label="Help"><button>Close</button></dialog><script>
      fetch('/session', { method: 'POST' });
      const [open, close] = document.querySelectorAll('button'), dialog = document.querySelector('dialog');
      open.onclick = () => { fetch('/opened', { method: 'POST' }).catch(() => {}); dialog.showModal(); };
      close.onclick = () => dialog.close();
    </script></html>`);
    if (req.url === '/api/teas') return res.setHeader('content-type', 'application/json').end('[{"name":"Assam"},{"name":"Sencha"},{"name":"Rooibos"}]');
    if (req.url === '/data') return res.end(`<!doctype html><html lang="en"><title>Data</title><h1>Teas</h1><ul></ul><script>
      fetch('/api/teas').then((answer) => answer.ok ? answer.json() : Promise.reject(new Error('no'))).then((teas) => { document.querySelector('ul').innerHTML = teas.map(({ name }) => '<li>' + name + '</li>').join(''); }, () => { document.querySelector('ul').textContent = 'Something went wrong'; });
    </script></html>`);
    if (req.url.startsWith('/filter')) {
      const way = ['wrong', 'select', 'other'].find((one) => req.url.endsWith(one));
      const keeps = { wrong: "kind === 'Green' || name === 'Assam'", other: "kind === 'Black'" }[way] ?? "kind === 'Green'";
      return res.end(`<!doctype html><html lang="en"><title>Teas</title><h1>Teas</h1>${way === 'select' ? '<label>Kind <select onchange="choose()"><option value="">All<option value="g">Green</select></label>' : '<ul id="chips"><li><button onclick="choose()">Green</button></li></ul>'}<ul id="teas"></ul><script>
        const teas = [['Sencha', 'Green'], ['Assam', 'Black'], ['Matcha', 'Green'], ['Keemun', 'Black'], ['Bancha', 'Green'], ['Lapsang', 'Black']];
        const draw = (some) => { document.querySelector('#teas').innerHTML = some.map(([name, kind]) => '<li><b>' + name + '</b> <i>' + kind + '</i></li>').join(''); };
        const choose = () => draw(teas.filter(([name, kind]) => ${keeps}));
        draw(teas);
      </script></html>`);
    }
    if (req.url === '/parts') return res.end('<!doctype html><html lang="en"><title>Guide</title><header style="position:sticky;top:0;height:50px;background:#fff">Shop</header><h1>Guide</h1><a href="#brew">Brewing</a> <a href="#keep">Keeping</a><h2 id="brew" style="scroll-margin-top:60px">How to brew</h2><p style="height:1500px">Hot</p><h2 id="keep">How to keep</h2><p style="height:1500px">Dry</p></html>');
    if (req.url === '/join') return res.end('<!doctype html><html lang="en"><title>Join</title><h1>Join</h1><form action="/joined" method="post"><label>Mail <input type="email" autocomplete="username" required></label><p><label for="p">Password</label> <input type="password" id="p" autocapitalize="off" autocomplete="new-password" required> <button type="button" id="eye" aria-pressed="false">Show</button></p><script>eye.onclick = () => { const on = p.type === "password"; p.type = on ? "text" : "password"; eye.ariaPressed = String(on); };</script><label>About you, up to 80 letters <textarea maxlength="80"></textarea></label><button>Join</button></form></html>');
    if (req.url === '/export') return res.end('<!doctype html><html lang="en"><title>Stock</title><h1>Stock</h1><a href="data:text/csv,Tea,Price%0ASencha,5%0AAssam,3" download="stock.csv">Export as CSV</a><table><tr><th>Tea</th><th>Price</th></tr><tr><td>Sencha</td><td>5</td></tr><tr><td>Assam</td><td>3</td></tr><tr><td>Rooibos</td><td>4</td></tr></table></html>');
    if (req.url === '/sum') return res.end('<!doctype html><html lang="en"><title>Cart</title><h1>Cart</h1><table><tr><th>Tea</th><th>Price</th></tr><tr><td>Sencha</td><td>$4.50</td></tr><tr><td>Assam</td><td>$3.25</td></tr><tr><td>Total</td><td>$7.75</td></tr></table></html>');
    if (req.url === '/far') {
      const tabs = (...names) => `<section><div role="tablist">${names.map((name, i) => `<button role="tab" aria-selected="${!i}" tabindex="${i ? -1 : 0}">${name}</button>`).join('')}</div><p>${names[0]} at nine</p></section>`;
      return res.end(`<!doctype html><html lang="en"><title>Trip</title><meta name="viewport" content="width=device-width"><h1>Trip</h1><p style="height:2000px">Far</p>${tabs('Train', 'Bus')}${tabs('Ferry', 'Bus', 'Boat')}<details><summary>Luggage</summary><p>Two bags</p></details><p style="height:900px">End</p><script>
        for (const tab of document.querySelectorAll('[role=tab]')) {
          const all = [...tab.parentElement.children];
          tab.onclick = () => { for (const one of all) { one.ariaSelected = one === tab; one.tabIndex = one === tab ? 0 : -1; } tab.parentElement.nextSibling.textContent = tab.textContent + ' at nine'; };
          tab.onkeydown = ({ key }) => { const to = all[all.indexOf(tab) + { ArrowRight: 1, ArrowLeft: -1 }[key]]; to?.focus(); to?.click(); };
        }
      </script></html>`);
    }
    if (req.url.startsWith('/trip')) return res.end(`<!doctype html><html lang="en"><title>Trip</title><style>body { margin: 60px } .box { position: relative; display: inline-block } .tip { position: absolute; top: 100%; left: 0; width: 200px; background: white; display: none } .box:hover .tip${req.url.endsWith('mouse') ? '' : ', .box:focus-within .tip'} { display: block }</style>
      <div class="box"><button>Prices</button><div class="tip">Taxes are in it</div></div><p>&nbsp;</p><details><summary>Luggage</summary><p>Two bags</p></details><div role="tablist"><button role="tab" aria-selected="true" onclick="show(this, 'Leaves at nine')">Train</button><button role="tab" aria-selected="false" onclick="show(this, 'Leaves at ten')">Bus</button></div><p id="leaves">Leaves at nine</p><script>function show(tab, text) { for (const one of tab.parentElement.children) one.ariaSelected = one === tab; leaves.textContent = text; } document.querySelector('[role=tablist]').onkeydown = ({ target, key }) => { const to = { ArrowRight: target.nextSibling, ArrowLeft: target.previousSibling }[key]; to?.focus(); to?.click(); };</script><button id="more" popovertarget="extra" aria-haspopup="true" aria-expanded="false">More</button><div popover id="extra"><a href="#fares">Fares</a></div><script>extra.ontoggle = ({ newState }) => { more.ariaExpanded = newState === 'open'; };</script><button aria-label="Star"><svg width="20" height="20"></svg></button>
      <label>City <input id="f" autocomplete="off" role="combobox" aria-expanded="false"></label><ul id="list" role="listbox" hidden></ul><label>Code <input autocomplete="one-time-code"></label><script>
      let at = -1;
      const close = () => { list.hidden = true; at = -1; f.removeAttribute('aria-activedescendant'); };
      const take = (town) => { f.value = town; close(); };
      f.oninput = () => {
        const fits = f.value ? ['Bogor', 'Bandung', 'Medan'].filter((town) => town.toLowerCase().includes(f.value.toLowerCase())) : [];
        list.replaceChildren(...fits.map((town, i) => { const li = document.createElement('li'); li.id = 'o' + i; li.role = 'option'; li.textContent = town; li.onmousedown = (e) => { e.preventDefault(); take(town); }; return li; }));
        list.hidden = !fits.length;
      };
      f.onkeydown = (e) => {
        if (e.key === 'Escape') close();
        if (e.key === 'ArrowDown') { at = Math.min(at + 1, list.children.length - 1); f.setAttribute('aria-activedescendant', 'o' + at); }
        if (e.key === 'Enter' && at >= 0) take(list.children[at].textContent);
      };
      f.onblur = close;
    </script></html>`);
    if (req.url === '/office') return res.end(`<!doctype html><html lang="en"><title>Office</title><meta name="viewport" content="width=device-width"><style>[role=switch] { background: gray } [role=switch][aria-checked=true] { background: green }</style><h1>Office</h1>
      <label>Volume <input type="range" id="volume"></label> <button role="switch" aria-checked="false" onclick="this.ariaChecked = String(this.ariaChecked !== 'true')">Mails</button>
      <p><button id="less" aria-label="Fewer">-</button> <span id="seats" role="status">2</span> <button id="more">+</button></p>
      <table><thead><tr><th><input type="checkbox" id="all"></th><th>Name</th></tr></thead><tbody>${['Ada', 'Ben', 'Cem'].map((name) => `<tr><td><input type="checkbox" aria-label="${name}"></td><td>${name}</td></tr>`).join('')}</tbody></table>
      <section id="ask" style="position:fixed;bottom:0;background:#fff"><p>We use cookies</p><button>Reject all</button> <button>Accept all</button></section>
      <script>more.onclick = () => { seats.textContent = Number(seats.textContent) + 1; }; less.onclick = () => { seats.textContent = Number(seats.textContent) - 1; };
      const boxes = [...document.querySelectorAll('tbody input')]; all.onchange = () => { for (const box of boxes) box.checked = all.checked; };
      if (localStorage.cookies) ask.remove(); for (const one of ask.querySelectorAll('button')) one.onclick = () => { localStorage.cookies = 1; ask.remove(); };</script></html>`);
    if (req.url === '/offer') return res.end('<!doctype html><html lang="en"><title>Offer</title><h1>Offer</h1><p>The film takes 120 seconds</p><p>Ends in <b id="t"></b></p><script>const until = Date.now() + 200000; const draw = () => { const left = Math.ceil((until - Date.now()) / 1000); t.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`; }; draw(); setInterval(draw, 200);</script></html>');
    if (req.url === '/app') return res.end('<!doctype html><html lang="en"><title>App</title><nav><a href="/app/log-out">Log out</a> <a href="/app/sales" id="to">Sales</a></nav><h1>App</h1><div id="main"></div><script type="module">to.onclick = async (event) => { event.preventDefault(); const { text } = await import("/part.js"); main.textContent = text; };</script></html>');
    if (req.url === '/part.js') return res.setHeader('content-type', 'text/javascript').end('export const text = "Sold 12";');
    if (req.url === '/ads') return res.end('<!doctype html><html lang="en"><title>Ads</title><script src="/js/gtm.js"></script><h1>Ads</h1><p id="out"></p><script>gtmReady(); out.textContent = "Open today";</script></html>');
    if (req.url === '/js/gtm.js') return res.setHeader('content-type', 'text/javascript').end('window.gtmReady = () => {};');
    if (req.url === '/room') return res.end('<!doctype html><html lang="en"><title>Room</title><meta name="viewport" content="width=device-width"><style>body { margin: 0; height: 100vh; display: grid; grid-template-rows: 1fr auto }</style><h1>Room</h1><button>Send</button></html>');
    if (req.url === '/chat') return res.end('<!doctype html><html lang="en"><title>Chat</title><h1>Chat</h1><ul id="all"></ul><textarea id="f" aria-label="Message"></textarea><script>f.onkeydown = (event) => { if (event.key !== "Enter") return; event.preventDefault(); all.append(f.value); f.value = ""; };</script></html>');
    if (req.url === '/arabic') return res.end('<!doctype html><html lang="en"><meta charset="utf-8"><title>Teas</title><h1>Teas</h1><button>العربية</button><b style="float: right">5.00</b></html>');
    if (req.url === '/shelf') return res.end('<!doctype html><html lang="en"><title>Shelf</title><div id="app"></div><script>localStorage.setItem("seen", "1"); app.innerHTML = "<h1>Shelf</h1><p>Oolong</p>";</script></html>');
    if (req.url === '/posted') return res.end(`<!doctype html><html lang="en"><title>Mail</title><h1>Mail</h1><p id="t"></p><script>const m = Math.round((Date.now() - ${Date.now() - 300_000}) / 60000); t.textContent = new Intl.RelativeTimeFormat('en').format(-m, 'minute');</script></html>`);
    if (req.url === '/face.woff2') return void readFile(new URL('../site/font.woff2', import.meta.url)).then((font) => res.end(font));
    if (req.url === '/faces') return res.end('<!doctype html><html lang="en"><title>Tea</title><style>@font-face { font-family: Own; src: url(/face.woff2); } h1 { font-family: Own; }</style><h1>Oolong</h1></html>');
    if (req.url === '/full') return res.end('<!doctype html><html lang="en"><title>Tea</title><style>body { margin: 0; } .hero { width: 100vw; height: 2000px; }</style><div class="hero"><h1>Oolong</h1></div></html>');
    if (req.url === '/swaps') return res.end('<!doctype html><html lang="en"><title>Tea</title><nav><a href="/swapped" id="go">Orders</a></nav><main id="main"><h1>Tea</h1></main><script>go.onclick = (e) => { e.preventDefault(); history.pushState({}, "", "/swapped"); main.innerHTML = "<h1>Your orders</h1>"; };</script></html>');
    if (req.url === '/served') return res.end('<!doctype html><html lang="en"><title>Mail</title><h1>Mail</h1><div data-reactroot><form><label>Password <input type="password" name="word"></label><button>Open</button></form></div><script defer src="/served.js"></script></html>');
    if (req.url === '/served.js') return res.setHeader('content-type', 'text/javascript').end('');
    if (req.url === '/order') return res.end('<!doctype html><html lang="en"><title>Order</title><h1>Order</h1><p style="user-select: none">Order A-10023</p></html>');
    if (req.url === '/map') return res.end('<!doctype html><html lang="en"><title>Visit</title><h1>Visit us</h1><p style="height:900px">Here</p><div id="map" style="height:500px"></div><p style="height:900px">There</p><script>map.addEventListener("wheel", (e) => e.preventDefault(), { passive: false })</script></html>');
    if (req.url === '/spoken') return res.end('<!doctype html><html lang="en"><title>Mail</title><h1>Mail</h1><button aria-label="Submit form">Send</button></html>');
    if (req.url === '/count') return res.end('<!doctype html><html lang="en"><title>Count</title><h1>Count</h1><p id="all"></p><button id="more" aria-expanded="false" aria-controls="box">Details</button><div id="box" hidden>Grown in Japan</div><script>const number = document.createTextNode("0"); all.append(number, document.createTextNode(" open")); more.onclick = () => { box.hidden = !box.hidden; more.ariaExpanded = String(!box.hidden); number.data = box.hidden ? "0" : "1"; };</script></html>');
    if (req.url === '/cards') return res.end('<!doctype html><html lang="en"><title>Cards</title><h1>Cards</h1><ul><li style="cursor: pointer" onclick="location.href = `/text`"><b>Oolong</b> <span>5</span></li></ul></html>');
    if (req.url === '/listens') return res.end('<!doctype html><html lang="en"><title>News</title><h1>News</h1><label>Email <input type="email" id="mail" autocomplete="email"></label><script src="https://listens.example/x.js"></script><script>mail.onchange = () => { fetch("https://listens.example/e", { method: "POST", mode: "no-cors", body: mail.value }).catch(() => {}); };</script></html>');
    if (req.url === '/modern') return res.end('<!doctype html><html lang="en"><title>Shop</title><div id="app"></div><script type="module" src="/modern.js"></script></html>');
    if (req.url === '/modern.js') return res.setHeader('content-type', 'text/javascript').end('Promise.withResolvers(); app.innerHTML = "<h1>Shop</h1><p>Oolong</p>";');
    if (req.url === '/people') return res.end('<!doctype html><html lang="en"><title>Join</title><h1>Join</h1><label>Full name <input autocomplete="name" pattern="[A-Za-z ]+"></label></html>');
    if (req.url === '/amount') return res.end('<!doctype html><html lang="en"><title>Offer</title><h1>Offer</h1><label>Price <input id="p" inputmode="decimal"></label><p id="out">0</p><script>p.oninput = () => { out.textContent = `You get ${2 * p.value}`; };</script></html>');
    if (req.url === '/film') return res.end('<!doctype html><html lang="en"><title>Film</title><h1>Film</h1><p>It takes 120 seconds</p></html>');
    if (req.url === '/text') return res.end('<!doctype html><html lang="en"><title>Text</title><h1>Only words</h1></html>');
    res.statusCode = 404;
    return res.end();
  }).listen(0);
  await new Promise((done) => server.once('listening', done));
  base = `http://localhost:${server.address().port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

const cli = (...args) => new Promise((done) => execFile(process.execPath, [BIN, ...args], (err, stdout, stderr) => done({ code: err?.code ?? 0, out: stdout + stderr })));

test('suggest tries what is on the page, and writes a flow that passes', async () => {
  const out = await mkdtemp(join(tmpdir(), 'suggest-'));
  const { code, out: said } = await cli('suggest', `${base}/right`, '--out', out);
  assert.equal(code, 0, said);
  const flow = await readFile(join(out, 'suggested.yaml'), 'utf8');
  const steps = parseFlow(flow).steps.map(({ action }) => action);
  for (const name of ['assertSearch', 'assertSorts', 'assertDialog', 'assertTyping', 'assertExplains']) assert.ok(steps.includes(name), `${name} in\n${flow}`);
  assert.ok(steps.every((name, i) => (i % 2 ? name.startsWith('assert') : name === 'open')), flow);
  assert.deepEqual(sent, []);
  const again = await cli('run', join(out, 'suggested.yaml'), '--out', join(out, 'again'));
  assert.equal(again.code, 0, again.out);
});

test('suggest says what does not work, and puts it at the end of the flow', async () => {
  const out = await mkdtemp(join(tmpdir(), 'suggest-'));
  const { code, out: said } = await cli('suggest', `${base}/wrong`, '--out', out);
  assert.equal(code, 1, said);
  assert.match(said, /1 of \d does not work:\n\s*1\. the column "Price": the column "Price" does not sort as it should/);
  assert.match(said, /As a test: suggested\.yaml/);
  const flow = await readFile(join(out, 'suggested.yaml'), 'utf8');
  assert.match(flow, /^# .*\n# The last step fails today/);
  assert.equal(parseFlow(flow).steps.at(-1).action, 'assertSorts');
});

test('suggest passes a page without anything to try, and writes no flow', async () => {
  const out = await mkdtemp(join(tmpdir(), 'suggest-'));
  const { code, out: said } = await cli('suggest', `${base}/text`, '--out', out);
  assert.equal(code, 0, said);
  assert.match(said, /nothing here that these steps could try/);
  await assert.rejects(readFile(join(out, 'suggested.yaml')));
});

test('suggest opens a page that loads data with other data, and with a server that fails', async () => {
  const out = await mkdtemp(join(tmpdir(), 'suggest-'));
  const { code, out: said } = await cli('suggest', `${base}/data`, '--out', out);
  assert.equal(code, 1, said);
  assert.match(said, /2 of 4 do not work:\n\s*1\. what it says while data is on the way: while GET \S+\/api\/teas is still on the way:\n\s*nothing says that something is coming\b.*\n\s*2\. other data than today: .*\n\s*GET \S+\/api\/teas with an empty list: nothing says that there is nothing\n\s*these work:\n\s*- assertAsksOnce\n\s*- assertHandlesErrors/);
});

test('a step that found nothing to do is not suggested', async () => {
  const here = { hasData: true, heads: [], dialogs: [], forms: [], links: [], lists: [] };
  const tools = { address: 'https://shop.example/', open: async () => {}, look: async () => here, heldBack: () => 0, run: async (step) => (step === 'assertCopes' ? { text: 'the page asks for no data while it loads' } : {}) };
  assert.equal((await suggestSteps({}, tools)).text, 'these work:\n- assertAsksOnce\n- assertLoading\n- assertHandlesErrors');
});

test('a word to search for is one that only some entries have', () => {
  const list = (...texts) => [{ place: 'x', entries: texts.map((text) => ({ text })) }];
  assert.equal(wordToFind(list('Green tea Sencha', 'Green tea Matcha', 'Green tea Gunpowder')), 'Sencha');
  assert.equal(wordToFind(list('Tea 1', 'Tea 2')), undefined);
  assert.equal(wordToFind([]), undefined);
});

test('a filter to try is one whose name some entries hold', () => {
  const lists = [{ place: 'x', entries: ['Sencha Green', 'Matcha Green', 'Assam Black', 'Help'].map((text) => ({ text })) }];
  const pick = (...names) => filterToTry(names.map((name) => ({ name })), lists)?.name;
  assert.equal(pick('Cart', 'Assam', 'Help', 'Gree', 'Green'), 'Green');
  assert.equal(pick('Red'), undefined);
  assert.equal(filterToTry([{ name: 'Green' }], []), undefined);
});

test('suggest tries a filter, and leaves out a button that does something else', async () => {
  for (const [path, code, words] of [['/filter', 0, /- assertFilters: \{"steps":\[\{"tap":\{"text":"Green","exact":true\}\}\],"shows":"Green"\}/], ['/filter?wrong', 1, /the filter "Green": the filter is not right:\s+"Assam Black" shows/], ['/filter?select', 0, /- assertFilters: \{"steps":\[\{"select":\{"text":"Kind","option":"Green"\}\}\]/]]) {
    const out = await mkdtemp(join(tmpdir(), 'suggest-'));
    const said = await cli('suggest', base + path, '--out', out);
    assert.equal(said.code, code, said.out);
    assert.match(said.out, words);
  }
  const other = await cli('suggest', `${base}/filter?other`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(other.code, 0, other.out);
  assert.doesNotMatch(other.out, /assertFilters/);
});

test('what sends something to the server is neither right nor wrong, and what does not fit is left out', async () => {
  const here = { typing: true, heads: ['Name'], dialogs: ['Help'], forms: ['Send'], links: [], lists: [] };
  assert.deepEqual(stepsFor(here).map(({ step }) => (typeof step === 'string' ? step : Object.keys(step)[0])), ['assertSorts', 'assertBrowserTranslates', 'assertDialog', 'assertTyping', 'assertEnter', 'assertExplains']);
  let held = 0;
  const run = async (step) => {
    if (step.assertExplains) held += 1;
    if (step.assertSorts) throw new Error('the column "Name" shows fewer than three different values');
    if (step.assertEnter) throw new Error('"Send" is switched off, so Enter can send nothing either. Fill in the form before this step');
    if (step.assertDialog) throw new Error('no dialog opened');
    if (step.assertBrowserTranslates) throw new Error('no text on the page changes with these steps, so a translation has nothing to break');
  };
  const tools = { address: 'https://shop.example/', look: async () => here, open: async () => {}, run, heldBack: () => held };
  await assert.rejects(suggestSteps({}, tools), (err) => {
    assert.match(err.message, /^1 of 2 does not work:\n1\. the dialog behind "Help": no dialog opened\nthese work:\n- assertTyping\nnot tried to the end.*\n- assertExplains/);
    assert.equal(err.flow.failing, 1);
    return true;
  });
  const { flow } = await suggestSteps({ without: ['assertDialog'] }, tools);
  assert.deepEqual(flow.steps, [{ open: 'https://shop.example/' }, 'assertTyping']);
  const inside = await suggestSteps({ without: ['assertDialog'] }, { ...tools, address: 'https://shop.example/#/teas' });
  assert.deepEqual(inside.flow.steps, [{ open: 'https://shop.example/#/teas' }, 'reload', 'assertTyping']);
  assert.match((await suggestSteps({ without: ['assertDialog', 'assertTyping'] }, tools)).text, /^not tried to the end/);
});

test('suggest leaves out what only Chromium can do in other browsers', async () => {
  const here = { typing: true, writes: 'Message', heads: [], dialogs: [], forms: [], links: [], lists: [] };
  const tried = async (engine) => {
    const steps = [];
    await suggestSteps({}, { address: 'https://shop.example/', engine, look: async () => here, open: async () => {}, run: async (step) => void steps.push(Object.keys(step)[0] === '0' ? step : Object.keys(step)[0]), heldBack: () => 0 });
    return steps;
  };
  assert.deepEqual(await tried('chromium'), ['assertTyping', 'assertComposes']);
  assert.deepEqual(await tried('firefox'), ['assertTyping']);
});

test('a head without aria-sort that does not sort can have a menu, so only one with aria-sort is a mistake', async () => {
  const tools = { address: 'https://shop.example/', open: async () => {}, heldBack: () => 0, run: async () => { throw new Error('the column does not sort as it should:\nnothing moves after a tap on it'); } };
  const here = { heads: ['Born'], dialogs: [], forms: [], links: [], lists: [] };
  assert.match((await suggestSteps({}, { ...tools, look: async () => here })).text, /^nothing here/);
  await assert.rejects(suggestSteps({}, { ...tools, look: async () => ({ ...here, sorted: ['Born'] }) }), /1 of 1 does not work/);
});

test('suggest goes down to what is further on, and so does the test that it writes', async () => {
  const out = await mkdtemp(join(tmpdir(), 'suggest-'));
  const { code, out: said } = await cli('suggest', `${base}/far`, '--out', out);
  assert.equal(code, 0, said);
  // Two sets of tabs have a "Bus", and only one has a "Boat".
  assert.match(said, /these work:\n\s*- assertHighContrast\n\s*- assertScrollbars\n\s*- assertTabs: \{"text":"Boat","exact":true\}\n\s*- assertExpands: \{"text":"Luggage","exact":true\}/);
  assert.match(await readFile(join(out, 'suggested.yaml'), 'utf8'), /scrollTo:[^-]*Luggage/);
  const again = await cli('run', join(out, 'suggested.yaml'), '--out', join(out, 'again'));
  assert.equal(again.code, 0, again.out);
});

test('what a page sends as it opens goes through, and what a tap sends does not', async () => {
  const out = await mkdtemp(join(tmpdir(), 'suggest-'));
  const { out: said } = await cli('suggest', `${base}/kept`, '--out', out);
  assert.match(said, /not tried to the end.*\n- assertBrowserTranslates: .*\n- assertDialog/, said);
  assert.ok(sent.length > 1 && sent.every((path) => path === '/session'), sent.join());
  sent.length = 0;
  const flow = join(out, 'flow.yaml');
  await writeFile(flow, `- open: ${base}/kept\n- suggest: { send: true }\n`);
  assert.match((await cli('run', flow, '--out', out)).out, /these work:\n- assertBrowserTranslates: .*\n- assertDialog/);
  assert.ok(sent.includes('/opened'));
});

test('without takes only steps that suggest tries', () => {
  const flow = (without) => parseFlow(JSON.stringify([{ open: 'https://shop.example' }, { suggest: { without } }]));
  assert.deepEqual(flow('assertTyping').steps[1].without, ['assertTyping']);
  assert.throws(() => flow(['assertLabels']), new RegExp(`They are ${SUGGESTED.join(', ')}`));
});

test('suggest tries a field with suggestions, what comes up under the pointer, and a code', async () => {
  const out = await mkdtemp(join(tmpdir(), 'suggest-'));
  const [{ code, out: said }, mouse, phone] = await Promise.all([['/trip', 'Desktop Chrome'], ['/trip?mouse', 'Desktop Chrome'], ['/trip?mouse', 'Pixel 9']].map(([path, device], i) => cli('suggest', base + path, '--device', device, '--out', i ? join(out, String(i)) : out)));
  assert.equal(code, 0, said);
  // The button that is a picture has no tooltip, which is no mistake.
  assert.match(said, /these work:\n\s*- assertHighContrast\n\s*- assertBrowserTranslates: \[\{"tap":\{"text":"Luggage","exact":true\}\}\]\n\s*- assertMenu: \{"text":"More","exact":true\}\n\s*- assertTabs: \{"text":"Bus","exact":true\}\n\s*- assertExpands: \{"text":"Luggage","exact":true\}\n\s*- assertPicks: \{"text":"Ban","into":"City"\}\n\s*- assertHover: \{"text":"Prices","exact":true\}\n\s*- assertTyping\n\s*- assertPastes\n/);
  const again = await cli('run', join(out, 'suggested.yaml'), '--device', 'Desktop Chrome', '--out', join(out, 'again'));
  assert.equal(again.code, 0, again.out);
  assert.match(mouse.out, /1 of 9 does not work:\n\s*1\. what comes up at "Prices": .*\n\s*"Taxes are in it" never comes for people without a mouse/);
  assert.equal(phone.code, 0, phone.out);
  assert.doesNotMatch(phone.out, /assertHover/);
});

test('suggest writes a test for a total that is right', async () => {
  const out = await mkdtemp(join(tmpdir(), 'suggest-'));
  const { code, out: said } = await cli('suggest', `${base}/sum`, '--out', out);
  assert.equal(code, 0, said);
  assert.match(said, /- assertAddsUp: \{"text":"Total","of":"Price"\}/);
  const again = await cli('run', join(out, 'suggested.yaml'), '--out', join(out, 'again'));
  assert.equal(again.code, 0, again.out);
});

test('suggest compares a CSV file with the table', async () => {
  const { code, out } = await cli('suggest', `${base}/export`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /the file behind "Export as CSV": .*\n\s*it lacks "Rooibos" of the 3 rows on the page/);
});

test('suggest follows the links to parts of the page', async () => {
  const { code, out } = await cli('suggest', `${base}/parts`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /the links to parts of the page: .*\n\s*"Keeping" leads to a part that lies behind "Shop" that stays at the top/);
});

test('suggest fills in a form with two fields that a browser knows', async () => {
  const { code, out } = await cli('suggest', `${base}/join`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 0, out);
  assert.match(out, /- assertLimits\n\s*- assertNames\n\s*- assertShowsPassword\n\s*- assertPastes\n\s*- assertAutofills\n/);
  assert.doesNotMatch(sent.join(), /joined/);
});

test('suggest tries what ticks all entries, a slider, a switch and the question about cookies', async () => {
  const { code, out } = await cli('suggest', `${base}/office`, '--device', 'Pixel 9', '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /1 of 7 does not work:\n\s*1\. the box that ticks all entries: .*\n\s*it stays ticked when "Ada" is taken out/);
  assert.match(out, /- assertConsent: \{"text":"Reject all","accept":"Accept all"\}\n\s*- assertHighContrast\n\s*- assertBrowserTranslates: \[\{"tap":\{"text":"\+","exact":true\}\}\]\n\s*- assertRange: \{"text":"Volume","exact":true\}\n\s*- assertStepper: \{"text":"\+","exact":true,"least":1\}\n\s*- assertSwitch: \{"text":"Mails","exact":true\}/);
});

test('suggest tries a countdown, and passes over a time that stands still', async () => {
  const [offer, film] = await Promise.all(['/offer', '/film'].map(async (path) => cli('suggest', `${base}${path}`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')))));
  assert.equal(offer.code, 0, offer.out);
  assert.match(offer.out, /- assertCountdown\n/);
  assert.match(film.out, /nothing here that these steps could try/);
});

test('suggest opens another part of an app in a tab from before a release', async () => {
  const { code, out } = await cli('suggest', `${base}/app`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /"Sales" in a tab from before a release: a tab that was open during a release breaks: the server no longer has "\/part\.js", and nothing happens/);
});

test('suggest listens who gets what is typed, on a page with a script of another site', async () => {
  const { code, out } = await cli('suggest', `${base}/listens`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /who gets what is typed before it is sent: what people type goes out before they send it:\n\s*listens\.example\/e gets "Email" <input#mail>/);
});

test('suggest looks at a page without its trackers', async () => {
  const { code, out } = await cli('suggest', `${base}/ads`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /the page without its trackers: .*\/js\/gtm\.js:\n\s+"Open today" does not come\n\s+error in the page: gtmReady is not defined/, out);
});

test('suggest on a phone looks under its address bar', async () => {
  const { code, out } = await cli('suggest', `${base}/room`, '--device', 'Pixel 9', '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /the page under the address bar of a phone: .*:\n\s+"Send" ends \d+px under the edge of the screen/, out);
});

test('suggest writes Japanese into the field for a message', async () => {
  const { code, out } = await cli('suggest', `${base}/chat`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /Japanese in "Message": .*:\n\s+the Enter that only takes a word of the keyboard puts "日本" on the page, empties the field/, out);
});

test('suggest types an amount with a comma', async () => {
  const { code, out } = await cli('suggest', `${base}/amount`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /amounts in "Price": .*:\n\s+after 10,05 the page shows "You get NaN"/, out);
});

test('suggest types names that real people have', async () => {
  const { code, out } = await cli('suggest', `${base}/people`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /the fields for names and mail addresses: .*:\n\s+field "Full name" <input>: it calls "Siobhan O'Brien", "José Núñez"/, out);
});

test('suggest opens a card in a new tab', async () => {
  const { code, out } = await cli('suggest', `${base}/cards`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /"Oolong" in a new tab: .*:\n\s+a tap leads to \/text, and it is no link but a <li>/, out);
});

test('suggest looks at a page from right to left if it offers such a language', async () => {
  const { code, out } = await cli('suggest', `${base}/arabic`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /the page from right to left: .*:\n\s+"5\.00" <b> stays at the right/, out);
});

test('suggest opens a page with modules as in older browsers', async () => {
  const { code, out } = await cli('suggest', `${base}/modern`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /the page in older browsers: the page does not work in iOS 16:\n[^]*Promise\.withResolvers: it came with iOS 17\.4/);
});

test('suggest opens a page without the storage that it uses', async () => {
  const { code, out } = await cli('suggest', `${base}/shelf`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /the page without storage: the page does not work where the browser refuses/, out);
});

test('suggest translates a page on which something changes', async () => {
  const { code, out } = await cli('suggest', `${base}/count`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /"Details" while the browser translates the page: .*:\n\s+it still shows "0 open"\n\s+"1 open" does not come/, out);
});

test('suggest opens a page that says how long ago something was with a wrong clock', async () => {
  const { code, out } = await cli('suggest', `${base}/posted`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /how long ago something was, on a device with a wrong clock: .*:\n\s+with a clock that is 3 hours behind:\n\s+"in 175 minutes" shows/, out);
});

test('suggest opens a long page beside scrollbars that take room', async () => {
  const { code, out } = await cli('suggest', `${base}/full`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /the page beside scrollbars as on Windows: .*:\n\s+the page moves 15 px sideways, because this sticks out: <div\.hero> "Oolong"/, out);
});

test('suggest goes to another page of an app', async () => {
  const { code, out } = await cli('suggest', `${base}/swaps`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /the page that "Orders" leads to: .*:\n\s+the title stays "Tea"/, out);
});

test('suggest opens a page without its fonts', async () => {
  const { code, out } = await cli('suggest', `${base}/faces`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /the page without its fonts: .*:\n\s+while Own is on its way, for up to 3 seconds, "Oolong" does not show/, out);
});

test('suggest says the words on a button that has another name', async () => {
  const { code, out } = await cli('suggest', `${base}/spoken`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /the buttons for people who steer with their voice: .*\n\s+"Send" at \d+,\d+ is called "Submit form"/, out);
});

test('suggest switches the language', async () => {
  const { code, out } = await cli('suggest', `${base}/deutsch`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /the choice of "Deutsch": .*:\n\s+after a reload the page is back in the old language/, out);
});

test('suggest looks for the camera of a phone only on a page that takes its whole screen', () => {
  const steps = (more) => stepsFor({ heads: [], dialogs: [], forms: [], links: [], lists: [], ...more }).map(({ step }) => step);
  assert.deepEqual(steps({ isPhone: true, hasNotch: true }), ['assertFullHeight', 'assertNotch']);
  assert.deepEqual(steps({ hasNotch: true }), []);
});

test('suggest types into a page whose scripts are late', async () => {
  const { code, out } = await cli('suggest', `${base}/served`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /the page while its scripts are late: .*:\n\s+who sends the form with "Password" before the scripts are there puts "Password" into the address/, out);
});

test('suggest copies the number of an order', async () => {
  const { code, out } = await cli('suggest', `${base}/order`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /the numbers and codes that people copy: .*:\n\s+"Order A-10023": cannot be selected, because p has user-select: none/, out);
});

test('suggest scrolls past a map', async () => {
  const { code, out } = await cli('suggest', `${base}/map`, '--out', await mkdtemp(join(tmpdir(), 'suggest-')));
  assert.equal(code, 1, out);
  assert.match(out, /the way past maps, frames and boxes: .*:\n\s+div#map catches the wheel/, out);
});
