import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep, parseFlow } from '../src/flow.js';
import { readPicture } from '../src/picture.js';
import { runFlow, runStep } from '../src/runner.js';

const html = (body) => `<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0">${body}`;
const COMPONENT = `<script>customElements.define('x-card', class extends HTMLElement {
  connectedCallback() {
    this.attachShadow({ mode: 'open' }).innerHTML = '<button>Buy</button><slot></slot><div style="height:80px;overflow:auto"><p style="height:900px">Terms</p><p>Last term</p></div>';
    this.shadowRoot.querySelector('button').onclick = (e) => (e.target.textContent = 'Bought');
  }
})</script>`;

const CARD = await readFile(new URL('../docs/images/card.png', import.meta.url));

const pages = (port) => ({
  '/component': html(`<x-card><b>Slotted</b></x-card>${COMPONENT}`),
  // Another host name makes the frame cross-origin.
  '/frame': html(`<p>Outside</p><iframe src="http://localhost:${port}/outer" style="border:7px solid;padding:11px;width:300px;height:200px"></iframe><iframe src="/hidden" style="display:none"></iframe>`),
  '/outer': html('<p>Card</p><iframe src="/inner" style="width:250px;height:90px"></iframe>'),
  '/inner': html('<button onclick="this.textContent=\'Paid\'">Pay</button><div style="height:900px"></div><p>Fine print</p>'),
  '/hidden': html('<p>Tracker</p>'),
  '/covered': html('<iframe src="/inner" style="width:250px;height:90px"></iframe><div id="wall" style="position:fixed;inset:0;background:#fff">Wall</div>'),
  '/list': html(`<header>Top bar</header><main style="height:300px;overflow:auto;scroll-behavior:smooth;margin-bottom:9000px">${Array.from({ length: 60 }, (_, i) => `<p>Row ${i + 1}</p>`).join('')}</main>`),
  '/escape': html('<div style="height:20px;overflow:hidden"><div style="height:60px"></div><p>Cut off</p><p style="position:fixed;top:100px">Toast</p><p style="position:absolute;top:160px">Menu</p></div>'),
  '/feed': html(`<main style="height:200px;overflow:auto"></main><script>
    const main = document.querySelector('main');
    let n = 0;
    const more = () => { for (let i = 0; i < 20 && n < 60; i++) main.insertAdjacentHTML('beforeend', '<p style="height:40px">Post ' + ++n + '</p>'); };
    more();
    main.onscroll = () => { if (main.scrollTop + main.clientHeight > main.scrollHeight - 5) setTimeout(more, 400); };
  </script>`),
  '/ask': html(`<button onclick="this.textContent = confirm('Delete Ada?') ? 'Deleted' : 'Kept'">Delete</button><button onclick="lost.id">Break</button>`),
  '/form': html(`<input id="name" value="Old name"><label for="country">Country</label><select id="country" onchange="out.textContent = 'Chose ' + this.value">
    <option value="">Pick one</option><option value="id">Indonesia</option><option value="xx" disabled>Atlantis</option></select><p id="out"></p>
    <iframe style="width:250px;height:60px" srcdoc="<select id=size><option>Small<option>Large</select>"></iframe>`),
  '/when': html(`<style>input { display: block; width: 250px; height: 30px }</style><input type="date" id="day" aria-label="Day"><input type="time" id="hour"><input type="datetime-local" id="both"><input type="color" id="ink">
    <input type="date" id="fixed" value="2020-01-01" readonly><p id="out"></p><iframe style="width:280px;height:60px" srcdoc="<input type=date id=inner style='width:200px;height:30px'>"></iframe>
    <script>document.onchange = (e) => (out.textContent += e.target.id + ' ' + e.target.value + '; ')</script>`),
  '/rows': html(`<ul id="rows" style="margin:0;padding:0"><li style="height:50px">Milk</li><li style="height:50px">Bread</li></ul><div id="cards" style="display:flex;overflow-x:auto;width:100%"><p style="flex:none;width:90%">Card one</p><p style="flex:none;width:90%">Card two</p></div><script>
    let start; rows.ontouchstart = (e) => (start = e.touches[0].clientX);
    rows.ontouchend = (e) => { if (e.changedTouches[0].clientX - start < -150) e.target.remove(); };
  </script>`),
  '/apps': html(`<a href="tel:123">Call</a> <a href="#" onclick="location.href = 'myapp://cart?token=t0ken'; return false">Open app</a> <button onclick="this.textContent = 'Still works'">Then</button>`),
  '/hover': html(`<style>nav ul { display: none; height: 60px; margin: 0 } nav:hover ul { display: block }</style><nav>Products<ul><li>Shoes</li></ul></nav><button onclick="this.textContent = 'Bought'">Buy</button>`),
  '/custom': html(`<style>.gone { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0) } label, a { display: inline-block; padding: 10px } .faint { position: absolute; opacity: 0 } [data-placeholder]:empty::before { content: attr(data-placeholder) } [contenteditable] { min-height: 30px }</style>
    <label><input type="checkbox" class="faint">Dark theme</label><label><input type="checkbox" class="gone" checked>News</label>
    <a href="#" onclick="this.hidden = true; out.textContent = 'Closed'"><span aria-hidden="true">×</span><span class="gone" style="top:300px">Dismiss</span></a>
    <div contenteditable="true" data-placeholder="Write something"></div><div contenteditable="true" aria-label="Notes"></div>
    <input aria-label="City" value="Jakarta"><select aria-label="Size"><option>Small</select><input type="password" aria-label="Pin" value="hunter2">
    <svg width="100" height="30"><style>text { fill: red }</style><text x="5" y="20">March <tspan>42%</tspan></text></svg><svg style="display: block" width="100" height="30"><g id="bars"><rect width="50" height="20"/></g><text x="5" y="20">April</text></svg><p id="out"></p>`),
  '/lists': html(`<div id="cities" style="height:90px;width:150px;overflow:auto">${Array.from({ length: 40 }, (_, i) => `<p>City ${i + 1}</p>`).join('')}</div>
    <progress value="40" max="100"></progress><input type="range" aria-label="Volume" max="10" value="3"><p role="slider" aria-label="Zoom" aria-valuenow="5" aria-valuemax="9" style="height:9px"></p><button><i style="display:block;width:20px;height:20px"></i></button>`),
  '/gap': html('<header style="position:sticky;top:0">Shop</header><div style="height:5000px"></div><p>Contact</p>'),
  '/keys': html(`<p id="out"></p><script>onkeydown = (e) => { e.preventDefault(); if (!/Control|Shift/.test(e.key)) out.textContent = 'Heard ' + (e.ctrlKey ? 'Control ' : '') + e.key; }</script>`),
  '/like': html(`<div style="height:100px;width:150px;background:#ccc">Photo</div><p id="out"></p><script>
    let clicks = 0, doubles = 0; const show = () => (out.textContent = clicks + (clicks === 1 ? ' click, ' : ' clicks, ') + doubles + ' double');
    onclick = () => { clicks++; show(); }; ondblclick = () => { doubles++; show(); };
  </script>`),
  '/city': html(`<div style="height:200px;background:#ccc">Map</div><p id="out"></p><script>
    const map = document.querySelector('div'); let start; const spread = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    map.addEventListener('wheel', (e) => { e.preventDefault(); out.textContent = (e.ctrlKey ? 'Zoomed ' : 'Scrolled ') + (e.deltaY < 0 ? 'in' : 'out'); }, { passive: false });
    map.addEventListener('touchstart', (e) => { e.preventDefault(); if (e.targetTouches.length === 2) start = spread(e.targetTouches); }, { passive: false });
    map.addEventListener('touchmove', (e) => { if (start) out.textContent = 'Zoomed ' + (spread(e.targetTouches) > start ? 'in' : 'out'); });
  </script>`),
  // It works for a while after each tap, and goes by the time at which the finger touched.
  '/busy-photo': html(`<button style="width:150px;height:100px">Photo</button><p id="out"></p><script>let last = -1000;
    document.querySelector('button').onclick = ({ timeStamp }) => { if (timeStamp - last < 300) out.textContent = 'Liked'; last = timeStamp; const start = performance.now(); while (performance.now() - start < 250); }</script>`),
  '/photo': html(`<div style="height:500px;background:#ccc">Photo</div><button style="position:absolute;top:350px;left:190px" onclick="this.textContent = 'Liked'">Like</button>
    <button style="position:absolute;top:0;left:0">Corner</button><div style="height:1500px"></div><button style="margin-left:190px" onclick="this.textContent = 'Sent'">Send</button>
    <script>const seen = []; for (const type of ['touchstart', 'touchend', 'touchcancel', 'pointercancel', 'click', 'scroll']) addEventListener(type, (e) => seen.push(type + ' ' + e.target.nodeName + ' ' + Math.round(e.timeStamp) + ' ' + (e.touches?.[0] ?? e).clientX + ',' + (e.touches?.[0] ?? e).clientY), true);</script>`),
  // A click on "Products" leaves the page, so only pointing at it can open its menu.
  '/menu': html(`<style>ul { display: none; margin: 0; padding: 0; width: 150px } nav, li { width: 150px } nav:hover > ul, li:hover > ul, button:hover + p { display: block } button + p { display: none }</style>
    <nav><a href="/hidden">Products</a><ul><li>Shoes<ul><li onclick="out.textContent = 'Chose Boots'">Boots</li></ul></li></ul></nav><div style="height:120px"></div><button disabled>Pay</button><p>Add an address first</p><p id="out"></p>`),
  '/clear': html(`<input id="code" value="A1" readonly><input type="checkbox" id="box"><textarea id="note">Old</textarea><iframe style="width:250px;height:60px" srcdoc="<input id=inner value=Old><button>Inside</button>"></iframe>
    <input id="stuck" value="Kept" onkeydown="event.preventDefault()"><select id="price"><option>Free<option>Rp&nbsp;50.000</select>`),
  '/board': html(`<style>div { height: 60px; width: 200px; border: 1px solid; touch-action: none; user-select: none }</style><div id="card">Card</div><div id="todo">To do</div><div id="done">Done</div><p id="out"></p><script>
    let since; card.onpointerdown = (e) => (since = e.timeStamp);
    const drop = (x, y, t) => { if (since && t - since > 500) out.textContent = 'Dropped on ' + document.elementFromPoint(x, y).id; };
    card.ontouchend = (e) => drop(e.changedTouches[0].clientX, e.changedTouches[0].clientY, e.timeStamp);
    document.onmouseup = (e) => drop(e.clientX, e.clientY, e.timeStamp);
  </script>`),
  '/native-board': html(`<p draggable="true">Card</p><div id="done" style="height:60px" ondragover="event.preventDefault()" ondrop="this.textContent = 'Got it'">Done</div>`),
  '/icons': html(`<style>button { width: 40px; height: 40px }</style><h1 id="head">Basket</h1><button title="Close" onclick="out.textContent = 'Closed'"></button>
    <button aria-labelledby="head"></button><button><svg width="20" height="20"><title>Search</title><circle cx="9" cy="9" r="8"/></svg></button><input aria-labelledby="head"><p id="price"></p><p id="out"></p>
    <script>price.textContent = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(1250)</script>`),
  '/named-beside': html(`<div role="form"><span id="much">Quantity</span><input aria-labelledby="much" oninput="out.textContent = 'Wants ' + this.value"></div>
    <label id="who">Name</label><input aria-labelledby="who" value="Ada"><p id="out"></p>`),
  '/hold': html(`<button id="photo">Photo</button><p id="out">Nothing yet</p><script>
    let timer; let how;
    const start = (kind) => () => { how = kind; timer = setTimeout(() => (out.textContent = 'Held by ' + how), 700); };
    photo.addEventListener('touchstart', start('finger')); photo.addEventListener('mousedown', start('mouse'));
    for (const end of ['touchend', 'touchcancel', 'mouseup']) photo.addEventListener(end, () => clearTimeout(timer));
  </script>`),
  '/hold-row': html(`<div onclick="out.textContent += ' opened'" oncontextmenu="out.textContent += ' chosen'" ontouchend="out.textContent += ' let go'" style="height: 60px">Letter</div><a href="#gone" onclick="out.textContent += ' followed'">More</a> <label><input type="checkbox"> Keep</label><p id="out">Seen</p>`),
  '/dial': html(`<label>Mobile <button type="button" onclick="out.textContent = 'Countries'">US</button><input type="tel" style="width: 200px" oninput="out.textContent = 'Number ' + this.value"></label><p id="out">Seen</p>`),
  // As Choices.js 11 does it: its own hidden list lies unseen over the drawn one, and nothing listens to it.
  '/unseen-list': html(`<label for="fruit">Fruit</label><div role="combobox" aria-expanded="false" id="box" style="position: relative; height: 40px; width: 200px; background: #ddd" onclick="opts.hidden = false; box.ariaExpanded = 'true'"><select id="fruit" multiple hidden style="display: block; position: absolute; inset: 0; opacity: 0; pointer-events: none"><option>Pear<option>Plum</select></div>
    <div role="listbox" id="opts" hidden><div role="option" onclick="pick(this)">Pear</div><div role="option" onclick="pick(this)">Plum</div></div><p id="out">Seen</p><script>function pick(e) { out.textContent = 'Chose ' + e.textContent; opts.hidden = true; box.ariaExpanded = 'false'; }</script>`),
  '/day-cells': html(`<table role="grid"><tr><td role="gridcell" aria-selected="true"><button aria-label="Friday, May 7th">7</button></td><td role="gridcell"><button aria-label="Saturday, May 8th">8</button></td><td role="gridcell" aria-selected="true">Row <button>Remove</button></td></tr></table>`),
  '/born': html(`<label>Born <input readonly onfocus="cal.hidden = false; cal.querySelector('button').focus()"></label><div role="grid" id="cal" hidden>${Array.from({ length: 31 }, (_, i) => `<span role="gridcell"><button aria-label="May ${i + 1}">${i + 1}</button></span>`).join(' ')}</div>`),
  // As Headless UI does it: while the list is open, the rest of the page takes no taps.
  '/inert-list': html(`<div id="rest" inert style="height: 400px"><button onclick="out.textContent = 'Under'" style="margin-top: 40px">Under</button><br><button onclick="out.textContent = 'Saved'" style="margin-top: 200px">Save</button><p id="out">Seen</p></div><div id="opts" role="listbox" style="position: absolute; top: 0; left: 0; width: 150px; background: #eee"><div role="option">Red</div><div role="option">Green</div><div role="option">Blue</div></div>
    <button onclick="opts.hidden = false; rest.inert = true">Again</button><script>addEventListener('click', (e) => { if (!opts.hidden && e.target.textContent !== 'Again' && !opts.contains(e.target)) { opts.hidden = true; rest.inert = false; } });</script>`),
  // Screen readers get another name than the words that people see beside the field.
  '/other-names': html(`<style>.line { display: flex; gap: 8px; height: 34px }</style>
    <div class="line"><span>Guests</span><input aria-label="Quantity" oninput="out.textContent = 'Quantity ' + value"></div><div class="line"><input placeholder="Tag" oninput="out.textContent = 'Tag ' + value"></div>
    <div class="line"><span>Town</span><select aria-label="Pick one" onchange="out.textContent = 'Lives in ' + value"><option>-</option><option>Rome</option></select></div><div class="line"><select><option>-</option><option>Rome</option></select></div>
    <div class="line"><span>Rows</span><b>Sort</b><input aria-label="Order"></div><div style="height: 40px">Notes</div><input aria-label="Filter" style="display: block"><input placeholder="More" oninput="out.textContent = 'More ' + value"><p id="out">Seen</p>`),
  // As Ant Design Mobile does it: the labels are tied to nothing, and only stand in one row with what they name.
  '/untied-labels': html(`<style>.line { display: flex; height: 44px } .line label { width: 90px } [role=switch] { width: 50px; height: 30px; background: #ccc }</style>
    <div class="line"><div><label>Alerts</label></div><div><div role="switch" aria-label="toggle" aria-checked="false" tabindex="0" onclick="this.ariaChecked = 'true'; out.textContent = 'Alerts on'"></div></div></div>
    <div class="line"><div><label>Guests</label></div><div><button onclick="out.textContent = 'Fewer'">-</button><input value="2" oninput="out.textContent = 'Guests ' + value"><button>+</button></div></div>
    <div class="line"><div><label>From and to</label></div><div><input value="a" oninput="out.textContent = 'From ' + value"><input value="b"></div></div><p id="out">Seen</p>
    <div class="line"><label>Code</label>${[1, 2, 3, 4].map((i) => `<input aria-label="box ${i} of 4" style="width: 20px" oninput="this.value = this.value.slice(-1); this.nextElementSibling.ariaHidden || this.nextElementSibling.focus(); code.textContent = 'Code ' + [...this.parentElement.querySelectorAll('input')].map((e) => e.value).join('')">`).join('')}<input aria-hidden="true" tabindex="-1" style="position: absolute; width: 1px; height: 1px; padding: 0; border: 0"></div><div class="line"><input placeholder="Add tag"></div><p id="code">None</p>`),
  // As Materialize does it: an untied label lies on the list that is drawn, the browser's own list is hidden, and the next list is close.
  '/label-on-list': html(`<style>.line { position: relative; width: 260px; height: 38px } .line input { width: 250px; height: 36px; box-sizing: border-box } .line label { position: absolute; left: 12px; top: 17px } .own { position: absolute; opacity: 0; width: 1px; height: 1px; overflow: hidden } ul { position: absolute; z-index: 1; top: 36px; margin: 0; background: #fff }</style>
    ${[['Shade', 'Red', 'Green'], ['Fruit', 'Fig', 'Pear']].map(([name, ...options]) => `<div class="line"><div><input readonly role="combobox" aria-expanded="false" onclick="this.ariaExpanded = 'true'; this.parentElement.querySelector('ul').hidden = false"><div class="own"><select tabindex="-1">${options.map((o) => `<option>${o}</option>`).join('')}</select></div><ul role="listbox" hidden>${options.map((o) => `<li role="option" onclick="this.parentElement.hidden = true; out.textContent = '${name} ${o}'">${o}</li>`).join('')}</ul></div><label>${name}</label></div>`).join('')}<p id="out">Seen</p>`),
  // As Quasar does it on a phone: a list opens as a window that names it again, and shrinks away in the end.
  '/window-lists': html(`<style>.field { margin: 8px; padding: 8px; width: 200px; border: 1px solid } #win { position: fixed; inset: 0; background: #0005 } #win.gone { pointer-events: none } #box { position: absolute; left: 30px; top: 60px; width: 260px; background: #fff; transition: transform .4s } .gone #box { transform: scale(.05) } #box [role=option] { padding: 8px }</style>
    ${['Trips', 'City', 'Town'].map((n) => `<div class="field" role="combobox" aria-label="${n}" aria-expanded="false" tabindex="0" onclick="ask('${n}')">${n}</div>`).join('')}<p id="out">Seen</p><button>Other</button>
    <div id="win" role="dialog" aria-modal="true" hidden><div id="box"><div id="again" role="combobox" aria-expanded="true" tabindex="0"></div><div role="listbox">${['Rome', 'Oslo'].map((o) => `<div role="option" onclick="took.push(again.ariaLabel + ' ' + '${o}'); out.textContent = took.join(', '); if (again.ariaLabel !== 'Trips') leave()">${o}</div>`).join('')}</div><button onclick="leave()">Close</button></div></div>
    <script>const took = []; let end; function ask(n) { clearTimeout(end); win.className = ''; again.ariaLabel = again.textContent = n; win.hidden = false; } function leave() { win.className = 'gone'; end = setTimeout(() => { win.hidden = true; win.className = ''; }, 400); }</script>`),
  // As Ionic does it: a list opens as a question, and only its button takes the choice.
  '/ask-list': html(`<style>body { margin: 0 } .row { height: 40px } .row span { pointer-events: none } #back { position: fixed; inset: 0; background: #0003 } #box { position: fixed; top: 150px; left: 40px; width: 250px; background: #fff } #box [role=checkbox] { display: block; width: 100% }</style>
    <div style="height: 100vh"><div class="row" onclick="ask.hidden = false"><span>Shades</span></div><div class="row" onclick="out.textContent = 'Name tapped'"><span>Name</span></div><p id="out">Seen</p></div>
    <div id="ask" hidden><div id="back" onclick="end('Closed')"></div><div id="box" role="alertdialog"><h2>Shades</h2>${['Red', 'Green', 'Blue'].map((c) => `<button role="checkbox" aria-checked="false" onclick="this.ariaChecked = 'true'">${c}</button>`).join('')}<button onclick="end('Cancelled')">Cancel</button><button onclick="end('Took ' + [...box.querySelectorAll('[aria-checked=true]')].map((e) => e.textContent).join('+'))">OK</button></div></div>
    <script>function end(words) { out.textContent = words; ask.hidden = true; for (const e of box.querySelectorAll('[role=checkbox]')) e.ariaChecked = 'false'; }</script>`),
  '/picky-fields': html(`<label>Initials <input maxlength="3"></label><label>Amount <input type="number"></label>
    <label>Postcode <input oninput="this.value = this.value.replace(/[^0-9]/g, '')"></label>
    <label>Code <input type="number" oninput="const all = document.querySelector('[aria-label=All]'); all.value += this.value; this.value = ''; all.focus()"></label><input aria-label="All">`),
  '/undone-choice': html(`<label>Plan <select onchange="this.value = 'Free'"><option>Free<option>Team</select></label>
    <label>Seats <select onchange="this.options[0].text = 'Seats: ' + this.value"><option>One<option>Two</select></label>`),
  '/long-texts': html(`<div id="side" style="width:150px;overflow:auto;white-space:nowrap">Monday Tuesday Wednesday Thursday Friday <b>Saturday</b></div>
    <pre id="log" style="height:60px;overflow:auto"></pre><p id="story" style="white-space:pre"></p>
    <script>
      const rows = (word, n, at, end) => Array.from({ length: n }, (_, i) => word + ' ' + i + (i === at ? end : '')).join(String.fromCharCode(10));
      log.textContent = rows('Step', 50, 40, ' finished');
      story.textContent = rows('Verse', 90, 70, ' halfway');
    </script>`),
  '/rows-of-two-boxes': html(`<style>.row { display: flex; margin: 6px } .row > :first-child { width: 90px } .field { width: 200px; border: 1px solid } #open { position: absolute; background: white; border: 1px solid }</style>
    <div class="row"><div><label>Town</label></div><div class="field"><input data-options="Lima,Oslo,Quito" placeholder="Search here"></div></div>
    <div class="row"><div><label>Colors</label></div><div class="field"><span id="chosen"></span><input data-options="Amber,Violet" readonly style="border: 0; padding: 0; width: 100px"></div></div>
    <div class="row"><div><label>Remark</label></div><div class="field"><input></div></div>
    <label>Fruit</label><div class="near"><div role="combobox" aria-expanded="false" aria-haspopup="listbox"><input data-list="Fig,Plum"> <button aria-label="open" aria-haspopup="true">v</button></div></div>
    <label>Drink</label><div class="near" style="padding-left:200px"><input role="combobox" aria-expanded="false" data-list="Tea,Water" style="width:30px"></div>
    <p id="out"></p>
    <script>
      const close = () => document.getElementById('open')?.remove();
      for (const box of document.querySelectorAll('.near')) {
        const input = box.querySelector('input');
        (box.querySelector('button') ?? input).onclick = () => {
          const list = Object.assign(document.createElement('div'), { id: 'open', role: 'listbox' });
          for (const name of input.dataset.list.split(',')) list.append(Object.assign(document.createElement('div'), { role: 'option', textContent: name, onclick: () => { out.textContent += name + ';'; close(); } }));
          document.body.append(list);
        };
      }
      for (const box of document.querySelectorAll('.field:has([data-options])')) {
        const input = box.querySelector('input');
        box.onclick = () => {
          if (document.getElementById('open')) return close();
          const list = Object.assign(document.createElement('div'), { id: 'open' });
          document.body.append(list);
          for (const name of input.dataset.options.split(',')) {
            const row = Object.assign(document.createElement('div'), { textContent: name });
            row.onclick = () => {
              if (input.readOnly) {
                chosen.append(Object.assign(document.createElement('b'), { textContent: name }));
                input.style.width = 0;
              } else input.value = name;
              out.textContent += name + ';';
              close();
            };
            list.append(row);
          }
        };
      }
    </script>`),
  '/masked-dates': html(`<label>Start <input placeholder="mm/dd/yyyy" data-form="^[0-9]{0,2}(/[0-9]{0,2}(/[0-9]{0,4})?)?$"></label>
    <label>End <input placeholder="TT.MM.JJJJ" data-digits></label><p id="out"></p>
    <script>
      for (const el of document.querySelectorAll('input')) {
        let last = '';
        el.oninput = () => {
          const digits = el.value.replace(/[^0-9]/g, '').slice(0, 8);
          if ('digits' in el.dataset) el.value = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('.');
          else if (!new RegExp(el.dataset.form).test(el.value)) el.value = last.length > 4 ? last : '';
          last = el.value;
          out.textContent = [...document.querySelectorAll('input')].map((e) => e.value).join(' to ');
        };
      }
    </script>`),
  // DevExtreme: words in a box beside each field, a field without width behind the choices, a list that fades away and one that waits for letters.
  '/words-beside': html(`<style>.row { display: flex; margin: 6px } .row > :first-child { width: 90px } .tags { width: 200px; height: 30px; border: 1px solid; display: flex } .tag { width: 43px } #tag-0 { width: 72px } .tag i { float: right; width: 30px; height: 28px; position: relative; left: 2px; cursor: pointer }
      .list { position: absolute; background: white; border: 1px solid; z-index: 1 } .list.gone { z-index: -1 } #sheet { position: relative; background: white }</style>
    <div id="sheet"><div class="row" style="align-items:start"><div>Loudness</div><div><input type="hidden" value="20"><div role="slider" aria-label="Slider" aria-valuenow="20" aria-valuemin="0" aria-valuemax="100" tabindex="0" style="width:16px;height:16px;margin:30px 0 0 200px;background:gray"></div></div></div>
    <label for="flat">Depth</label><input id="flat" type="range" style="appearance:none;height:0;display:block">
    <div class="row"><div>Harbour</div><div><input role="combobox" aria-haspopup="listbox" aria-autocomplete="list" aria-expanded="false"></div></div>
    <div class="row"><div>Paints</div><div class="tags" aria-labelledby="tag-0"><input role="combobox" readonly aria-haspopup="listbox" aria-expanded="false" style="width:60px;border:0;padding:0"></div></div>
    <p id="out" style="height:100px"></p></div>
    <script>
      const knob = document.querySelector('[role=slider]');
      knob.onkeydown = ({ key }) => { knob.ariaValueNow = Number(knob.ariaValueNow) + ({ ArrowRight: 1, ArrowLeft: -1 }[key] ?? 0); out.textContent = 'Loudness ' + knob.ariaValueNow; };
      flat.oninput = () => { out.textContent = 'Depth ' + flat.value; };
      const [harbour, paints] = document.querySelectorAll('[role=combobox]');
      const chosen = [];
      const list = document.createElement('div');
      const show = (field, names, choose) => {
        const { left, bottom } = field.parentElement.getBoundingClientRect();
        list.className = 'list'; list.role = 'listbox'; list.style.left = left + 'px'; list.style.top = bottom + scrollY + 'px';
        list.replaceChildren(...names.map((name) => Object.assign(document.createElement('div'), { role: 'option', textContent: name, onclick: () => { field.ariaExpanded = 'false'; choose(name); } })));
        document.body.append(list);
        field.ariaExpanded = 'true';
      };
      paints.parentElement.onclick = ({ target }) => {
        if (target.matches('i')) { chosen.pop(); target.parentElement.remove(); out.textContent = 'Taken away'; return; }
        show(paints, ['Ochre', 'Umber', 'Sienna'], (name) => {
          chosen.push(name);
          paints.before(Object.assign(document.createElement('div'), { className: 'tag', id: 'tag-' + (chosen.length - 1), role: 'button', innerHTML: name[0] + '<i></i>' }));
          paints.style.width = '0.1px';
          out.textContent = 'Paints ' + chosen;
          list.className = 'list gone';
          setTimeout(() => { if (list.className !== 'list') list.remove(); }, 1500);
        });
      };
      harbour.oninput = () => {
        const names = ['Bergen', 'Genoa'].filter((name) => harbour.value && name.startsWith(harbour.value));
        if (names.length) show(harbour, names, (name) => { harbour.value = name; list.remove(); out.textContent = 'Harbour ' + name; });
        else list.remove();
      };
    </script>`),
  // The middle of the second label lies between its two lines, right under the first field.
  '/two-lines': html(`<div style="width:360px;font:16px serif"><label>City <input style="width:180px"></label>
    <label>Week <input type="week" id="week" style="width:150px"></label></div>`),
  '/pictures-and-suggestions': html(`<div style="width:300px;font:16px/18px monospace"><label for="pet">Pet</label> <select id="pet" onchange="out.textContent = 'Pet ' + this.value"><option>None<option value="d">&#x1F436; Dog</select><br>
    <label>Port <input list="ports" onchange="out.textContent = 'Port ' + this.value"></label><datalist id="ports"><option value="Oslo"><option value="GOA">Genoa</datalist></div>
    <button aria-haspopup="listbox" onclick="lands.hidden = false">Land</button><div id="lands" role="listbox" hidden>
    <div role="option" onclick="out.textContent = 'Land PL'; lands.hidden = true">&#x1F1F5;&#x1F1F1; Poland</div><div role="option">&#x1F1F5;&#x1F1F9; Portugal</div></div><p id="out"></p>`),
  '/closed-branches': html(`<style>.t{position:relative;display:block;height:30px}.a{position:absolute;left:0;top:3px;width:24px;height:24px;cursor:pointer}.w{position:absolute;left:30px;right:0;height:30px}.f{height:40px;width:200px;background:#ddd}[role=tree]{width:220px;max-height:90px;overflow:auto;background:#eee}</style>
    <p id="out">None</p><div style="display:flex"><div><div><label id="n1">Plant</label><div class="f" role="combobox" aria-expanded="false" aria-labelledby="n1" tabindex="0" onclick="list(this, 0)"></div></div>
    <section><label>Animal</label><div class="f" onclick="list(this, 1)"></div><div role="combobox" aria-expanded="false" style="width:9px;height:9px"></div><div role="combobox" aria-expanded="false" style="width:9px;height:9px"></div></section></div><nav id="side" style="width:150px"></nav></div>
    <script>const kinds = [{ Herbs: { Mint: 0 }, Roots: { Beet: 0 }, Grains: { Rye: 0 }, Greens: { Kale: 0 }, Trees: { Broad: { Oak: 0, Elm: 0 } } }, { Birds: { Owl: 0 }, Fish: { Cod: 0 } }];
      const rows = (box, tree, plainly, chosen, level = 0) => { for (const [name, inner] of Object.entries(tree)) {
        const row = document.createElement('div'); row.className = 't tree-node'; row.style.marginLeft = level * 20 + 'px';
        if (!plainly) row.setAttribute('role', 'treeitem');
        row.innerHTML = (inner ? '<span class="a"><svg width="20" height="20"><path d="M5 5l10 5l-10 5z"/></svg></span>' : '') + '<span class="w">' + name + '</span>';
        if (inner && !plainly) row.ariaExpanded = 'false';
        box.append(row); row.lastChild.onclick = () => chosen(name); if (!inner) continue;
        const under = document.createElement('div'); under.hidden = true; box.append(under); rows(under, inner, plainly, chosen, level + 1);
        row.firstChild.onclick = () => { under.hidden = !under.hidden; if (!plainly) row.ariaExpanded = String(!under.hidden); else if (box !== side) out.dataset.taps = +(out.dataset.taps ?? 0) + 1; };
      } };
      rows(side, { Files: { Notes: 0 } }, false, (name) => (out.textContent = 'Opened ' + name));
      const list = (field, i) => { document.querySelector('[role=tree],.box')?.remove(); const box = document.createElement('div'); box.className = 'box'; if (!i) box.setAttribute('role', 'tree');
        rows(box, kinds[i], i, (name) => { out.textContent = name; box.remove(); }); field.after(box); };</script>`),
  '/long-tree': html(`<p id="out">None</p><label id="n">Part</label><div role="combobox" aria-expanded="false" aria-labelledby="n" tabindex="0" id="field" style="height:40px;width:200px;background:#ddd"></div><div role="tree" id="tree" style="width:200px;height:150px;overflow:hidden" hidden></div>
    <script>const opened = new Set(); let at = 0, first = 0;
      const all = () => ['Front', 'Middle', 'Back'].flatMap((g) => [{ g, name: g }, ...(opened.has(g) ? Array.from({ length: 9 }, (_, i) => ({ name: g + ' ' + (i + 1) })) : [])]);
      const draw = () => { const rows = all(); first = Math.min(at, Math.max(first, at - 4)); tree.replaceChildren(...rows.slice(first, first + 5).map(({ g, name }) => {
        const row = document.createElement('div'); row.setAttribute('role', 'treeitem'); if (g) row.ariaExpanded = String(opened.has(g)); row.style = 'display:flex;height:30px';
        row.innerHTML = '<span style="width:24px;height:24px;cursor:pointer">' + (g ? '<svg width="20" height="20"><path d="M5 5l10 5l-10 5z"/></svg>' : '') + '</span><span style="flex:1">' + name + '</span>';
        if (g) row.firstChild.onclick = () => { opened.has(g) ? opened.delete(g) : opened.add(g); at = 0; draw(); };
        row.lastChild.onclick = () => { out.textContent = 'Chose ' + name; tree.hidden = true; }; return row; })); };
      field.onclick = () => { tree.hidden = false; draw(); };
      addEventListener('keydown', (event) => { const by = { ArrowDown: 1, ArrowUp: -1 }[event.key]; if (by && !tree.hidden) { at = (at + by + all().length) % all().length; draw(); } });</script>`),
  '/date-by-parts': html(`<p id="out">None</p><label for="due">Due</label> <input id="due" placeholder="dd/MM/yyyy" style="height:30px"><button>Next</button>
    <script>const sizes = [2, 2, 4]; let parts, at;
      const reset = () => { parts = ['', '', '']; at = 0; };
      const show = () => { due.value = parts.map((p, i) => (p ? p.padStart(sizes[i], '0') : ['dd', 'MM', 'yyyy'][i])).join('/'); };
      due.onfocus = () => { if (!due.value) { reset(); show(); } };
      due.onkeydown = (event) => { const { key } = event; if (key === 'Tab' || event.ctrlKey || event.metaKey) return; event.preventDefault();
        if (/Backspace|Delete/.test(key)) reset(); else if (/^[-/]$/.test(key)) at = Math.min(at + 1, 2);
        else if (/^[0-9]$/.test(key)) { parts[at] = (parts[at] + key).slice(-sizes[at]); if (at < 2 && parts[at].length === 2) at++; } show(); };
      due.onbeforeinput = (event) => { if (event.inputType.startsWith('delete')) { event.preventDefault(); reset(); show(); } else event.preventDefault(); };
      due.onblur = () => { out.textContent = 'Got ' + due.value; };</script>`),
  '/list-over-list': html(`<style>.row{display:flex;height:36px;width:300px}.row>label{width:60px}.row>[role=combobox]{flex:1;border:1px solid;box-sizing:border-box}#pop{position:absolute;background:#fff;width:200px;border:1px solid}#pop [role=option]{height:36px}</style>
    <p id="out">None</p><div class="row"><label id="tagsname">Tags</label><div role="combobox" id="tags" aria-expanded="false" aria-labelledby="tagsname" tabindex="0"></div></div>
    <div class="row"><label for="pick">Pick</label><input role="combobox" id="pick" aria-expanded="false" aria-label="Select"></div>
    <div class="row"><label id="placename">Place</label><div role="combobox" id="place" aria-expanded="false" aria-labelledby="placename" tabindex="0"></div></div><p style="height:200px"></p>
    <script>const chosen = {}; let pop;
      const close = () => { pop?.remove(); pop = undefined; for (const e of [tags, pick, place]) e.ariaExpanded = 'false'; };
      document.addEventListener('pointerdown', (event) => { if (pop && !pop.contains(event.target)) close(); });
      for (const field of [tags, pick, place]) field.onclick = () => { close(); field.ariaExpanded = 'true'; pop = document.createElement('div'); pop.id = 'pop'; pop.setAttribute('role', 'listbox');
        const { left, bottom } = field.getBoundingClientRect(); pop.style.left = left + scrollX + 'px'; pop.style.top = bottom + scrollY + 'px';
        for (const name of field === place ? ['Rome'] : ['Red', 'Green', 'Blue']) { const o = document.createElement('div'); o.setAttribute('role', 'option'); o.textContent = name; pop.append(o);
          o.onclick = () => { (chosen[field.id] ??= []).push(name); out.textContent = JSON.stringify(chosen).replace(/[^a-z:,]/gi, ''); if (field !== tags) close(); }; }
        document.body.append(pop); };</script>`),
  '/clear-sheets': html(`<p id="out">None</p><div style="position:relative;width:300px;height:56px;cursor:pointer;border:1px solid" onclick="colors.hidden = false"><div style="height:22px;margin-top:17px"></div><label style="position:absolute;left:0;top:18px;pointer-events:none">Color</label></div>
    <div id="colors" hidden style="width:300px">${['Red', 'Green'].map((c) => `<div style="position:relative;height:38px;cursor:pointer" onclick="out.textContent = 'Got ${c}'; colors.hidden = true"><div style="position:absolute;inset:0"></div><span>${c}</span></div>`).join('')}</div>
    <section><p id="kind">Kind</p><div role="listbox" aria-labelledby="kind" tabindex="0" style="width:200px;height:60px;overflow:auto">${['Big', 'Tiny', 'Odd'].map((c) => `<div role="option" style="height:30px" onclick="out.textContent = 'Kind ${c}'">${c}</div>`).join('')}</div><p>Odd</p>${['Town', 'Shop'].map((n) => `<div role="combobox" aria-label="${n}" aria-expanded="false" tabindex="0" style="height:20px"></div>`).join('')}</section>`),
  '/number-parts': html(`<style>input{width:40px;border:0}</style><p id="out">None</p>
    <label>Birthday</label><div id="day"><input hidden type="date"><input type="number" name="month" min="1" max="12" placeholder="--">/<input type="number" name="day" min="1" max="31" placeholder="--">/<input type="number" name="year" min="1" max="275760" placeholder="----"></div>
    <label>Alarm</label><div id="time"><input type="number" name="hour" min="1" max="12" placeholder="--">:<input type="number" name="minute" min="0" max="59" placeholder="--"> <select><option value="">--</option><option value="am">AM</option><option value="pm">PM</option></select></div>
    <script>for (const box of [day, time]) box.oninput = (event) => { const { target } = event; const all = [...box.querySelectorAll('input[type=number],select')];
        out.textContent = box.id + ' ' + all.map((e) => e.value).join(' ');
        if (target.value.length >= target.max.length) all[all.indexOf(target) + 1]?.focus(); };</script>`),
  '/finishes-time': html(`<label for="meet">Meeting</label><input id="meet" oninput="if (/ [AP]$/.test(this.value)) this.value += 'M'">`),
  '/named-inside': html(`<section>${['Alpha', 'Beta'].map((n) => `<label for="${n}">${n}</label><div role="combobox" aria-label="Search for option" style="display:flex;width:250px;height:32px;border:1px solid" onclick="list${n}.hidden = false"><input id="${n}" type="search" style="width:20px;border:0"></div><ul id="list${n}" role="listbox" hidden>${['Red', 'Green'].map((c) => `<li role="option" onclick="out.textContent = '${n} ${c}'; list${n}.hidden = true">${c}</li>`).join('')}</ul>`).join('')}</section><p id="out">None</p>`),
  '/hidden-select': html(`<style>.box{width:220px;height:30px;border:1px solid} .row{height:24px} #rowsPick{position:absolute;width:220px;background:#fff;clip:rect(0,0,0,0)} #rowsPick.shown{clip:auto}</style>
    <section><label for="pick">Pick</label><select id="pick" style="display:none"><option></option><option>Red</option><option>Green</option></select><div class="box" style="cursor:pointer" onclick="rowsPick.innerHTML = ['Red', 'Green'].map((c) => '<div class=row>' + c + '</div>').join(''); rowsPick.className = 'shown'">Any</div><div id="rowsPick" onclick="out.textContent = 'Pick ' + event.target.textContent; rowsPick.className = ''"></div></section><div style="height:80px"></div>
    <section><label for="shade">Shade</label><div class="box" style="cursor:pointer" onclick="rowsShade.hidden = false"><select id="shade" style="display:none"><option></option><option>Red</option><option>Green</option></select>Any shade</div><div id="rowsShade" hidden><div class="row" onclick="out.textContent = 'Shade Green'; rowsShade.hidden = true">Green</div></div></section>
    <p id="out">None</p>`),
  '/open-select': html(`<label for="many">Many</label><br><select id="many" multiple size="3" onchange="out.textContent = 'Many ' + this.value"><option>Red</option><option>Green</option></select>
    <section><label id="named">Colours</label><div class="ui search dropdown" style="width:250px;height:34px;position:relative;border:1px solid"><input aria-labelledby="named" style="width:240px;height:30px;border:0;position:absolute"></div><div id="rows"><div style="height:24px;cursor:pointer" onclick="out.textContent = 'Colours Green'">Green</div></div></section><p id="out">None</p>`),
  '/own-parts': html(`<section><my-label for="tone">Tone</my-label><my-picker id="tone"></my-picker><my-label for="size">Size</my-label><my-picker id="size"></my-picker></section>
    <div style="width:200px;height:30px;margin-top:90px">As large as a row</div><p id="out">None</p><script>
    customElements.define('my-label', class extends HTMLElement { connectedCallback() { this.attachShadow({ mode: 'open' }).innerHTML = '<label><slot></slot></label>'; } });
    customElements.define('my-picker', class extends HTMLElement { connectedCallback() {
      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = '<style>[role=option]{width:200px;height:30px} :host{display:block}</style><button aria-haspopup="true">Any</button><div role="listbox" hidden><div role="option">Red</div><div role="option">Green</div></div>';
      const list = root.querySelector('[role=listbox]');
      root.querySelector('button').onclick = () => (list.hidden = !list.hidden);
      list.onclick = (e) => { out.textContent = this.id + ' ' + e.target.textContent; list.hidden = true; };
    } });</script>`),
  '/stacked-parts': html(`<style>section{position:relative;height:200px;padding:20px 60px}</style><section><my-list></my-list><my-switch></my-switch></section><p id="out">None</p><script>
    customElements.define('my-row', class extends HTMLElement { connectedCallback() { this.attachShadow({ mode: 'open' }).innerHTML = '<div style="height:60px;background:#eee">Row</div>'; } });
    customElements.define('my-list', class extends HTMLElement { connectedCallback() {
      this.attachShadow({ mode: 'open' }).innerHTML = '<div style="position:absolute;top:10px;left:40px;width:160px;z-index:1"><my-row></my-row></div>';
      this.onclick = () => (out.textContent = 'Row chosen');
      document.onmousedown = (e) => e.composedPath().includes(this) || this.remove();
    } });
    customElements.define('my-switch', class extends HTMLElement { connectedCallback() {
      this.attachShadow({ mode: 'open' }).innerHTML = '<button style="width:80px;height:30px">Wifi</button>';
      this.onclick = () => (out.textContent = 'Wifi on');
    } });</script>`),
  '/other-list': html(`<form><p><label for="tint">Tint</label><br><input id="tint" aria-autocomplete="list" style="width:200px" onpointerup="tints.hidden = false"></p><div id="tints" hidden>${['Red', 'Green'].map((c) => `<div style="height:24px" onclick="out.textContent = 'Tint ${c}'; tints.hidden = true">${c}</div>`).join('')}</div>
    <p><label for="nick">Nickname</label><br><input id="nick" style="width:200px"></p>
    <p><label for="tags">Tags</label><br><input id="tags" role="combobox" aria-expanded="false" style="width:200px" onclick="choices.hidden = false"></p><ul id="choices" role="listbox" hidden>${['Red', 'Green'].map((c) => `<li role="option" onclick="out.textContent = 'Tags ${c}'; choices.hidden = true">${c}</li>`).join('')}</ul></form><p id="out">None</p>`),
  '/looks-up': html(`<label for="shade">Shade</label><div id="box" role="combobox" aria-expanded="false" style="width:200px;border:1px solid"><input id="shade" aria-autocomplete="both" style="width:180px;border:0"></div><ul id="list" role="listbox"></ul><p id="out">None</p>
    <script>shade.oninput = () => { list.innerHTML = ['Red', 'Green', 'Blue'].filter((c) => shade.value && c.toLowerCase().includes(shade.value.toLowerCase())).map((c) => '<li role="option">' + c + '</li>').join(''); box.ariaExpanded = String(list.children.length > 0); };
    shade.onclick = shade.oninput; list.onclick = (e) => { shade.value = out.textContent = e.target.textContent; list.innerHTML = ''; box.ariaExpanded = 'false'; };</script>`),
  '/kept-field': html(`<div style="height:500px">Above</div><div><label for="story">Story</label><textarea id="story" style="display:none"></textarea><div><div><button>B</button></div><div id="body" contenteditable="true" style="height:90px;border:1px solid" oninput="out.textContent = 'Story ' + this.textContent"></div></div></div>
    <div><label for="notes">Notes</label><textarea id="notes" style="display:none"></textarea><div style="height:700px">Tools</div><div class="CodeMirror" style="height:80px;border:1px solid" onclick="own.focus()"><div style="overflow:hidden;width:3px;height:0"><textarea id="own" style="width:1000px" oninput="out.textContent = 'Notes ' + this.value"></textarea></div></div></div>
    <p id="out" style="position:fixed;top:0">None</p>`),
  '/new-entry': html(`<div><div><label title="Folder">Folder</label></div><div style="width:240px;border:1px solid"><input id="folder" type="search" role="combobox" aria-expanded="false" aria-haspopup="listbox" aria-autocomplete="list" style="width:220px;border:0"></div></div><div id="rows" hidden style="position:absolute;background:white">No data</div><div id="hits" style="position:absolute;left:280px;top:60px"></div><p id="out" style="margin-top:80px">None</p><p>Trip</p>
    <script>let later; folder.onclick = () => { folder.ariaExpanded = 'true'; rows.hidden = false; };
    folder.oninput = () => { clearTimeout(later); hits.innerHTML = '<button>' + folder.value + '</button>'; rows.innerHTML = 'Looking for <b>' + folder.value + '</b>'; later = setTimeout(() => { rows.innerHTML = folder.value ? '<div style="cursor:pointer">' + folder.value + '</div>' : 'No data'; }, 400); };
    rows.onclick = (e) => { if (!e.target.style.cursor) return; out.textContent = 'Made ' + e.target.textContent; folder.value = ''; rows.hidden = true; folder.ariaExpanded = 'false'; };</script>`),
  '/row-tools': html(`<style>.row { width: 300px; padding: 8px } .row .tools { opacity: 0 } .row:hover .tools { opacity: 1 }
      .card .menu { display: none } .card { width: 300px; @media all { &:is(:where(.card):hover) .menu { display: inline } } } .off { visibility: hidden } .a\\:hover { opacity: 1 }</style>
    <div class="row"><b>Tea</b> <span class="tools"><button aria-label="Delete" onclick="out.textContent = 'Deleted'">x</button></span></div><div class="card"><button class="menu">More</button><p>Milk</p></div>
    <div class="off a:hover"><button>Print</button></div><p id="out">Nothing</p>`),
  '/own-names': html(`<form id="order" style="padding:20px;height:200px" aria-label="Order" onsubmit="out.textContent = 'Sent ' + this.elements.city.value; return false"><input type="hidden" name="id" value="7"><input type="hidden" name="title"><label>City <input name="city"></label><button>Send</button></form>
    <div style="height:2000px"></div><form id="low"><input type="hidden" name="id"><p>Far down</p></form><p id="out" style="position:fixed;top:0;right:0">None</p>`),
  '/hidden-before': html(`<style>.off { position: absolute; clip: rect(0 0 0 0); width: 1px; height: 1px }</style>${['Town', 'Drink'].map((name, i) => `<div><label for="f${i}">${name}</label><div id="s2id_f${i}" class="box" style="width:200px;height:28px;border:1px solid"><a href="javascript:void(0)">None</a></div><select id="f${i}" style="display:none"><option>None</option><option>Rome</option><option>Milk</option></select><i style="display:block;width:200px;height:20px">Hint</i></div>`).join('')}
    <label for="gone">Shape</label><select id="gone" style="display:none"><option>Round</option></select><ul id="drop" style="position:absolute;left:0;top:200px;background:white" hidden></ul><p id="out">None</p>
    <script>for (const box of document.querySelectorAll('.box')) box.onclick = () => { drop.hidden = false; drop.innerHTML = [...box.nextElementSibling.options].map((o) => '<li><div role="option">' + o.text + '</div></li>').join(''); drop.onclick = (e) => { box.firstChild.textContent = e.target.textContent; drop.hidden = true; out.textContent = [...document.querySelectorAll('.box')].map((b) => b.textContent).join(' and '); }; };</script>`),
  '/under-edge': html(`<style>body { margin: 0 } .box { width: 220px; height: 30px; border: 1px solid; margin: 30px 0 } #days { position: absolute; background: white; width: 130px; padding-left: 130px; height: 330px }</style>
    <div id="top" style="height:500px"></div><label for="day">Day</label><br><input id="day"><div style="height:40px"></div><label id="kind">Kind</label><div class="box" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="kind">Tea</div><div style="height:900px"></div>
    <div id="days" hidden>${Array.from({ length: 28 }, (_, i) => `<span role="option" style="display:inline-block;width:32px;padding-left:4px">${i + 1}</span>`).join('')}</div><ul id="drop" style="position:absolute;margin:0;background:white" hidden><li role="option">Tea</li><li role="option">Milk</li></ul><p id="out" style="position:fixed;top:0;right:0">None</p>
    <script>const box = document.querySelector('.box'); document.getElementById("top").style.height = innerHeight - 110 + 'px';
    const place = () => { const { top, bottom } = day.getBoundingClientRect(); days.style.top = scrollY + (bottom + 330 < innerHeight ? bottom : top - 340) + 'px'; }; day.onfocus = () => { days.hidden = false; place(); }; addEventListener('scroll', place);
    document.addEventListener('mousedown', (e) => { if (!days.contains(e.target) && e.target !== day) days.hidden = true; }); days.onmousedown = (e) => e.preventDefault();
    box.onclick = () => { drop.hidden = false; drop.style.top = box.getBoundingClientRect().bottom + scrollY + 'px'; box.ariaExpanded = 'true'; };
    drop.onclick = (e) => { box.textContent = e.target.textContent; drop.hidden = true; box.ariaExpanded = 'false'; out.textContent = 'Chose ' + e.target.textContent; };</script>`),
  '/endless-list': html(`<div role="combobox" aria-label="Week" aria-haspopup="listbox" aria-expanded="false" tabindex="0" style="width:200px;border:1px solid">Pick</div><ul id="weeks" hidden><li role="option">Week 0</li></ul>
    <script>let week = 0; document.querySelector('[role=combobox]').onclick = (e) => { e.target.ariaExpanded = 'true'; weeks.hidden = false; }; onkeydown = (e) => { if (e.key === 'ArrowDown') weeks.firstChild.textContent = 'Week ' + ++week; };</script>`),
  '/on-top': html(`<nav>${Array.from({ length: 20 }, (_, i) => `<a href="#">Link ${i}</a> `).join('')}</nav><div role="dialog" style="position:fixed;inset:0;background:white"><ul role="menu"><li role="menuitem">Copy</li><li role="menuitem">Paste</li></ul><p>Copy</p></div>`),
  '/hold-frame': html('<iframe src="/hold-row" style="width: 300px; height: 300px"></iframe>'),
  '/sort-list': html(`<div id="list"><div class="row">Apple</div><div class="row">Plum</div></div><style>.row { height: 40px; width: 200px }</style><p id="out">Nothing</p>
    <script>let held; const rows = () => [...document.querySelectorAll('.row')];
    const move = (y) => { const over = rows().find((r) => r !== held && r.getBoundingClientRect().top < y && y < r.getBoundingClientRect().bottom); if (!held || !over) return; const box = over.getBoundingClientRect(); const middle = box.top + box.height / 2; if (y > middle) over.after(held); else if (y < middle) over.before(held); };
    list.ontouchstart = list.onmousedown = (e) => { held = e.target; e.preventDefault(); }; addEventListener('touchmove', (e) => move(e.touches[0].clientY)); addEventListener('mousemove', (e) => move(e.clientY));
    window.ontouchend = window.onmouseup = () => { held = undefined; out.textContent = rows().map((r) => r.textContent).join(' then '); };</script>`),
  '/wrap': html('<p style="width:200px;font:20px/30px monospace">Please read <a href="#ok" onclick="this.textContent=\'Opened\'">our terms</a> <button style="font:inherit;border:0;padding:0">No</button></p>'),
  '/states': html(`<label><input type="checkbox" onchange="setTimeout(() => (send.disabled = !this.checked), 300)"> Agree</label><button id="send" disabled onclick="this.textContent = 'Sent'"><span>Send</span></button>
    <button disabled>Never</button><button aria-expanded="false" aria-pressed="true">More</button><button aria-disabled="true" onclick="this.textContent = 'Explained'">Why</button>
    <a href="/save" download="list.csv">Export</a><input type="file" id="photo">`),
  '/exports': html(`<p>Title</p><a href="/file/list.csv">Export</a> <a href="/file/excel.csv">Excel</a> <a href="/file/list.csv" target="_blank">In a new tab</a> <a href="/file/none.csv">Nothing in it</a> <a href="/file/half.csv">Broken</a>
    <button onclick="window.open(''); list.click()">Leaves an empty tab</button> <button onclick="window.open('').document.write('Your file is coming'); list.click()">Says so in a tab</button><a id="list" href="/file/list.csv"></a>`),
  '/cart': html(`<p id="out">Empty</p><script>
    const ask = (method, address) => fetch(address, { method, credentials: 'include' }).then(async (r) => (out.textContent = method + ' ' + r.status + ' ' + (await r.text()).slice(0, 30)), () => (out.textContent = 'Failed'));
  </script><button onclick="ask('GET', '/api/Ada')">Load</button><button onclick="ask('POST', '/api/Ada')">Order</button><button onclick="ask('GET', 'https://shop.example/api/Ada?key=t0ken')">Other site</button>`),
  '/switch': html(`<style>label{display:inline-block;width:44px;height:24px;background:#ccc}label input{opacity:0;width:0;height:0}</style>
    <label><input type="checkbox" id="dark" aria-label="Dark mode" onchange="out.textContent = 'Dark ' + this.checked"></label>
    <label><input type="checkbox" data-testid="news" onchange="out.textContent = 'News ' + this.checked"></label><p id="out">Neither</p>`),
  '/signup': html(`<label><input type="checkbox" onchange="out.textContent = 'Agreed ' + this.checked"> I agree to the <a href="#" onclick="out.textContent = 'Terms opened'; return false">Terms of service and everything in them</a></label>
    <div onclick="out.textContent = 'Card opened'" style="width:300px;line-height:3;text-align:center">Tea<br><button onclick="out.textContent = 'Liked'; event.stopPropagation()">Like</button><br>From Java</div><p id="out"></p>`),
  '/low-list': html(`<div id="list" style="height:300px;overflow:auto">${Array.from({ length: 40 }, (_, i) => `<p>Row ${i}</p>`).join('')}</div><div style="height:2000px">Rest</div>`),
  '/long': html(`<table>${Array.from({ length: 2000 }, (_, i) => `<tr><td><span>Row</span><b>${i}</b>`).join('')}</table>`),
  '/pieces': html(`<h1>${[...'Welcome'].map((letter) => `<span>${letter}</span>`).join('')}</h1><p><span>$</span><span>19</span><sup>.99</sup></p>
    <select aria-label="Size" onchange="out.textContent = 'Size ' + this.value"><option>S<option>M<option>L</select>
    <table>${['Ann', 'Bob'].map((name) => `<tr onclick="if (event.target.localName !== 'button') out.textContent = 'Row ${name}'"><td>${name}<td style="width:200px"><button onclick="out.textContent = 'Edits ${name}'">Edit</button>`).join('')}</table>
    ${['Pro', 'Basic'].map((name) => `<section aria-label="${name} plan"><button onclick="out.textContent = 'Chose ${name}'">Choose</button></section>`).join('')}
    ${['Billing', 'Shipping'].map((name) => `<fieldset><legend>${name}</legend><label>City <input oninput="out.textContent = '${name} to ' + this.value"></label></fieldset>`).join('')}<p id="out"></p>`),
  '/pull': html(`<div id="feed" style="height:80vh">Feed</div><p id="out"></p><script>let from; feed.ontouchstart = (e) => (from = e.touches[0].clientY);
    feed.ontouchend = (e) => { if (e.changedTouches[0].clientY - from > 100) out.textContent = 'Refreshed'; }</script>`),
  '/baskets': html(`${['saved', 'cart'].map((name) => `<div data-testid="${name}"><h2>${name}</h2>${['Tea', 'Milk'].map((item) => `<p>${item} <button id="radix-${name}-${item}" data-${name === 'cart' ? 'test' : 'cy'}="remove-${item}" onclick="out.textContent = 'Removed ${item} from ${name}'">Remove</button></p>`).join('')}</div>`).join('')}<p id="out"></p>`),
  // As Material UI draws them.
  '/material': html(`<style>.root { position: relative; display: inline-block; width: 40px; height: 40px; background: #ccc } .root input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0 } [role=tooltip] { position: absolute; left: 90px; top: 60px }</style>
    <span class="root"><input type="checkbox" aria-label="Terms" onchange="out.textContent = 'Terms ' + this.checked"></span>
    <span class="root" style="opacity:0"><input type="checkbox" aria-label="Nobody sees this"></span>
    <button aria-label="Delete it" style="width:200px;height:40px" onclick="out.textContent = 'Deleted'">✕</button><div role="tooltip" id="tip" hidden>Delete it</div>
    <span class="root" style="width:100px">Add photo<input type="file" id="photo" onchange="out.textContent = 'Got ' + this.files[0].name"></span><p id="out"></p>`),
  '/calendar': html(`<style>.gone { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0) } [role=gridcell] { width: 40px; height: 40px }</style>
    ${[14, 15].map((day) => `<div role="gridcell" aria-label="Choose December ${day}th, 2026" onclick="out.textContent = 'Day ' + this.innerText">${day}</div>`).join('')}
    <button aria-label="16" disabled>16</button><button aria-label="December 17th" disabled>17</button>
    <p class="gone" aria-label="Help">Only for readers</p><p id="out"></p>`),
  '/asks': html(`<button onclick="navigator.clipboard.writeText('CODE9')">Copy</button><p id="out"></p>
    <button onclick="navigator.clipboard.readText().then((text) => (out.textContent = 'Pasted ' + text), () => (out.textContent = 'No paste'))">Paste</button>
    <button onclick="Notification.requestPermission().then((answer) => (out.textContent = 'Reminders ' + answer))">Remind me</button>
    <button onclick="navigator.credentials.create({ publicKey: { ...ask, rp: { name: 'Shop' }, user: { id: new Uint8Array(4), name: 'ada', displayName: 'Ada' }, authenticatorSelection: { residentKey: 'required' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }] } }).then(() => (out.textContent = 'Passkey made'), (err) => (out.textContent = 'Create: ' + err.name))">New passkey</button>
    <button onclick="navigator.credentials.get({ publicKey: ask }).then(() => (out.textContent = 'Signed in'), (err) => (out.textContent = 'Sign in: ' + err.name))">Sign in</button>
    <button onclick="navigator.mediaDevices.getDisplayMedia().catch((err) => (out.textContent = 'Screen: ' + err.name))">Record</button>
    <script>const ask = { challenge: new Uint8Array(16) }</script>`),
  '/drive': html(`<div id="file" style="height:60px;background:#ccc">report.pdf</div><p id="out"></p><script>
    file.oncontextmenu = (e) => { e.preventDefault(); out.textContent = 'Menu at ' + Math.round(e.clientX) + ',' + Math.round(e.clientY); }</script>`),
  '/styled': html(`<style>.empty:empty::before { content: "Nothing here \\"yet\\"" } .count::after { content: attr(data-count) " new" } .icon::before { content: "\\e901" } .add::before { content: "Add item" } .off::before { content: "Not shown"; }</style>
    <div class="empty"></div><span class="count" data-count="7"></span><b class="icon">Star</b><i class="icon"></i><p class="off" hidden></p>
    <button class="add" onclick="this.textContent = 'Added'; this.className = ''"></button>`),
  // As big tables and editors do it: only the rows in sight exist, drawn a moment after scrolling, and one box around it all has a role.
  // As in the component libraries: the words stand in the page, and what shows them stands in the component.
  '/parts': html(`<style>w-box { display: contents }</style><w-button id="buy">Buy now</w-button><w-box>Are you sure?<b>Think</b></w-box><w-box hidden style="display:none">Closed</w-box><w-none>Never shown</w-none>
    <w-list></w-list><p id="out"></p><script>
    const define = (name, inner, ready = () => {}) => customElements.define(name, class extends HTMLElement {
      connectedCallback() { this.value = 'inner-7'; this.attachShadow({ mode: 'open' }).innerHTML = inner; ready(this.shadowRoot); }
    });
    define('w-button', '<button><slot></slot></button>', (root) => (root.querySelector('button').onclick = () => (out.textContent = 'Bought')));
    define('w-box', '<div style="padding:9px"><slot></slot><p><slot name="more">Usual words</slot></p></div>');
    define('w-none', '<p>Own words</p>');
    define('w-list', '<label id="l">Size</label><div style="margin-top:9px;height:30px" role="combobox" aria-expanded="false" aria-labelledby="l" tabindex="0"></div>', (root) => {
      root.querySelector('div').onclick = () => (out.textContent = 'List open');
    });
  </script>`),
  '/flick': html('<div style="height:120px;touch-action:none">Photo</div><button onclick="out.textContent = 1 + +out.textContent">Add</button><p>Count <b id="out">0</b></p>'),
  // As in the drawing and text editors that run in a browser.
  '/editor': html(`<button onclick="read({ multiple: false })">Open file</button><button onclick="read({ multiple: true })">Open several</button><button onclick="save()">Save as</button><p id="out">Empty</p><script>
    const show = (text) => (out.textContent = text);
    async function read(options) {
      try {
        const handles = await showOpenFilePicker(options);
        const files = await Promise.all(handles.map((handle) => handle.getFile()));
        show('Opened ' + files.map((file) => file.name).join() + ' ' + (await files[0].text()).includes('open-simulator') + ' ' + handles[0].kind);
      } catch (err) { show('Closed: ' + err.name); }
    }
    async function save() {
      const file = await (await showSaveFilePicker({ suggestedName: 'drawing.txt' })).createWritable();
      await file.write('A circle');
      await file.close();
      show('Saved');
    }
  </script>`),
  // A menu at the side, a strip of filters and a box with terms, each with something out of sight. The page itself is long.
  '/beside': html(`<style>.menu { position: fixed; left: 0; top: 40px; height: 90px; width: 90px; overflow: auto; background: #fff }</style>
    <button id="first">First thing</button><div class="menu">${Array.from({ length: 40 }, (_, i) => `<p>Menu ${i + 1}</p>`).join('')}</div>
    <div style="position:absolute;top:0;left:100px;width:200px;overflow-x:auto;white-space:nowrap">${Array.from({ length: 30 }, (_, i) => `<button>Filter ${i + 1}</button>`).join('')}</div>
    <div style="overflow:hidden;width:200px;height:30px;position:relative"><p style="position:absolute;left:900px">Hidden slide</p></div><p style="position:fixed;left:-500px">Closed menu</p>
    <div style="height:2500px"></div><iframe style="width:250px;height:90px" srcdoc="<div style='height:60px;overflow:auto'><p style='height:900px'>Rules</p><button>I agree</button></div>"></iframe><div style="height:900px"></div><p>Last line</p>`),
  '/rare': html(`<div role="tabpanel"><div role="grid"><div id="view" style="height:100px;overflow:auto"><div id="all" style="height:7500px;position:relative"></div></div></div></div>
    <div role="dialog"><b>Total</b> <i>12 USD</i></div><div contenteditable="true" data-placeholder="Write here" style="height:40px"><p><br></p></div><script>
    const draw = () => {
      const first = Math.floor(view.scrollTop / 25);
      all.innerHTML = Array.from({ length: 5 }, (_, i) => '<p style="position:absolute;margin:0;height:25px;top:' + (first + i) * 25 + 'px"><span>Line</span> ' + (first + i) + '</p>').join('');
    };
    draw();
    view.onscroll = () => requestAnimationFrame(draw);</script>`),
  '/unnamed': html(`<button>Save</button><button aria-label="Close">x</button><a href="/home"><img alt="Home" src="a.png"></a>
    <button hidden></button><button title="Help"></button><label>Age <input></label><input placeholder="Name"><a href="/dots"><img alt="" src="b.png"></a>
    <button id="cart" class="icon" value="t0ken" style="width:40px;height:40px"><svg width="20" height="20"></svg></button><p style="height:2000px"></p>
    <input name="mail"><p></p><iframe srcdoc="<div role=button tabindex=0 class=chat style='width:20px;height:20px'></div>"></iframe>`),
  '/slips': html(`<title>Shop | undefined</title><h1>Hello <!-- -->undefined</h1><p>Price: <b id="late">NaN</b></p><button>[object Object]</button><button>[object Object]</button>
    <img alt="{{photo}}" id="photo" src="a.png" width="20" height="20"><input value="null"><input placeholder="cart.search.placeholder" id="find"><p style="height:2000px"></p><div id="card"></div><iframe srcdoc="<p>Café in a frame</p>"></iframe>
    <script>card.attachShadow({ mode: 'open' }).innerHTML = '<p>Hi {name}</p>'; setTimeout(() => { late.textContent = '$5' }, 500)</script>`),
  '/clean': html(`<title>Shop</title><p>Use <code>{{name}}</code> here</p><pre>undefined</pre><p hidden>undefined</p><input value="Dear {{name}}"><input type="password" value="null"><p id="late">undefined</p><script>setTimeout(() => { late.textContent = 'Ann' }, 500)</script>`),
  '/named': html('<button>Save</button><label>Age <input value="7"></label><select aria-label="Country"><option>Peru</select>'),
  '/readable': html(`<style>body { background: #fff; color: #333 } .gone { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0) }</style>
    <p>Dark words</p><p style="width:150px">Run <code style="background:#eee">npm run everything</code> or so</p><p style="color:#767676">Just enough</p><p style="color:#949494;font-size:24px">Large words</p><p style="background:#0f172a;color:oklch(0.98 0 0)">Night</p>
    <button disabled style="color:#ccc">Not yet</button><label style="color:#ccc"><input type="checkbox" disabled> Later</label><span class="gone" style="color:#eee">For screen readers</span>
    <div style="background:rgba(0,0,0,.8);color:#fff">See-through</div><div style="position:relative;background:#000;height:40px"><p style="position:absolute;color:#fff;top:0">On black</p></div>
    <div style="height:0;overflow:hidden"><p style="color:#eee">Closed panel</p></div><p style="visibility:hidden;color:#eee">Hidden</p><p style="opacity:0;color:#eee">Clear</p>
    <p id="late" style="opacity:.2;transition:opacity .5s">Fading in</p><script>setTimeout(() => { late.style.opacity = 1 }, 300)</script>`),
  '/pictured': html(`<div style="position:relative;height:60px"><img alt="" src="a.png" style="width:300px;height:60px"><b style="position:absolute;left:10px;top:10px;color:#fff">On a photo</b></div>
    <p style="background:linear-gradient(#000, #222);color:#fff">On a gradient</p><p style="color:#fff;text-shadow:0 0 3px #000">With a shadow</p>`),
  '/roomy': html(`<style>body { margin: 20px; font: 16px/20px sans-serif } .dot { all: unset; display: inline-block; width: 12px; height: 12px; background: #999 }
      .grown { position: relative; margin: 20px } .grown::after { content: ""; position: absolute; inset: -14px }
      .gone { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0) }</style>
    <a class="gone" href="#main">Skip</a><p>Read the <a href="/a">terms</a>, <a href="/b">rules</a> and <a href="/c">more</a> first.</p>
    <p><button class="dot" aria-label="Alone"></button></p>
    <p><button class="dot grown" aria-label="Grown"></button></p>
    <a href="/tea"><img alt="Tea" style="width:60px;height:60px;display:block"></a><a href="/tea" style="display:block;font-size:10px;line-height:12px">Tea</a>
    <div style="margin-top:40px"><label style="display:block;line-height:30px"><input type="checkbox"> Milk</label><label style="display:block;line-height:30px"><input type="checkbox"> Sugar</label></div>
    <div role="option" style="padding:10px"><input type="checkbox" aria-label="In a row"></div>
    <button class="dot" disabled>a</button><button class="dot" disabled>b</button>
    <div style="height:0;overflow:hidden"><button class="dot">c</button><button class="dot">d</button></div>
    <div style="position:relative;height:60px"><button class="dot">e</button><button class="dot">f</button><div style="position:absolute;inset:0;background:#fff">Menu</div></div>
    <a href="/l" style="display:block">On its own line</a>
    <button id="late" class="dot" style="margin-top:40px">g</button><button class="dot">h</button><script>setTimeout(() => (late.style.cssText = 'width:40px;height:40px;margin-right:20px'), 500)</script>`),
  '/cramped': html(`<style>body { margin: 20px; font: 16px/18px sans-serif } .dot { all: unset; display: inline-block; width: 12px; height: 12px; background: #999 } p { margin: 40px 0 }</style>
    <p><button class="dot" id="less" aria-label="Less"></button><button class="dot" aria-label="More"></button></p>
    <p><a href="/1">1</a> | <a href="/2">2</a></p>
    <a href="/card" style="display:block;position:relative;height:100px;background:#eee">Card <button class="dot" id="remove" style="position:absolute;right:10px;top:10px"></button></a>
    <p>Read the <a href="/a">terms</a>.</p><p><button style="width:30px;height:30px;padding:0">Mid</button></p>
    <iframe style="border:0;height:60px;width:200px" srcdoc="<body style='margin:10px'><a style='display:inline-block;width:14px;height:14px;font-size:10px' href='/x'>x</a><a style='display:inline-block;width:14px;height:14px;font-size:10px' href='/y'>y</a>"></iframe>`),
  '/keyboard': html(`<style>.own { outline: none } .own:focus-visible { box-shadow: 0 0 0 3px blue } .box input { position: absolute; opacity: 0 } .box input:focus-visible + i { border: 2px solid blue } .slow { outline: none; transition: background 1s } .slow:focus { background: yellow }</style>
    <a href="/a">Home</a><a href="/a" tabindex="-1"><img alt="Home" style="width:20px;height:20px"></a><button>Buy</button><button class="own">Own</button><button class="slow">Slow</button><label class="box" style="cursor:pointer"><input type="checkbox"><i>x</i> Agree</label>
    <div><input aria-label="City" role="combobox"><button tabindex="-1" aria-label="Open">v</button></div><input type="date" aria-label="Day"><textarea aria-label="Note"></textarea>
    <div role="tablist"><button role="tab">One</button><button role="tab" tabindex="-1">Two</button></div>
    <div style="cursor:pointer;padding:10px">Card <a href="/b">More</a></div><button disabled>Off</button><div tabindex="0" role="button">Drawn</div><div onclick="1" style="display:none">Gone</div>
    <div onclick="1" style="position:fixed;inset:0;z-index:-1"></div><p contenteditable>Edit</p>`),
  '/no-keyboard': html(`<style>.bare { outline: none } .clear { outline: 2px solid transparent; box-shadow: 0 0 #0000 }</style>
    <button>Good</button><div class="buy" style="cursor:pointer"><b>Buy</b> now</div><span role="button">Menu</span><a onclick="1">Next</a><button class="bare">Bare</button><button class="clear">Clear</button><button>Fine</button>
    <label style="cursor:pointer"><input type="file" style="display:none">Upload</label><iframe srcdoc="<div onclick='1'>Framed</div>" style="border:0;height:40px"></iframe><textarea id="code" onkeydown="if (event.key === 'Tab') event.preventDefault()"></textarea>`),
  '/keyboard-dialog': html(`<div style="cursor:pointer">Behind</div><dialog id="d"><button>Fine</button><div style="cursor:pointer">Close</div></dialog><script>d.showModal()</script>`),
  '/quick': html('<h1>All there at once</h1><p>And it stays where it is.</p>'),
  '/late-title': html(`<p>Soon</p><script>setTimeout(() => document.body.insertAdjacentHTML('beforeend', '<h1 id="title" style="font-size:60px">The largest part of all</h1>'), 1200)</script>`),
  '/jumps': html(`<div id="ad"></div><h1 class="news" style="margin:0;height:300px">News of the day</h1><script>setTimeout(() => (ad.style.height = '250px'), 700)</script>`),
  '/marked-links': html(`<style>body { color: #111827; background: #fff } a { color: #1d4ed8; text-decoration: none }</style>
    <p>Before you buy, please read <a href="/a" style="text-decoration:underline">our terms</a> and the rest.</p><p>Before you buy, please read <a href="/a"><u>our terms</u></a> and the rest.</p>
    <p>Before you buy, please read <a href="/a" style="font-weight:700">our terms</a> and the rest.</p><p>Before you buy, please read <a href="/a" style="border-bottom:1px solid">our terms</a> and the rest.</p>
    <p>Before you buy, please read <a href="/a" style="color:#9333ea">our terms</a> and the rest.</p><p>Before you buy, please read <a href="/a" style="background:#dbeafe">our terms</a> and the rest.</p>
    <p>Before you buy, please read <u><a href="/a">our terms</a></u> and the rest.</p><p>Before you buy, please read <a href="/a">our terms <svg width="9" height="9"><rect width="9" height="9"/></svg></a> and the rest.</p>
    <nav><a href="/a">Home</a> | <a href="/b">Prices</a> or <a href="/c">Help</a></nav><p>Mail: <a href="mailto:ada@shop.example">ada@shop.example</a></p>
    <p>This is a longer line before the link<br><a href="/a">Read on</a></p><p>Before you buy, please read <a href="/a" style="display:block">our terms</a> and the rest.</p>
    <p style="display:none">Before you buy, please read <a href="/a">our terms</a> and the rest.</p><p>Before you buy, please read <a href="/a" id="late">our terms</a> and the rest.</p>
    <script>setTimeout(() => (document.getElementById('late').style.textDecoration = 'underline'), 700)</script>`),
  '/plain-links': html(`<style>body { color: #111827; background: #fff } a { color: #1d4ed8; text-decoration: none }</style>
    <p>Before you buy, please read <a href="/a">our terms</a> and the rest.</p><p>Written by our friend <span><a href="/a"><span>Ada Lovelace</span></a></span> last week.</p>
    <p>Before you buy, please read <a href="/a" style="color:inherit">the same</a> and the rest.</p><p>Before you buy, please read <a href="/a" style="color:inherit;text-decoration:underline transparent">faint line</a> and the rest.</p>
    <p>Before you buy, please look for <a href="/a" style="color:rgba(29,78,216,.97)">see through</a> and the rest.</p><div id="host"></div>
    <script>document.getElementById('host').attachShadow({ mode: 'open' }).innerHTML = '<style>a { color: #1d4ed8; text-decoration: none }</style><p>Words in a card with <a href="/a">more here</a> to read.</p>'</script>`),
  '/red': html('<style>html { background: #c00000 }</style><a href="/red" target="_blank" style="color:#fff">Another</a>'),
  '/pale': html(`<p style="color:#999">Terms apply</p><p style="color:#999">Until May</p><p>Good</p><div style="opacity:.5"><p style="color:#000">Faded</p></div>
    <p style="font-size:24px;color:#aaa">Large but pale</p><style>input::placeholder { color: #bbb; opacity: 1 }</style><input placeholder="Your name" style="background:#fff"><p style="height:2000px"></p>
    <div style="background:#1e3a8a"><p style="color:oklch(0.5 0.1 260)">Blue on blue</p></div><iframe srcdoc="<body style='background:#fff'><p style='color:#ccc'>In a frame"></iframe>
    <pale-card></pale-card><script>document.querySelector('pale-card').attachShadow({ mode: 'open' }).innerHTML = '<p style="color:#ddd">In a card</p>';</script>`),
  '/fits': html(`<style>.gone { position: absolute; width: 1px; height: 1px; overflow: hidden; white-space: nowrap } .cut { position: absolute; width: 1px; padding: 0 9px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap }</style>
    <h2 class="cut">A heading for screen readers</h2><p>Words that go on in the next line as they should, however long they are</p><div style="overflow-x:auto"><table style="width:3000px"><tr><td>Wide table</table></div>
    <div style="overflow:hidden;display:flex"><p style="flex:none;width:70%">Slide one</p><p style="flex:none;width:70%;white-space:nowrap">Slide two waits for its turn over there</p></div>
    <p style="width:80px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">Shortened on purpose</p><span class="gone">Only for screen readers</span>
    <nav style="position:fixed;top:0;left:-300px;width:300px"><button>Closed menu</button></nav>
    <div style="overflow:hidden"><b style="position:relative;left:3000px">Far away</b></div>
    <p id="late" style="width:9000px">Slides in</p><script>setTimeout(() => (late.style.width = 'auto'), 500)</script>`),
  '/too-wide': html(`<p>Good</p><table id="prices" style="width:3000px"><tr><td>Plan<td>Price</table><p class="code big">${'x'.repeat(900)}</p>
    <div style="position:relative;height:40px"><i style="position:absolute;left:2500px;width:900px">Far out</i></div><div style="height:2000px"></div>`),
  '/cut-off': html(`<style>body { overflow-x: hidden }</style><button id="buy" style="width:60px;overflow:hidden;white-space:nowrap;text-align:left"><span style="display:inline-block">Add to the basket</span></button>
    <p style="width:3000px">${'Terms and conditions apply '.repeat(20)}</p><button id="next" style="position:absolute;right:-20px;top:200px;width:60px;height:40px" aria-label="Next"></button>
    <p style="position:relative;left:-30px;top:200px;white-space:nowrap">Starts too early</p><cut-card></cut-card><script>document.querySelector('cut-card').attachShadow({ mode: 'open' }).innerHTML = '<h2 style="width:50px;overflow:hidden;white-space:nowrap;margin-top:200px">In a card</h2>';</script>`),
  '/desktop-only': '<!doctype html><title>Old</title><p>An old page',
  '/arabic': html(`<script>document.documentElement.dir = 'rtl'</script><p>Good</p><div id="wide" style="width:3000px">Wide</div>`),
  '/copy': html(`<p>Code</p><button onclick="navigator.clipboard.writeText('SAVE20 for Zo\\u00eb\\nuntil May')">Copy code</button>
    <button onclick="setTimeout(() => navigator.clipboard.writeText('t0ken'), 400)">Copy key</button>`),
  '/bare': html('Hello\n world<div style="height:30px"></div>Behind<div id="note" style="position:absolute;top:40px;height:60px;width:100%;background:#fff">Notice</div><div style="height:5000px"></div>Far below'),
  '/save': html(`<button onclick="fetch('/api/Ada%20L?token=t0ken', { method: 'POST' }).then((r) => console.error('save failed at ' + r.url))">Save</button>
    <button onclick="fetch('http://127.0.0.1:1/x?token=t0ken').catch(() => {})">Sync</button><button onclick="history.pushState(null, '', '#menu')">Menu</button><input id="name"><a href="/gone">Old link</a> <a href="http://127.0.0.1:1/dead">Dead link</a> <a href="/gone" target="_blank">New tab</a>`),
  // A sheet that slides in, and an editor that draws its own text, as the one of VS Code does.
  '/sheet': html(`<style>@keyframes up { from { transform: translateY(100%) } } #sheet { position: fixed; inset: 100px 0 0; background: #eee; animation: up .3s ease-out }</style><p id="out">None</p>
    <button onclick="sheet.hidden = false">Cart</button><div id="sheet" hidden><button onclick="out.textContent = 'Paid'">Pay</button></div>`),
  // The same moved by a script, and a button that is pushed down by what opens above it.
  '/pushed': html(`<p id="out">None</p><button onclick="move((part) => (cart.style.transform = 'translateY(' + 600 * (1 - part) + 'px)'))">Cart</button>
    <button onclick="move((part) => (more.style.height = 300 * part + 'px'))">More</button><div id="more" style="height:0"></div><button onclick="out.textContent = 'Sent'">Send</button>
    <div id="cart" style="position:fixed;inset:120px 0 0;background:#eee;transform:translateY(600px)"><button onclick="out.textContent = 'Paid'; cart.hidden = true">Pay</button></div>
    <script>const move = (draw) => { const start = performance.now(); const next = () => { const part = Math.min((performance.now() - start) / 400, 1); draw(part); if (part < 1) requestAnimationFrame(next); }; next(); };</script>`),
  '/pushed-frame': html('<iframe src="/pushed" style="width:100%;height:600px;border:0"></iframe>'),
  // A field that a page keeps closed until it has loaded, and one that opens up only after a tap.
  '/locked': html(`<input id="first" readonly placeholder="First" oninput="out.textContent = 'First ' + value"><input readonly placeholder="Last" onfocus="setTimeout(() => (this.readOnly = false), 300)" oninput="out.textContent = 'Last ' + value">
    <p id="out"></p><script>setTimeout(() => (first.readOnly = false), 1200)</script>`),
  '/long': html(Array.from({ length: 1500 }, (_, i) => `<p style="height:40px">Item ${i + 1}</p>`).join('')),
  // A page from a server that shows before its scripts work.
  '/asleep': html(`<button id="buy">Buy</button><a id="shop" href="/hidden">Shop</a><select id="city" aria-label="City"><option>Oslo</option><option>Rome</option></select><a href="/asleep">Again</a><p id="out">None</p>
    <script type="module">await import('/wake.js?' + Math.random())</script>`),
  // A page with a worker that all its tabs share, whose script never counts as loaded.
  '/shared-worker': html(`<button onclick="out.textContent = 'Worked'">Go</button><p id="out">None</p><script>new SharedWorker('/worker.js')</script>`),
  '/drawer-form': html(`<button disabled style="position:fixed;top:8px;left:200px">Save</button><button disabled style="position:fixed;top:60px;left:200px">Send</button><button disabled style="position:fixed;top:112px;left:200px">Copy</button>
    <p>Saves on its own</p><button style="display:block;margin-top:1500px">Copy</button>
    <div role="dialog" style="position:fixed;inset:0;background:#fff;overflow:auto"><h1>New field</h1><div style="height:2000px"></div><button style="display:block" onclick="this.textContent = 'Stored'">Save</button><button disabled style="display:block;margin:40px 0">Send</button><p>Send later</p></div>`),
  // A list for several choices stays open until a tap beside it, as in marimo, and so does the calendar in Wagtail.
  '/stays-open': html(`<style>body{margin:0}.pop{position:absolute;background:#fff;border:1px solid;box-sizing:border-box}</style>
    <div id="back" style="position:fixed;inset:0;background:#ccc" onclick="if (event.target === this) this.remove()"><div role="dialog" aria-label="Settings" style="position:absolute;inset:20px;background:#fff">
      <div style="position:absolute;left:0;top:44px;width:42px;height:80px;cursor:pointer" id="card">Card</div>
      <button style="position:absolute;left:10px;top:10px;width:120px;height:30px" onclick="list.hidden = false">Drinks</button>
      <label style="position:absolute;left:20px;top:70px;width:100px;height:24px"><input type="checkbox" onchange="tell('loud')">Loud</label>
      <span id="day" style="position:absolute;left:10px;top:130px">Day</span>
      <div role="group" aria-labelledby="day" style="position:absolute;left:60px;top:130px;height:24px">${['Mm', 'Dd', 'Yy'].map((name) => `<span role="spinbutton" contenteditable aria-label="${name}" aria-valuemax="${name === 'Yy' ? 9999 : 31}" style="display:inline-block;width:20px;height:24px">1</span>`).join('')}</div>
      <button style="position:absolute;left:10px;top:170px;width:120px;height:40px" onclick="tell('sent')">Send</button>
      <button style="position:absolute;left:155px;top:60px;width:140px;height:100px" onclick="tell('deleted')">Delete</button>
      <div role="textbox" aria-label="Code" contenteditable style="position:absolute;left:10px;top:300px;width:200px;height:24px"><span style="font-size:9px">"Day"</span></div>
      <p id="out" style="position:absolute;left:10px;top:260px;margin:0">None</p>
      <div id="list" class="pop" hidden style="left:44px;top:42px;width:106px;height:120px;padding-top:80px"><b onclick="tell('chosen')">Milk</b></div></div></div>
    <script>const told = []; const tell = (what) => (out.textContent = told.push(what) && told.join(' '));
    card.addEventListener('click', () => tell('card'));
    document.addEventListener('pointerdown', (event) => { if (!list.contains(event.target)) list.hidden = true; });</script>`),
  // Radix's menus take all taps from the page while they are open, and one for several choices stays open. Its entries hold a box without a name, as in Prefect.
  '/keeps-taps': html(`<style>body{min-height:600px}</style><button id="kinds" aria-haspopup="menu" aria-expanded="false" aria-label="Kinds" style="display:block;width:120px;height:40px" onclick="showMenu(true)">All</button>
    ${['Teams', 'Hosts'].map((name, i) => `<button role="combobox" aria-expanded="false" aria-label="${name}" style="position:absolute;left:180px;top:${8 + 44 * i}px;width:100px;height:36px">Any</button>`).join('')}
    <div id="menu" role="menu" hidden style="position:absolute;left:20px;top:60px;width:120px;background:#fff;pointer-events:auto">${['Done', 'Late'].map((name) => `<div role="menuitem" style="height:36px"><button role="checkbox" aria-checked="false" tabindex="-1" style="width:16px;height:16px;padding:0"></button> ${name}</div>`).join('')}</div>
    <button style="position:absolute;left:180px;top:120px;width:100px;height:40px" onclick="tell('today')">Today</button><span style="position:absolute;left:180px;top:200px" onclick="tell('more')">Read more</span>
    <button style="position:absolute;left:30px;top:80px;width:100px;height:40px" onclick="tell('hidden')">Under it</button><p id="out" style="position:absolute;left:10px;top:260px">None</p>
    <script>const told = []; const tell = (what) => (out.textContent = told.push(what) && told.join(' '));
    const showMenu = (on) => { menu.hidden = !on; kinds.ariaExpanded = String(on); document.body.style.pointerEvents = on ? 'none' : ''; };
    menu.onclick = ({ target }) => { const row = target.closest('[role=menuitem]'); const box = row.firstChild; box.ariaChecked = String(box.ariaChecked !== 'true'); tell(row.textContent.trim()); };
    document.addEventListener('pointerdown', ({ target }) => { if (!menu.hidden && !menu.contains(target)) showMenu(false); });</script>`),
  // Prefect's lists for several choices stay open over the next one, with a field to search in, or its label without words, right over its name.
  '/list-over': html(`<style>body{min-height:600px}button{display:block;width:300px;height:36px}.pop{position:absolute;left:8px;width:300px;height:140px;background:#fff;border:1px solid}</style>
    ${['Flows', 'Teams', 'Zones'].map((name, i) => `<div style="position:absolute;left:8px;top:${20 + i * 74}px"><label style="display:block;width:300px;height:20px">${name}</label><button role="combobox" aria-expanded="false" id="b${i}"${i === 2 ? ' aria-label="Pick one"' : ''} onclick="show(${i})">Any</button></div>`).join('')}
    <div style="position:absolute;top:330px">Chosen: <span id="out"></span></div><div style="position:absolute;top:370px;width:300px;height:100px">Nothing here</div>
    <script>const names = [['sums', 'backup'], ['nightly', 'weekly'], ['north', 'south']]; const told = []; let pop;
    const shut = () => { pop?.remove(); pop = null; b0.ariaExpanded = b1.ariaExpanded = b2.ariaExpanded = 'false'; };
    const show = (i) => {
      pop = Object.assign(document.body.appendChild(document.createElement('div')), { className: 'pop' });
      pop.style.top = 78 + i * 74 + 'px';
      pop.innerHTML = '<label for="q" style="position:absolute;left:10px;top:' + (i ? 20 : 2) + 'px;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)"></label><input id="q" role="combobox" aria-expanded="true" placeholder="Find" style="margin:' + (i ? 40 : 10) + 'px 10px 10px">' + '<div role="listbox">' + names[i].map((n) => '<div role="option" style="height:30px">' + n + '</div>').join('') + '</div>';
      window['b' + i].ariaExpanded = 'true';
      pop.onclick = ({ target }) => { if (target.matches('[role=option]')) out.textContent = told.push(target.textContent) && told.join(' '); };
    };
    document.addEventListener('pointerdown', ({ target }) => { if (pop && !pop.contains(target)) shut(); });</script>`),
  // Wagtail and Tagify hide the field of the label, and draw a box for tags after it.
  '/tag-box': html(`<label for="tags">Tags</label><input id="tags" style="display:none"><ul id="box"><li><input style="width:80px" onkeydown="if (event.key === ',') { event.preventDefault(); tags.value += value + ' '; out.textContent = tags.value; value = ''; }"></li></ul>
    <p id="out"></p>`),
  // Strapi reads a date when the focus leaves its field, in the order of the language, and lays an unseen check box over two words.
  '/dates-late': html(`<label for="drawn">Drawn</label><div id="before"><div id="box"><input id="drawn" onkeydown="if (event.key === 'Enter') { this.value = ''; box.before(Object.assign(document.createElement('div'), { textContent: '2/28/2026' })); }"></div></div><label for="shut">Shut</label><input id="shut" onblur="this.ariaInvalid = 'true'"><label for="day">Day</label><input id="day"><label for="end">End</label><input id="end">
    <p id="ready">Ready</p><div style="position:relative;width:200px;height:40px"><span>FALSE</span> <span id="yes">TRUE</span>
    <input type="checkbox" aria-labelledby="ready" style="position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0" onchange="yes.style.color = 'red'; out.textContent = 'Now ' + this.checked"></div>
    <p id="out"></p><button>Save</button>
    <script>for (const field of [day, end]) for (const kind of ['blur', 'keydown']) field.addEventListener(kind, ({ key = 'Enter' }) => {
      if (key !== 'Enter') return;
      const [a, b, c] = field.value.split(/\\D/);
      if (c) field.value = a > 31 ? '02/28/2026' : [a, b, c].map((n) => n.padStart(2, '0')).join('/');
    });</script>`),
  // Home Assistant lays the words of a card, which take no taps, over a button of the same size. On the first visit it loads itself again.
  '/tiles': html(`<div style="position:relative;width:200px;height:60px"><div onclick="out.textContent = 'Lights are open'" style="position:absolute;inset:0;background:#eee"></div>
    <div style="position:relative;pointer-events:none;padding:20px"><span>Lights</span></div></div>
    <div style="position:relative;width:300px;height:300px"><span style="pointer-events:none">Far</span><div id="wall" style="position:absolute;top:0;width:300px;height:40px"></div></div>
    <p id="out"></p><button onclick="location.reload()">Update</button>`),
  // Boxes and icons without a name beside words, which open something else, and a menu of Web Awesome, as in Home Assistant.
  '/nameless': html(`<ul style="list-style:none;padding:0;width:300px">${['Bread', 'Milk'].map((name) => `<li style="display:flex;gap:16px;height:44px;align-items:center">
      <input type="checkbox" onchange="out.textContent = '${name} ' + (this.checked ? 'done' : 'open')"><span onclick="out.textContent = 'Edit ${name}'" style="flex:1">${name}</span>
      ${['up', 'gone'].map((act) => `<button onclick="out.textContent = '${name} ${act}'"><svg width="16" height="16"><rect width="16" height="16"/></svg></button>`).join('')}</li>`).join('')}</ul>
    <div role="menu"><div role="menuitem" aria-checked="false">Shopping</div><div role="menuitemcheckbox" aria-checked="false">Compact</div></div><p id="out"></p>`),
  // Words are chosen by two clicks on one, or by a mouse that moves over them, as in Label Studio.
  '/words': html(`<p id="text" style="width:300px">Ann met  Bob in <b>Paris</b> last week, and they <i>went on to Rome</i> by train</p>
    <div contenteditable role="textbox" aria-label="Note" style="margin-top:30px;width:300px">Buy milk and bread</div><p>Chosen: <output id="out"></output></p><p id="held"></p>
    <script>document.addEventListener('pointerdown', ({ target }) => { held.textContent = 'On ' + target.localName; });
    document.addEventListener('selectionchange', () => { out.textContent = '[' + getSelection().toString().trim().replace(/\\s+/g, ' ') + ']'; });</script>`),
  '/words-frame': html(`<p style="height:50px"></p><iframe src="/words" style="width:340px;height:300px;margin-left:10px"></iframe>`),
  '/no-room': html(`<div style="position:fixed;inset:0;background:#ccc" onclick="if (event.target === this) this.remove()"><div role="dialog" style="position:absolute;left:100px;top:100px;width:100px;height:40px"><button style="width:100px;height:40px">Save</button><div style="position:absolute;inset:-5px;background:#fff">Hint</div></div></div>`),
  // Questions of the browser itself, which take all input in a full Chrome until a person answers.
  '/questions': html(`<button style="display:block" onclick="tell(navigator.usb.requestDevice({ filters: [] }))">Device</button>
    <button style="display:block" onclick="tell(navigator.credentials.get({ digital: { requests: [{ protocol: 'openid4vp', data: {} }] } }))">Show ID</button><button onclick="clicks.textContent = ++count + ' taps'">Tap</button><p id="clicks"></p><p id="out"></p>
    <script>let count = 0; const tell = (asked) => asked.catch((err) => (out.textContent = err.name));</script>`),
  '/drawn-editor': html(`<div id="ed" role="textbox" tabindex="0" aria-label="Code" style="width:200px;height:40px"></div><p id="out">None</p><script>
    const text = new EditContext({ text: 'old' });
    const draw = () => (ed.textContent = text.text);
    ed.editContext = text;
    draw();
    text.updateSelection(3, 3);
    text.ontextupdate = () => { draw(); out.textContent = 'Now ' + text.text; };
    ed.onkeydown = (e) => {
      if (e.key === 'a' && (e.ctrlKey || e.metaKey)) text.updateSelection(0, text.text.length);
      if (e.key === 'Backspace') { text.updateText(text.selectionStart, text.selectionEnd, ''); text.updateSelection(0, 0); draw(); }
    };
  </script>`),
  // A list on pages that are drawn smaller or larger than they count themselves.
  ...Object.fromEntries(Object.entries({ shrunk: 'transform: scale(0.6)', enlarged: 'transform: scale(2)', zoomed: 'zoom: 0.7' }).map(([name, style]) => [
    `/${name}`,
    html(`<p id="out">None</p><div style="${style}; transform-origin: 0 0; width: 180px"><div id="list" style="height: 120px; overflow: auto; border: 1px solid">
      ${Array.from({ length: 40 }, (_, i) => `<div style="height: 30px" onclick="out.textContent = 'Chose ${i + 1}!'">Row ${i + 1}</div>`).join('')}</div></div><div style="height: 2500px"></div>`),
  ])),
  '/equal-rows': html(`<p id="out">None</p><div id="list" style="height: 100px; overflow: auto">
    ${Array.from({ length: 9 }, (_, i) => `<div style="height: 30px" onclick="out.textContent = 'Chose ${i + 1}'">Rome</div>`).join('')}</div>`),
  '/bordered': html(`<p id="out">None</p><div style="height: 120px; overflow: auto; border: 6px solid">
    ${Array.from({ length: 9 }, (_, i) => `<div style="height: 30px" onclick="out.textContent = 'Chose ${i + 1}!'">Row ${i + 1}</div>`).join('')}</div>`),
  // As in Vuetify: a list that takes a moment to open, a tree whose row grows, a panel that has just begun to open, and a slider whose knob is far from its name.
  '/slow-list': html(`<p id="out">None</p><p id="keys">0 keys</p><p id="cityname">City</p><div id="city" role="combobox" tabindex="0" aria-labelledby="cityname">Pick</div>
    <ul role="tree" style="margin:0;padding:0;width:200px;list-style:none"><li role="treeitem"><div style="height:40px" onclick="out.textContent = 'Europe'; setTimeout(() => (inner.style.height = 'auto'), 700)">Europe</div>
      <ul id="inner" role="group" style="padding:0;height:1px;overflow:hidden"><li role="treeitem" style="height:40px" onclick="event.stopPropagation(); out.textContent = 'Italy'">Italy</li></ul></li></ul>
    <div style="height:0.3px;overflow:hidden"><button>About to open</button></div>
    <div style="display:flex;width:350px"><label>Volume</label><div id="knob" role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" style="width:20px;height:20px;background:#88f;margin-left:200px"></div></div><script>
      let count = 0;
      onkeydown = () => (keys.textContent = ++count + ' keys');
      knob.onkeydown = (e) => { const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (by) { knob.ariaValueNow = Number(knob.ariaValueNow) + by; out.textContent = 'Volume ' + knob.ariaValueNow; } };
      city.onclick = () => {
        const box = document.createElement('div');
        box.style = 'position:fixed;left:0;top:200px;width:200px;background:#eee';
        box.textContent = 'Loading';
        document.body.append(box);
        setTimeout(() => {
          box.innerHTML = '<div role="option">Oslo</div><div role="option">Rome</div>';
          box.onclick = (e) => { out.textContent = 'Chose ' + e.target.textContent; box.remove(); };
        }, 300);
      };
    </script>`),
  // Lists that stay open for a second choice: under City a layer keeps taps from the rest, as in MUI, and the options under Color have no role.
  '/several': html(`<p id="out">None</p><style>.pop{position:fixed;left:0;top:220px;width:200px;background:#eee}.pop div{height:24px}</style>
    <p id="cityname">City</p><div id="city" role="combobox" tabindex="0" aria-labelledby="cityname" aria-expanded="false" onclick="open1()">Pick</div>
    <label for="color">Color</label><div style="width:200px;height:30px;background:#ddd" onmousedown="open2()"><input id="color" role="combobox" aria-expanded="false" style="width:4px;border:0"></div><script>
      const chosen = [];
      const rows = (box, all) => all.forEach((text) => {
        const row = document.createElement('div');
        row.textContent = text;
        row.style.cursor = 'pointer';
        if (box.id === 'cities') row.setAttribute('role', 'option');
        row.onclick = () => { chosen.push(text); out.textContent = 'Chose ' + chosen.join(' and '); };
        box.append(row);
      });
      const open1 = () => {
        city.ariaExpanded = 'true';
        document.body.insertAdjacentHTML('beforeend', '<div id="layer" style="position:fixed;inset:0"><div class="pop" id="cities" role="listbox" aria-labelledby="cityname"></div></div>');
        rows(cities, ['Oslo', 'Rome', 'Lima']);
        layer.onclick = (e) => { if (e.target === layer) { layer.remove(); city.ariaExpanded = 'false'; } };
      };
      const open2 = () => {
        const shown = document.querySelector('#colors');
        color.ariaExpanded = String(!shown);
        if (shown) return shown.remove();
        document.body.insertAdjacentHTML('beforeend', '<div class="pop" id="colors"></div>');
        rows(colors, ['Red', 'Blue', 'Gray']);
      };
    </script>`),
  // The rows of a closed menu, which has no height, and a row of tabs that a script moves.
  '/closed-menu': html(`<p id="out">None</p><ul role="menubar" style="margin:0;padding:0;width:200px;list-style:none"><li role="none" tabindex="0"><div role="menuitem" style="height:40px" onclick="const m = document.querySelector('#sub'); out.textContent = m.style.height === '0px' ? 'Opened' : 'Closed'; setTimeout(() => (m.style.height = 'auto'), 700)">File</div>
    <ul id="sub" role="menu" style="height:0;overflow:hidden;padding:0"><li role="menuitem" style="height:40px" onclick="out.textContent = 'New file'">New</li></ul></li></ul>
    <div id="cut" style="width:220px;overflow:hidden"><div id="row" role="tablist" style="display:flex;width:max-content"></div></div><script>
      for (let i = 0; i < 12; i++) row.innerHTML += '<button role="tab" style="width:60px;flex:none" onclick="out.textContent = this.textContent">Tab ' + i + '</button>';
      let at = 0;
      let from;
      const move = (by) => { at = Math.max(-500, Math.min(0, at + by)); row.style.transform = 'translateX(' + at + 'px)'; };
      cut.addEventListener('wheel', (e) => { e.preventDefault(); move(-e.deltaX); }, { passive: false });
      cut.addEventListener('touchstart', (e) => (from = e.touches[0].clientX));
      cut.addEventListener('touchmove', (e) => { e.preventDefault(); move(e.touches[0].clientX - from); from = e.touches[0].clientX; }, { passive: false });
    </script>`),
  // Dates as component libraries draw them: a box each, which goes on by itself only after a number that cannot get longer. Deleting spoils the year, as in React Aria.
  '/date-pieces': html(`<p id="out">None</p><span id="born" style="position:absolute;left:0;top:80px;width:160px;pointer-events:none">Birthday</span>
    <div role="group" aria-labelledby="born" style="position:absolute;left:0;top:70px;width:200px;height:40px;font:20px monospace"></div><script>
      const group = document.querySelector('[role=group]');
      const pieces = [['Month', 12, 6], ['Day', 31, 10], ['Year', 9999, 2026]].map(([name, max, value]) => {
        const piece = document.createElement('span');
        Object.assign(piece, { contentEditable: 'true', role: 'spinbutton', ariaValueMax: max, ariaLabel: name, textContent: value, style: 'display:inline-block;margin:8px' });
        let typed = '';
        let spoiled = false;
        const go = (by) => pieces[pieces.indexOf(piece) + by]?.focus();
        piece.onfocus = () => (typed = '');
        piece.onkeydown = (e) => {
          if (e.key === 'Tab') return;
          e.preventDefault();
          if (e.key === 'Backspace') spoiled = true;
          if (e.key === 'ArrowRight') go(1);
          if (!/^\\d$/.test(e.key)) return;
          typed += e.key;
          piece.textContent = spoiled ? Number(typed) % 100 : Number(typed);
          out.textContent = 'Born ' + pieces.map((p) => p.textContent).join('-');
          if (Number(typed + '0') <= max && typed.length < String(max).length) return;
          typed = '';
          go(1);
        };
        group.append(piece);
        return piece;
      });
    </script>`),
  // Lists as component libraries draw them. The label only moves the focus, the options come a moment later, and the long list holds only the rows in sight.
  // As Ionic draws its apps: the page scrolls inside a web component, and tabs and lists leave the taps to the component around them.
  '/app-frame': html(`<style>body { margin: 0 } x-page { position: fixed; inset: 0 } x-tab { display: inline-block; width: 100px; height: 40px }
    x-sheet { position: fixed; inset: 0; contain: strict } .sheet { position: absolute; left: 0; right: 0; bottom: 0; transform: translateY(100%) } .sheet button { display: block; width: 100%; height: 40px }</style>
    <x-page role="main"><p id="out">None</p><x-tab>Mail</x-tab><x-tab>Films</x-tab><x-pick></x-pick><div style="height: 2500px"></div><button onclick="out.textContent = 'Deep'; area.scrollTop = 0">Send it</button></x-page><script>
    const out = document.getElementById('out');
    let area;
    const define = (name, inner, done) => customElements.define(name, class extends HTMLElement { connectedCallback() { this.attachShadow({ mode: 'open' }).innerHTML = inner; done(this); } });
    define('x-page', '<div style="height: 100%; overflow: auto"><slot></slot></div>', (e) => (area = e.shadowRoot.firstChild));
    define('x-tab', '<button role="tab" style="width: 100%; height: 100%; pointer-events: none"><slot></slot></button>', (e) => (e.onclick = () => (out.textContent = 'Tab ' + e.textContent)));
    define('x-pick', '<label><span>City</span><button aria-label="City" aria-haspopup="dialog" aria-expanded="false" style="width: 100px; height: 30px"></button></label>', (e) => (e.shadowRoot.querySelector('button').onclick = () => {
      const sheet = document.createElement('x-sheet');
      sheet.setAttribute('role', 'dialog');
      sheet.innerHTML = '<div class="sheet"><button>Oslo</button><button>Rome</button><button>Lima</button></div>';
      sheet.onclick = ({ target }) => { sheet.remove(); out.textContent = target.localName === 'button' ? 'Chose ' + target.textContent : 'Closed'; };
      document.body.append(sheet);
      setTimeout(() => (sheet.firstChild.style.transform = 'none'), 600);
    }));
    </script>`),
  // A list with only the rows in sight, which learns how high they are after it has drawn them.
  '/shifting-list': html(`<p id="out">None</p><label for="city">City</label><p><span id="city" role="combobox" tabindex="0" aria-expanded="false" style="display: inline-block; width: 80px">-</span></p><div id="list" role="listbox" hidden style="position: relative; width: 200px; height: 200px; overflow: auto"><div style="height: 6000px"></div></div><script>
    const list = document.getElementById('list');
    const draw = (shift) => {
      const first = Math.floor(list.scrollTop / 30);
      list.querySelectorAll('[role=option]').forEach((e) => e.remove());
      for (let i = first; i < Math.min(first + 9, 200); i++) list.insertAdjacentHTML('beforeend', '<div role="option" style="position: absolute; left: 0; right: 0; height: 30px; top: ' + (i * 30 - shift) + 'px">City ' + i + '</div>');
    };
    let timer;
    list.onscroll = () => {
      draw(0);
      clearInterval(timer);
      let turns = 0;
      timer = setInterval(() => (draw(++turns % 4 * 30), turns > 15 && clearInterval(timer)), 40);
    };
    list.onclick = ({ target }) => { document.getElementById('out').textContent = 'Chose ' + target.textContent; list.hidden = true; };
    document.getElementById('city').onclick = () => { list.hidden = false; draw(0); };
    </script>`),
  // As Material Web, PrimeVue, Tom Select and Choices do it.
  '/see-through': html(`<style>p { margin: 5px } div { position: relative; width: 200px; height: 30px; margin: 10px; background: #ddd } .over { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0 } .knob { display: block; width: 20px; height: 20px; background: #00f } .knob input { display: block; width: 100%; height: 100%; margin: 0; opacity: 0; pointer-events: none }
    .tiny { position: absolute; width: 1px; height: 1px; padding: 0; border: 0 } x-tab, x-switch { display: inline-block; width: 60px; height: 30px }</style><p id="out">None</p>
    <div>Pick a size<select aria-label="Size" class="over" onchange="out.textContent = 'Size ' + this.value"><option>Small<option>Large</select></div>
    <div><input type="range" aria-label="Loud" class="over" oninput="out.textContent = 'Loud ' + this.value"></div>
    <p>Bass</p><div><span class="knob"><input type="range" oninput="out.textContent = 'Bass ' + this.value"></span></div>
    <select class="tiny"><option>Choose</select><button onclick="out.textContent = 'Opened'">Choose</button>
    <label for="toppings">Toppings</label> <select id="toppings" multiple size="3" onchange="out.textContent = 'With ' + [...this.selectedOptions].map((o) => o.value)"><option>Ham<option>Egg<option>Corn</select>
    <x-tab>Mail</x-tab><x-tab>Films</x-tab><label>Agree <x-switch></x-switch></label><script>
    const out = document.getElementById('out');
    customElements.define('x-switch', class extends HTMLElement { static formAssociated = true; });
    for (const el of document.querySelectorAll('x-tab,x-switch')) {
      const [name, value] = el.localName === 'x-tab' ? ['active', el.textContent === 'Mail'] : ['selected', false];
      el[name] = value;
      el.onclick = () => (name === 'active' ? document.querySelectorAll('x-tab').forEach((e) => (e.active = e === el)) : (el.selected = !el.selected));
    }
    </script>`),
  // As Swiper does it: a script moves the row for a finger or a mouse, but not for one that begins on the arrow over it.
  '/pulled-row': html(`<style>#frame { position: relative; width: 300px; height: 150px; overflow: hidden } #row { display: flex; height: 150px; touch-action: pan-y; user-select: none } #row div { flex: none; width: 300px } #next { position: absolute; right: 4px; top: 53px; width: 44px; height: 44px; background: #ccc; cursor: pointer }</style><p id="out">None</p>
    <div id="frame"><div id="row"><div><p style="margin: 65px 0 0">One</p></div><div><button onclick="out.textContent = 'Bought two'">Buy two</button></div></div><div id="next"></div></div><script>
    const out = document.getElementById('out');
    const row = document.getElementById('row');
    let from;
    row.onpointerdown = (e) => (from = e.clientX);
    addEventListener('pointerup', (e) => {
      if (from - e.clientX > 100) row.style.transform = 'translateX(-300px)';
      from = undefined;
    });
    document.getElementById('next').onclick = () => (out.textContent = 'Arrow');
    </script>`),
  '/picture-map': html(`<p id="out">None</p><img usemap="#rooms" width="300" height="200" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"><map name="rooms">
    <area shape="poly" coords="0,0,300,0,300,40,40,40,40,200,0,200" href="#" alt="Hall" onclick="out.textContent = 'In the hall'">
    <area shape="circle" coords="200,130,40" href="#" alt="Kitchen" onclick="out.textContent = 'In the kitchen'"></map>`),
  // As in Semantic UI, Materialize and Vant: nothing says that these are lists, boxes and sliders.
  '/bare-widgets': html(`<style>.menu { display: none; background: #eee } .open > .menu { display: block } .box { position: relative } .box input { position: absolute; opacity: 0; z-index: -1 }
    #frame { height: 120px; overflow: hidden; touch-action: none } #wheel div { height: 40px } #table { height: 100px; overflow: hidden } #table div { height: 20px }
    #track { width: 200px; height: 20px; background: #ddd } #bar { height: 20px; background: #88f; display: flex; justify-content: end } #knob { width: 20px; height: 20px; margin-right: -10px; background: #004 }</style><p id="out">None</p>
    <button id="news" role="checkbox" aria-checked="false" onclick="this.ariaChecked = String(this.ariaChecked !== 'true')"></button><label for="news">Newsletter</label>
    <span role="radio" aria-checked="true" aria-labelledby="cash">o</span><span id="cash">Cash</span> <span role="radio" aria-checked="false" aria-labelledby="card">o</span><span id="card">Card</span>
    <div id="tags" style="display: flex; align-items: center; width: 300px; height: 40px; background: #eee"><input role="combobox" aria-label="Tags" aria-expanded="false" style="flex: none; width: 1px; border: 0; padding: 0"></div><div id="all" hidden><div role="option">Red</div><div role="option">Green</div></div>
    <label>Gender</label><div class="list" id="gender"><div class="now">Pick one</div><div class="menu"><div class="item">Female</div><div class="item">Male</div></div></div>
    <div><div class="list" id="color"><input readonly value="Choose"><div class="menu"><div class="item">Red</div><div class="item">Blue</div></div></div><label>Color</label></div>
    <div class="box"><input type="checkbox"><label onclick="this.previousElementSibling.click()">Alerts</label></div>
    <div role="tablist"><div role="tab" aria-selected="true"><i>3</i><p>Orders</p></div><div role="tab" aria-selected="false"><i>4</i><p>Refunds</p></div></div>
    <div id="track" aria-label="Volume"><div id="bar" style="width: 20%"><div id="knob" role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="100" aria-valuenow="20"></div></div></div>
    <div id="frame"><div id="wheel" style="transform: translateY(0px)">${Array.from({ length: 20 }, (_, i) => `<div onclick="out.textContent = 'Picked ' + this.textContent">Town ${i + 1}</div>`).join('')}</div></div>
    <div id="table"></div><script>
    const out = document.getElementById('out');
    for (const list of document.querySelectorAll('.list')) list.onclick = (e) => {
      list.classList.toggle('open');
      if (e.target.matches('.item')) out.textContent = list.id + ' ' + e.target.textContent;
    };
    // The sign that takes a choice away reaches over the narrow field beside it.
    const tags = document.getElementById('tags');
    const all = document.getElementById('all');
    tags.onclick = (e) => {
      if (e.target.matches('b')) e.target.parentElement.remove();
      all.hidden = !all.hidden;
    };
    all.onclick = (e) => {
      all.hidden = true;
      tags.lastElementChild.insertAdjacentHTML('beforebegin', '<span style="flex: none; background: #ccc">' + e.target.textContent + '<b style="position: relative; left: 3px; padding: 0 5px">x</b></span>');
      out.textContent = 'Tags ' + [...tags.querySelectorAll('span')].map((tag) => tag.firstChild.data);
    };
    const track = document.getElementById('track');
    const knob = document.getElementById('knob');
    let held;
    knob.onpointerdown = (e) => (held = e.clientX, knob.setPointerCapture(e.pointerId));
    knob.onpointerup = () => (held = undefined);
    knob.style.touchAction = 'none';
    knob.onpointermove = (e) => {
      if (held === undefined) return;
      const now = Math.round(Math.min(Math.max((e.clientX - track.getBoundingClientRect().left) / 2, 0), 100));
      knob.ariaValueNow = now;
      document.getElementById('bar').style.width = now + '%';
      out.textContent = 'Volume ' + now + '.';
    };
    const wheel = document.getElementById('wheel');
    let from;
    let at = 0;
    const move = (by) => (wheel.style.transform = 'translateY(' + (at = Math.min(Math.max(at + by, -680), 0)) + 'px)');
    const frame = document.getElementById('frame');
    frame.ontouchstart = (e) => (from = e.touches[0].clientY);
    frame.ontouchmove = (e) => (move(e.touches[0].clientY - from), (from = e.touches[0].clientY));
    frame.onwheel = (e) => move(-e.deltaY);
    // Holds only the rows in sight, and goes further than the wheel asks.
    const table = document.getElementById('table');
    let first = 0;
    const draw = () => (table.innerHTML = Array.from({ length: 5 }, (_, i) => '<div>Row ' + (first + i + 1) + '</div>').join(''));
    const go = (rows) => ((first = Math.min(Math.max(first + rows, 0), 95)), draw());
    table.onwheel = (e) => go(Math.sign(e.deltaY) * 4);
    table.ontouchstart = (e) => (from = e.touches[0].clientY);
    table.ontouchend = (e) => go(Math.sign(from - e.changedTouches[0].clientY) * 4);
    draw();</script>`),
  // As in Angular Material: a label that sends the focus to a chip, a list that fades away, a cut-off row of tabs, and panels named by tabs.
  '/shy-fields': html(`<style>#code input { width: 30px; height: 30px } #code { width: 180px; display: flex; gap: 12px } #track { width: 200px; height: 6px; margin: 20px; background: #ccc; position: relative; touch-action: none } #knob { position: absolute; left: 0; top: -9px; width: 24px; height: 24px; background: #06c } #ask { position: fixed; inset: 0; background: #0004 } #ask div { margin: 300px 40px; background: #fff; pointer-events: none }</style><p id="out">None</p>
    <button onclick="ask.hidden = false; setTimeout(() => box.style.pointerEvents = 'auto', 500)">Delete it</button><div id="ask" hidden><div id="box"><button onclick="ask.hidden = true; say('Gone')"><span>Yes, delete</span></button></div></div>
    <label><input type="radio" name="see" aria-labelledby="t1" style="opacity: 0"><b id="t1">Private</b> <i>Only you</i></label><label><input type="radio" name="see" aria-labelledby="t2" style="opacity: 0"><b id="t2">Public</b> <i>Everyone</i></label>
    <div role="group" aria-label="Code" id="code"><input aria-label="Digit 1" maxlength="1"><input aria-label="Digit 2" maxlength="1"><input aria-label="Digit 3" maxlength="1"><input aria-label="Digit 4" maxlength="1"></div>
    <div><label for="lost">Guests</label><div><button>-</button><input value="0" oninput="say('Guests ' + this.value)"><button>+</button></div></div>
    <div id="track"><div id="knob" role="slider" aria-label="Volume" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"></div></div>
    <label>Day <input id="day" value="yyyy-MM-dd"></label>
    <script>
      const say = (text) => { out.textContent = text; };
      const digits = [...code.children];
      digits.forEach((d, i) => { d.oninput = () => { digits[i + 1]?.focus(); if (digits.every((e) => e.value)) say('Code ' + digits.map((e) => e.value).join('')); }; });
      let from;
      knob.onpointerdown = (e) => { from = { x: e.clientX, left: knob.offsetLeft }; knob.setPointerCapture(e.pointerId); };
      knob.onpointermove = (e) => {
        if (!from) return;
        const now = Math.round(Math.min(Math.max(from.left + e.clientX - from.x, 0), 200) / 2);
        knob.style.left = now * 2 + 'px';
        knob.ariaValueNow = now;
        say('Volume ' + now);
      };
      knob.onpointerup = () => { from = undefined; };
      // One line for a date. It goes on to the next part after the last digit of one, and also with each sign.
      const parts = [[0, 4], [5, 7], [8, 10]];
      let part = 0;
      let typed = '';
      const show = () => day.setSelectionRange(...parts[part]);
      day.onfocus = day.onclick = () => { part = 0; typed = ''; show(); };
      day.onkeydown = (e) => {
        if (e.key === 'Tab') return;
        e.preventDefault();
        const next = () => { if (part < 2) part++; typed = ''; };
        if (/^[0-9]$/.test(e.key)) {
          typed += e.key;
          const [start, end] = parts[part];
          day.value = day.value.slice(0, start) + typed.padStart(end - start, '0') + day.value.slice(end);
          if (typed.length === end - start) next();
        } else if (e.key === '-') next();
        show();
        say('Day ' + day.value);
      };
    </script>`),
  '/framed-fields': html(`<style>.box { border: 1px solid #888; padding: 14px 20px; width: 200px; position: relative } .box input { border: 0; padding: 0; height: 14px; width: 12px } label { display: block; width: 40px } button { width: 32px; height: 32px; vertical-align: middle } #menu { position: absolute; top: 40px; left: 200px; background: #eee; clip-path: polygon(0 0, 100% 0, 100% 0, 0 0); transition: clip-path 0.5s; pointer-events: auto } #menu.open { clip-path: polygon(0 0, 100% 0, 100% 100%, 0 100%) } #towns { position: absolute; top: 400px; height: 200px; width: 200px; overflow: auto; background: #eee } #towns div { position: absolute; height: 37px; width: 180px }</style><p id="out">None</p>
    <span id="menu" hidden><a onclick="say('Copied')">Copy</a></span><div><a onclick="menu.hidden = false; setTimeout(() => menu.classList.add('open'))">More</a></div>
    <label for="tags">Tags</label><div class="box" id="tags"><input oninput="say('Tags ' + this.value)"></div>
    <div><label>Seats</label></div><div><button onclick="say('Less')"><svg width="9" height="9"></svg></button><input style="width: 50px; margin: 0 14px" oninput="say('Seats ' + this.value)"><button><svg width="9" height="9"></svg></button></div>
    <div style="display: flex"><span>Price</span><input style="margin-left: -1px; width: 90px" oninput="say('Price ' + this.value)"></div>
    <div><label>City</label></div><div onclick="towns.hidden = false; draw()"><input readonly placeholder="please select" id="city" style="width: 150px; height: 22px"></div>
    <div id="towns" hidden></div>
    <script>
      const say = (text) => { out.textContent = text; };
      // Only the rows in sight. After eleven steps down, a single pixel of the 48th shows.
      const draw = () => {
        const first = Math.floor(towns.scrollTop / 37);
        towns.innerHTML = '<p style="height: 7400px; margin: 0"></p>';
        for (let i = first; i < first + 7; i++) towns.innerHTML += '<div role="option" style="top: ' + i * 37 + 'px">Town ' + (i + 1) + '</div>';
      };
      towns.onscroll = draw;
      towns.onclick = (e) => { if (e.target.role) { say('To ' + e.target.textContent); towns.hidden = true; } };
    </script>`),
  // As Flutter builds it: a picture, and elements for screen readers once a hidden button was tapped in its middle.
  '/painted-app': html(`<style>flutter-view { position: fixed; inset: 0; touch-action: none } canvas { position: absolute } flt-semantics-placeholder { position: absolute; left: -1px; top: -1px; width: 1px; height: 1px } flt-semantics-host { position: absolute; inset: 0; pointer-events: none; filter: opacity(0%) }
      flt-semantics { position: absolute; pointer-events: auto; left: 20px; width: 200px; height: 40px } flt-semantics.all { inset: 0; width: 100%; height: 100%; pointer-events: none } flt-semantics.sheet { pointer-events: auto; z-index: 9 } flt-semantics input { width: 100% } .right { left: 250px; width: 100px } .right.arrow { left: 70px; width: 30px } .right.tip { left: 360px; width: 40px; height: 20px; z-index: 1 }</style>
    <flutter-view tabindex="-1"><canvas></canvas><flt-semantics-host></flt-semantics-host></flutter-view>
    <flt-semantics-placeholder role="button" aria-label="Enable accessibility"></flt-semantics-placeholder>
    <script>
      const view = document.querySelector('flutter-view'), host = document.querySelector('flt-semantics-host');
      const button = document.querySelector('flt-semantics-placeholder');
      let said = 'None', first = 1, volume = 20, open = false, last = 0;
      // The page has loaded long before the app shows.
      window._flutter = {};
      view.remove();
      button.remove();
      setTimeout(() => document.body.append(view, button), 500);
      const node = (id, top, attributes, inner = '') => '<flt-semantics id="flt-semantic-node-' + id + '" style="top: ' + top + 'px" ' + attributes + '>' + inner + '</flt-semantics>';
      const say = (text) => { said = text; document.querySelector('#flt-semantic-node-2').textContent = 'Said ' + text; };
      const draw = () => {
        rows.innerHTML = [0, 1, 2].map((i) => node(20 + i, 300 + i * 50, 'role="button" flt-tappable', 'Row ' + (first + i))).join('');
        const slider = document.querySelector('[type=range]');
        slider.setAttribute('aria-valuetext', volume + '%');
        slider.value = 1; // always in the middle, so that it can go both ways
        cities.innerHTML = open ? ['Medan', 'Solo'].map((name, i) => node(30 + i, 460 + i * 50, 'role="menuitem" flt-tappable', name)).join('') : '';
      };
      const move = (by) => { first = Math.max(1, first + Math.sign(by) * 3); draw(); };
      button.onclick = (e) => {
        const box = e.target.getBoundingClientRect();
        if (Math.abs(e.clientX - box.x - box.width / 2) > 1 || Math.abs(e.clientY - box.y - box.height / 2) > 1) return;
        e.target.remove();
        setTimeout(() => { host.innerHTML = '<flt-semantics id="flt-semantic-node-1" class="all"></flt-semantics>'; }, 100);
        setTimeout(() => {
          host.firstChild.innerHTML = node(2, 10, '', 'Said None') + node(3, 60, '', '<input aria-label="Name">') + node(4, 110, 'role="button" flt-tappable flt-semantics-identifier="buy"', 'Buy now')
            + node(5, 160, 'aria-label="Volume"', '<input type="range" role="slider" aria-label="Volume" aria-valuenow="1" min="0" max="2" value="1">') + node(6, 210, 'role="button" aria-expanded="false" flt-tappable', 'City')
            + node(7, 10, 'role="tab" aria-selected="true" class="right"', 'Home') + node(8, 20, 'class="right tip"', '<span>Home</span>') + node(9, 60, 'class="right"', '<span>Hold me</span>') + node(10, 110, 'class="right"', '<input aria-label="Search">')
            + node(11, 160, 'class="right"', '<input id="wheel" type="range" role="slider" aria-valuenow="1" aria-valuetext="Apple" min="1" max="2" value="1">') 
            + node(12, 210, 'class="right"', '<input aria-label="Color">' + node(13, 0, 'role="button" class="right arrow"')) + '<div id="rows"></div><div id="cities"></div><flt-semantics class="all sheet"></flt-semantics>';
          draw();
          document.querySelector('[aria-label=Name]').oninput = (e) => say('Name ' + e.target.value);
          // With a letter in it, another field with a button beside it takes its place.
          document.querySelector('[aria-label=Search]').oninput = (e) => { say('Search ' + e.target.value); e.target.replaceWith(document.createElement('input')); };
          const fruits = ['Apple', 'Banana', 'Cherry'];
          let fruit = 0;
          wheel.onchange = () => { fruit += wheel.value - wheel.ariaValueNow; wheel.ariaValueText = fruits[fruit]; wheel.min = fruit ? 0 : 1; wheel.max = fruit < 2 ? 2 : 1; wheel.value = 1; say(fruits[fruit]); };
          document.querySelector('[type=range]').onkeydown = (e) => e.preventDefault(); // as some on a phone
          document.querySelector('[type=range]').onchange = (e) => { volume += e.target.value > 1 ? 5 : -5; say('Volume ' + volume); draw(); };
        }, 180);
      };
      // It finds out by itself what lies at a place.
      view.onclick = (e) => {
        // Two clicks right after one another count as one.
        const gap = Math.round(performance.now() - last);
        if (gap > 40 && gap < 300) say('Twice');
        // A failed double tap then tells whether a click got lost or came at the wrong time.
        else if (document.elementsFromPoint(e.clientX, e.clientY).some((el) => el.textContent === 'Hold me')) say('Clicked ' + gap + ' ms after the last click. ' + seen.slice(-6).join(', '));
        last = performance.now();
        const hit = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.matches('[flt-tappable]'))?.textContent;
        if (hit === 'City' || e.target.ariaLabel === 'Color') { open = true; draw(); }
        else if (hit) { open = false; say(hit); }
        if (hit) draw();
      };
      view.onwheel = (e) => move(e.deltaY);
      // With the time that each event says it is from, and when it came.
      const seen = [];
      for (const type of ['touchstart', 'touchend', 'touchcancel', 'pointercancel', 'contextmenu', 'click']) addEventListener(type, (e) => seen.push(type + ' ' + Math.round(e.timeStamp) + '/' + Math.round(performance.now())), true);
      let from;
      view.ontouchstart = (e) => { from = e.touches[0].clientY; };
      view.ontouchend = (e) => { const by = from - e.changedTouches[0].clientY; if (Math.abs(by) > 20) move(by); };
    </script>`),
  // As in Streamlit: a slider that is a dot in its knob and tells where it is only after a key, one with a word for each place, a list that
  // opens for a finger only on its arrow and takes no taps while it scrolls, files, and a table that is a picture with rows that are drawn later.
  '/data-app': html(`<style>.knob { width: 14px; height: 14px; margin: 8px 40px; background: #00f } .bar { position: relative; height: 30px } .bar > * { position: absolute } .track { inset: 0 } .dot { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); clip-path: inset(50%) }
      #list { height: 120px; width: 200px; overflow: auto } [role=option] { height: 40px } canvas { display: block }</style>
    <p id="out">None</p>
    <div role="group" aria-label="Volume" class="bar"><div class="track"></div><div class="knob"><div class="dot"><input type="range" aria-label="Volume" value="20" aria-valuetext="20"></div></div></div>
    <div role="group" aria-label="Size" class="bar"><div class="track"></div><div class="knob"><div class="dot"><input type="range" aria-label="Size" max="3" value="0" aria-valuetext="S"></div></div></div>
    <div style="display:flex"><input id="town" role="combobox" aria-label="Town" aria-expanded="false" readonly value="Town 1"><button id="arrow" aria-label="Open" aria-haspopup="listbox" aria-expanded="false">v</button></div>
    <div id="list" role="listbox" hidden></div>
    <label><span>Photo</span></label><section><input type="file" style="display:none"><button>Browse</button></section>
    <canvas id="table" width="300" height="110" tabindex="0"><table role="grid"><tr role="row"><td role="gridcell" id="glide-cell-1-20" aria-selected="true">late</td></tr></table></canvas>
    <script>
      let lastKey = false;
      for (const range of document.querySelectorAll('[type=range]')) {
        range.onkeydown = () => (lastKey = true);
        range.oninput = () => {
          if (range.max === '3') range.setAttribute('aria-valuetext', ['S', 'M', 'L', 'XL'][range.value]);
          if (lastKey) out.textContent = range.ariaLabel + ' ' + range.value;
          lastKey = false;
        };
      }
      const show = (open) => { list.hidden = !open; for (const e of [town, arrow]) e.ariaExpanded = String(open); };
      town.onclick = (event) => { if (event.pointerType === 'mouse') show(true); };
      arrow.onclick = () => show(list.hidden);
      list.innerHTML = '<div>' + Array.from({ length: 60 }, (_, i) => '<div role="option">Town ' + (i + 1) + '</div>').join('') + '</div>';
      let still;
      list.onscroll = () => {
        list.firstChild.style.pointerEvents = 'none';
        clearTimeout(still);
        still = setTimeout(() => (list.firstChild.style.pointerEvents = ''), 1200);
      };
      list.onclick = (event) => { if (event.target.role === 'option') { out.textContent = 'Went to ' + event.target.textContent; show(false); } };
      ondragover = ondrop = (event) => event.preventDefault();
      document.querySelector('[type=file]').onchange = (event) => (out.textContent = event.target.files[0].name);
      // React holds each part twice, and an element can point at the older one.
      const table = document.getElementById('table');
      const columns = [{ title: '', width: 40 }, { title: 'Name', width: 90 }, { title: 'Paid', width: 60 }, { title: 'Note', width: 200 }];
      const data = (column, row) => [row, 'Row ' + row, row % 2 === 0, 'n' + row][column];
      const props = (columns) => ({ columns, rows: 50, rowHeight: 30, headerHeight: 32, freezeColumns: 1, cellXOffset: 1, cellYOffset: 20, translateX: 0, translateY: -10,
        getCellContent: ([column, row]) => (column === 2 ? { kind: 'boolean', data: data(column, row) } : { kind: 'text', displayData: String(data(column, row)) }) });
      const root = { stateNode: {} };
      const now = { memoizedProps: props(columns), return: root };
      const before = { memoizedProps: props(columns.map((c) => ({ ...c, width: 10 }))), return: root, alternate: now };
      now.alternate = before;
      root.child = root.stateNode.current = root;
      root.child = { memoizedProps: {}, return: root, sibling: now };
      now.child = { memoizedProps: {}, return: now };
      table.__reactFiber$x = { memoizedProps: {}, return: before, alternate: now.child };
      table.onclick = (event) => {
        const row = event.offsetY < 32 ? 'title' : 20 + Math.floor((event.offsetY - 22) / 30);
        out.textContent = 'column ' + [40, 130, 190, 390].findIndex((edge) => event.offsetX < edge) + ' ' + row;
      };
    </script>`),
  // As in Web Awesome: a dialog around words of a component that has no size of its own, a menu that opens as a popover out of
  // another one that scrolls, and a time in pieces that take only the keys.
  '/awesome': html(`<p id="out">None</p><button onclick="menu.showPopover()">Menu</button><button onclick="box.shadowRoot.querySelector('dialog').showModal()">Ask</button>
    <div id="menu" popover="manual" style="inset: auto; top: 100px; left: 10px; width: 100px; height: 60px; overflow: auto; margin: 0"><button onclick="more.showPopover()">More</button>
      <div id="more" popover="manual" style="position: absolute; inset: auto; top: 0; left: 100px; margin: 0"><button onclick="out.textContent = 'Went deep'; menu.hidePopover(); more.hidePopover()">Deep</button></div></div>
    <p id="hour" style="margin-top: 200px">Start</p><div role="group" aria-labelledby="hour" id="time"><span role="spinbutton" tabindex="0" aria-label="Hours" aria-valuemax="23">--</span>:<span role="spinbutton" tabindex="-1" aria-label="Minutes" aria-valuemax="59">--</span></div>
    <x-stars id="stars" role="slider" aria-label="Stars" tabindex="0" aria-valuenow="0" aria-valuemin="0" aria-valuemax="5" onmousedown="event.preventDefault()" onkeydown="ariaValueNow = Number(ariaValueNow) + ({ ArrowRight: 1, ArrowLeft: -1 }[event.key] ?? 0); out.textContent = 'Stars ' + ariaValueNow" style="display: block; width: 100px"></x-stars>
    <ul role="radiogroup" style="display: flex; list-style: none; padding: 0">${[1, 2, 3].map((n) => `<li role="radio" aria-posinset="${n}" aria-setsize="3" aria-checked="false" onclick="ariaChecked = 'true'; out.textContent = 'Mood ${n}'" style="width: 20px; height: 20px; background: #fc0"></li>`).join('')}</ul>
    <x-ask id="box" style="display: block">Really now?</x-ask>
    <script>
      customElements.define('x-ask', class extends HTMLElement { connectedCallback() { this.attachShadow({ mode: 'open' }).innerHTML = '<dialog><slot></slot></dialog>'; } });
      stars.attachShadow({ mode: 'open' }).innerHTML = '<div style="height: 20px; background: #fc0"></div>';
      const pieces = [...time.children];
      for (const [i, piece] of pieces.entries()) piece.onkeydown = ({ key }) => {
        if (key === 'ArrowRight') return pieces[1].focus();
        if (!/^\\d$/.test(key)) return;
        piece.textContent = (piece.textContent + key).slice(-2);
        out.textContent = 'Hour ' + pieces.map((p) => p.textContent).join(':');
      };
    </script>`),
  // As in Vuestic, Naive UI and Ark UI: a list with its label inside, a slider whose knob takes the keys, a switch in one box with its
  // words in another, one whose name for screen readers is a leftover, and one drawn in a label over a box cut down to a dot.
  '/more-kits': html(`<style>.row { display: flex; gap: 12px; align-items: center; height: 40px } .flip { width: 40px; height: 20px; background: #00f } .dot { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0; overflow: hidden; clip: rect(0 0 0 0) }</style>
    <p id="out">None</p>
    <div role="combobox" aria-label="Pick one" aria-expanded="false" id="city" style="width: 250px; border: 1px solid"><label aria-hidden="true" style="display: block; height: 20px" onclick="event.stopPropagation()">City</label><div style="height: 40px"></div></div>
    <div role="listbox" id="cities" hidden><div role="option">Rome</div><div role="option">Lima</div></div>
    <div role="slider" aria-label="Volume" aria-valuemin="0" aria-valuemax="100" aria-valuenow="20" id="volume" style="position: relative; width: 300px; height: 24px; background: #ddd"><div tabindex="0" id="knob" style="position: absolute; left: 60px; width: 12px; height: 24px; background: #00f"></div></div>
    <div class="row"><label><span>Dark</span></label><div><div role="switch" aria-checked="false" tabindex="0" class="flip" onclick="ariaChecked = String(ariaChecked !== 'true'); out.textContent = 'Dark ' + ariaChecked"></div></div></div>
    <div class="row"><input type="checkbox" role="switch" aria-label="$t:switch" aria-labelledby="loud" onchange="out.textContent = 'Loud ' + checked"><div id="loud">Loud</div></div>
    <label class="row" for="fast" style="width: 100px; position: relative"><span class="flip"></span><span id="quick">Fast</span><input type="checkbox" class="dot" id="fast" aria-labelledby="quick" onchange="out.textContent = 'Fast ' + checked" style="right: -9px; top: 9px"></label>
    <script>
      city.onclick = () => { cities.hidden = false; city.ariaExpanded = 'true'; };
      cities.onclick = ({ target }) => { cities.hidden = true; city.ariaExpanded = 'false'; out.textContent = 'City ' + target.textContent; };
      knob.onkeydown = ({ key }) => {
        volume.ariaValueNow = Number(volume.ariaValueNow) + ({ ArrowRight: 1, ArrowLeft: -1 }[key] ?? 0);
        out.textContent = 'Volume ' + volume.ariaValueNow;
      };
    </script>`),
  // As in PrimeReact: a field that puts its cursor in its place only a moment after the tap, one that swallows the first letter,
  // one that writes the date in it anew while the last digit is on its way, a slider that its label does not name, and a field
  // that takes text beside the arrow that opens its list.
  '/disturbed': html(`<p id="out">None</p>
    <label for="phone">Phone</label><br><input id="phone" onfocus="setTimeout(() => this.setSelectionRange(0, 0), 100)" oninput="out.textContent = 'Phone ' + value"><br>
    <label for="code">Code</label><br><input id="code" oninput="if (!this.seen) { this.seen = true; value = ''; } out.textContent = 'Code ' + value"><br>
    <label for="day">Day</label><br><input id="day" oninput="value = value.replace(/^(\\d{4}-\\d\\d)-(\\d)$/, '$1-0$2').replace(/^.{11,}$/, ''); out.textContent = 'Day ' + value"><br>
    <label for="gone" style="display: block">Volume</label><div style="position: relative; width: 200px; height: 6px; background: #ddd"><span style="position: absolute; width: 20%; height: 6px"></span><div role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="100" aria-valuenow="20" style="position: absolute; left: 20%; top: -6px; width: 18px; height: 18px; background: #00f"
      onkeydown="ariaValueNow = Number(ariaValueNow) + ({ ArrowRight: 1, ArrowLeft: -1 }[event.key] ?? 0); out.textContent = 'Volume ' + ariaValueNow"></div></div>
    <label for="city">City</label><div style="display: flex"><input id="city" aria-haspopup="listbox"><div role="button" aria-haspopup="listbox" aria-expanded="false" id="arrow" onclick="cities.hidden = !cities.hidden; ariaExpanded = String(!cities.hidden)" style="width: 40px; height: 24px; background: #00f"></div></div>
    <div role="listbox" id="cities" hidden onclick="hidden = true; arrow.ariaExpanded = 'false'; out.textContent = 'City ' + event.target.textContent"><div role="option">Rome</div><div role="option">Lima</div></div>
    <label for="a">Pieces</label><br><input id="a" size="3" oninput="if (value.length === 3) b.focus(); out.textContent = 'Pieces ' + a.value + b.value"><input id="b" size="3" oninput="a.oninput()">`),
  // As in SAP's UI5, Syncfusion and Semi Design: a list beside a field that takes text, which opens with a key only, fades in and
  // closes again when it is tapped before that, names that are not tied to what they name, a number that no key marks, and rows
  // that tell a screen reader more than they show.
  '/office-kits': html(`<style>.read { position: absolute; clip: rect(1px, 1px, 1px, 1px) } label { display: block; margin: 20px 0 } #around label { margin: 0 } #cities, #many { width: 200px; background: #eee } [role=option] { height: 40px; line-height: 40px }</style>
    <p id="out">None</p>
    <input role="combobox" aria-expanded="false" aria-label="City" id="city"><div role="listbox" id="cities" hidden><div role="option">Rome</div><div role="option">Lima</div></div>
    <div id="around" style="position: relative; width: 300px; height: 44px"><label for="phone" style="pointer-events: none">Phone</label><input id="phone" oninput="out.textContent = 'Phone ' + (value || 'gone')" onkeydown="if (event.ctrlKey || event.metaKey) event.preventDefault()"></div>
    <label for="count">Count</label><input id="count" value="0" oninput="value ||= '0'; out.textContent = 'Count ' + value" onkeydown="if (event.ctrlKey || event.metaKey) event.preventDefault()" onfocus="setSelectionRange(0, 0)">
    <label for="lost">Tags</label><div><input type="hidden"><input aria-label="input value" oninput="out.textContent = 'Tags ' + value"></div>
    <label>Code</label><div id="digits">${[1, 2, 3].map((n) => `<input size="1" aria-label="Digit ${n}" oninput="nextElementSibling?.focus(); out.textContent = 'Code ' + [...digits.children].map((e) => e.value).join('')">`).join('')}</div>
    <label for="stars">Stars</label><div><input id="stars" style="display: none"><div role="slider" aria-label="rating" tabindex="0" aria-valuemin="0" aria-valuemax="5" aria-valuenow="0" onkeydown="ariaValueNow = Number(ariaValueNow) + ({ ArrowRight: 1, ArrowLeft: -1 }[event.key] ?? 0); out.textContent = 'Stars ' + ariaValueNow" style="width: 100px; height: 20px; background: #fc0"></div></div>
    <p style="width: 34px; height: 16px">Dark</p><div role="switch" aria-label="Dark" aria-checked="true" tabindex="0" style="width: 40px; height: 20px; background: #00f"></div>
    <x-row>Oslo</x-row>
    <ul role="tree" style="margin: 0"><li role="treeitem" aria-selected="true"><span>Fruit</span><ul role="group"><li role="treeitem">Kiwi</li></ul></li></ul>
    <button aria-label="Page 4" aria-current="page">4</button>
    <div role="combobox" aria-expanded="false" tabindex="0" id="towns" style="width: 200px">Towns</div>
    <div role="dialog" id="many" hidden><input aria-label="Towns"><div role="listbox"><div role="option">Bern</div><div role="option">Kyiv</div></div></div>
    <script>
      customElements.define('x-row', class extends HTMLElement { connectedCallback() { this.attachShadow({ mode: 'open' }).innerHTML = '<style>.read { position: absolute; clip: rect(1px, 1px, 1px, 1px) }</style><div role="listitem" tabindex="0" aria-selected="true"><slot></slot><span class="read">Is Active</span></div>'; } });
      city.onkeydown = ({ key, altKey }) => {
        if (key !== 'ArrowDown' || !altKey) return;
        [cities.hidden, cities.style.opacity, city.ariaExpanded] = [false, 0.1, 'true'];
        const fade = () => { cities.style.opacity = Number(cities.style.opacity) + 0.03; if (cities.style.opacity < 1) requestAnimationFrame(fade); };
        fade();
      };
      const close = () => { cities.hidden = true; city.ariaExpanded = 'false'; };
      cities.onmousedown = () => { if (cities.style.opacity < 1) close(); };
      cities.onclick = ({ target }) => { close(); out.textContent = 'City ' + target.textContent; };
      const chosen = [];
      towns.onclick = () => { many.hidden = false; towns.ariaExpanded = 'true'; };
      many.onclick = ({ target }) => { if (target.role === 'option') { chosen.push(target.textContent); towns.textContent = chosen.join(', '); out.textContent = 'Towns ' + chosen; } };
    </script>`),
  // As in Reflex and Mesop: a switch and a slider with words beside them, a list for several that covers its own name while it
  // is open, and a part that scrolls when a field at its edge gets the focus, so that a slider then lies where the field was.
  '/kit-app': html(`<style>.row { display: flex; gap: 12px; align-items: center; height: 40px } [role=switch], .thumb { width: 36px; height: 20px; background: #00f } .track { position: relative; width: 200px; height: 20px; background: #ddd }
      #cover { position: fixed; inset: 0 } #cities + * { position: relative; background: #fff; width: 200px } #holder { height: 160px; overflow: hidden }</style>
    <p id="out">None</p>
    <div class="row"><button role="switch" aria-checked="false" value="on" onclick="ariaChecked = String(ariaChecked !== 'true'); out.textContent = 'Dark ' + ariaChecked"></button><p>Dark</p></div>
    <div class="row" style="align-items: start"><p style="margin: 0; font: 16px/24px Arial">Volume</p><span class="track" style="margin-top: -2px"><span class="thumb" role="slider" tabindex="0" aria-valuenow="20" onkeydown="ariaValueNow = Number(ariaValueNow) + ({ ArrowRight: 1, ArrowLeft: -1 }[event.key] ?? 0); out.textContent = 'Volume ' + ariaValueNow" style="display: block; width: 12px; height: 12px; margin-left: 80px"></span></span></div>
    <button role="checkbox" aria-checked="false" value="on" style="width: 20px; height: 20px"></button>
    <label id="many" style="cursor: pointer">Cities</label><div id="cities" role="combobox" tabindex="0" aria-labelledby="many" aria-expanded="false" aria-controls="places" style="width: 200px; height: 30px; border: 1px solid"></div>
    <div id="places" role="listbox" aria-multiselectable="true" hidden><div role="option" aria-selected="false">Rome</div><div role="option" aria-selected="false">Lima</div></div>
    <div id="holder"><div style="height: 130px"></div><label for="day">Day</label> <input id="day" onfocus="holder.scrollTop = 130" oninput="out.textContent = 'Day ' + value"><div style="height: 100px"></div><input type="range" aria-label="Heat" style="display: block; width: 300px; height: 40px; margin: 0"><div style="height: 300px"></div></div>
    <script>
      const cover = Object.assign(document.createElement('div'), { id: 'cover', onclick() { this.remove(); places.hidden = true; cities.ariaExpanded = 'false'; } });
      cities.onclick = () => { document.body.append(cover); document.body.append(places); places.style.cssText = 'position: fixed; top: 400px; left: 10px; background: #fff; width: 200px'; places.hidden = false; cities.ariaExpanded = 'true'; };
      places.onclick = ({ target }) => { target.ariaSelected = String(target.ariaSelected !== 'true'); cities.textContent = [...places.querySelectorAll('[aria-selected=true]')].map((e) => e.textContent); out.textContent = 'Cities ' + cities.textContent; };
    </script>`),
  // As in Panel, Dash, Shiny and marimo: components with a box and words that are not tied, a label of a field that has none, a label tied to
  // the box around its field, a hidden list with a drawn one around it, a slider without marks, and a date in pieces inside a component.
  '/python-app': html(`<style>.irs { display: block; position: relative; width: 300px; height: 20px } .irs-line, .irs-handle { position: absolute; height: 10px; width: 100% } .irs-handle { width: 10px; background: #00f }
      #town { display: flex; justify-content: space-between; align-items: center; width: 300px } #town > [role=slider] { order: -1; width: 12px; height: 12px; margin-left: 200px; background: #00f }</style>
    <p id="out">None</p><x-box></x-box><x-flip role="switch" aria-checked="false" style="display: inline-block; width: 120px"></x-flip>
    <div style="display:flex"><div>Volume:</div><label for="count"></label><input id="count" onchange="out.textContent = 'Volume ' + value"></div>
    <label for="town">Speed</label><div id="town"><input type="number" onchange="out.textContent = 'Speed ' + value" style="width: 40px"><div role="slider" aria-valuenow="1" tabindex="0"></div></div>
    <div><label for="hidden">Cities</label><div id="cities" role="combobox" aria-expanded="false" tabindex="0" style="border: 1px solid; height: 30px"><select id="hidden" multiple hidden></select></div>
      <div id="menu" hidden><div role="option">Rome</div><div role="option">Lima</div></div></div>
    <label>Born <input type="date" id="born" onkeydown="if (event.key === 'Enter') out.textContent = 'Born ' + value"></label>
    <label for="size">Size</label><span class="irs"><span class="irs"><span class="irs-line" tabindex="0"></span></span><span class="irs-handle" style="left: 60px"></span></span><input id="size" class="irs-hidden-input" readonly tabindex="-1" value="20" data-min="0" data-max="100" style="position: absolute; width: 0; height: 0; opacity: 0; border: 0; padding: 0">
    <x-day></x-day>
    <script>
      const define = (name, content, start) => customElements.define(name, class extends HTMLElement { connectedCallback() { start(this.attachShadow({ mode: 'open' }), this, content); } });
      define('x-box', '<input type="checkbox"><b>Agree</b>', (root, host, content) => { root.innerHTML = content; root.firstChild.onchange = (event) => (out.textContent = 'Agree ' + event.target.checked); });
      define('x-flip', '<div style="float: left">Dark</div><div id="knob" style="float: right; width: 30px; height: 16px; background: #00f"></div>', (root, host, content) => {
        root.innerHTML = content;
        root.getElementById('knob').onclick = () => { host.ariaChecked = String(host.ariaChecked !== 'true'); out.textContent = 'Dark ' + host.ariaChecked; };
      });
      define('x-day', '<div role="group" aria-label="Day"><span role="spinbutton" aria-valuemax="12">5</span>/<span role="spinbutton" aria-valuemax="31">1</span>/<span role="spinbutton" aria-valuemax="9999">2026</span></div>', (root, host, content) => {
        root.innerHTML = content;
        const pieces = [...root.querySelectorAll('[role=spinbutton]')];
        for (const piece of pieces) {
          piece.contentEditable = 'true';
          let typed = '';
          piece.onfocus = () => (typed = '');
          piece.onkeydown = (event) => {
            event.preventDefault();
            if (event.key === 'ArrowRight') return pieces[0].focus();
            typed += event.key;
            piece.textContent = Number(typed);
            out.textContent = 'Day ' + pieces.map((p) => p.textContent).join('/');
            if (typed.length === 2 && piece !== pieces[2]) pieces[0].focus();
          };
        }
      });
      const select = document.getElementById('hidden');
      cities.onclick = () => { menu.hidden = false; cities.ariaExpanded = 'true'; };
      menu.onclick = (event) => { select.add(new Option(event.target.textContent, event.target.textContent, true, true)); out.textContent = 'Cities ' + [...select.options].map((o) => o.text); menu.hidden = true; cities.ariaExpanded = 'false'; };
      const line = document.querySelector('.irs-line');
      let moved = 0;
      // It shows what the keys did only now and then.
      setInterval(() => {
        if (!moved) return;
        size.value = Number(size.value) + moved;
        moved = 0;
        document.querySelector('.irs-handle').style.left = size.value * 3 + 'px';
        out.textContent = 'Size ' + size.value;
      }, 150);
      line.onkeydown = ({ key }) => {
        const by = { ArrowRight: 1, ArrowLeft: -1 }[key];
        moved += by ?? 0;
      };
    </script>`),
  '/fading-lists': html(`<style>#row { width: 300px; overflow: hidden } #tabs { display: flex; width: max-content } #tabs button { width: 100px } #cover { position: fixed; inset: 0 } #panel { position: fixed; top: 200px; background: #eee }</style><p id="out">None</p>
    <label for="tag" id="tagname">Tags</label><span id="chip" tabindex="-1">Tea</span><input id="tag">
    <br><label id="cityname">City</label><div id="city" role="combobox" tabindex="0" aria-expanded="false" aria-labelledby="cityname" style="width: 200px">Pick</div>
    <div id="cover" hidden></div><div id="panel" role="listbox" hidden><div role="option">Rome</div><div role="option">Oslo</div></div>
    <div id="row"><div id="tabs" role="tablist">${Array.from({ length: 12 }, (_, i) => `<button role="tab" id="t${i}" onclick="out.textContent = this.textContent + '.'">Part ${i + 1}</button>`).join('')}</div></div>
    ${Array.from({ length: 12 }, (_, i) => `<div role="tabpanel" id="p${i}" aria-labelledby="t${i}" style="height: 1px">${i ? '' : 'Hello'}</div>`).join('')}<script>
    const out = document.getElementById('out');
    const tag = document.getElementById('tag');
    document.getElementById('tagname').onclick = (e) => (e.preventDefault(), document.getElementById('chip').focus());
    tag.onkeydown = (e) => {
      if (e.key === 'Backspace' && !tag.value) document.getElementById('chip').focus();
    };
    tag.oninput = () => (out.textContent = 'Tag ' + tag.value);
    const city = document.getElementById('city');
    const panel = document.getElementById('panel');
    const cover = document.getElementById('cover');
    let taken = true;
    city.onclick = () => {
      city.ariaExpanded = 'true';
      cover.hidden = panel.hidden = taken = false;
    };
    panel.onclick = (e) => {
      if (taken) return;
      taken = true;
      out.textContent = 'To ' + e.target.textContent;
      setTimeout(() => (city.ariaExpanded = 'false'), 60);
      setTimeout(() => (cover.hidden = panel.hidden = true), 200);
    };</script>`),
  '/drawn-lists': html(`<p id="out">None</p><p>Rome</p><label for="city">City</label><button id="city" role="combobox" aria-expanded="false" onclick="show(this, ['Oslo', 'Rome', 'Lima'], 1)">Oslo</button>
    <br><label id="yearname">Year</label><div role="button" tabindex="0" aria-haspopup="listbox" aria-labelledby="yearname" onclick="show(this, Array.from({ length: 200 }, (_, i) => String(1900 + i)), 0)">Pick</div>
    <br><button onclick="out.textContent = 'Paid'">Pay</button><script>
      const show = (from, all, off) => setTimeout(() => {
        document.querySelector('ul')?.remove();
        const list = document.createElement('ul');
        list.style = 'position:fixed;top:200px;left:0;margin:0;padding:0;width:200px;background:#eee;height:160px;overflow:hidden';
        let first = 0;
        const draw = () => list.replaceChildren(...all.slice(first, first + 8).map((text, i) => {
          const row = document.createElement('li');
          row.textContent = text;
          row.style.height = '20px';
          if (all.length < 8) row.setAttribute('role', 'option');
          if (text === 'Lima') row.setAttribute('aria-disabled', 'true');
          row.onclick = () => { from.textContent = text; out.textContent = 'Chose ' + text; list.remove(); };
          return row;
        }));
        onkeydown = (e) => { if (e.key === 'ArrowDown' && first < all.length - 8) { first++; draw(); } };
        draw();
        document.body.append(list);
      }, 200);
    </script>`),
  // Sliders as component libraries draw them: moved by keys, one of them from right to left, and without the focus after a click.
  '/drawn-sliders': html(`<style>[role=slider] { width: 20px; height: 20px; margin: 10px; background: #00f }</style><p id="out">None</p>
    <div role="slider" tabindex="0" aria-label="Volume" aria-valuemin="0" aria-valuemax="100" aria-valuenow="20" data-step="1"></div>
    <div role="slider" tabindex="0" aria-label="Zoom" aria-valuemin="0" aria-valuemax="3" aria-valuenow="1" data-step="0.1"></div>
    <div role="slider" tabindex="0" aria-label="Seats" aria-valuemin="0" aria-valuemax="50" aria-valuenow="10" data-step="-5"></div>
    <script>for (const el of document.querySelectorAll('[role=slider]')) {
      el.onmousedown = (e) => e.preventDefault();
      el.onkeydown = (e) => {
        const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key] * el.dataset.step;
        const now = Math.min(Math.max(Math.round((+el.ariaValueNow + by) * 10) / 10, 0), el.ariaValueMax);
        el.setAttribute('aria-valuenow', now);
        out.textContent = el.ariaLabel + ' ' + now + '.';
      };
    }</script>`),
  // Labels that nobody tied to their fields, and a box that tells only scripts whether it is checked.
  '/untied': html(`<div><label>Name</label></div><div><input oninput="out.textContent = 'Hello ' + value"></div><div><label>City</label></div><select onchange="out.textContent = 'To ' + value"><option>Oslo<option>Rome</select>
    <p><label for="own">Wifi</label><x-switch id="own"></x-switch></p><p id="out">None</p><script>
    customElements.define('x-switch', class extends HTMLElement { static formAssociated = true; checked = false; constructor() { super(); this.attachInternals(); this.onclick = () => (this.checked = !this.checked); } });</script>`),
  // Monaco, Ace, CodeMirror 5 and xterm.js type into a field that nobody sees.
  '/hidden-editor': html(`<style>.ed { position: relative; width: 250px; height: 60px; margin: 8px 0 } .ed textarea { position: absolute; border: 0; padding: 0 }</style><p id="out">None</p>
    <div class="ed"><textarea aria-label="Dot" style="width:1px;height:1px"></textarea><div>first text</div></div>
    <div class="ed"><textarea aria-label="Clear" style="opacity:0;width:20px;height:20px"></textarea><div>second text</div></div>
    <div class="ed"><div style="overflow:hidden;position:relative;width:3px;height:0"><textarea aria-label="Cut" style="width:900px;height:20px"></textarea></div><div>third text</div></div>
    <div class="ed"><div style="position:absolute;top:0;opacity:0"><textarea aria-label="Away" style="left:-9999px;width:0;height:0"></textarea></div><div>fourth text</div></div>
    <form><p>Your order</p><textarea aria-label="Trap" style="opacity:0"></textarea></form>
    <script>
      for (const ed of document.querySelectorAll('.ed')) {
        const field = ed.querySelector('textarea');
        ed.onmousedown = (e) => { e.preventDefault(); field.focus({ preventScroll: true }); };
        field.oninput = () => (out.textContent = field.ariaLabel + ' got ' + field.value);
      }
    </script>`),
  // Things that take taps only after 700 ms. Until then a tap goes to what lies around them, or to a label without a field.
  '/opening': html(`<style>.new { pointer-events: none } button { display: block }</style><p id="out">None</p>
    <button onclick="menu.hidden = false; wake(menu)">Menu</button><button onclick="late.hidden = false; wake(late)">Attach</button><button onclick="unborn.hidden = false; setTimeout(() => (unborn.innerHTML += '<input type=file id=soon hidden onchange=sent(this)>'), 700)">Attach again</button>
    <div id="menu" role="listbox" class="new" hidden><div role="option" onclick="out.textContent = 'City Oslo'; menu.hidden = true" style="width:200px;height:40px">Oslo</div></div>
    <div id="late" class="new" hidden><label for="file">Browse</label><input type="file" id="file" hidden onchange="sent(this)"></div>
    <div id="unborn" hidden><label for="soon">Pick</label></div>
    <script>
      const wake = (el) => setTimeout(() => (el.className = ''), 700);
      const sent = (field) => (out.textContent = 'Sent ' + field.files[0].name);
      onclick = (e) => { if (e.target === document.body || e.target === document.documentElement) menu.hidden = true; };
    </script>`),
  '/files': html(`<button onclick="photo.click()">Choose photo</button><input type="file" id="photo" style="display:none" onchange="out.textContent = 'Got ' + this.files[0].name">
    <input type="file" id="shots" aria-label="Shots" accept="image/*,.pdf"><input type="file" id="plain" onchange="out.textContent = 'Plain ' + this.files[0].name"><input type="file" id="many" multiple onchange="out.textContent = 'Many ' + [...this.files].map((f) => f.name)"><p id="out"></p><button>Nothing</button><div id="zone" style="height:40px">Drop files here</div>
    <iframe style="width:250px;height:60px" srcdoc="<p id=zone2>Drop in here</p><script>ondragover = (e) => e.preventDefault(); ondrop = (e) => (zone2.textContent = 'Inside ' + e.dataTransfer.files[0].name)</script>"></iframe><script>
    zone.ondragover = (e) => e.preventDefault();
    zone.ondrop = async (e) => { e.preventDefault(); const [file] = e.dataTransfer.files; out.textContent = 'Dropped ' + e.dataTransfer.files.length + ' ' + file.type + ' ' + (await file.text()).includes('open-simulator'); };
  </script>`),
  '/map': html(`<p id="out">Nowhere</p><button onclick="navigator.geolocation.watchPosition((p) => (out.textContent = 'At ' + p.coords.latitude + ' ' + p.coords.longitude), (e) => (out.textContent = 'Refused'))">Find me</button>`),
  '/reach': html(`<p id="net"></p><p id="out"></p><button onclick="out.textContent = ''; fetch('/stuck').then(() => (out.textContent = 'Loaded'), () => (out.textContent = 'Not loaded'))">Load</button><script>
    addEventListener('offline', () => (net.textContent = 'No connection')); addEventListener('online', () => (net.textContent = 'Connected'));
  </script>`),
  '/speed': html(`<button onclick="load()">Load</button><p id="out"></p><a href="/speed" target="_blank">New tab</a><script>async function load() {
    out.textContent = 'Loading'; const start = performance.now();
    try { const first = await fetch('/big'); const begun = performance.now(); await first.text(); out.textContent = 'Took ' + Math.round(begun - start) + ' and ' + Math.round(performance.now() - begun) + ' ms'; } catch { out.textContent = 'Failed'; }
  }</script>`),
  '/gone': html('Not here'),
  ...Object.fromEntries([1, 2, 3].map((n) => [`/step${n}?`, html(`<p>Page ${n}</p><form action="/step${n + 1}"><input placeholder="Name"><button>Go on</button></form><a href="/late">Skip</a>`)])),
  // Fields that take the focus a moment after a tap, on this page or the next, and boxes for one digit each.
  '/focus': html(`<button onclick="setTimeout(() => { box.hidden = false; wanted.focus() }, 400)">Search</button><div id="box" hidden><input id="wanted" oninput="out.textContent = 'Found ' + this.value"></div>
    <form action="/focused"><button>Log in</button></form>${[1, 2, 3, 4].map((n) => `<input aria-label="Digit ${n}" maxlength="1" size="1" class="digit" oninput="setTimeout(() => { this.nextElementSibling.focus?.(); out.textContent = 'Code ' + [...document.querySelectorAll('.digit')].map((e) => e.value).join('') }, 50)">`).join('')}<p id="out"></p>`),
  '/focused?': html(`<input autofocus oninput="out.textContent = 'User ' + this.value"><p id="out"></p>`),
  '/places': html(`<select aria-label="Country" onchange="city.replaceChildren(); city.disabled = true; setTimeout(() => { city.replaceChildren(new Option('Pick'), new Option('Jakarta')); city.disabled = false }, 700)"><option>None</option><option>Indonesia</option></select>
    <select id="city" aria-label="City" disabled onchange="out.textContent = 'Off to ' + this.value"></select><p id="out"></p>`),
  // A list without end, whose server takes its time.
  '/endless': html(`<input type="range" min="0" max="10" value="2" aria-label="Volume" oninput="out.textContent = 'Volume at ' + this.value"><p id="out"></p><div id="rows"></div><script>
    let count = 0; let asking = false; const add = () => { for (let i = 0; i < 40; i++) rows.append(Object.assign(document.createElement('p'), { textContent: 'Row ' + ++count })) }; add();
    onscroll = async () => { if (asking || count > 80 || innerHeight + scrollY < document.body.scrollHeight - 50) return; asking = true; await fetch('/more'); add(); asking = false }
  </script>`),
  '/inert': html(`<div inert><button>Save</button><button>Delete</button></div><button onclick="out.textContent = 'Saved'">Save</button><p id="out"></p>`),
  '/faded': html(`<style>.off { pointer-events: none; opacity: .6 }</style><button class="off">Save</button><a href="/late" class="off">Delete</a><p></p><button onclick="out.textContent = 'Saved'">Save</button><p id="out"></p>`),
  // As lists with thousands of rows do it. Nothing outside the list scrolls.
  '/window': html(`<div id="list" style="height: 180px; overflow: auto; position: relative"><div style="height: 4000px"></div></div><p id="out"></p><script>
    const draw = () => { list.querySelectorAll('button').forEach((b) => b.remove()); const top = Math.floor(list.scrollTop / 40);
      for (let i = top; i < Math.min(top + 6, 100); i++) list.append(Object.assign(document.createElement('button'), { textContent: 'Entry ' + (i + 1), style: 'position: absolute; left: 0; height: 40px; top: ' + i * 40 + 'px', onclick: () => { out.textContent = 'Chose ' + (i + 1) } })) };
    list.onscroll = draw; draw();
  </script>`),
  '/labels': html(`<style>td::before { content: attr(data-label) ': ' } td::after { content: 'Only on hover'; opacity: 0 }</style><table><tr><td data-label="Price">49 dollars</td><td data-label="Checked"><b>Today</b></td><td><i>Plain</i></td></tr></table>`),
  '/controls': html(`<label><input type="checkbox" onchange="setTimeout(() => { late.disabled = false }, 500)"> <span>Newsletter</span></label>
    <input type="checkbox" id="terms" checked><label for="terms">Terms</label><button id="late" disabled>Send</button><p>Plain words</p>
    <button aria-expanded="false" onclick="this.ariaExpanded = 'true'">Details</button><nav><a href="#home" aria-current="page">Home</a><a href="#shop">Shop</a><a href="#today" aria-current="date">Today</a></nav><div role="tablist"><button role="tab" aria-selected="true">Day</button><button role="tab" aria-selected="false">Week</button></div>`),
  '/count': html(`<p id="out"></p><script>name = Number(name) + 1; out.textContent = 'Load ' + name</script>`),
  '/leaves': html('<a href="/late" target="_blank">Slow tab</a>'),
  '/late': html(`<p>Came late</p><button onclick="this.textContent = 'Bought here'">Buy</button>`),
  '/shop': html(`<a href="/late" target="_blank">Details</a><button onclick="this.textContent = 'Bought there'">Buy</button>`),
  '/stays': html('<button onclick="window.open(`/late`)">Own tab</button>'),
  '/wishes': html(`<p id="out"></p><a href="/wishes" target="_blank">Another</a><script>
    const wishes = { calm: '(prefers-reduced-motion: reduce)', strong: '(prefers-contrast: more)', forced: '(forced-colors: active)' };
    setInterval(() => (out.textContent = 'Wants ' + (Object.keys(wishes).filter((name) => matchMedia(wishes[name]).matches).join(' and ') || 'nothing')), 50);
  </script>`),
  '/theme': html(`<p id="out"></p><a href="/theme" target="_blank">Another</a><script>
    const query = matchMedia('(prefers-color-scheme: dark)'); const show = () => (out.textContent = query.matches ? 'It is dark' : 'It is light'); query.onchange = show; show();
  </script>`),
  // A dialog that is opened and closed again and again, and what is done with it each time.
  ...Object.fromEntries(
    Object.entries({
      'lets-go': "const f = () => {}; addEventListener('resize', f); console.log(box, { box }); gone = () => removeEventListener('resize', f)",
      'keeps-dialog': 'kept.push(box)',
      'keeps-listener': "addEventListener('resize', () => {})",
      'keeps-data': 'kept.push(Array.from({ length: 20_000 }, (_, i) => ({ i })))',
      'gets-longer': "document.body.append(document.createElement('hr'))",
    }).map(([name, work]) => [
      `/${name}`,
      html(`<button onclick="show()">Show</button><div id="place"></div><a href="/lets-go">Leave</a><script>
        const kept = [];
        function show() {
          let gone = () => {};
          const box = document.createElement('div');
          box.className = 'dialog wide';
          box.innerHTML = '<p>Hello</p><button>Close</button>';
          place.append(box);
          ${work};
          box.lastChild.onclick = () => { box.remove(); gone(); };
        }</script>`),
    ]),
  ),
  '/large-text': html('<p style="width: 300px; background: #eee">Total 12,000</p><a href="/roomier" target="_blank">More</a>'),
  '/roomier': html('<p>More of it</p>'),
  '/turn': html(`<p>Turn it</p><script src="/soon"></script><a href="/turn" target="_blank">Another</a><p id="out"></p><script>
    const wide = matchMedia('(orientation: landscape)'); const show = () => (out.textContent = wide.matches ? 'It is wide' : 'It is tall'); wide.onchange = show; show();
  </script><button style="position:fixed;right:0;bottom:0" onclick="this.textContent = 'Reached'">Corner</button>`),
  // The title and the button of a page often have the same words. The title is the smaller one here.
  '/login': html(`<div style="display: flex; flex-direction: column; align-items: center"><h1 style="font-size: 16px">Log in</h1>
    <button id="go" disabled style="width: 100%; height: 48px" onclick="out.textContent = 'Welcome'">Log in</button>
    <span>Cart</span><div style="width: 100%; height: 48px; cursor: pointer" onclick="out.textContent = 'Paid'">Cart</div>
    <span>Milk</span><div draggable="true" style="width: 100%; height: 48px" ondragstart="event.dataTransfer.setData('text', 'milk')">Milk</div>
    <div style="width: 100%; height: 48px" ondragover="event.preventDefault()" ondrop="out.textContent = 'Packed'">Bag</div>
    <input type="range" min="0" max="10" value="2" aria-label="Eggs" oninput="out.textContent = this.value + ' eggs'"><p id="out"></p></div>
    <script>setTimeout(() => (go.disabled = false), 700)</script>`),
  '/into': html(`<h1 style="font-size: 12px; display: inline">Name</h1><br><label>Name <input id="n" value="Old"></label><p>Plain</p>
    <button onclick="out.textContent = 'wrong'">City</button><input aria-label="City" id="c"><div>Zip</div><div><input id="z"></div>
    <button onclick="out.textContent = 'wrong'">Land</button><span>Land</span> <select id="l"><option>Peru<option>Chad</select>
    <div>Floor<br><input id="f"></div><label>Volume <input type="range" max="10" id="v"></label><label>Tint <input type="color" id="t"></label>
    <button onclick="setTimeout(() => { late.hidden = false; late.focus() }, 300)">Search</button><input id="late" hidden>
    <button onclick="out.textContent = [n, late, c, z, l, v, t, f].map((e) => e.value).join(', ')">Done</button><p id="out"></p>`),
  '/below': html(`<p>Top</p><div style="height: 100px; overflow: auto">${Array.from({ length: 50 }, (_, i) => `<p>Row ${i}</p>`).join('')}</div>
    <div style="height: 0; overflow: hidden"><p>Closed</p></div><div style="height: 3000px"></div><button>Send</button>`),
  '/chips': html(`<div style="display:flex;overflow-x:auto">${Array.from({ length: 30 }, (_, i) => `<button style="flex:none;width:120px" onclick="out.textContent = 'Took ${i}'">Chip ${i}</button>`).join('')}</div><p id="out"></p>`),
  '/share': html(`<p id="can">No menu</p><button onclick="go({ title: 'Tea', text: 'For Ann', url: '/tea?for=2' })">Share</button><button onclick="go({ files: [new File(['x'], 'cup.png')] })">Photo</button><p id="out"></p><script>
    const go = (data) => navigator.share(data).then(() => (out.textContent = 'Shared it'), (err) => (out.textContent = err.name));
    if (navigator.share) {
      const yes = (data) => (navigator.canShare(data) ? 'yes' : 'no');
      can.textContent = 'files ' + yes({ files: [new File(['x'], 'cup.png')] }) + ', nothing ' + yes({}) + ', call ' + yes({ url: 'tel:1' });
      go({ text: 'Too early' });
    }</script>`),
  '/drawn': html(`<p id="out">-</p>
    <select multiple style="position:absolute;width:1px;height:1px;padding:0;border:0;overflow:hidden"><option>Rome</select><p><input type="search" aria-label="Search" placeholder="Cities" oninput="out.textContent = '1 ' + this.value"></p>
    <p><span contenteditable role="textbox" aria-label="Tags input field" aria-placeholder="Add tags" style="display:inline-block;width:200px" oninput="out.textContent = '2 ' + this.textContent.replace(/\\W/g, '')">&#8203;</span></p>
    <div style="width:40px;height:20px;background:#ccc" onclick="const box = this.firstElementChild; box.checked = !box.checked; out.textContent = '3 ' + (box.checked ? 'on' : 'off')"><input type="checkbox" role="switch" aria-label="Alerts" style="position:absolute;margin:0;width:0;height:0;opacity:0"></div>
    <div style="width:40px;height:20px"><input type="checkbox" aria-label="Secret" style="display:none"></div>
    <div style="position:relative;height:40px"><label for="street" style="position:absolute;left:9px;top:9px">Street</label><div style="position:absolute;inset:0"><input id="street" style="width:100%;height:100%;background:none" oninput="out.textContent = '4 ' + this.value"></div></div>`),
  '/words-first': html(`<div id="row"><label for="note" style="display: inline-block; width: 120px">Run note</label><div style="display: inline-block; width: 200px"><div id="shown" tabindex="0"><p>Add a note...</p></div><textarea id="note" hidden></textarea></div></div><p id="out">Nothing yet</p>
    <script>shown.onclick = () => requestAnimationFrame(() => { shown.hidden = true; note.hidden = false; note.focus(); }); note.onblur = () => { note.hidden = true; shown.hidden = false; shown.firstChild.textContent = note.value || 'Add a note...'; out.textContent = 'Kept ' + note.value; };</script>`),
  '/late-options': html(`<label for="author">Author:</label><div><select id="author" style="position: absolute; width: 1px; height: 1px; clip: rect(0 0 0 0); border: 0; padding: 0; overflow: hidden"><option value=""></option></select><span id="stand-in"><span id="box" role="combobox" aria-expanded="false" tabindex="0" style="display: inline-block; width: 200px; height: 28px; border: 1px solid"></span></span></div><p id="out">Nobody</p>
    <script>box.onclick = () => { box.ariaExpanded = 'true'; setTimeout(() => { const list = document.body.appendChild(document.createElement('ul')); list.role = 'listbox'; for (const name of ['Ann Lee', 'Bob Ray']) { const row = list.appendChild(document.createElement('li')); row.role = 'option'; row.textContent = name; row.onclick = () => { author.add(new Option(name, name, true, true)); box.textContent = name; box.ariaExpanded = 'false'; out.textContent = 'By ' + author.value; list.remove(); }; } }, 400); };</script>`),
  '/editors': html(`<style>.bar { height: 34px } .bar i { border-left: 1px solid } .holds { border: 1px solid; position: relative } iframe { width: 300px; height: 60px; border: 0 }</style>
    <p>Story</p><div class="holds"><div role="menubar" class="bar"><button>File</button><button>View</button></div><div role="toolbar" class="bar"><button>Bold</button><i>|</i><button>Italic</button></div><div id="story" contenteditable="true" role="textbox" aria-label="Rich Text Editor" style="min-height: 30px"></div></div>
    <p>Letter</p><div class="holds"><div class="bar"><button>Bold</button><button>Italic</button><button>List</button></div><iframe id="letter" srcdoc="<body contenteditable=true><p><br></p></body>"></iframe></div>
    <p>Code</p><div class="holds"><div class="bar"><button>Bold</button><button>Italic</button><button>List</button></div><div onclick="code.focus()" style="position: relative; height: 40px"><div style="position: absolute; overflow: hidden; width: 3px; height: 0"><textarea id="code" style="position: absolute; width: 900px; height: 1em; border: 0; padding: 0"></textarea></div></div></div>
    <p>Tasks</p><div class="bar"><button>Copy</button><button>Move</button><button>Close</button></div><p>Or say why</p><textarea></textarea>
    <p id="out" onclick="this.textContent = [story.innerText, letter.contentDocument.body.innerText, code.value].map((t) => t.trim()).join('/')">Nothing yet</p>`),
  '/bar-below': html(`<div style="height: calc(100vh - 80px)">Top of the form</div><button onclick="out.textContent += ' day'" style="display: block; height: 40px">Day</button><input aria-label="Place" style="display: block; height: 30px; margin: 0"><div style="height: 1500px"></div><p id="out" style="position: fixed; top: 0; left: 50%; margin: 0">Seen</p>
<div style="position: fixed; left: 0; bottom: 0; width: 100%; height: 90px; background: white"><button onclick="out.textContent += ' created'" style="width: 100%; height: 90px">Create</button></div>`),
  '/sliding-sheet': html(`<span id="flags">Flags</span><div role="button" tabindex="0" aria-haspopup="dialog" aria-labelledby="flags" onclick="sheet.style.display = 'block'; sheet.offsetTop; sheet.style.transform = 'none'" style="width: 200px; height: 32px; border: 1px solid"></div><p id="out">Seen</p>
<div id="sheet" role="dialog" aria-labelledby="flags" style="display: none; position: fixed; left: 0; bottom: 0; width: 100%; height: 60%; background: #eee; transform: translateY(100%); transition: transform .4s"><input type="search" role="combobox" aria-expanded="true" aria-controls="flag-list" aria-labelledby="flags"><div id="flag-list" role="listbox"><div role="option">Hot</div><div role="option">New</div></div></div>
<script>document.querySelectorAll('[role=option]').forEach((o) => o.onclick = () => { out.textContent += ' ' + o.textContent; sheet.style.transform = 'translateY(100%)'; setTimeout(() => sheet.style.display = 'none', 400); });</script>`),
  '/hidden-twin': html(`<div aria-hidden="true" style="position: fixed; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)"><label><select><option>Contains</option><option>Starts with</option></select></label></div>
<button aria-haspopup="listbox" onclick="kinds.hidden = false">Contains</button><div id="kinds" role="listbox" hidden><div role="option" onclick="out.textContent = 'By start'; kinds.hidden = true">Starts with</div></div><p id="out">Seen</p>`),
  '/drawer': html(`<div style="padding: 60px 20px"><label for="title">Title</label><br><input id="title" style="width: 200px"></div><p id="out" style="margin-top: 200px">Seen</p>
<div role="dialog" aria-label="New tag" style="position: fixed; left: 10px; top: 0; right: 0; height: 200px; background: white"><div style="position: absolute; left: 0; right: 0; top: 60px; height: 70px"><label for="gone" style="display: block; height: 44px">Name</label><input style="width: 200px" oninput="out.textContent = 'Tag ' + this.value"></div></div>`),
  '/class-tabs': html(`<div><button class="tab tab--active" onclick="choose(this)">Content</button><button class="tab" onclick="choose(this)">Details</button></div>
<ul><li class="item is-current"><a href="#one">Overview</a></li><li class="item"><a href="#two">History</a></li></ul>
<p><button class="Tab_active__x1Y2z">Weeks</button><button class="Tab_active__x1Y2z">Months</button></p>
<p><button class="btn-interactive">Save</button><button class="btn">Discard</button></p>
<div role="menu"><button class="active">Copy</button><button>Paste</button></div>
<script>const choose = (b) => { document.querySelector('.tab--active').classList.remove('tab--active'); b.classList.add('tab--active'); };</script>`),
  '/draw-board': html(`<div style="width: 300px; height: 300px; touch-action: none; background: #eee"><div id="board" style="height: 300px"></div></div><p id="out">Nothing drawn</p>
<script>let from, held; board.onpointerdown = (e) => { board.setPointerCapture(e.pointerId); from = e; held = e.pointerType === 'touch' && setTimeout(() => { from = undefined; }, 500); };
board.onpointermove = () => clearTimeout(held); board.onpointerup = (e) => { if (from) out.textContent = 'Drew ' + Math.round(e.x - from.x) + ' by ' + Math.round(e.y - from.y); };</script>`),
  '/tall-cell': html(`<div style="height: 200px; overflow: auto"><div role="grid"><div role="row"><div role="gridcell" id="day" style="height: 1500px; position: relative" onclick="out.textContent = 'Empty hour'"><b style="position: absolute; top: 20px">Breakfast</b><button style="position: absolute; top: 900px" onclick="out.textContent = 'Opened'; event.stopPropagation()">Lunch</button></div></div></div></div><p id="out">Seen</p>`),
  '/tool-keys': html(`<label title="Rectangle - R or 2" style="display: inline-block; width: 40px"><input type="radio" name="tool" aria-label="Rectangle" style="opacity: 0; position: absolute" onchange="out.textContent = 'Rectangle'"><span>2</span></label><button title="Close the panel" onclick="out.textContent = 'Closed'">x</button><button title="Goes back one step">Undo</button><p id="out">Seen</p>`),
  '/moving-label': html(`<div style="position: relative; height: 60px"><input id="size" style="width: 300px; height: 48px; padding: 0; border: 1px solid"><label id="tag" for="size" style="position: absolute; left: 12px; top: 4px">Size</label></div><p id="out">Nothing yet</p>
    <script>size.onblur = () => { tag.style.pointerEvents = 'none'; }; size.onfocus = () => { tag.style.pointerEvents = 'auto'; }; size.oninput = () => { out.textContent = 'Size ' + size.value + ' now'; }; size.focus();</script>`),
  '/moment': html(`<button onclick="setTimeout(() => { q.hidden = false; q.focus(); }, 300)">Find</button><input id="q" value="tea" hidden onkeydown="if (event.key === 'Enter') out.textContent = 'Found ' + this.value">
    <button onclick="setTimeout(() => ask.showModal(), 300)">Ask</button><dialog id="ask" onclose="out.textContent = 'Asked'">Sure?</dialog>
    <button onclick="cover.hidden = false; setTimeout(() => (cover.hidden = true), 900)">Load</button><button onclick="cover.hidden = false">Block</button>
    <p><label>City <select onchange="out.textContent = 'Chose ' + this.value"><option>Rome<option>Oslo</select></label></p><p id="out"></p>
    <div id="cover" hidden style="position:fixed;inset:0;background:#fff9">Wait</div>`),
  '/send': html(`<form action="/sent" method="post" accept-charset="utf-8"><label>Name <input name="who"></label><input type="hidden" name="n" value="2"><button>Send</button></form>
    <form action="/sent" method="post" enctype="multipart/form-data"><input type="hidden" name="note" value="two words"><input type="file" name="photo"><button>Attach</button></form>
    <button onclick="fetch('/api/cart?from=page', { method: 'POST', body: JSON.stringify({ items: [{ id: 7, qty: 2 }, { id: 8 }], ok: true }) }).catch(() => {})">Add</button>`),
  // Put together here, so that nobody takes them for real keys.
  '/leaky': html(`<p id="out">Shop</p><script src="/leaky.js?v=1"></script><script>fetch('/settings.json').then((r) => r.json()).then((s) => (out.textContent = s.db))</script>`),
  '/leaky.js?v=1': `const env = { VITE_STRIPE_KEY: "sk_${'live'}_aB3dE5gH7jK9mN1pQ2rS4tU6" };`,
  '/settings.json': JSON.stringify({ db: 'postgres://shop:V3ry-l0ng@db.shop.example/main' }),
  '/moves': html(`<button onclick="history.pushState({}, '', '/gone'); out.textContent = 'Order 7'">Order</button><p id="out">Start</p><p id="n"></p><script>n.textContent = 'Load ' + (sessionStorage.n = Number(sessionStorage.n ?? 0) + 1)</script>`),
  '/linked': html(`<a href="/sent">Fine</a> <a href="/gone">Old offer</a> <a href="/logout">Bye</a> <a href="#prices">Prices</a> <a href="#top">Top</a> <a href="#/shop">Shop</a> <a href="mailto:a@shop.example">Mail</a>
<nav style="display:none"><a href="http://127.0.0.1:1/x"><img alt="Partner"></a></nav><h2 id="tea time">Tea</h2><a href="#tea%20time">Tea</a><x-links></x-links>
<script>customElements.define('x-links', class extends HTMLElement { connectedCallback() { this.attachShadow({ mode: 'open' }).innerHTML = '<a href="/api/none">Inner</a><a href="#in">In</a><p id="in">Here</p>'; } })</script>`),
  '/shared': html('<title>Tea &amp; more</title><meta name="description" content="Fresh tea"><meta property="og:image" content="https://shop.example/card.png?v=2"><p>Tea</p>'),
  '/half-shared': html(`<title>Vite + React</title><script>document.head.insertAdjacentHTML('beforeend', '<meta property="og:description" content="Late">')</script><meta property="og:image" content="/card.png">`),
  '/sent': html('<p>Got it</p>'),
  '/stuck': html('<p>Short page</p>'),
  '/far': html('<p>Start</p><div style="height: 20000px"></div><p>The far end</p>'),
});

let http;
let base;
before(async () => {
  const answer = (req, res) => res.writeHead(req.url === '/gone' ? 404 : req.url.startsWith('/api') ? 500 : 200, { 'content-type': 'text/html' }).end(pages(http.address().port)[req.url] ?? '');
  const files = { 'list.csv': 'Ada\nZoë\n', 'excel.csv': Buffer.from('Zoë', 'utf16le'), 'none.csv': '', 'half.csv': 'Ada' };
  http = createServer((req, res) => {
    const name = req.url.match(/^\/file\/(.*)/)?.[1];
    if (req.url === '/card.png?v=2') return void res.writeHead(200, { 'content-type': 'image/png' }).end(CARD);
    if (req.url === '/members') return void res.writeHead(...(req.headers.cookie ? [200, { 'content-type': 'text/html' }] : [302, { location: '/sent' }])).end('<title>Members</title>');
    if (req.url === '/soon') return void setTimeout(() => res.end(), 30);
    if (req.url === '/focused?') return void setTimeout(answer, 300, req, res);
    if (req.url.startsWith('/wake.js')) {
      return void setTimeout(() => {
        res.writeHead(200, { 'content-type': 'text/javascript' });
        res.end("buy.onclick = () => (out.textContent = 'Bought'); shop.onclick = (e) => { e.preventDefault(); out.textContent = 'Shop'; }; city.onchange = () => (out.textContent = city.value);");
      }, 1_000);
    }
    if (req.url === '/worker.js') return void res.writeHead(200, { 'content-type': 'text/javascript' }).end('onconnect = () => {};');
    if (req.url === '/big') return void res.writeHead(200, { 'content-type': 'text/plain' }).end('x'.repeat(180_000));
    if (req.url === '/more') return void setTimeout(() => res.end(), 2_500);
    if (req.url === '/late') return void setTimeout(answer, 400, req, res);
    if (!name) return void answer(req, res);
    const half = name === 'half.csv';
    res.writeHead(200, { 'content-disposition': `attachment; filename=${name}`, ...(half && { 'content-length': 100 }) });
    if (!half) return void res.end(files[name]);
    res.write(files[name]);
    setTimeout(() => res.destroy(), 200);
  });
  await new Promise((resolve) => http.listen(0, resolve));
  base = `http://127.0.0.1:${http.address().port}`;
});
after(() => http.close());

// Files are tested side by side, so four of them share these tests: this one and web-page-2.test.js for a computer, page-phone.test.js and
// page-phone-2.test.js for a phone. Each takes every second test.
const [part, parts] = (process.env.OPEN_SIMULATOR_TEST_PAGES_PART ?? '1/2').split('/').map(Number);
for (const device of [process.env.OPEN_SIMULATOR_TEST_PAGES_ON ?? 'Desktop Chrome']) {
  test(`${device} shows and scrolls what a person can`, async (all) => {
    let count = 0;
    const t = { test: (...args) => (count++ % parts === part - 1 ? all.test(...args) : undefined) };
    const driver = await createDriver('browser', { device });
    const run = (step) => runStep(driver, normalizeStep(step));
    const see = (text) => run({ assertVisible: { text, timeout: 3000 } });
    const texts = async () => (await driver.elements()).map((e) => e.text);
    try {
      await t.test('web components', async () => {
        await run({ open: `${base}/component` });
        await see('Slotted');
        await run({ tap: { text: 'Buy', exact: true, timeout: 3000 } });
        await see('Bought');
      });
      await t.test('frames inside frames, from another site', async () => {
        await run({ open: `${base}/frame` });
        await run({ tap: { text: 'Pay', exact: true, timeout: 3000 } });
        await see('Paid');
        assert.equal(await driver.page.frames()[1].evaluate(() => innerWidth), 300, 'the frame knows its own size');
        assert.ok(!(await texts()).some((s) => /Tracker|Fine print/.test(s)), 'only what shows is listed');
      });
      await t.test('a frame behind something is covered', async () => {
        await run({ open: `${base}/covered` });
        await assert.rejects(run({ tap: { text: 'Pay', exact: true, timeout: 600 } }), /covered by div#wall/);
      });
      await t.test('a list that scrolls by itself', async () => {
        await run({ open: `${base}/list` });
        await driver.page.evaluate(() => (document.querySelector('main').style.height = `${innerHeight - 50}px`));
        await see('Row 1');
        assert.ok(!(await texts()).includes('Row 60'), 'rows below the list are not on screen');
        assert.deepEqual(await run({ swipe: 'up' }), {});
        await see('Top bar');
        await run({ assertNotVisible: { text: 'Row 1', exact: true, timeout: 0 } });
        await run({ swipe: 'down' });
        await see('Row 1');
      });
      await t.test('what a scrolling area cuts off, and what escapes it', async () => {
        await run({ open: `${base}/escape` });
        const seen = await texts();
        assert.deepEqual(seen.filter(Boolean), ['Toast', 'Menu']);
      });
      await t.test('scrolling to an element, also while more loads', async () => {
        await run({ open: `${base}/feed` });
        await driver.page.evaluate(() => (document.querySelector('main').style.height = `${innerHeight}px`));
        assert.match((await run({ scrollTo: 'Post 60' })).text, /^found after \d+ swipes$/);
        await see('Post 60');
        assert.match((await run({ scrollTo: { text: 'Post 1', exact: true, direction: 'down' } })).text, /found after/);
        assert.equal((await run({ scrollTo: 'Post 2' })).text, 'already on screen');
        await run({ open: `${base}/stuck` });
        await assert.rejects(run({ scrollTo: 'Missing' }), /"Missing" not found after 2 swipes, at the end\..* Visible: Short page/);
      });
      await t.test('dialogs and errors that a screenshot does not show', async () => {
        const outDir = await mkdtemp(join(tmpdir(), 'os-page-'));
        const { steps } = await runFlow(driver, parseFlow([{ open: `${base}/ask` }, { tap: 'Delete' }, { tap: 'Kept' }, { dialog: 'accept' }, { tap: 'Kept' }, { tap: 'Deleted' }, { tap: 'Break' }, { wait: 100 }, { open: `${base}/gone` }]), { outDir });
        assert.ok(steps.every((s) => s.ok), JSON.stringify(steps));
        const notes = steps.map((s) => s.notes?.join());
        assert.equal(notes[1], 'the page showed the confirm "Delete Ada?", answered with dismiss');
        assert.equal(notes[4], 'the page showed the confirm "Delete Ada?", answered with accept');
        assert.match(`${notes[6]}${notes[7]}`, /error in the page: lost is not defined/);
        assert.equal(notes[8], 'the server answered 404 Not Found');
        assert.match(await readFile(join(outDir, 'index.html'), 'utf8'), /Note: the page showed the confirm/);
        assert.equal(driver.takeNotes().length, 0);
        await assert.rejects(run({ open: 'http://127.0.0.1:1/' }), (err) => !/Call log|\u001b/.test(err.message));
      });
      await t.test('replacing text and choosing from a list', async () => {
        await run({ open: `${base}/form` });
        await assert.rejects(run('clear'), /no text field is selected/);
        await run({ tap: { id: 'name' } });
        await run('clear');
        await run({ type: 'New' });
        assert.equal(await driver.page.inputValue('#name'), 'New');
        assert.equal((await driver.elements()).find((e) => e.id === 'country').text, 'Pick one', 'only the chosen option shows');
        await run({ select: { id: 'country', option: 'indonesia' } });
        await see('Chose id');
        await run({ select: { text: 'Country', option: 'Pick one' } });
        await run({ select: { id: 'size', option: 'Large' } });
        await see('Large');
        await assert.rejects(run({ select: { id: 'country', option: 'Mars' } }), /no option "Mars". It has: Pick one \| Indonesia/);
        await assert.rejects(run({ select: { id: 'country', option: 'Atlantis' } }), /cannot be chosen/);
        await assert.rejects(run({ select: { id: 'name', option: 'x' } }), /not a list/);
      });
      await t.test('links to other apps', async () => {
        for (const link of ['Call', 'Open app']) {
          await run({ open: `${base}/apps` });
          driver.takeNotes();
          await run({ tap: link });
          await run({ tap: 'Then' });
          await see('Still works');
          assert.match(driver.takeNotes().join(), link === 'Call' ? /another app with a tel: link/ : /another app with a myapp: link/);
        }
      });
      // A phone has no mouse, and the finger opens and closes such a menu in its own way.
      await t.test('a menu that closes under the mouse', { skip: device !== 'Desktop Chrome' }, async () => {
        await run({ open: `${base}/hover` });
        await run({ tap: 'Products' });
        await run({ tap: 'Buy' });
        await see('Bought');
      });
      await t.test('controls that a page draws itself', async () => {
        await run({ open: `${base}/custom` });
        assert.match((await run('tree')).text, /^label "Dark theme" \(not checked\) @[^]*^label "News" \(checked\) @/m);
        await run({ tap: 'Dark theme' });
        assert.match((await run('tree')).text, /^label "Dark theme" \(checked\) @/m);
        await run({ tap: 'Write something' });
        await run({ type: 'First line' });
        await see('First line');
        await run({ tap: 'Notes' });
        await run({ type: 'Second line' });
        await see('Second line');
        for (const text of ['Jakarta', 'Small', 'March 42%', '42%', 'April']) await run({ assertVisible: { text, exact: true, timeout: 500 } });
        await run({ assertNotVisible: 'hunter2' });
        assert.match((await run({ tap: { text: 'Dismiss', exact: true } })).text, /^tapped \d+,\d+$/);
        await see('Closed');
      });
      await t.test('a list beside the middle of the screen', async () => {
        await run({ open: `${base}/lists` });
        await assert.rejects(run({ scrollTo: 'City 99' }), /name it with in/);
        const started = Date.now();
        assert.match((await run({ scrollTo: { text: 'City 30', in: { id: 'cities' } } })).text, /^found after \d+ swipes$/);
        assert.ok(Date.now() - started < 8_000, 'a finger that rests after each swipe takes 25 seconds');
        await run({ scrollTo: { text: 'City 1', exact: true, direction: 'down', in: 'City 30' } });
        await assert.rejects(run({ scrollTo: { text: 'Nowhere', in: { id: 'cities' } } }), /"Nowhere" not found after \d+ swipes, at the end\. To look the other way, add direction: down\. Visible/);
        assert.match((await run('tree')).text, /^progress "" \(40 of 100\) @[^]*^input "Volume" \(3 of 10\) @[^]*^slider "Zoom" \(5 of 9\) @[^]*^button "" @/m);
      });
      await t.test('what no swipe over the middle of the screen reaches', async () => {
        await run({ open: `${base}/beside` });
        for (const text of ['Last line', 'First thing', 'Menu 35', 'Filter 28', 'I agree', 'First thing']) {
          await run({ scrollTo: text });
          await see(text);
        }
        for (const text of ['Hidden slide', 'Closed menu']) await assert.rejects(run({ scrollTo: text }), /not found after \d+ swipes, at the end/);
        await assert.rejects(run({ scrollTo: { text: 'Menu 1', exact: true, direction: 'up' } }), /look the other way, add direction: down/);
      });
      await t.test('a long empty part of a page is not its end', async () => {
        await run({ open: `${base}/gap` });
        assert.match((await run({ scrollTo: 'Contact' })).text, /^found after \d+ swipes$/);
      });
      await t.test('keys by the names that people use', async () => {
        await run({ open: `${base}/keys` });
        for (const [key, heard] of [['down', 'ArrowDown'], ['ctrl+k', 'Control k'], ['delete', 'Backspace'], ['a', 'a'], ['A', 'A'], ['+', '+'], ['ctrl++', 'Control +'], ['f5', 'F5']]) {
          await run({ key });
          await run({ assertVisible: { text: `Heard ${heard}`, exact: true, timeout: 500 } });
        }
        await assert.rejects(run({ key: 'nonsense' }), /unknown key "nonsense"\. Use a name such as/);
      });
      await t.test('a double tap', async () => {
        await run({ open: `${base}/like` });
        await run({ tap: 'Photo' });
        await run({ wait: 700 });
        await see('1 click, 0 double');
        assert.match((await run({ doubleTap: 'Photo' })).text, /^tapped twice on \d+,\d+$/);
        await see('3 clicks, 1 double');
        if (device === 'Desktop Chrome') return;
        await run({ open: `${base}/busy-photo` });
        await run({ doubleTap: 'Photo' });
        await see('Liked');
      });
      await t.test('two fingers on a map', async () => {
        await run({ open: `${base}/city` });
        await run({ zoom: { direction: 'in', text: 'Map' } });
        await see('Zoomed in');
        await run({ zoom: { direction: 'out', x: 150, y: 100 } });
        await see('Zoomed out');
      });
      await t.test('taps and scrolling on a zoomed page', async () => {
        if (device === 'Desktop Chrome') return;
        const scale = () => driver.page.evaluate(() => visualViewport.scale);
        await run({ open: `${base}/photo` });
        await run({ zoom: 'in' });
        assert.ok((await scale()) > 1.4 && (await scale()) < 2.2, `${await scale()}`);
        await run({ assertNotVisible: 'Corner' });
        await run({ tap: 'Like' });
        await see('Liked');
        await run({ scrollTo: 'Send' });
        await run({ tap: 'Send' });
        // This tap got lost once on GitHub (PR 399), and what arrived tells why.
        await see('Sent').catch(async (err) => {
          throw new Error(`${err.message}. ${await driver.page.evaluate(() => `${seen.slice(-15).join(', ')}. Seen from ${visualViewport.offsetLeft},${visualViewport.offsetTop} at ${visualViewport.scale}, scrolled ${scrollY}, button ${JSON.stringify([...document.querySelectorAll('button')].at(-1).getBoundingClientRect())}`)}`, { cause: err });
        });
        await run({ zoom: 'out' });
        await run({ zoom: 'out' });
        assert.equal(await scale(), 1);
        await run({ scrollTo: { text: 'Corner', direction: 'down' } });
      });
      await t.test('pointing without clicking', async () => {
        await run({ open: `${base}/menu` });
        if (device !== 'Desktop Chrome') return assert.rejects(run({ hover: 'Products' }), /a phone has no mouse/);
        await run({ assertNotVisible: 'Shoes' });
        assert.match((await run({ hover: 'Products' })).text, /^pointed at \d+,\d+$/);
        await run({ hover: 'Shoes' });
        await run({ tap: 'Boots' });
        await see('Chose Boots');
        await run({ hover: 'Pay' });
        await see('Add an address first');
        await run({ assertNotVisible: 'Shoes' });
      });
      await t.test('typing without a field says so', async () => {
        await run({ open: `${base}/stuck` });
        assert.match((await run({ type: 'Ada' })).text, /no text field was selected/);
      });
      await t.test('emptying a field, or saying why not', async () => {
        await run({ open: `${base}/clear` });
        const clear = async (selector) => (await run({ tap: selector }), run('clear'));
        const inner = () => driver.page.frames()[1].evaluate(() => document.querySelector('input').value);
        assert.deepEqual(await clear({ id: 'note' }), {});
        assert.equal(await driver.page.evaluate(() => document.querySelector('#note').value), '');
        assert.deepEqual(await clear({ id: 'inner' }), {});
        assert.equal(await inner(), '');
        await assert.rejects(clear({ id: 'code' }), /cannot be changed/);
        await assert.rejects(clear({ id: 'box' }), /no text field is selected/);
        await assert.rejects(clear('Inside'), /no text field is selected/);
        assert.deepEqual(await clear({ id: 'stuck' }), { text: 'no field was emptied' });
      });
      await t.test('an option with a special space', async () => {
        await run({ open: `${base}/clear` });
        await run({ select: { id: 'price', option: 'Rp 50.000' } });
        assert.equal(await driver.page.evaluate(() => document.querySelector('#price').selectedIndex), 1);
      });
      await t.test('icons without text, and a price as pages format it', async () => {
        await run({ open: `${base}/icons` });
        const named = (await driver.elements()).filter((e) => /button|input/.test(e.role)).map((e) => e.text);
        assert.deepEqual(named, ['Close', 'Basket', 'Search', 'Basket']);
        await run({ tap: 'Close' });
        await see('Closed');
        await run({ assertVisible: { text: '1.250,00 €', exact: true, timeout: 500 } });
      });
      await t.test('dates, times and colors', async () => {
        await run({ open: `${base}/when` });
        const fill = async (id, text) => {
          await run({ tap: { id } });
          return run({ type: { text, reveal: true } });
        };
        assert.deepEqual(await fill('day', '2026-12-25'), {});
        await fill('hour', '14:30');
        await fill('both', '2026-12-25 14:30');
        await fill('ink', '#ff0000');
        await see('day 2026-12-25; hour 14:30; both 2026-12-25T14:30; ink #ff0000;');
        await fill('inner', '2027-01-31');
        assert.equal(await driver.page.frames()[1].evaluate(() => document.querySelector('input').value), '2027-01-31');
        await fill('fixed', '2026-12-25');
        const value = (id) => driver.page.evaluate((i) => document.getElementById(i).value, id);
        assert.equal(await value('fixed'), '2020-01-01', 'a person cannot change it either');
        await run({ tap: { id: 'day' } });
        await run('clear');
        assert.equal(await value('day'), '');
        await assert.rejects(fill('day', '2026-13-45'), (err) => /this date field does not take that value\. Example: 2026-12-25/.test(err.message) && !err.message.includes('2026-13-45'));
        assert.match((await fill('day', 'soon')).text, /the date field has no complete value yet/);
      });
      await t.test('controls that are checked or disabled', async () => {
        await run({ open: `${base}/states` });
        const before = (await run('tree')).text;
        for (const line of [/^input "" \(not checked\) @/m, /^button "Send" id=send \(disabled\) @/m, /^button "More" \(pressed, collapsed\) @/m]) assert.match(before, line);
        await assert.rejects(run({ tap: { text: 'Never', timeout: 300 } }), /"Never" is disabled after 0\.3s/);
        await run({ tap: 'Agree' });
        await run({ tap: 'Send' });
        await see('Sent');
        assert.match((await run('tree')).text, /^input "" \(checked\) @/m);
        assert.match((await run({ tap: 'Why' })).text, /\(it says that it is disabled\)$/);
        await see('Explained');
      });
      await t.test('downloads, and a page that asks for a file', async () => {
        await run({ open: `${base}/states` });
        driver.takeNotes();
        await run({ tap: 'Export' });
        await run({ tap: { id: 'photo' } });
        await run({ wait: 500 });
        assert.deepEqual(driver.takeNotes().sort(), ['the page asked for a file; the upload step can pick one', 'the page started the download "list.csv"; the download step can check it']);
      });
      await t.test('checking a downloaded file', async () => {
        await run({ open: `${base}/exports` });
        assert.match((await run({ download: { text: 'Export', contains: 'Zoë' } })).text, /^downloaded "list\.csv", 9 bytes$/);
        await run({ download: { text: 'Excel', contains: 'Zoë' } });
        await run({ download: { text: 'In a new tab', contains: 'Ada' } });
        await see('Title');
        await run({ tap: 'In a new tab' });
        await run({ wait: 500 });
        await see('Title');
        await run({ download: 'Leaves an empty tab' });
        await see('Title');
        await run({ tap: 'Leaves an empty tab' });
        await run({ wait: 500 });
        await see('Title');
        await assert.rejects(run({ download: { text: 'Export', contains: 'Bob' } }), /the file "list\.csv", 9 bytes, does not hold "Bob"/);
        await assert.rejects(run({ download: 'Nothing in it' }), /the file "none\.csv" is empty/);
        await assert.rejects(run({ download: { text: 'Broken', timeout: 5000 } }), /the download "half\.csv" failed/);
        await assert.rejects(run({ download: { text: 'Title', timeout: 300 } }), /no download started within 0\.3s/);
        await run({ download: 'Says so in a tab' });
        await see('Your file is coming');
        driver.takeNotes();
      });
      await t.test('switches that a page draws itself', async () => {
        await run({ open: `${base}/switch` });
        assert.match((await run('tree')).text, /^label "Dark mode" id=dark \(not checked\) @/m);
        await run({ tap: 'Dark mode' });
        await see('Dark true');
        await run({ tap: { id: 'dark' } });
        await see('Dark false');
        await run({ tap: { id: 'news' } });
        await see('News true');
      });
      await t.test('answers that come from the flow', async () => {
        await run({ open: `${base}/cart` });
        await run({ tap: 'Load' });
        await see('GET 500');
        driver.takeNotes();
        await run({ mock: { address: '/api/Ada', body: { items: ['Milk'] } } });
        await run({ mock: { address: '/api/Ada', method: 'post', status: 503, body: 'Try later' } });
        await run({ tap: 'Load' });
        await see('GET 200 {"items":["Milk"]}');
        await run({ tap: 'Order' });
        await see('POST 503 Try later');
        await run({ tap: 'Other site' });
        await see('GET 200 {"items":["Milk"]}');
        assert.deepEqual(driver.takeNotes(), [
          `GET ${base}/api/Ada got the answer of the mock step, 200`,
          `POST ${base}/api/Ada got the answer of the mock step, 503`,
          'GET https://shop.example/api/Ada got the answer of the mock step, 200',
        ]);
        await run({ mock: { address: '/api/Ada', off: true } });
        await run({ tap: 'Load' });
        await see('GET 500');
        driver.takeNotes();
        await run({ open: `${base}/cart` });
        await run({ mock: { address: '/api/Ada', delay: '1500ms', body: 'Late' } });
        const asked = Date.now();
        await run({ tap: 'Load' });
        assert.ok(!(await run('tree')).text.includes('GET 200'), 'the page still waits');
        await see('GET 200 Late');
        assert.ok(Date.now() - asked >= 1_500);
        await run({ mock: { address: '/api/Ada', delay: '60s' } });
        await run({ tap: 'Order' });
        await see('GET 200 Late');
        await run({ mock: { address: '/api/Ada', off: true } }); // lets go of what waits
        await see('POST 500');
        await run({ mock: { address: '/api/Ada', delay: '1s' } });
        await run({ tap: 'Load' });
        await run({ open: `${base}/cart` }); // nobody waits for that answer any more
        await run({ wait: 1_100 });
        await run({ mock: { address: '/api/Ada', off: true } });
        driver.takeNotes();
        driver.takeErrors();
      });
      await t.test('a field, a dialog and a list that are ready only a moment later', async () => {
        await run({ open: `${base}/moment` });
        await run({ tap: 'Find' });
        await run({ key: 'enter' });
        await see('Found tea');
        await run({ tap: 'Ask' });
        await run({ key: 'escape' });
        await see('Asked');
        await run({ tap: 'Load' });
        await run({ select: { text: 'City', option: 'Oslo' } });
        await see('Chose Oslo');
        await run({ tap: 'Block' });
        await assert.rejects(run({ select: { text: 'City', option: 'Rome', timeout: 300 } }), /^Error: "City" is covered by .*"Wait"$/);
        await run({ open: `${base}/moment` });
        await assert.rejects(run({ type: { text: 'Atlantis', into: 'City' } }), (err) => /"City" is a list of options\. Pick one with a select step/.test(err.message) && !err.message.includes('Atlantis'));
      });
      await t.test('a row that moves sideways at the top of the page', async () => {
        await run({ open: `${base}/chips` });
        await run({ scrollTo: { text: 'Chip 25', direction: 'right' } });
        await run({ tap: 'Chip 25' });
        await see('Took 25');
        await run({ scrollTo: { text: 'Chip 2', exact: true, direction: 'left' } });
        await run({ tap: { text: 'Chip 2', exact: true } });
        await see('Took 2');
        await assert.rejects(run({ scrollTo: { text: 'Chip 99', direction: 'right' } }), /not found after .* add direction: left/);
      });
      await t.test('what the page sent to the server', async () => {
        const sent = (address, more) => run({ assertSent: { address, timeout: 100, ...more } });
        await run({ open: `${base}/send` });
        await run({ mock: { address: '/api/cart', body: {} } });
        await assert.rejects(sent('/api/cart'), /nothing was sent to "\/api\/cart" within 0.1s, .* Sent: .*GET http:.*\/send$/);
        await run({ tap: 'Add' });
        await assert.rejects(sent('/api/cart', { method: 'PUT' }), /nothing was sent to "\/api\/cart" with PUT/);
        await assert.rejects(sent('/api/cart', { contains: { items: [{ id: 8, qty: 2 }] } }), /does not hold what contains asks for, after 0.1s. POST http:.*\/api\/cart sent from, items, ok$/);
        assert.match((await sent('/api/cart', { method: 'post', contains: { from: 'page', items: [{ id: 7 }], ok: true } })).text, /^POST http:.*\/api\/cart$/);
        await assert.rejects(sent('/api/cart'), /or an assertSent before this one counted it/);
        await sent('/api/cart', { count: 0 });
        await run({ doubleTap: 'Add' });
        await assert.rejects(sent('/api/cart', { count: 1 }), /^Error: the page sent this twice instead of once: POST http:.*\/api\/cart \| POST http:.*\/api\/cart$/);
        await run({ tap: 'Add' });
        assert.equal((await sent('/api/cart', { method: 'POST', count: 1 })).text, 'sent once');
        await run({ tap: 'Add' });
        await assert.rejects(sent('/api/cart', { count: 2 }), /sent this only once within 0.1s, instead of twice$/);
        await assert.rejects(sent('/api/cart', { count: 0 }), /sent this once, and should not have: POST/);
        await run({ type: 'Zoë & Ann', into: 'Name' });
        await run({ tap: 'Send' });
        await see('Got it');
        await assert.rejects(sent('/sent', { contains: 'Bob' }), (err) => /sent who, n$/.test(err.message) && !err.message.includes('Ann'));
        await sent('/sent', { contains: { who: 'Zoë & Ann', n: 2 } });
        await run({ open: `${base}/send` });
        await run({ tap: 'Attach' });
        await see('Got it');
        await sent('/sent', { method: 'POST', contains: { note: 'two words' } });
        await run({ mock: { address: '/api/cart', off: true } });
        driver.takeNotes();
      });
      await t.test('controls as Material UI draws them', async () => {
        await run({ open: `${base}/material` });
        const tree = (await run('tree')).text;
        assert.match(tree, /^input "Terms" \(not checked\) @/m);
        assert.doesNotMatch(tree, /Nobody/);
        await run({ tap: 'Terms' });
        await see('Terms true');
        assert.match((await run('tree')).text, /^input "Terms" \(checked\) @/m);
        await driver.page.evaluate(() => (document.querySelector('#tip').hidden = false));
        await run({ tap: 'Delete it' });
        await see('Deleted');
        await run({ upload: { id: 'photo', file: 'package.json' } });
        await see('Got package.json');
      });
      await t.test('the text of a control that has another name for screen readers', async () => {
        await run({ open: `${base}/calendar` });
        await run({ tap: { text: '15', exact: true } });
        await see('Day 15');
        await run({ tap: 'Choose December 14th, 2026' });
        await see('Day 14');
        const tree = (await run('tree')).text;
        assert.equal(tree.match(/"16"/g).length, 1); // the same text is not listed twice
        assert.doesNotMatch(tree, /Only for readers/);
        await assert.rejects(run({ tap: { text: '17', exact: true, timeout: 100 } }), /is disabled/);
      });
      await t.test('a label or a card with a link or a button in its middle', async () => {
        await run({ open: `${base}/signup` });
        await run({ tap: 'I agree to the' });
        await see('Agreed true');
        await run({ tap: { matches: 'Tea.*' } });
        await see('Card opened');
        await run({ tap: 'Like' });
        await see('Liked');
        await run({ tap: { matches: 'Terms of.*' } });
        await see('Terms opened');
      });
      if (device === 'Pixel 9') {
        await t.test('a finger that pulls a page which cannot scroll', async () => {
          await run({ open: `${base}/pull` });
          await run({ swipe: 'down' });
          await see('Refreshed');
        });
      }
      await t.test('texts in pieces, and the parts of a page by the words in them', async () => {
        await run({ open: `${base}/pieces` });
        await see('Welcome');
        await see('$19.99');
        await run({ tap: { text: 'Edit', inside: 'Bob' } });
        await see('Edits Bob');
        await run({ tap: { has: 'Bob' } });
        await see('Row Bob');
        await run({ assertVisible: { has: 'Edit', count: 2 } });
        await run({ tap: { text: 'Choose', inside: 'Basic plan' } });
        await see('Chose Basic');
        await assert.rejects(run({ tap: { text: 'Basic plan', timeout: 100 } }), /not on screen/); // nobody sees this name
        await run({ tap: { text: 'City', inside: 'Shipping' } });
        await run({ type: 'Oslo' });
        await see('Shipping to Oslo');
      });
      await t.test("an option of the browser's own list", async () => {
        await run({ open: `${base}/pieces` });
        await run({ tap: 'Size' });
        assert.deepEqual(await run({ tap: 'l' }), { text: 'picked "L"' });
        await see('Size L');
        await assert.rejects(run({ tap: { text: 'M', exact: true, timeout: 100 } }), /not on screen/); // the list is closed again
      });
      await t.test('the parts of a page, by the ids made for tests', async () => {
        await run({ open: `${base}/baskets` });
        await run({ tap: { id: 'remove-Milk', inside: { id: 'cart' } } }); // each button has an id of its own as well
        await see('Removed Milk from cart');
        await run({ tap: { text: 'Remove', inside: { id: 'saved' }, nth: -1 } });
        await see('Removed Milk from saved');
        await run({ assertVisible: { id: 'cart', has: [{ id: 'remove-Tea' }, 'Tea'] } });
        await assert.rejects(run({ assertVisible: { id: 'cart', has: 'saved', timeout: 100 } }), /id=cart with "saved" not on screen/);
        await run({ tap: { idMatches: 'remove-.*', below: 'cart' } });
        await see('Removed Tea from cart');
        assert.match((await run('tree')).text, /"Remove" id=radix-cart-Tea testid=remove-Tea @/);
      });
      await t.test('errors that nobody sees on the page', async () => {
        await run({ open: `${base}/form` });
        await run({ type: { text: 'Ada', into: { id: 'name' } } }); // what is typed is hidden in errors
        await run({ open: `${base}/cart` });
        driver.takeErrors();
        await run('assertNoErrors');
        await run({ tap: 'Load' });
        await driver.page.evaluate(() => void setTimeout(() => lost()));
        await assert.rejects(run('assertNoErrors'), (err) => {
          assert.match(err.message, /^the page had 2 errors:\n/);
          assert.match(err.message, /^GET http:\S+\/api\/••• answered 500/m);
          assert.match(err.message, /error in the page: lost is not defined/);
          return true;
        });
        await run('assertNoErrors'); // each error counts once
        await run({ tap: 'Load' });
        await run({ assertNoErrors: { except: ['analytics', '/api/Ada'] } });
        await run({ mock: { address: '/api/Ada', status: 500 } });
        await run({ tap: 'Load' });
        await run('assertNoErrors');
        await run({ mock: { address: '/api/Ada', off: true } });
        driver.takeNotes();
      });
      await t.test('comparing with a saved picture', async () => {
        const dir = await mkdtemp(join(tmpdir(), 'open-simulator-'));
        const file = join(dir, 'home.png');
        await run({ open: `${base}/named` });
        const first = await run({ compare: file }).catch((err) => err);
        assert.match(first.message, /^there is no picture .*home\.png yet\. If the screenshot of this step looks right, save it there, or run the flow with --update-pictures$/);
        await writeFile(file, first.png);
        assert.ok((await run({ compare: file })).png);
        // A screen that comes to rest in time is the same.
        await driver.page.evaluate(() => {
          document.body.style.background = 'red';
          setTimeout(() => (document.body.style.background = ''), 700);
        });
        await run({ compare: file });
        await driver.page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<i style="position:fixed;left:100px;top:200px;width:30px;height:10px;background:red"></i>'));
        const changed = await run({ compare: { file, timeout: 0 } }).catch((err) => err);
        const scale = await driver.page.evaluate(() => devicePixelRatio);
        const [, percent, ...area] = changed.message.match(/^([\d.]+)% of the screen differs from .*home\.png, all of it between (\d+),(\d+) and (\d+),(\d+) in pixels/);
        const near = (value, want) => assert.ok(Math.abs(value - want * scale) <= 1, `${value} is not ${want * scale}`);
        [100, 200, 130, 210].forEach((want, i) => near(Number(area[i]), want));
        await run({ compare: { file, allow: Number(percent) + 0.01, timeout: 0 } });
        // What changes each time is left out by its text or its id, wherever it stands and whatever its size.
        const except = ['Read at', { id: 'ad' }];
        const show = (time, color) => driver.page.evaluate(([words, background]) => {
          document.querySelector('#changing')?.remove();
          document.body.insertAdjacentHTML('afterbegin', `<div id="changing" style="height:90px"><span>Read at ${words}</span><div id="ad" style="height:40px;background:${background}">Ad</div></div>`);
        }, [time, color]);
        await show('9:41', 'red');
        await writeFile(file, (await run({ compare: { file: join(dir, 'none.png'), except } }).catch((err) => err)).png);
        await show('twenty to ten', 'blue');
        await run({ compare: { file, except } });
        await writeFile(file, (await run({ compare: { file: join(dir, 'none.png'), except: except[0] } }).catch((err) => err)).png);
        await show('9:41', 'red');
        await assert.rejects(run({ compare: { file, except: except[0], timeout: 0 } }), /of the screen differs/);
        await rm(dir, { recursive: true });
      });
      await t.test('comparing one part, and a whole page with a bar that stays', async () => {
        const dir = await mkdtemp(join(tmpdir(), 'open-simulator-'));
        const save = async (step) => writeFile(step.file, (await run({ compare: { ...step, file: join(dir, 'none.png') } }).catch((err) => err)).png);
        const change = (words) => driver.page.evaluate((text) => {
          document.documentElement.style.scrollBehavior = 'smooth';
          document.body.innerHTML = `<div style="position:sticky;top:0;height:40px;background:#dfd"><b>Read at ${text.time}</b></div>${Array.from({ length: 12 }, (_, i) => `<div id="tea-${i}" style="height:200px;background:#eee">Tea ${i} <i>Seen ${text.time}</i></div>`).join('')}<p id="end" style="${text.style}">${text.end}</p>`;
        }, { style: 'height:40px', ...words });
        await run({ open: `${base}/named` });
        await change({ time: '9:41', end: 'The end' });
        await driver.page.evaluate(() => scrollTo({ top: 300, behavior: 'instant' }));
        const whole = { file: join(dir, 'whole.png'), whole: true, except: ['Read at', 'Seen'] };
        const part = { file: join(dir, 'part.png'), of: { id: 'tea-2' }, except: 'Seen' };
        await save(whole);
        assert.equal(await driver.page.evaluate(() => scrollY), 300, 'the page is where it was');
        await save(part);
        const size = await driver.page.evaluate(() => ({ width: innerWidth, height: document.documentElement.scrollHeight }));
        const { width, height } = readPicture(await readFile(whole.file), 'whole.png');
        assert.deepEqual({ width, height }, size);
        // The time stands in every row and in the bar, and each differs.
        await change({ time: 'twenty to ten', end: 'The end' });
        await run({ compare: whole });
        await run({ compare: part });
        await change({ time: '9:41', end: 'Another end' });
        await run({ compare: part });
        await assert.rejects(run({ compare: { ...whole, timeout: 0 } }), /% of the page differs from .*whole\.png/);
        // One that became longer shows what is new.
        await change({ time: '9:41', end: 'The end', style: 'height:90px' });
        const longer = await run({ compare: { ...whole, timeout: 0 } }).catch((err) => err);
        assert.match(longer.message, new RegExp(`has ${width} x ${height} pixels and the page ${width} x ${height + 50}\\. If the change is meant`));
        assert.deepEqual(longer.pictures.map(({ name }) => name), ['The saved picture', 'What changed, in red']);
        await assert.rejects(run({ compare: { file: part.file, of: 'Coffee', timeout: 0 } }), /"Coffee" not on screen/);
        await driver.page.evaluate(() => (document.body.style.height = '20000px'));
        await assert.rejects(run({ compare: whole }), /the page is 20\d\d\d pixels long, and a picture has room for 16000/);
        await rm(dir, { recursive: true });
      });
      await t.test('controls without a name', async () => {
        await run({ open: `${base}/named` });
        await run('assertLabels');
        await run({ open: `${base}/unnamed` });
        await assert.rejects(run('assertLabels'), (err) => {
          const [first, ...lines] = err.message.split('\n');
          assert.equal(first, `${lines.length - 1} controls have no name that a screen reader could say:`);
          assert.match(lines[0], /^button <button id="cart" class="icon"> at \d+,\d+$/);
          assert.match(lines[1], /^textbox <input name="mail"> at \d+,\d+$/);
          assert.match(lines[2], /^button <div class="chat"> at \d+,\d+$/);
          assert.equal(lines.at(-1), 'Give each a text, a label or an aria-label');
          assert.equal(lines.length, 4);
          return true;
        });
        await assert.rejects(run({ assertLabels: { except: ['cart', 'mail'] } }), /^Error: 1 control has no name/);
        await run({ assertLabels: { except: ['cart', 'mail', 'chat'] } });
      });
      await t.test('texts that only a program should see', async () => {
        await run({ open: `${base}/clean` });
        assert.deepEqual(await run('assertCleanText'), {}); // waits for what loads
        await run({ open: `${base}/slips` });
        await assert.rejects(run('assertCleanText'), (err) => {
          const lines = err.message.split('\n').map((line) => line.replace(/ at -?\d+,-?\d+/, ''));
          assert.equal(lines[0], '8 texts show what only a program should see:', err.message);
          for (const line of [
            '"Shop | undefined" in the title of the page: a value is missing, "undefined"',
            '"Hello undefined": a value is missing, "undefined"',
            '"[object Object]": an object stands in the place of its words, and 1 more like it',
            '"{{photo}}" in the alt text of <img id="photo">: a placeholder was not filled in',
            '"null": a value is missing',
            '"cart.search.placeholder" in the hint of <input id="find">: the key of a text stands in the place of the text',
            '"Hi {name}": a placeholder was not filled in, "{name}"',
          ]) assert.ok(lines.includes(line), `${line} is missing in\n${err.message}`);
          // This page does not say that it is UTF-8.
          assert.match(err.message, /"CafÃ© in a frame" at \d+,\d+: letters were read in the wrong encoding, which should be UTF-8, "CafÃ©"/);
          return true;
        });
        assert.deepEqual(await run({ assertCleanText: { except: ['undefined', 'object', 'photo', 'null', 'cart.', 'Hi', 'Caf'] } }), {});
      });
      await t.test('words that are too pale', async () => {
        await run({ open: `${base}/readable` });
        assert.deepEqual(await run('assertContrast'), {}); // waits for what fades in
        await run({ open: `${base}/pictured` });
        assert.match((await run('assertContrast')).text, /^not checked: 3 texts on a picture/);
        await run({ open: `${base}/pale` });
        await assert.rejects(run('assertContrast'), (err) => {
          const [first, ...lines] = err.message.split('\n');
          assert.equal(first, '8 texts are too pale to read well:');
          assert.match(lines[0], /^"Terms apply" at \d+,\d+: #999999 on #ffffff is 2\.84:1, needs 4\.5:1, and 1 more in these colors$/);
          assert.match(lines[1], /^"Faded" at \d+,\d+: #808080 on #ffffff is 3\.9\d:1, needs 4\.5:1$/);
          assert.match(err.message, /"Large but pale" at .*: #aaaaaa on #ffffff is 2\.32:1, needs 3:1\n/);
          assert.match(err.message, /"Your name" at .*: #bbbbbb on #ffffff is/);
          assert.match(err.message, /"Blue on blue" at .* on #1e3a8a is/);
          assert.match(err.message, /"In a frame" at .*: #cccccc on #ffffff/);
          assert.match(err.message, /"In a card" at .*: #dddddd on #ffffff/);
          assert.doesNotMatch(err.message, /Good/);
          return true;
        });
        assert.deepEqual(await run({ assertContrast: { except: ['#999999 on #ffffff', 'Faded', 'Large', 'Blue', 'In a', 'Your'] } }), {});
      });
      await t.test('links that only their color tells from the text', async () => {
        await run({ open: `${base}/marked-links` });
        assert.deepEqual(await run('assertLinksShow'), {}); // waits for the style that comes late
        await run({ open: `${base}/plain-links` });
        await assert.rejects(run('assertLinksShow'), (err) => {
          const [first, ...lines] = err.message.split('\n');
          assert.equal(first, '6 links in texts are hard to tell from the words around:', err.message);
          assert.match(lines[0], /^"our terms" at \d+,\d+: #1d4ed8 beside #111827 is 2\.64:1, needs 3:1, and 2 more in these colors$/);
          assert.match(lines[1], /^"the same" at \d+,\d+: looks just like the words around it, #111827, and 1 more in these colors$/);
          assert.match(lines[2], /^"see through" at \d+,\d+: #[0-9a-f]{6} beside #111827 is 2\.\d+:1, needs 3:1$/);
          assert.match(lines[3], /^Underline the links/);
          return true;
        });
        await assert.rejects(run({ assertLinksShow: { except: ['#1d4ed8 beside #111827', 'the same'] } }), /^Error: 2 links in texts/);
        assert.deepEqual(await run({ assertLinksShow: { except: ['#1d4ed8', 'the same', 'faint line', 'see through'] } }), {});
      });
      await t.test('controls that are hard to hit', async () => {
        await run({ open: `${base}/roomy` });
        assert.deepEqual(await run('assertTapSize'), {}); // waits for what grows
        await run({ open: `${base}/cramped` });
        await assert.rejects(run('assertTapSize'), (err) => {
          const [first, ...lines] = err.message.split('\n');
          assert.equal(first, '7 controls are hard to hit with a finger:', err.message);
          assert.match(lines[0], /^button "Less" at \d+,\d+: 12 x 12, too close to button "More"$/);
          assert.match(lines[2], /^link "1" at \d+,\d+: \d+ x \d+, too close to link "2"$/);
          assert.match(lines[4], /^button <button#remove> at \d+,\d+: 12 x 12, too close to link "Card"$/);
          assert.match(lines[5], /^link "x" at \d+,\d+: 14 x 14, too close to link "y"$/);
          assert.match(lines[7], /^Make each at least 24 x 24 pixels large/);
          return true;
        });
        const except = ['#less', 'More', '"1"', '"2"', '#remove', '"x"', '"y"'];
        assert.deepEqual(await run({ assertTapSize: { except } }), {});
        await assert.rejects(run({ assertTapSize: { min: 44, except } }), /^Error: 1 control is hard to hit with a finger:\nbutton "Mid" at \d+,\d+: 30 x 30\nMake each at least 44 x 44/);
      });
      await t.test('a page that does not fit the screen', async () => {
        await run({ open: `${base}/fits` });
        assert.deepEqual(await run('assertFits'), {}); // waits for what moves in
        await run({ open: `${base}/too-wide` });
        await assert.rejects(run('assertFits'), (err) => {
          const [first, ...lines] = err.message.split('\n');
          assert.match(first, /^the page does not fit a screen \d+ wide:$/);
          assert.equal(lines.length, 3, err.message);
          assert.match(lines[0], /^table#prices "Plan Price" at 0,\d+ is 3000 wide and sticks out by \d+, so the page scrolls sideways$/);
          assert.match(lines[1], /^p\.code "x{60}\.\.\." at 0,\d+ is \d+ wide/);
          assert.match(lines[2], /^i "Far out" at 2500,\d+ is 900 wide/);
          return true;
        });
        assert.deepEqual(await run({ assertFits: { except: ['table#prices', 'p.code', 'Far out'] } }), {});
        await run({ open: `${base}/cut-off` });
        await assert.rejects(run('assertFits'), (err) => {
          const lines = err.message.split('\n').slice(1);
          assert.equal(lines.length, 5, err.message);
          assert.match(err.message, /^span "Add to the basket" at \d+,\d+ is cut off on the right, \d+ of \d+$/m);
          assert.match(err.message, /^p "Terms and conditions .*\.\.\." at 0,\d+ is cut off on the right/m);
          assert.match(err.message, /^button#next "Next" at \d+,200 is cut off on the right, 20 of 60$/m);
          assert.match(err.message, /^p "Starts too early" at -30,\d+ is cut off on the left, 30 of \d+$/m);
          assert.match(err.message, /^h2 "In a card" at .* is cut off on the right/m);
          return true;
        });
        await run({ open: `${base}/arabic` });
        await assert.rejects(run('assertFits'), /\ndiv#wide "Wide" at -\d+,\d+ is 3000 wide and sticks out by \d+, so the page scrolls sideways$/);
        await run({ open: `${base}/desktop-only` });
        if (device === 'Desktop Chrome') assert.deepEqual(await run('assertFits'), {});
        else await assert.rejects(run('assertFits'), /made for a desktop and shows small on this phone, because it has no <meta name="viewport"/);
      });
      await t.test('a page without a mouse', async () => {
        await run({ open: `${base}/keyboard` });
        assert.deepEqual(await run('assertKeyboard'), {});
        await run({ open: `${base}/no-keyboard` });
        await assert.rejects(run('assertKeyboard'), (err) => {
          const [first, ...lines] = err.message.split('\n');
          assert.equal(first, '8 controls do not work with the keyboard alone:', err.message);
          assert.match(err.message, /^div\.buy "Buy now" at \d+,\d+: Tab never reaches it$/m);
          for (const name of ['span "Menu"', 'a "Next"', 'label "Upload"', 'div "Framed"']) assert.match(err.message, new RegExp(`^${name} at \\d+,\\d+: Tab never reaches it$`, 'm'));
          for (const name of ['bare "Bare"', 'clear "Clear"']) assert.match(err.message, new RegExp(`^button.${name} at \\d+,\\d+: nothing shows that it has the focus$`, 'm'));
          assert.match(lines[7], /^textarea#code at \d+,\d+: Tab does not leave it$/);
          return true;
        });
        const except = ['div.buy', 'Menu', 'Next', 'Upload', 'Framed', '.bare', '.clear'];
        await assert.rejects(run({ assertKeyboard: { except } }), /^Error: 1 control does not work with the keyboard alone:\ntextarea#code/);
        await run({ open: `${base}/keyboard-dialog` });
        await assert.rejects(run('assertKeyboard'), /^Error: 1 control does .*\ndiv "Close" at/);
      });
      await t.test('a page that shows late or jumps', async () => {
        await run({ open: `${base}/quick` });
        assert.match((await run('assertFast')).text, /^shows after \d\.\ds, jumps by 0\.00$/);
        await run({ open: `${base}/late-title` });
        await assert.rejects(run({ assertFast: '1s' }), (err) => {
          assert.match(err.message, /^the page is not fast enough:\nh1#title "The largest part of all", its largest part, shows after \d\.\ds, and 1\.0s are allowed: the server answered after \d\.\ds$/);
          return true;
        });
        await run({ assertFast: '30s' });
        await run({ open: `${base}/jumps` });
        await assert.rejects(run('assertFast'), /^Error: the page is not fast enough:\nit jumps while it loads, by \d\.\d\d, and 0\.1 is allowed\. .*:\nh1\.news "News of the day" moved 250 down after \d\.\ds$/);
        await run({ assertFast: { jumps: 2 } });
      });
      await t.test('a page that loads again', async () => {
        await run({ open: `${base}/moves` });
        await see('Load 1');
        await run('reload');
        await see('Load 2');
        await run({ tap: 'Order' });
        await see('Order 7');
        await assert.rejects(run('reload'), (err) => err.message.startsWith(`the server answers 404 for ${base}/gone. Somebody who reloads`));
        await run({ open: `${base}/sent` });
      });
      await t.test('links of a page that lead nowhere', async () => {
        await run({ open: `${base}/linked` });
        await assert.rejects(run('assertLinks'), (err) => {
          const lines = err.message.split('\n');
          assert.deepEqual([lines[0], ...lines.slice(1).sort().map((line) => line.replace(/answer: .*/, 'answer'))], [
            '4 links lead nowhere:',
            `"Inner" leads to ${base}/api/none, which answers 500`,
            `"Old offer" leads to ${base}/gone, which answers 404`,
            '"Partner" leads to http://127.0.0.1:1/x, which does not answer',
            '"Prices" leads to #prices, and nothing on this page has that id',
          ]);
          return true;
        });
        await run({ mock: { address: '/gone', body: 'Back again' } });
        await assert.rejects(run('assertLinks'), /^Error: 3 links lead nowhere/);
        await run({ mock: { address: '/gone', off: true } });
        assert.equal((await run({ assertLinks: { except: ['Inner', 'Old offer', 'Partner', '#prices'] } })).text, 'followed 4 links; left out 1 that may sign out or change something');
        await see('Tea');
      });
      await t.test('what a shared link shows', async () => {
        await run({ open: `${base}/shared` });
        assert.match((await run('assertPreview')).text, /^shows "Tea & more", "Fresh tea", a picture of \d+ x \d+$/);
        await run({ open: `${base}/half-shared` });
        await assert.rejects(run('assertPreview'), (err) => {
          assert.deepEqual(err.message.split('\n').slice(1).map((line) => line.slice(0, 40)), ['the title is still "Vite + React", which', 'the description comes from a script, and', 'the picture /card.png needs its full add']);
          return true;
        });
        await run({ assertPreview: { except: ['Vite + React', 'the description', '/card.png'] } });
        await run({ cookie: { name: 'member', value: 'yes', address: base } });
        await run({ open: `${base}/members` });
        await assert.rejects(run('assertPreview'), /leads somebody who is not signed in to http:\/\/127\.0\.0\.1:\d+\/sent, so/);
      });
      await t.test('keys that a page gives away', async () => {
        await run({ open: `${base}/leaky` });
        await see('postgres://');
        await assert.rejects(run('assertNoSecrets'), (err) => {
          assert.equal(err.message.split('\n').slice(0, 3).sort().join('\n'), [
            `a Stripe secret key in VITE_STRIPE_KEY, sk_live_..., from ${base}/leaky.js`,
            `a database password in db, postgres://..., from ${base}/settings.json`,
            'the page gives 2 secret keys to everybody who opens it:',
          ].join('\n'));
          assert.ok(!/aB3dE5|V3ry/.test(err.message));
          return true;
        });
        assert.ok(!/V3ry/.test((await run('tree')).text)); // it shows on the page too
        assert.match((await run({ assertNoSecrets: { except: ['VITE_STRIPE_KEY', 'settings.json'] } })).text, /^looked at 3 files; passed over 2 for except$/);
        // Only the open page counts.
        await run({ open: `${base}/sent` });
        assert.equal((await run('assertNoSecrets')).text, 'looked at 1 file');
      });
      await t.test('sharing from a page', async () => {
        await run({ open: `${base}/share` });
        if (device === 'Desktop Chrome') {
          await see('No menu');
          await assert.rejects(run({ assertShared: 'Tea' }), /needs a phone or a tablet/);
          return;
        }
        await see('files yes, nothing no, call no');
        await assert.rejects(run({ assertShared: { text: 'Tea', timeout: 0 } }), { message: '"Tea" was not shared after 0s: no text was' });
        await see('NotAllowedError'); // without a tap
        await run({ tap: 'Share' });
        await see('Shared it');
        await run({ assertShared: 'Ann' });
        await run({ assertShared: '/tea?for=2' });
        await run({ tap: 'Photo' });
        await run({ assertShared: 'cup.png' });
        await assert.rejects(run({ assertShared: { text: 'Ann', timeout: 0 } }), { message: '"Ann" was not shared after 0s: another text, 7 characters long, was' });
        await driver.page.evaluate(() => console.debug('open-simulator: the page shared {'));
        await run({ assertShared: 'cup.png' });
        assert.match(driver.takeNotes().join(), /the page shared its title, text, url\. /);
      });
      await t.test('fields and switches as Select2, Tagify, Element Plus and Vuetify draw them', async () => {
        await run({ open: `${base}/drawn` });
        const tree = (await run('tree')).text;
        assert.match(tree, /^text "Cities" @/m);
        assert.match(tree, /^text "Add tags" @/m);
        assert.doesNotMatch(tree, /Rome|Secret|\u200b/); // the list itself is one dot, and the other box does not show at all
        await run({ type: { text: 'Lima', into: 'Cities', reveal: true } });
        await see('1 Lima');
        await run({ assertNotVisible: 'Cities' });
        await run({ type: { text: 'tea', into: 'Add tags', reveal: true } });
        await see('2 tea');
        await run({ tap: 'Alerts' });
        await see('3 on');
        await run({ assertVisible: { text: 'Alerts', state: 'checked' } });
        const started = Date.now();
        assert.doesNotMatch((await run({ tap: 'Street' })).text, /covered/);
        assert.ok(Date.now() - started < 2_000, 'the box of its own field covers no label');
        await run({ type: 'Main' });
        await see('4 Main');
      });
      await t.test('checking what was copied', async () => {
        await run({ open: `${base}/copy` });
        await assert.rejects(run({ assertCopied: { text: 'SAVE20', timeout: 0 } }), { message: '"SAVE20" was not copied after 0s: no text was' });
        await run({ tap: 'Copy code' });
        await run({ assertCopied: 'SAVE20 for Zoë' });
        await run({ assertCopied: 'until May' });
        await run({ tap: 'Copy key' });
        await run({ assertCopied: 't0ken' });
        await run({ clipboard: 'two\nlines' });
        await run({ assertCopied: 'two\nlines' });
        await run({ clipboard: 'other' });
        await assert.rejects(run({ assertCopied: { text: 'SAVE20', timeout: 0 } }), { message: '"SAVE20" was not copied after 0s: another text, 5 characters long, was' });
        await see('Code');
      });
      await t.test('the menu that a page has for a file', async () => {
        await run({ open: `${base}/drive` });
        if (device === 'Desktop Chrome') await run({ rightClick: 'report.pdf' });
        else {
          await assert.rejects(run({ rightClick: 'report.pdf' }), /no right mouse button. Use longPress/);
          await run({ longPress: 'report.pdf' });
        }
        await see(`Menu at ${Math.round(driver.screenSize().width / 2)},30`);
        // A full Chrome took this for the way back to the page before.
        await run({ swipe: { direction: 'right', text: 'report.pdf' } });
        await new Promise((resolve) => setTimeout(resolve, 800));
        assert.equal((await run('tree')).text.includes('report.pdf'), true);
      });
      await t.test('words that a style writes', async () => {
        await run({ open: `${base}/styled` });
        await see('Nothing here "yet"');
        await see('7 new');
        await run({ tap: 'Add item' });
        await see('Added');
        const tree = (await run('tree')).text;
        assert.doesNotMatch(tree, /Not shown|\ue901|^i /m);
      });
      await t.test('a low list of many rows', async () => {
        await run({ open: `${base}/rare` });
        const tree = (await run('tree')).text;
        assert.doesNotMatch(tree, /^(grid|tabpanel) "[^"]/m); // their text would tell of rows out of sight
        await see('Total 12 USD');
        await see('Write here');
        await run({ scrollTo: { text: 'Line 60', in: 'Line 1' } });
        await see('Line 60');
      });
      await t.test('words that a page puts into web components', async () => {
        await run({ open: `${base}/parts` });
        const tree = (await run('tree')).text;
        assert.match(tree, /^button "Buy now"/m);
        assert.match(tree, /^w-button "Buy now" id=buy/m);
        assert.doesNotMatch(tree, /inner-7|Never shown|Closed/);
        await see('Own words');
        assert.equal(tree.match(/Are you sure\?/g).length, 1, tree);
        await see('Usual words');
        await run({ tap: 'Buy now' });
        await see('Bought');
        await run({ tap: 'Size' }); // the list and not its label, which only moves the focus
        await see('List open');
      });
      await t.test('a tap right after a swipe', async () => {
        await run({ open: `${base}/flick` });
        for (let i = 0; i < 3; i++) {
          await run({ swipe: { direction: 'left', text: 'Photo' } });
          await run({ tap: 'Add' });
        }
        await run({ assertVisible: { id: 'out', text: '3' } });
        // On a busy machine the moves of the finger come in a bunch.
        const { setTimeout: later } = globalThis;
        globalThis.setTimeout = (what, ms, ...rest) => later(what, ms <= 16 ? 0 : ms, ...rest);
        try {
          for (let i = 0; i < 3; i++) {
            await run({ swipe: { direction: 'left', text: 'Photo' } });
            await run({ tap: 'Add' });
          }
        } finally {
          globalThis.setTimeout = later;
        }
        await run({ assertVisible: { id: 'out', text: '6', timeout: 2_000 } });
      });
      await t.test('what a page has to ask for', async () => {
        await run({ open: `${base}/asks` });
        await run({ tap: 'Copy' });
        await run({ tap: 'Paste' });
        await see('No paste');
        await run({ allow: 'clipboard' });
        await run({ tap: 'Paste' });
        await see('Pasted CODE9');
        await run({ clipboard: { text: 'SAVE20 for Zoë', as: 'code' } });
        await run({ tap: 'Paste' });
        await see('Pasted SAVE20 for Zoë');
        await see('Pasted ${code}');
        await run({ allow: 'notifications' });
        await run({ tap: 'Remind me' });
        await see('Reminders granted');
        driver.takeNotes();
        await run({ tap: 'Record' });
        await see('Screen: NotAllowedError');
        await run({ tap: 'New passkey' });
        await see('Create: NotAllowedError');
        await run({ tap: 'Sign in' });
        await see('Sign in: NotAllowedError');
        assert.deepEqual(driver.takeNotes(), ['the page asked for a recording of the screen, and nobody is here to allow it', 'the page asked for a passkey, and nobody is here to allow it; the step "allow: passkeys" does']);
        await run({ allow: 'passkeys' });
        await run({ tap: 'New passkey' });
        await see('Passkey made');
        await run({ open: `${base}/asks` });
        await run({ tap: 'Sign in' });
        await see('Signed in');
        await run({ tap: 'Copy' }); // still allowed
        await run({ assertCopied: 'CODE9' });
        driver.takeErrors();
      });
      await t.test('a long press', async () => {
        await run({ open: `${base}/hold` });
        await run({ tap: 'Photo' });
        await run({ wait: 900 });
        await see('Nothing yet');
        assert.match((await run({ longPress: 'Photo' })).text, /^held \d+,\d+$/);
        await see(device === 'Pixel 9' ? 'Held by finger' : 'Held by mouse');
      });
      await t.test('a long press on a phone is no tap as well', async () => {
        for (const page of ['hold-row', 'hold-frame']) {
          await run({ open: `${base}/${page}` });
          await run({ longPress: 'Letter' });
          await see(device === 'Pixel 9' ? 'Seen chosen let go' : 'Seen opened');
          if (device !== 'Pixel 9') continue;
          await run({ longPress: 'More' });
          await run({ longPress: 'Keep' });
          await run({ assertVisible: { text: 'Keep', state: 'not checked' } });
          await see('Seen chosen let go');
          await run({ tap: 'Keep' });
          await run({ assertVisible: { text: 'Keep', state: 'checked' } });
          await run({ tap: 'Letter' });
          await see('Seen chosen let go let go opened');
        }
      });
      await t.test('a field that shares its label with a button, and a list that lies unseen over a drawn one', async () => {
        await run({ open: `${base}/dial` });
        await run({ type: { into: 'Mobile', text: '5550123' } });
        await see('Number 5550123');
        await run({ tap: 'US' });
        await see('Countries');
        await run({ open: `${base}/unseen-list` });
        await run({ select: { text: 'Fruit', option: 'Plum' } });
        await see('Chose Plum');
      });
      await t.test('a day whose cell says that it is chosen', async () => {
        await run({ open: `${base}/day-cells` });
        await run({ assertVisible: { text: 'Friday, May 7th', state: 'selected' } });
        await run({ assertVisible: { text: '7', exact: true, state: 'selected' } });
        await run({ assertVisible: { text: 'Saturday, May 8th', state: 'not selected' } });
        await run({ assertVisible: { text: 'Remove', state: 'not selected' } });
      });
      await t.test('a date field that only its calendar fills', async () => {
        await run({ open: `${base}/born` });
        await assert.rejects(run({ type: { into: 'Born', text: '2027-05-07' } }), /^Error: "Born" is a field that takes its date from the calendar that is open now. Tap the day there$/);
      });
      await t.test('a tap beside an open list that makes the rest of the page inert', async () => {
        await run({ open: `${base}/inert-list` });
        assert.match((await run({ tap: 'Save' })).text, /after a tap beside it closed .*Red/);
        await see('Saved');
        await run({ tap: 'Again' });
        await run({ tap: 'Under' });
        assert.equal(await driver.page.evaluate(() => out.textContent), 'Under');
      });
      await t.test('words beside a field with another name for screen readers', async () => {
        await run({ open: `${base}/other-names` });
        await run({ type: { into: 'Guests', text: '5' } });
        await see('Quantity 5');
        await run({ select: { text: 'Town', option: 'Rome' } });
        await see('Lives in Rome');
        await assert.rejects(run({ type: { into: 'Notes', text: 'Hello', timeout: 500 } }), /"Notes" is no text field/);
        await assert.rejects(run({ type: { into: 'Rows', text: 'Hello', timeout: 500 } }), /"Rows" is no text field/);
      });
      await t.test('labels that only stand beside what they name', async () => {
        await run({ open: `${base}/untied-labels` });
        await run({ assertVisible: { text: 'Alerts', state: 'not checked' } });
        await run({ tap: 'Alerts' });
        await see('Alerts on');
        await run({ assertVisible: { text: 'Alerts', state: 'checked' } });
        await run({ type: { into: 'Guests', text: '5' } });
        await see('Guests 5');
        await run({ type: { into: 'From and to', text: 'Cleo' } });
        await see('From Cleo');
        await run({ type: { into: 'Code', text: '1234' } });
        await see('Code 1234');
      });
      await t.test('a label that lies on its list, close to the next one', async () => {
        await run({ open: `${base}/label-on-list` });
        await run({ select: { text: 'Shade', option: 'Green', timeout: 3000 } });
        await see('Shade Green');
        await run({ open: `${base}/label-on-list` });
        await run({ tap: 'Fruit' });
        await run({ tap: 'Pear' });
        await see('Fruit Pear');
      });
      await t.test('lists that open as a window, one after the other', async () => {
        await run({ open: `${base}/window-lists` });
        assert.deepEqual(await run({ select: { text: 'Town', option: 'Oslo' } }), {});
        await run({ select: { text: 'City', option: 'Rome' } });
        await see('Town Oslo, City Rome');
        assert.match((await run({ select: { text: 'Trips', option: 'Rome' } })).text, /stays open until a tap on one of its buttons: "Close"$/);
        await assert.rejects(run({ select: { text: 'City', option: 'Oslo', timeout: 1200 } }), /"City" is covered by/);
        await run({ tap: 'Close' });
        await run({ select: { text: 'City', option: 'Oslo' } });
        await see('Town Oslo, City Rome, Trips Rome, City Oslo');
      });
      await t.test('a list that opens as a question with buttons', async () => {
        await run({ open: `${base}/ask-list` });
        assert.equal((await run({ select: { text: 'Shades', option: 'Red' } })).text, 'the question stays open until a tap on one of its buttons: "Cancel", "OK"');
        await run({ select: { text: 'Shades', option: 'Blue' } });
        await run({ tap: 'OK' });
        await see('Took Red+Blue');
        await run({ select: { text: 'Shades', option: 'Red' } });
        await assert.rejects(run({ select: { text: 'Name', option: 'Ada', timeout: 700 } }), /"Name" is covered by div#back/);
        await run({ tap: 'OK' });
        await see('Took Red');
      });
      await t.test('a field that takes nothing of the text, or not all', async () => {
        await driver.open(`${base}/picky-fields`);
        const type = (text, into) => run({ type: { text, into } });
        await assert.rejects(type('twelve', 'Amount'), (err) => /this number field does not take that text\. Example: 12\.5/.test(err.message) && !err.message.includes('twelve'));
        assert.deepEqual(await type('-3.5', 'Amount'), {});
        assert.deepEqual(await type('-', 'Amount'), {}, 'the digits can come with the next step');
        assert.match((await type('north', 'Postcode')).text, /the field is still empty/);
        assert.deepEqual(await type('10110', 'Postcode'), {});
        assert.match((await type('north', 'Initials')).text, /the field takes 3 characters at most, so the rest is missing/);
        assert.deepEqual(await type('ann', 'Initials'), {});
        assert.deepEqual(await type('7th', 'Code'), {}, 'the page hands the text on to another field');
      });
      await t.test('a dropdown list that the page puts back', async () => {
        await driver.open(`${base}/undone-choice`);
        assert.equal((await run({ select: { text: 'Plan', option: 'Team' } })).text, 'the page went back to "Free" after that');
        assert.deepEqual(await run({ select: { text: 'Plan', option: 'Free' } }), {});
        assert.deepEqual(await run({ select: { text: 'Seats', option: 'Two' } }), {});
      });
      await t.test('scrolling to words in a long text', async () => {
        await driver.open(`${base}/long-texts`);
        const at = () => driver.page.evaluate(() => [document.getElementById('side').scrollLeft, document.getElementById('log').scrollTop, scrollY].map((n) => n > 0));
        const isInSight = (id, words) => driver.page.evaluate(([id, words]) => {
          const el = document.getElementById(id);
          const node = [...el.childNodes].at(-1).firstChild ?? el.firstChild;
          const range = document.createRange();
          range.setStart(node, node.data.indexOf(words));
          range.setEnd(node, node.data.indexOf(words) + words.length);
          const [r, box] = [range.getBoundingClientRect(), el.getBoundingClientRect()];
          return r.left >= box.left && r.right <= box.right && r.top >= Math.max(0, box.top) && r.bottom <= Math.min(innerHeight, box.bottom);
        }, [id, words]);
        assert.equal((await run({ scrollTo: 'Step 1' })).text, 'already on screen');
        assert.deepEqual(await at(), [false, false, false]);
        assert.equal((await run({ scrollTo: 'Step 40 finished' })).text, 'found further on in a long text');
        assert.ok(await isInSight('log', 'Step 40 finished'));
        assert.equal((await run({ scrollTo: 'Step 4' })).text, 'already on screen', 'one of them is in sight');
        await run({ scrollTo: 'Saturday' });
        assert.ok(await isInSight('side', 'Saturday'));
        await run({ scrollTo: 'Verse 70 halfway' });
        assert.ok(await isInSight('story', 'Verse 70 halfway'));
        assert.deepEqual(await at(), [true, true, true]);
      });
      await t.test('lists whose label stands in a box of its own', async () => {
        await driver.open(`${base}/rows-of-two-boxes`);
        await assert.rejects(run({ type: { text: 'Amber', into: 'Colors' } }), /cannot be changed by typing\. If a tap on it opens/);
        await driver.open(`${base}/rows-of-two-boxes`);
        await run({ select: { text: 'Town', option: 'Oslo' } });
        await run({ select: { text: 'Colors', option: 'Violet' } });
        await run({ select: { text: 'Colors', option: 'Amber' } });
        await see('Oslo;Violet;Amber;');
        await run({ select: { text: 'Fruit', option: 'Plum' } });
        await run({ select: { text: 'Drink', option: 'Water' } });
        await see('Oslo;Violet;Amber;Plum;Water;');
        await assert.rejects(run({ select: { text: 'Town', option: 'Paris', timeout: 1500 } }), /the list has no option "Paris"\. It shows: Lima \| /);
        await assert.rejects(run({ select: { text: 'Remark', option: 'Paris', timeout: 1500 } }), /opened no list with "Paris"/);
      });
      await t.test('dates in fields that say their own order', async () => {
        await driver.open(`${base}/masked-dates`);
        assert.deepEqual(await run({ type: { text: '2026-07-18', into: 'Start' } }), {});
        assert.deepEqual(await run({ type: { text: '2026-11-05', into: 'End' } }), {});
        await see('07/18/2026 to 05.11.2026');
      });
      await t.test('fields with their words in a box beside them, and a list that fades away or waits for letters', async () => {
        await run({ open: `${base}/words-beside` });
        await run({ type: { into: 'Loudness', text: '23' } });
        await see('Loudness 23');
        await run({ type: { into: 'Depth', text: '30' } });
        await see('Depth 30');
        await run({ select: { text: 'Harbour', option: 'Genoa' } });
        await see('Harbour Genoa');
        await run({ select: { text: 'Paints', option: 'Ochre' } });
        await run({ select: { text: 'Paints', option: 'Umber', timeout: 5000 } });
        await run({ select: { text: 'Paints', option: 'Sienna', timeout: 5000 } });
        await see('Paints Ochre,Umber,Sienna');
        await run({ open: `${base}/words-beside` });
        await assert.rejects(run({ select: { text: 'Harbour', option: 'Lima', timeout: 3000 } }), /tapping this opened no list with "Lima"/);
        assert.equal(await driver.page.evaluate(() => document.querySelector('[aria-autocomplete]').value), '', 'what was typed does not stay');
      });
      await t.test('options with a picture before their words, and a field that suggests words', async () => {
        await run({ open: `${base}/pictures-and-suggestions` });
        await run({ select: { text: 'Pet', option: 'Dog' } });
        await see('Pet d');
        await run({ select: { text: 'Land', option: 'Poland' } });
        await see('Land PL');
        await run({ select: { text: 'Port', option: 'oslo' } });
        await see('Port Oslo');
        await run({ select: { text: 'Port', option: 'Genoa' } });
        await see('Port GOA');
        await assert.rejects(run({ select: { text: 'Port', option: 'Rome', timeout: 100 } }), /the list has no option "Rome"\. It has: Oslo \| Genoa/);
      });
      await t.test('a finger on a label over two lines stays off the field in the other line', async () => {
        await run({ open: `${base}/two-lines` });
        await run({ tap: 'City' });
        await run({ key: 'tab' });
        await run({ tap: 'Week' });
        assert.equal(await driver.page.evaluate(() => document.activeElement.id), 'week');
      });
      await t.test('an option in a closed branch of a tree is found, and other trees stay as they are', async () => {
        await run({ open: `${base}/closed-branches` });
        await run({ select: { text: 'Plant', option: 'Elm' } });
        await see('Elm');
        await run({ select: { text: 'Animal', option: 'Cod' } });
        await see('Cod');
        await run({ assertNotVisible: 'Notes' });
        await assert.rejects(run({ select: { text: 'Animal', option: 'Newt', timeout: 1500 } }), /the list has no option "Newt"/);
        // This one draws only the rows in sight, scrolls for keys alone, and starts at the top again after each branch.
        await run({ open: `${base}/long-tree` });
        await run({ select: { text: 'Part', option: 'Back 7' } });
        await see('Chose Back 7');
        await run({ select: { text: 'Part', option: 'Back 9' } }); // the last row
        await see('Chose Back 9');
      });
      await t.test('a date goes into a field that goes on by itself after each part', async () => {
        await run({ open: `${base}/date-by-parts` });
        for (const [text, shown] of [['2027-03-09', '09/03/2027'], ['2028-11-12', '12/11/2028']]) {
          await run({ type: { into: 'Due', text } });
          await run({ key: 'Tab' });
          await see(`Got ${shown}`);
          await run({ open: `${base}/date-by-parts` });
        }
      });
      await t.test('a list under the open list of the one before gets its own choice', async () => {
        await run({ open: `${base}/list-over-list` });
        await run({ select: { text: 'Pick', option: 'Blue' } });
        await see('pick:Blue');
        await run({ select: { text: 'Tags', option: 'Green' } });
        await run({ select: { text: 'Pick', option: 'Red' } });
        await see('pick:Blue,Red,tags:Green');
      });
      await t.test('a clear sheet over a row, and a list that is always open, do not stand in the way of a choice', async () => {
        await run({ open: `${base}/clear-sheets` });
        await run({ select: { text: 'Color', option: 'Green' } });
        await see('Got Green');
        await run({ select: { text: 'Kind', option: 'Odd' } });
        await see('Kind Odd');
      });
      await t.test('a date and a time go into number fields for each part', async () => {
        await run({ open: `${base}/number-parts` });
        for (const [into, text, shown] of [['Birthday', '2027-03-09', 'day 3 9 2027'], ['Birthday', '2028-11-12', 'day 11 12 2028'], ['Alarm', '07:35', 'time 7 35 am'], ['Alarm', '12:05', 'time 12 5 pm'], ['Alarm', '00:07', 'time 12 7 am']]) {
          await run({ type: { into, text } });
          await see(shown);
        }
      });
      await t.test('a time in words is not written twice where the field finishes it', async () => {
        await run({ open: `${base}/finishes-time` });
        await run({ type: { into: 'Meeting', text: '03/09/2027 2:20 PM' } });
        assert.equal(await driver.page.inputValue('#meet'), '03/09/2027 2:20 PM');
      });
      await t.test('a list whose name belongs to the field inside it opens', async () => {
        await run({ open: `${base}/named-inside` });
        for (const [text, option] of [['Beta', 'Green'], ['Alpha', 'Red']]) {
          await run({ select: { text, option } });
          await see(`${text} ${option}`);
        }
      });
      await t.test('a list that a script hides and draws again is chosen from where it shows', async () => {
        await run({ open: `${base}/hidden-select` });
        for (const option of ['Green', 'Red']) {
          await run({ select: { text: 'Pick', option } });
          await see(`Pick ${option}`);
        }
        await run({ select: { text: 'Shade', option: 'Green' } });
        await see('Shade Green');
      });

      await t.test('an open list of the browser beside a drawn one keeps its options to itself', async () => {
        await run({ open: `${base}/open-select` });
        await run({ select: { text: 'Colours', option: 'Green' } });
        await see('Colours Green');
      });

      await t.test('a list that is a web component opens from a label that is one too', async () => {
        await run({ open: `${base}/own-parts` });
        for (const [text, option] of [['Size', 'Green'], ['Tone', 'Red']]) {
          await run({ select: { text, option } });
          await see(`${text.toLowerCase()} ${option}`);
        }
      });

      await t.test('a web component that lies over another is closed by a tap beside it', async () => {
        await run({ open: `${base}/stacked-parts` });
        await run({ tap: 'Wifi' });
        await see('Wifi on');
      });

      await t.test('a choice never goes into another list of the form', async () => {
        await run({ open: `${base}/other-list` });
        await run({ select: { text: 'Tint', option: 'Green' } });
        await see('Tint Green');
        await assert.rejects(run({ select: { text: 'Nickname', option: 'Red', timeout: 1000 } }), /not a list|opened no list/);
        await see('Tint Green');
        await run({ select: { text: 'Tags', option: 'Red' } });
        await see('Tags Red');
      });

      await t.test('a list that shows only what fits the field takes another choice', async () => {
        await run({ open: `${base}/looks-up` });
        for (const option of ['Green', 'Blue']) {
          await run({ select: { text: 'Shade', option } });
          await see(option);
        }
      });

      await t.test('text goes into an editor by the label of the field that it hides', async () => {
        await run({ open: `${base}/kept-field` });
        await run({ scrollTo: 'Story' });
        for (const text of ['Hello', 'Bye']) {
          await run({ type: { text, into: 'Story' } });
          await see(`Story ${text}`);
        }
        await run({ scrollTo: 'Notes' });
        await run({ type: { text: 'Milk', into: 'Notes' } });
        await see('Notes Milk');
      });

      await t.test('a list that offers to make what is typed gets a new entry', async () => {
        await run({ open: `${base}/new-entry` });
        for (const option of ['Trip', 'Work']) {
          await run({ select: { text: 'Folder', option } });
          await see(`Made ${option}`);
        }
      });

      await t.test('an error says beside what a button shows only under the pointer', async () => {
        await run({ open: `${base}/row-tools` });
        const why = (words) => new RegExp(`not on screen after 0\\.1s\\. It shows only (while the pointer is over|after a tap on) the row of "${words}"`);
        await assert.rejects(run({ tap: { text: 'delete', timeout: 100 } }), why('Tea'));
        await assert.rejects(run({ tap: { text: 'More', timeout: 100 } }), why('Milk'));
        await assert.rejects(run({ tap: { text: 'Print', timeout: 100 } }), /^Error: "Print" not on screen after 0\.1s\. Visible: /);
        await run(driver.profile.hasTouch ? { tap: 'Tea' } : { hover: 'Tea' });
        await run({ tap: 'Delete' });
        await see('Deleted');
      });

      await t.test('a form with a field named "id" is read like any other', async () => {
        await run({ open: `${base}/own-names` });
        assert.equal((await driver.elements()).find((e) => e.text === 'Order')?.id, 'order');
        await run({ type: { text: 'Rome', into: 'City' } });
        await run({ tap: 'Send' });
        await see('Sent Rome');
        await assert.rejects(run({ tap: { id: 'low', timeout: 100 } }), /It is on another part of the page/);
        await run({ scrollTo: { id: 'low' } });
        await see('Far down');
      });

      await t.test('select finds a list that is drawn before the hidden one', async () => {
        await run({ open: `${base}/hidden-before` });
        await run({ select: { text: 'Drink', option: 'Milk' } });
        await see('None and Milk');
        await run({ select: { text: 'Town', option: 'Rome' } });
        await see('Rome and Milk');
        await assert.rejects(run({ select: { text: 'Shape', option: 'Round' } }), /the page hides this list/);
      });

      await t.test('select finds a list below the edge of the screen, and under an open calendar', async () => {
        await run({ open: `${base}/under-edge` });
        await run({ select: { text: 'Kind', option: 'Milk' } });
        await see('Chose Milk');
        await run({ open: `${base}/under-edge` });
        await run({ type: { text: 'Monday', into: 'Day' } });
        await run({ select: { text: 'Kind', option: 'Milk' } });
        await see('Chose Milk');
      });

      await t.test('select gives up in a list that goes on without end', async () => {
        await run({ open: `${base}/endless-list` });
        driver.keysTimeout = 500;
        try {
          await assert.rejects(run({ select: { text: 'Week', option: 'Never', timeout: 500 } }), /the list has no option "Never"/);
        } finally {
          delete driver.keysTimeout;
        }
      });

      await t.test('an error lists what lies on top first, and each text once', async () => {
        await run({ open: `${base}/on-top` });
        await assert.rejects(run({ tap: { text: 'Cut', timeout: 100 } }), /Visible: Copy \| Paste \| Link 0 \| /);
      });

      await t.test('a row dropped on another changes places with it', async () => {
        await run({ open: `${base}/sort-list` });
        await run({ drag: { text: 'Apple', to: 'Plum' } });
        await see('Plum then Apple');
        await run({ drag: { text: 'Apple', to: 'Plum' } });
        await see('Apple then Plum');
      });
      await t.test('a link that wraps over two lines', async () => {
        await run({ open: `${base}/wrap` });
        assert.equal(await driver.page.evaluate(() => document.querySelector('a').getClientRects().length), 2);
        assert.doesNotMatch((await run({ tap: 'our terms' })).text, /covered/);
        await see('Opened');
      });
      await t.test('text that stands in the page itself', async () => {
        await run({ open: `${base}/bare` });
        const bare = (await driver.elements()).filter((e) => e.role === 'text');
        assert.deepEqual(bare.map((e) => [e.text, e.coveredBy]), [['Hello world', undefined], ['Behind', 'div#note "Notice"']]);
      });
      await t.test('requests that fail, without what may be private in them', async () => {
        const outDir = await mkdtemp(join(tmpdir(), 'os-page-'));
        const { ok, steps } = await runFlow(driver, parseFlow([{ open: `${base}/save` }, { tap: { id: 'name' } }, { type: 'Ada L' }, { tap: 'Save' }, { wait: 300 }, { tap: 'Sync' }, { wait: 300 }, { tap: 'Old link' }, { assertVisible: 'Not here' }]), { outDir });
        assert.ok(ok, JSON.stringify(steps));
        const notes = steps.flatMap((s) => s.notes ?? []);
        assert.ok(notes.includes(`POST ${base}/api/••• answered 500 Internal Server Error`), notes.join('\n'));
        assert.ok(notes.some((n) => n.startsWith('the page logged an error: save failed at')), notes.join('\n'));
        assert.ok(notes.some((n) => n.startsWith('GET http://127.0.0.1:1/x failed: ')), notes.join('\n'));
        assert.ok(notes.includes('the server answered 404 Not Found'), notes.join('\n'));
        assert.doesNotMatch(await readFile(join(outDir, 'report.json'), 'utf8'), /t0ken|Ada|Failed to load resource/);
      });
      await t.test('links that lead nowhere', async () => {
        await run({ open: `${base}/save` });
        driver.takeNotes();
        await run({ tap: 'New tab' });
        await see('Not here');
        assert.deepEqual(driver.takeNotes(), ['the server answered 404 Not Found']);
        await driver.page.close();
        await run({ tap: 'Dead link' });
        await run({ wait: 500 });
        assert.match(driver.takeNotes().join(), /^GET http:\/\/127\.0\.0\.1:1\/dead failed: /);
      });
      await t.test('going back says when there is nowhere to go', async () => {
        await run({ open: `${base}/stuck` });
        await run({ open: `${base}/save` });
        await run({ tap: 'Menu' });
        assert.deepEqual(await run('back'), {});
        assert.equal(driver.page.url(), `${base}/save`);
        assert.deepEqual(await run('back'), {});
        await see('Short page');
        const fresh = await createDriver('browser', { device });
        try {
          assert.deepEqual(await runStep(fresh, normalizeStep('back')), { text: 'there was no page to go back to' });
        } finally {
          await fresh.stop();
        }
      });
      await t.test('the location', async () => {
        await run({ open: `${base}/map` });
        await run({ location: { latitude: -6.2, longitude: 106.8 } });
        await run({ tap: 'Find me' });
        await see('At -6.2 106.8');
        await run({ location: { latitude: 52.37, longitude: 4.9 } });
        await see('At 52.37 4.9');
        assert.deepEqual(await run({ location: { route: ['52.37, 4.9', [52.38, 4.9]], speed: '2000 km/h' } }), { text: 'went 1.1 km in 2s' });
        await see('At 52.38 4.9');
        // Chrome must not refuse other things now, such as copying.
        await run({ open: `${base}/copy` });
        await run({ tap: 'Copy code' });
        await run({ assertCopied: 'SAVE20' });
      });
      await t.test('tapping what slides in', async () => {
        await run({ open: `${base}/sheet` });
        await run({ tap: 'Cart' });
        await run({ tap: 'Pay' });
        await see('Paid');
      });
      await t.test('tapping what a script moves', async () => {
        for (const page of ['pushed', 'pushed-frame']) {
          await run({ open: `${base}/${page}` });
          await run({ tap: 'More' });
          await run({ tap: 'Send' });
          await see('Sent');
          await run({ tap: 'Cart' });
          await run({ tap: 'Pay' });
          await see('Paid');
        }
      });
      await t.test('noticing that something moved since the last look', async () => {
        await run({ open: `${base}/pushed` });
        const [cart] = (await driver.elements()).filter((e) => e.text === 'Cart');
        assert.equal(await driver.isMoving(cart), false);
        await driver.page.evaluate(() => (document.querySelector('button').style.marginTop = '90px'));
        assert.equal(await driver.isMoving(cart), 'left');
      });
      await t.test('typing into a field that opens up later', async () => {
        await run({ open: `${base}/locked` });
        await run({ type: { text: 'Ada', into: 'First', reveal: true } });
        await see('First Ada');
        await run({ type: { text: 'Byron', into: 'Last', reveal: true } });
        await see('Last Byron');
      });
      await t.test('scrolling down a very long page', async () => {
        await run({ open: `${base}/long` });
        const { text } = await run({ scrollTo: 'Item 1400' });
        assert.match(text, /^found after 1\d swipes$/);
        await see('Item 1400');
      });
      await t.test('using a page before its scripts work', async () => {
        for (const [step, seen] of [[{ tap: 'Buy' }, 'Bought'], [{ tap: 'Shop' }, 'Shop'], [{ select: { text: 'City', option: 'Rome' } }, 'Rome']]) {
          await run({ open: `${base}/asleep` });
          await run(step);
          await run({ assertVisible: { id: 'out', text: seen, timeout: 3000 } });
        }
        await run({ tap: 'Again' });
        await run({ assertVisible: 'None' });
        await run({ tap: 'Buy' });
        await see('Bought');
        await run({ open: `${base}/shared-worker` });
        const started = Date.now();
        await run({ tap: 'Go' });
        await see('Worked');
        assert.ok(Date.now() - started < 4000, 'the tap waited for the script of a shared worker');
      });
      await t.test('going on after a question of the browser itself', async () => {
        await run({ open: `${base.replace('127.0.0.1', 'localhost')}/questions` });
        for (const [i, [button, answer]] of [['Device', 'NotFoundError'], ['Show ID', 'NotAllowedError']].entries()) {
          await run({ tap: button });
          await run({ wait: 300 });
          await run({ tap: 'Tap' });
          await see(`${i + 1} taps`);
          await see(answer);
        }
      });
      await t.test('typing into an editor that draws its own text', async () => {
        await run({ open: `${base}/drawn-editor` });
        await run({ type: { text: 'new', into: 'Code', reveal: true } });
        await see('Now new');
      });
      await t.test('a list on a page that is scaled or zoomed', async () => {
        for (const page of ['shrunk', 'enlarged', 'zoomed']) {
          for (const step of [{ text: 'Row 33' }, { text: 'Row 33', in: 'Row 2' }]) {
            await run({ open: `${base}/${page}` });
            await run({ scrollTo: step });
            await run({ tap: 'Row 33' });
            await see('Chose 33!');
          }
        }
      });
      await t.test('the first of several equal rows, although less of the last one shows', async () => {
        await run({ open: `${base}/equal-rows` });
        await run({ tap: 'Rome' });
        await see('Chose 1');
        // Of the first row, only a strip is left.
        await driver.page.evaluate(() => (document.getElementById('list').scrollTop = 25));
        await run({ tap: 'Rome' });
        await see('Chose 2');
      });
      await t.test('a row that lies under the border of its list', async () => {
        await run({ open: `${base}/bordered` });
        assert.equal((await driver.elements()).some((e) => e.text === 'Row 5'), false);
        await run({ scrollTo: 'Row 5' });
        await run({ tap: 'Row 5' });
        await see('Chose 5!');
      });
      await t.test('a list that opens slowly, a growing tree and a knob far from its name', async () => {
        await run({ open: `${base}/slow-list` });
        await run({ select: { text: 'City', option: 'Rome' } });
        await see('Chose Rome');
        await see('0 keys');
        await run({ tap: 'Europe' });
        await run({ tap: 'Italy' });
        await see('Italy');
        await run({ type: { into: 'Volume', text: '53' } });
        await see('Volume 53');
      });
      await t.test('an app of web components, with a sheet that slides in', async () => {
        await run({ open: `${base}/app-frame` });
        await run({ tap: 'Films' });
        await see('Tab Films');
        await run({ tap: 'City' });
        await run({ tap: 'Rome' });
        await see('Chose Rome');
        await run({ select: { text: 'City', option: 'Lima' } });
        await see('Chose Lima');
        await run({ scrollTo: 'Send it' });
        await run({ tap: 'Send it' });
        await see('Deep');
      });
      await t.test('a long list that still moves its rows after scrolling', async () => {
        await run({ open: `${base}/shifting-list` });
        await run({ select: { text: 'City', option: 'City 150' } });
        await see('Chose City 150');
      });
      await t.test('see-through sliders and lists, two choices in one list, and states that only scripts see', async () => {
        await run({ open: `${base}/see-through` });
        await run({ select: { text: 'Size', option: 'Large' } });
        await see('Size Large');
        await run({ type: { into: 'Loud', text: '35' } });
        await see('Loud 35');
        await run({ type: { into: 'Bass', text: '70' } });
        await see('Bass 70');
        await run({ tap: 'Choose' });
        await see('Opened');
        await run({ select: { text: 'Toppings', option: 'Ham' } });
        await run({ select: { text: 'Toppings', option: 'Corn' } });
        await see('With Ham,Corn');
        await run({ assertVisible: { text: 'Mail', state: 'selected' } });
        await run({ tap: 'Films' });
        await run({ assertVisible: { text: 'Films', state: 'selected' } });
        await run({ assertVisible: { text: 'Agree', state: 'not checked' } });
        await run({ tap: 'Agree' });
        await run({ assertVisible: { text: 'Agree', state: 'checked' } });
      });
      await t.test('a row of pictures with an arrow over it, and places in a picture', async () => {
        await run({ open: `${base}/pulled-row` });
        await run({ swipe: { direction: 'left', text: 'One' } });
        await run({ tap: 'Buy two' });
        await see('Bought two');
        await run({ open: `${base}/picture-map` });
        await run({ tap: 'Hall' });
        await see('In the hall');
        await run({ tap: 'Kitchen' });
        await see('In the kitchen');
      });
      await t.test('choosing a second option in a list that stays open', async () => {
        await run({ open: `${base}/several` });
        await run({ select: { text: 'Color', option: 'Red' } });
        await run({ select: { text: 'Color', option: 'Gray' } });
        await see('Chose Red and Gray');
        await run({ open: `${base}/several` });
        await run({ select: { text: 'City', option: 'Rome' } });
        await run({ select: { text: 'City', option: 'Lima' } });
        await run({ select: { id: 'city', option: 'Oslo' } });
        await see('Chose Rome and Lima and Oslo');
        await assert.rejects(run({ select: { text: 'City', option: 'Paris', timeout: 900 } }), /the list has no option "Paris"\. It shows: Oslo \| Rome \| Lima/);
      });
      await t.test('a menu that is still closed and tabs that are cut off', async () => {
        await run({ open: `${base}/closed-menu` });
        await run({ tap: 'File' });
        await run({ tap: 'New' });
        await see('New file');
        await assert.rejects(run({ tap: { text: 'Tab 9', timeout: 300 } }), /not on screen/);
        await run({ scrollTo: { text: 'Tab 9', in: 'Tab 1', direction: 'left' } });
        await run({ tap: 'Tab 9' });
        await see('Tab 9');
      });
      await t.test('typing a date into a field with a box for each part', async () => {
        await run({ open: `${base}/date-pieces` });
        await run({ type: { into: 'Birthday', text: '1/8/2031' } });
        await see('Born 1-8-2031');
        await run({ type: { into: 'Birthday', text: '12/25/1999' } });
        await see('Born 12-25-1999');
        await run({ type: { into: 'Year', text: '2027' } });
        await see('Born 12-25-2027');
        await run({ type: { into: 'Birthday', text: '2030-02-07' } });
        await see('Born 2-7-2030');
        const started = Date.now();
        await run({ tap: 'Birthday' });
        assert.ok(Date.now() - started < 2500, 'waited for the boxes to go away');
      });
      await t.test('choosing from a list that a page draws itself', async () => {
        await run({ open: `${base}/drawn-lists` });
        await run({ select: { text: 'City', option: 'Rome' } });
        await see('Chose Rome');
        await run({ select: { id: 'city', option: 'oslo' } });
        await see('Chose Oslo');
        await run({ select: { text: 'Year', option: '1984' } });
        await see('Chose 1984');
        await assert.rejects(run({ select: { text: 'City', option: 'Paris', timeout: 900 } }), /the list has no option "Paris"\. It shows: Oslo \| Rome \| Lima/);
        await assert.rejects(run({ select: { text: 'City', option: 'Lima' } }), /the option "Lima" cannot be chosen/);
        await assert.rejects(run({ select: { text: 'Pay', option: 'Lima' } }), /this is not a list of options/);
      });
      await t.test('lists, boxes, tabs and sliders that say little about themselves', async () => {
        await run({ open: `${base}/bare-widgets` });
        await run({ select: { text: 'Gender', option: 'Male' } });
        await see('gender Male');
        await run({ select: { text: 'Tags', option: 'Red' } });
        await run({ select: { text: 'Tags', option: 'Green' } });
        await see('Tags Red,Green');
        await run({ assertVisible: { text: 'Cash', state: 'checked' } });
        await run({ tap: 'Newsletter' });
        await run({ assertVisible: { text: 'Newsletter', state: 'checked' } });
        await run({ assertVisible: { text: 'Card', state: 'not checked' } });
        await run({ select: { text: 'Color', option: 'Blue' } });
        await see('color Blue');
        await assert.rejects(run({ select: { text: 'Color', option: 'Pink', timeout: 900 } }), /the list has no option "Pink"\. It shows: Red \| Blue$/);
        await run({ assertVisible: { text: 'Alerts', state: 'not checked' } });
        await run({ tap: 'Alerts' });
        await run({ assertVisible: { text: 'Alerts', state: 'checked' } });
        await run({ assertVisible: { text: 'Orders', state: 'selected' } });
        await run({ assertVisible: { text: 'Refunds', state: 'not selected' } });
        await run({ type: { into: 'Volume', text: '70' } });
        await see('Volume 70.');
        await run({ scrollTo: { text: 'Town 15', in: 'Town 1' } });
        await run({ tap: 'Town 15' });
        await see('Picked Town 15');
        await run({ scrollTo: { text: 'Row 58', exact: true, in: { text: 'Row 2', exact: true } } });
      });
      await t.test('chips, lists that fade away, and long rows of tabs', async () => {
        await run({ open: `${base}/fading-lists` });
        await run({ type: { into: 'Tags', text: 'Milk' } });
        await see('Tag Milk');
        await run({ select: { text: 'City', option: 'Rome' } });
        await run({ select: { text: 'City', option: 'Oslo' } });
        await see('To Oslo');
        await run({ scrollTo: { text: 'Part 11', direction: 'right' } });
        await run({ tap: 'Part 11' });
        await see('Part 11.');
      });
      await t.test('fields and buttons that hold back what they are', async () => {
        await run({ open: `${base}/shy-fields` });
        await run({ tap: 'Delete it' });
        await run({ tap: 'Yes, delete' });
        await see('Gone');
        await run({ assertVisible: { text: 'Public', exact: true, state: 'not checked' } });
        await run({ tap: { text: 'Public', exact: true } });
        await run({ assertVisible: { text: 'Public', exact: true, state: 'checked' } });
        for (const [into, text] of [['Code', '4821'], ['Guests', '3'], ['Volume', '70'], ['Day', '2026-07-18']]) {
          await run({ type: { text, into, reveal: true } });
          await see(`${into} ${text}`);
        }
      });
      await t.test('fields with more around them than their label says', async () => {
        await run({ open: `${base}/framed-fields` });
        await run({ tap: 'More' });
        await run({ tap: 'Copy' });
        await see('Copied');
        for (const [into, text] of [['Tags', 'Milk'], ['Seats', '3'], ['Price', '12']]) {
          await run({ type: { text, into, reveal: true } });
          await see(`${into} ${text}`);
        }
        await run({ select: { text: 'City', option: 'Town 48' } });
        await see('To Town 48');
      });
      await t.test('an app made with Flutter, which paints itself into a picture', async () => {
        await run({ open: `${base}/painted-app` });
        assert.ok((await texts()).includes('Said None'), 'the first look waits for the app');
        await run({ assertVisible: { text: 'Home', state: 'selected' } });
        for (const text of ['Ann', 'Bob']) {
          await run({ type: { text, into: 'Name' } });
          await see(`Said Name ${text}`);
        }
        await run({ tap: { id: 'buy' } });
        await see('Said Buy now');
        await run({ type: { text: '35', into: 'Volume' } });
        await see('Said Volume 35');
        await run({ type: { text: 'ja', into: 'Search' } });
        await see('Said Search ja');
        await run({ type: { text: 'cherry', into: 'Apple' } });
        await see('Said Cherry');
        await run({ type: { text: 'Banana', into: 'Cherry' } });
        await see('Said Banana');
        await assert.rejects(run({ type: { text: 'Kiwi', into: 'Banana' } }), /this wheel has no "Kiwi"/);
        await run({ select: { text: 'City', option: 'Solo' } });
        await see('Said Solo');
        await run({ select: { text: 'Color', option: 'Medan' } });
        await see('Said Medan');
        await run({ swipe: 'up' });
        await see('Row 4');
        await run({ scrollTo: { text: 'Row 1', exact: true, direction: 'down' } });
        await run({ doubleTap: 'Hold me' });
        await see('Said Twice');
        assert.ok(!(await driver.elements()).some(({ id }) => id.startsWith('flt-')));
      });
      await t.test('an app made with Streamlit: hidden sliders, a list that opens on its arrow, files and a table that is a picture', async () => {
        await run({ open: `${base}/data-app` });
        const photo = fileURLToPath(new URL('fixtures/photo.png', import.meta.url));
        await run({ type: { text: '70', into: 'Volume' } });
        await see('Volume 70');
        await run({ type: { text: '0', into: 'Volume' } });
        await see('Volume 0');
        await run({ type: { text: 'xl', into: 'Size' } });
        await see('Size 3');
        await run({ type: { text: '1', into: 'Size' } });
        await see('Size 1');
        await assert.rejects(run({ type: { text: 'huge', into: 'Size' } }), /this slider has no "huge"/);
        await run({ select: { text: 'Town', option: 'Town 41' } });
        await see('Went to Town 41');
        await run({ upload: { text: 'Photo', file: photo } });
        await see('photo.png');
        await assert.rejects(run({ upload: { text: 'Photo', file: [photo, photo] } }), /one file at a time/);
        await run({ tap: 'Row 21' });
        await see('column 1 21');
        await run({ tap: 'Paid' });
        await see('column 2 title');
        await run({ tap: { text: 'false', inside: 'Row 21' } });
        await see('column 2 21');
        await run({ assertVisible: { text: 'true', inside: 'Row 22', state: 'checked' } });
        await run({ assertVisible: { text: 'Row 20', state: 'selected' } });
        await run({ assertNotVisible: 'Row 19' });
      });
      await t.test('apps made with Web Awesome: words in a dialog, a menu out of a menu, a time in pieces and stars', async () => {
        await run({ open: `${base}/awesome` });
        await run({ type: { text: '14:30', into: 'Start' } });
        await see('Hour 14:30');
        await run({ type: { text: '4', into: 'Stars' } });
        await see('Stars 4');
        await run({ tap: '2 of 3' });
        await see('Mood 2');
        await run({ assertVisible: { text: '2 of 3', state: 'checked' } });
        await run({ tap: 'Menu' });
        await run({ tap: 'More' });
        await run({ tap: 'Deep' });
        await see('Went deep');
        await run({ assertNotVisible: 'Really now?' });
        await run({ tap: 'Ask' });
        await see('Really now?');
      });
      await t.test('apps made with PrimeReact: fields that disturb the typing, a slider under a loose label and a list beside a field', async () => {
        await run({ open: `${base}/disturbed` });
        await run({ type: { text: '5551234567', into: 'Phone' } });
        await see('Phone 5551234567');
        await run({ type: { text: 'AB12', into: 'Code' } });
        await see('Code AB12');
        await run({ type: { text: '2026-07-18', into: 'Day' } });
        await see('Day 2026-07-18');
        await run({ type: { text: '12.34', into: 'Pieces' } });
        await see('Pieces 12.34');
        await run({ type: { text: '27', into: 'Volume' } });
        await see('Volume 27');
        await run({ select: { text: 'City', option: 'Lima' } });
        await see('City Lima');
      });
      await t.test('apps made with UI5, Syncfusion and Semi Design: loose names, lists that fade in, numbers and rows', async () => {
        await run({ open: `${base}/office-kits` });
        await run({ select: { text: 'City', option: 'Lima' } });
        await see('City Lima');
        for (const [name, text] of [['Phone', '555'], ['Count', '42'], ['Tags', 'new'], ['Code', '123'], ['Stars', '4']]) {
          await run({ type: { into: name, text } });
          await see(`${name} ${text}`);
          if (name !== 'Phone') continue;
          await run('clear');
          await see('Phone gone');
        }
        await run({ assertVisible: { text: 'Dark', state: 'checked' } });
        for (const text of ['Oslo', 'Fruit', '4']) await run({ assertVisible: { text, exact: true, state: 'selected' } });
        await run({ select: { text: 'Towns', option: 'Bern' } });
        await run({ select: { text: 'Towns', option: 'Kyiv' } });
        await see('Towns Bern,Kyiv');
      });
      await t.test('apps made with Vuestic, Naive UI and Ark UI: lists, sliders and switches', async () => {
        await run({ open: `${base}/more-kits` });
        await run({ select: { text: 'City', option: 'Lima' } });
        await see('City Lima');
        await run({ type: { text: '27', into: 'Volume' } });
        await see('Volume 27');
        for (const name of ['Dark', 'Loud', 'Fast']) {
          await run({ tap: name });
          await see(`${name} true`);
          await run({ assertVisible: { text: name, state: 'checked' } });
        }
      });
      await t.test('apps made with Reflex and Mesop: words beside a switch or a slider, an open list and a field that moves', async () => {
        await run({ open: `${base}/kit-app` });
        await run({ assertNotVisible: { text: 'on', exact: true } });
        await run({ tap: 'Dark' });
        await see('Dark true');
        await run({ assertVisible: { text: 'Dark', state: 'checked' } });
        await run({ type: { text: '27', into: 'Volume' } });
        await see('Volume 27');
        await run({ select: { text: 'Cities', option: 'Rome' } });
        await run({ select: { text: 'Cities', option: 'Lima' } });
        await see('Cities Rome,Lima');
        await run({ tap: { x: 5, y: 5 } });
        await run({ type: { text: '7/18/2026', into: 'Day' } });
        await see('Day 7/18/2026');
      });
      await t.test('apps made with Python: boxes, lists, sliders and dates whose names are not tied to them', async () => {
        await run({ open: `${base}/python-app` });
        await run({ tap: 'Agree' });
        await see('Agree true');
        await run({ assertVisible: { text: 'Agree', state: 'checked' } });
        await run({ tap: 'Dark' });
        await see('Dark true');
        await run({ assertVisible: { text: 'Dark', state: 'checked' } });
        for (const [into, text] of [['Volume', '70'], ['Speed', '30']]) {
          await run({ type: { text, into } });
          await run({ key: 'tab' });
          await see(`${into} ${text}`);
        }
        await run({ select: { text: 'Cities', option: 'Rome' } });
        await see('Cities Rome');
        await run({ select: { text: 'Cities', option: 'Lima' } });
        await see('Cities Rome,Lima');
        await run({ type: { text: '2026-07-18\n', into: 'Born' } });
        await see('Born 2026-07-18');
        await run({ type: { text: '64', into: 'Size' } });
        await see('Size 64');
        await run({ type: { text: '2027-08-19', into: 'Day' } });
        await see('Day 8/19/2027');
      });
      await t.test('setting a slider that a page draws itself', async () => {
        await run({ open: `${base}/drawn-sliders` });
        for (const [into, text] of [['Volume', '70'], ['Zoom', '2.5'], ['Seats', '35'], ['Volume', '12']]) {
          await run({ type: { text, into, reveal: true } });
          await see(`${into} ${text}.`);
        }
        await assert.rejects(run({ type: { text: '33', into: 'Seats' } }), /this slider moves in steps of 5, so it stops at 35/);
        await assert.rejects(run({ type: { text: '101', into: 'Volume' } }), /this slider goes from 0 to 100/);
        await assert.rejects(run({ type: { text: 'loud', into: 'Volume' } }), /this slider does not take that value\. Example: 7/);
      });
      await t.test('labels that belong to no field, and to a web component', async () => {
        await run({ open: `${base}/untied` });
        await run({ type: { text: 'Ada', into: 'Name', reveal: true } });
        await see('Hello Ada');
        await run({ select: { text: 'City', option: 'Rome' } });
        await see('To Rome');
        await run({ assertVisible: { text: 'Wifi', state: 'not checked' } });
        await run({ tap: 'Wifi' });
        await run({ assertVisible: { text: 'Wifi', state: 'checked' } });
      });
      await t.test('typing into an editor whose field nobody sees', async () => {
        await run({ open: `${base}/hidden-editor` });
        for (const name of ['Dot', 'Clear', 'Cut', 'Away']) {
          await run({ type: { text: 'new', into: name, reveal: true } });
          await see(`${name} got new`);
        }
        await assert.rejects(run({ tap: { text: 'Trap', timeout: 300 } }), /"Trap" not on screen/);
      });
      await t.test('tapping a menu that is still opening', async () => {
        await run({ open: `${base}/opening` });
        await run({ tap: 'Menu' });
        await run({ tap: 'Oslo' });
        await see('City Oslo');
        await run({ tap: 'Attach' });
        await run({ upload: { text: 'Browse', file: 'package.json' } });
        await see('Sent package.json');
        await run({ tap: 'Attach again' });
        await run({ upload: { text: 'Pick', file: 'README.md' } });
        await see('Sent README.md');
      });
      await t.test('uploading a file', async () => {
        await run({ open: `${base}/files` });
        driver.takeNotes();
        await run({ upload: { text: 'Choose photo', file: 'package.json' } });
        await see('Got package.json');
        assert.deepEqual(await run({ upload: { id: 'plain', file: 'README.md' } }), {});
        await see('Plain README.md');
        assert.equal((await run({ upload: { id: 'shots', file: 'README.md' } })).text, 'the page asks for image/*,.pdf, so a person could not easily pick README.md');
        await run({ upload: { id: 'many', file: ['package.json', 'README.md'] } });
        await see('Many package.json,README.md');
        await assert.rejects(run({ upload: { id: 'plain', file: ['package.json', 'README.md'] } }), /this takes one file at a time/);
        await assert.rejects(run({ upload: { id: 'many', file: ['README.md', 'missing.png'] } }), /no such file: missing.png/);
        await assert.rejects(run({ upload: { id: 'plain', file: 'missing.png' } }), /no such file: missing.png/);
        await assert.rejects(run({ upload: { text: 'Nothing', file: 'README.md' } }), /did not open a file picker, and it takes no dropped files/);
        await run({ upload: { text: 'Drop files here', file: ['package.json', 'README.md'] } });
        await see('Dropped 2 application/json true');
        await run({ upload: { text: 'Drop in here', file: 'package.json' } });
        await see('Inside package.json');
        assert.deepEqual(driver.takeNotes(), []);
      });
      await t.test('an editor that opens and saves files itself', async () => {
        await run({ open: `${base}/editor` });
        driver.takeNotes();
        await run({ upload: { text: 'Open file', file: 'package.json' } });
        await see('Opened package.json true file');
        await run({ upload: { text: 'Open several', file: ['README.md', 'package.json'] } });
        await see('Opened README.md,package.json true file');
        await assert.rejects(run({ upload: { text: 'Open file', file: ['README.md', 'package.json'] } }), /this takes one file at a time/);
        assert.deepEqual(driver.takeNotes(), []);
        await run({ tap: 'Open file' });
        await see('Closed: AbortError');
        assert.deepEqual(driver.takeNotes(), ['the page asked for a file; the upload step can pick one']);
        await run({ download: { text: 'Save as', contains: 'A circle' } });
        await see('Saved');
        // The next one with this name is a new file.
        await run({ upload: { text: 'Open file', file: 'package.json' } });
        await see('Opened package.json true file');
      });
      await t.test('what people ask their device for, also in a new tab', async () => {
        await run({ open: `${base}/wishes` });
        await see('Wants nothing');
        await run({ prefers: 'reduced motion' });
        await see('Wants calm');
        await run({ prefers: 'more contrast' });
        await run({ prefers: 'forced colors' });
        await run({ appearance: 'light' });
        await see('Wants calm and strong and forced');
        await run({ tap: 'Another' });
        await see('Wants calm and strong and forced');
        await run({ prefers: 'nothing' });
        await see('Wants nothing');
      });
      await t.test('how other people see a page, also in a new tab', async () => {
        const color = async () => {
          const { width, height, pixels } = readPicture(await driver.screenshot(), 'seen.png');
          const at = pixels.length / (width * height) * (width * Math.floor(height / 2) + Math.floor(width / 2));
          return [...pixels.subarray(at, at + 3)];
        };
        await run({ open: `${base}/red` });
        const real = await color();
        assert.ok(real[0] > 180 && real[1] < 20, `${real}`);
        await run({ vision: 'no colors' });
        const gray = await color();
        assert.ok(Math.max(...gray) - Math.min(...gray) <= 2, `${gray}`);
        await run({ tap: 'Another' });
        await see('Another');
        assert.deepEqual(await color(), gray);
        await run({ open: `${base.replace('127.0.0.1', 'localhost')}/red` });
        assert.deepEqual(await color(), gray);
        await run({ vision: 'no red' });
        const brown = await color();
        assert.ok(brown[0] < real[0] - 50 && brown[0] - brown[2] > 20, `${brown}`);
        await run({ vision: 'normal' });
        assert.deepEqual(await color(), real);
      });
      await t.test('dark mode, also in a new tab', async () => {
        await run({ open: `${base}/theme` });
        await see('It is light');
        await run({ appearance: 'dark' });
        await see('It is dark');
        await run({ tap: 'Another' });
        await see('It is dark');
        await run({ appearance: 'light' });
        await see('It is light');
      });
      await t.test('typing into a field that comes a moment after the tap', async () => {
        await run({ open: `${base}/focus` });
        await run({ tap: 'Search' });
        assert.deepEqual(await run({ type: 'shoes' }), {});
        await see('Found shoes');
        await run({ tap: 'Digit 1' });
        await run({ type: '4071' });
        await see('Code 4071');
        await run({ tap: 'Log in' });
        assert.deepEqual(await run({ type: 'ada' }), {});
        await see('User ada');
      });
      await t.test('a field with its name in a text of its own', async () => {
        await run({ open: `${base}/named-beside` });
        await run({ tap: 'Quantity' });
        await run({ type: { text: '3', reveal: true } });
        await see('Wants 3');
        await run({ tap: 'Quantity' });
        await run('clear');
        await see('Wants');
        await see('Ada');
        await run({ tap: { text: 'Name', near: 'Quantity' } });
        await run({ type: { text: ' L', reveal: true } });
        await see('Ada L');
      });
      await t.test('an option that comes a moment later', async () => {
        await run({ open: `${base}/places` });
        await run({ select: { text: 'Country', option: 'Indonesia' } });
        await run({ select: { text: 'City', option: 'Jakarta' } });
        await see('Off to Jakarta');
        await assert.rejects(run({ select: { text: 'City', option: 'Atlantis', timeout: 500 } }), /has no option "Atlantis". It has: Pick \| Jakarta/);
      });
      await t.test('a list without end on a slow server, and a slider', async () => {
        await run({ open: `${base}/endless` });
        await run({ tap: 'Volume' });
        assert.deepEqual(await run({ type: '7' }), {});
        await see('Volume at 7');
        await assert.rejects(run({ type: '99' }), /this range field does not take that value\. Example: 7/);
        await run({ scrollTo: 'Row 110' });
        await see('Row 110');
      });
      await t.test('keys that reload the page, unless it keeps them', async () => {
        await run({ open: `${base}/count` });
        await see('Load 1');
        await run({ key: 'f5' });
        await see('Load 2');
        await run({ key: 'ctrl+r' });
        await see('Load 3');
        await run({ open: `${base}/keys` });
        await run({ key: 'f5' });
        await see('Heard F5');
      });
      await t.test('the state of a control', async () => {
        const is = (text, state, timeout = 3_000) => run({ assertVisible: { text, state, timeout } });
        await run({ open: `${base}/controls` });
        await is('Newsletter', 'not checked');
        await assert.rejects(is('Newsletter', 'checked', 0), /"Newsletter" is not "checked" after 0s\. It is: not checked/);
        await is('Terms', 'checked');
        await is('Send', 'disabled');
        await run({ tap: 'Newsletter' });
        await is('Newsletter', 'checked');
        await is('Send', 'enabled');
        await is('Details', 'collapsed');
        await run({ tap: 'Details' });
        await run({ waitFor: { text: 'Details', state: 'expanded' } });
        await is('Day', 'selected');
        await is('Week', 'not selected');
        await is('Home', 'selected');
        for (const other of ['Shop', 'Today']) await is(other, 'not selected');
        await assert.rejects(is('Plain words', 'checked', 0), /says nothing about its state/);
        await assert.rejects(is('Nowhere', 'checked', 0), /"Nowhere" not on screen/);
      });
      await t.test('a switched-off button beside one that works', async () => {
        for (const off of ['inert', 'faded']) {
          await run({ open: `${base}/${off}` });
          await run({ tap: 'Save' });
          await see('Saved');
          await assert.rejects(run({ tap: { text: 'Delete', timeout: 300 } }), /"Delete" is disabled/);
        }
      });
      await t.test('a long list above the middle of the screen that holds only the rows in sight', async () => {
        await run({ open: `${base}/window` });
        await run({ scrollTo: 'Entry 90' });
        await run({ tap: 'Entry 90' });
        await see('Chose 90');
        await run({ open: `${base}/window` });
        await assert.rejects(run({ scrollTo: 'Entry 500' }), /"Entry 500" not found after \d+ swipes, at the end/);
        await see('Entry 1'); // where it was
      });
      await t.test('words that a style writes beside the text', async () => {
        await run({ open: `${base}/labels` });
        await see('Price');
        await see('49 dollars');
        assert.deepEqual((await driver.elements()).map((e) => e.text).filter((text) => /:/.test(text)), ['Price:', 'Checked:']); // also where the value is an element of its own
        await see('Today');
        await run({ assertNotVisible: 'Only on hover' });
      });
      await t.test('a list that gets its options once it opens, beside its own hidden one', async () => {
        await run({ open: `${base}/late-options` });
        await run({ select: { text: 'Author', option: 'Bob Ray' } });
        await see('By Bob Ray');
        await run({ select: { text: 'Author', option: 'Ann Lee' } });
        await see('By Ann Lee');
        await assert.rejects(run({ select: { text: 'Author', option: 'Cy', timeout: 1500 } }), /no option "Cy". It shows: Ann Lee \| Bob Ray/);
      });
      await t.test('text editors named above their buttons', async () => {
        await run({ open: `${base}/editors` });
        for (const [into, text] of [['Story', 'Once'], ['Letter', 'Dear Ann'], ['Code', 'one two'], ['Story', 'Twice']]) await run({ type: { into, text } });
        await run({ tap: 'Nothing yet' });
        await see('Twice/Dear Ann/one two');
        await assert.rejects(run({ type: { into: 'Tasks', text: 'Lost' } }), /"Tasks" is no text field/);
      });
      await t.test('a label that moves away under the finger', async () => {
        await run({ open: `${base}/moving-label` });
        await run({ type: { into: 'Size', text: 'XL' } });
        await see('Size XL now');
      });
      await t.test('words that turn into a field when tapped', async () => {
        await run({ open: `${base}/words-first` });
        await run({ type: { into: 'Run note', text: 'By hand' } });
        await run({ tap: 'Nothing yet' });
        await see('Kept By hand');
        await run({ type: { into: 'By hand', text: 'Again' } });
        await run({ tap: 'Kept By hand' });
        await see('Kept Again');
      });
      await t.test('going back from a new tab to the page that opened it', async () => {
        await run({ open: `${base}/theme` });
        await run({ tap: 'Another' });
        await run({ wait: 500 }); // the new tab looks the same
        await run({ open: `${base}/stays` });
        await run({ tap: 'Own tab' });
        await see('Came late');
        assert.deepEqual(await run('back'), { text: 'closed the tab' });
        await see('Own tab');
        assert.deepEqual(await run('back'), {});
        await see('It is light');
        assert.deepEqual(await run('back'), { text: 'closed the tab' });
        await see('It is light');
      });
      await t.test('the next step while the next page is on its way', async () => {
        for (let i = 0; i < 3; i++) {
          await run({ open: `${base}/step1?` });
          await run({ tap: 'Go on' });
          await run({ tap: 'Name' });
          await run({ key: 'enter' });
          await run({ tap: { text: 'Page 3', timeout: 3_000 } });
          await run('back');
          await see('Page 2');
          await run({ tap: 'Skip' });
          await run('back');
          await see('Page 2');
          await run({ tap: 'Go on' });
        }
      });
      await t.test('the step after a tap uses the new tab, however slow it is', async () => {
        await run({ open: `${base}/shop` });
        await run({ tap: 'Details' });
        await run({ tap: 'Buy' });
        await see('Bought here');
      });
      await t.test('a tab that comes after the flow opened another page', async () => {
        await run({ open: `${base}/leaves` });
        await run({ tap: 'Slow tab' });
        await run({ open: `${base}/stays` });
        await assert.rejects(run({ assertVisible: { text: 'Came late', timeout: 1_200 } }), /Visible: Own tab/);
        await run({ tap: 'Own tab' });
        await see('Came late');
      });
      await t.test('turning the phone, also in a new tab', async () => {
        await run({ open: `${base}/turn` });
        if (device === 'Desktop Chrome') return assert.rejects(run({ rotate: 'landscape' }), /needs a phone or a tablet/);
        await see('It is tall');
        await run({ rotate: 'landscape' });
        await see('It is wide');
        await run({ tap: 'Corner' });
        await see('Reached');
        await run({ tap: 'Another' });
        await see('Corner');
        await see('It is wide');
        // Without a correction, about one new tab in eight stays zoomed in.
        for (let i = 0; i < 20; i++) {
          await run('back');
          await run({ tap: 'Another' });
          await run({ wait: 150 });
          assert.equal(await driver.page.evaluate(() => Math.round(visualViewport.scale * 100)), 100);
        }
        await run({ rotate: 'portrait' });
        await see('It is tall');
      });
      await t.test('what a page keeps in memory each time', async () => {
        const steps = [{ tap: 'Show' }, { tap: 'Close' }];
        const check = async (page, params = { steps }) => {
          await run({ open: `${base}/${page}` });
          return run({ assertNoLeak: params });
        };
        assert.equal((await check('lets-go', steps)).text, 'nothing stays in memory after 5 times');
        assert.equal((await check('gets-longer', { steps, times: 3 })).text, 'nothing stays in memory after 3 times. The page itself gets longer, by 1 node each time');
        await assert.rejects(check('keeps-dialog'), /in all of 5 times:\n5 nodes that the page no longer shows: 1 x div\.dialog\.wide\nLet go/);
        // What the listener could still use stays as well.
        await assert.rejects(check('keeps-listener'), /: 1 x div\.dialog\.wide\nlisteners that nobody removes: 1 x window resize\nLet go/);
        await assert.rejects(check('keeps-data'), /in all of 5 times:\n\d{3} kB of data\nLet go/);
        await assert.rejects(check('lets-go', [{ tap: 'Leave' }]), /these steps load another page/);
        await assert.rejects(check('lets-go', [{ tap: 'Show' }, { assertNotVisible: { text: 'Hello', timeout: 0 } }]), /warming up, time 1, assertNotVisible \{.*\}: "Hello" is still on screen/);
      });
      await t.test('large text, also in a new tab and on a turned phone', async () => {
        const width = () => driver.page.evaluate(() => document.documentElement.clientWidth); // a phone shows more of a page that is too wide
        await run({ open: `${base}/large-text` });
        const usual = await width();
        await run('assertFits');
        await run({ textSize: 'largest' });
        assert.equal(await width(), Math.round(usual / 2));
        if (device !== 'Desktop Chrome') await assert.rejects(run('assertFits'), /Total/);
        await run({ tap: 'More' });
        await see('More of it');
        assert.equal(await width(), Math.round(usual / 2));
        if (device !== 'Desktop Chrome') {
          await run({ rotate: 'landscape' });
          const turned = await width();
          await run({ textSize: 'normal' });
          assert.equal(Math.round((await width()) / 2), turned);
          await run({ rotate: 'portrait' });
        }
        await run({ textSize: 'normal' });
        assert.equal(await width(), usual);
        await run('back');
        assert.equal(await width(), usual);
        await run('assertFits');
      });
      await t.test('offline and back', async () => {
        await run({ open: `${base}/reach` });
        await run({ tap: 'Load' });
        await see('Loaded');
        await run({ network: 'offline' });
        await see('No connection');
        await run({ tap: 'Load' });
        await see('Not loaded');
        await run({ network: 'online' });
        await see('Connected');
        driver.takeNotes();
      });
      await t.test('a slow network', async () => {
        const times = async () => {
          await run({ tap: 'Load' });
          const { text } = await run({ remember: { matches: 'Took .* ms', as: 'time' } });
          return text.match(/\d+/g).map(Number);
        };
        await run({ open: `${base}/speed` });
        assert.ok((await times())[0] < 400);
        await run({ network: 'slow' });
        const isSlow = ([start, rest]) => assert.ok(start >= 500 && rest >= 700, `${start} and ${rest} ms`);
        isSlow(await times());
        await run({ tap: 'New tab' });
        await run({ wait: 1_500 });
        isSlow(await times());
        await run({ mock: { address: '/big', body: 'small' } });
        assert.ok((await times())[0] >= 500);
        await run({ mock: { address: '/big', off: true } });
        await run({ network: 'offline' });
        await run({ tap: 'Load' });
        await see('Failed');
        await run({ network: 'online' });
        const [start, rest] = await times();
        assert.ok(start < 400 && rest < 400, `${start} and ${rest} ms`);
        await run('back');
        driver.takeNotes();
        driver.takeErrors();
      });
      await t.test('dragging one element onto another', async () => {
        await run({ open: `${base}/board` });
        assert.match((await run({ drag: { text: 'Card', to: 'Done' } })).text, /^dragged \d+,\d+ to \d+,\d+$/);
        await see('Dropped on done');
        await run({ drag: { id: 'card', to: { id: 'todo' } } });
        await see('Dropped on todo');
        await assert.rejects(run({ drag: { text: 'Card', to: 'Nowhere', timeout: 100 } }), /"Nowhere" not on screen/);
        await run({ open: `${base}/native-board` });
        await run({ drag: { text: 'Card', to: 'Done' } });
        await see('Got it');
      });
      await t.test('a swipe over one element', async () => {
        await run({ open: `${base}/rows` });
        const scrolled = () => driver.page.evaluate(() => document.querySelector('#cards').scrollLeft);
        await run({ swipe: { direction: 'left', text: 'Card one' } });
        for (let i = 0; i < 20 && !(await scrolled()); i++) await run({ wait: 50 });
        assert.ok((await scrolled()) > 100, 'the cards moved');
        await run({ swipe: { direction: 'left', text: 'Milk' } });
        assert.equal((await texts()).includes('Milk'), device === 'Desktop Chrome', 'a finger removes the row, and a desktop has none');
        await see('Bread');
        await assert.rejects(run({ swipe: { direction: 'left', text: 'Butter', timeout: 100 } }), /"Butter" not on screen/);
        await assert.rejects(run({ swipe: { direction: 'left', x: 5000, y: 10 } }), /outside the screen/);
      });
      await t.test('a swipe over a row near the end of its list', async () => {
        await run({ open: `${base}/low-list` });
        await run({ swipe: { direction: 'up', text: 'Row 1', exact: true } });
        const moved = await driver.page.evaluate(() => [document.querySelector('#list').scrollTop > 100, scrollY]);
        assert.deepEqual(moved, [true, 0], 'the list moves and not the page');
      });
      await t.test('the part of a long page that is out of sight takes little time', async () => {
        await run({ open: `${base}/long` });
        await driver.page.evaluate(() => {
          const real = window.getComputedStyle;
          window.asked = 0;
          window.getComputedStyle = (...args) => (window.asked++, real(...args));
        });
        await driver.elements();
        const asked = await driver.page.evaluate(() => window.asked);
        assert.ok(asked > 0 && asked < 2000, `${asked} styles read for 6000 elements`);
      });
      await t.test('a tap goes to the button and not to a title with the same words', async () => {
        await run({ open: `${base}/login` });
        await run({ tap: 'Log in' }); // which waits until the button is on
        await see('Welcome');
        await run({ tap: { text: 'Cart', exact: true } });
        await see('Paid');
        await run({ drag: { text: 'Milk', to: { text: 'Bag' } } });
        await see('Packed');
      });
      await t.test('an arrow key moves the slider that was tapped', async () => {
        await run({ open: `${base}/login` });
        await run({ tap: 'Log in' });
        await run({ tap: 'Eggs' });
        await see('5 eggs');
        await run({ key: 'ArrowRight' });
        await see('6 eggs');
      });
      await t.test('typing into a field by its name replaces what is in it, and lists are found by theirs', async () => {
        await run({ open: `${base}/into` });
        await run({ type: { text: 'Ann', into: 'Name' } });
        await run({ type: { text: 'tea', into: 'Search' } }); // a field that opens a moment after the tap
        await run({ type: { text: 'Bonn', into: 'City' } }); // and not the button
        await run({ type: { text: '53111', into: 'Zip' } }); // words above a field, without a tie to it
        await run({ select: { text: 'Land', option: 'Chad' } });
        await run({ type: { text: '3', into: 'Floor' } }); // one box around both
        await run({ type: { text: '7', into: 'Volume' } }); // these two are never empty
        await run({ type: { text: '#ff0000', into: 'Tint' } });
        await run({ tap: 'Done' });
        await see('Ann, tea, Bonn, 53111, Chad, 7, #ff0000, 3');
        await assert.rejects(run({ type: { text: 'x', into: 'Plain' } }), /^Error: "Plain" is no text field$/);
        await assert.rejects(run({ type: { text: 'x', into: 'Nowhere', timeout: 100 } }), /"Nowhere" not on screen after 0.1s/);
      });
      await t.test('an element further down the page is not on screen, but the error tells where to look', async () => {
        await run({ open: `${base}/below` });
        await assert.rejects(run({ tap: { text: 'Send', timeout: 100 } }), /"Send" not on screen after 0.1s\. It is on another part of the page, so put a scrollTo step first\. Visible: Top/);
        await assert.rejects(run({ tap: { text: 'Row 40', timeout: 100 } }), /put a scrollTo step first/, 'in a list of its own');
        await assert.rejects(run({ tap: { text: 'Closed', timeout: 100 } }), /"Closed" not on screen after 0.1s\. Visible/, 'nothing scrolls there');
        await assert.rejects(run({ tap: { text: 'Nowhere', timeout: 100 } }), /"Nowhere" not on screen after 0.1s\. Visible/);
        await see('Top'); // the page stayed where it was
        await run({ scrollTo: 'Send' });
        // In a dialog, above a page with a button of the same name.
        await run({ open: `${base}/drawer-form` });
        await assert.rejects(run({ tap: { text: 'Save', timeout: 100 } }), /^Error: "Save" is disabled after 0\.1s\. Another one is on another part of the page, so put a scrollTo step first$/);
        await assert.rejects(run({ tap: { text: 'Send', timeout: 100 } }), /"Send" is disabled after 0\.1s$/, 'the other one is disabled too');
        await assert.rejects(run({ tap: { text: 'Copy', timeout: 100 } }), /"Copy" is disabled after 0\.1s$/, 'the dialog covers the other one as well');
        await see('New field');
        await run({ scrollTo: 'Save' });
        await run({ tap: 'Save' });
        await see('Stored');
      });
      await t.test('a date that a field turns into another day gets a note, and an unseen check box covers no words', async () => {
        await run({ open: `${base}/dates-late` });
        const notes = async (step) => (await run(step), driver.takeNotes());
        const note = /the field that got the date 2026-12-28 now shows 02\/28\/2026\. Write the date in the order that this field shows/;
        assert.deepEqual(await notes({ type: { into: 'Day', text: '2026-12-28' } }), []);
        assert.match((await notes({ tap: 'Save' })).join(), note);
        assert.deepEqual(await notes({ tap: 'Save' }), []);
        await run({ type: { into: 'End', text: '2026-12-28' } });
        assert.match((await notes({ key: 'tab' })).join(), note);
        await run({ type: { into: 'Day', text: '2026-12-28' } });
        assert.match((await notes({ key: 'enter' })).join(), note, 'Elastic UI reads it then');
        assert.deepEqual(await notes({ tap: 'Save' }), []);
        await run({ type: { into: 'Drawn', text: '2026-12-28' } });
        assert.match((await notes({ key: 'enter' })).join(), /2026-12-28 now shows 2\/28\/2026/, 'Atlaskit writes it beside the empty field');
        await run({ type: { into: 'Shut', text: '2026-12-28' } });
        assert.match((await notes({ tap: 'Save' })).join(), /the field that got the date 2026-12-28 says that it is not valid/);
        await run({ type: { into: 'Day', text: '12/8/2026' } });
        assert.deepEqual(await notes({ tap: 'Save' }), []);
        await see('12/08/2026');
        const { text } = await run({ tap: 'TRUE' });
        assert.doesNotMatch(text, /covered/);
        await see('Now true');
      });
      await t.test('words over the button of their card are not covered, and a page that loads itself again says so', async () => {
        await run({ open: `${base}/tiles` });
        assert.doesNotMatch((await run({ tap: 'Lights' })).text, /covered/);
        await see('Lights are open');
        await assert.rejects(run({ tap: { text: 'Far', exact: true, timeout: 100 } }), /covered by div#wall/);
        driver.takeNotes();
        await run({ tap: 'Update' });
        await run({ assertNotVisible: 'Lights are open' });
        const again = /^the page loaded itself again/;
        const until = Date.now() + 3000;
        let notes = [];
        while (!notes.some((note) => again.test(note)) && Date.now() < until) notes.push(...driver.takeNotes(), await new Promise((resolve) => setTimeout(resolve, 50, '')));
        assert.ok(notes.some((note) => again.test(note)));
        await run({ key: 'f5' });
        await run({ open: `${base}/tiles` });
        assert.deepEqual(driver.takeNotes(), []);
      });
      await t.test('a box or an icon without a name is found by the words beside it', async () => {
        await run({ open: `${base}/nameless` });
        await run({ tap: { leftOf: 'Milk' } });
        await see('Milk done');
        await run({ assertVisible: { leftOf: 'Milk', state: 'checked' } });
        await run({ assertVisible: { leftOf: 'Bread', state: 'not checked' } });
        await run({ tap: { rightOf: 'Milk' } });
        await see('Milk up');
        await run({ tap: { rightOf: 'Bread', nth: 2 } });
        await see('Bread gone');
        await assert.rejects(run({ tap: { leftOf: 'Shopping', timeout: 100 } }), /^Error: the control left of "Shopping" not on screen/);
        const statesOf = async (text) => (await driver.elements()).find((e) => e.text === text).states;
        assert.equal(await statesOf('Shopping'), undefined);
        assert.deepEqual(await statesOf('Compact'), ['not checked']);
      });
      await t.test('words in a longer text are selected by two taps, and a passage by moving over it', async () => {
        for (const page of ['words', 'words-frame']) {
          await run({ open: `${base}/${page}` });
          if (device === 'Pixel 9') {
            await run({ longPress: 'went on to Rome by' });
            await see('On i');
            continue;
          }
          await run({ doubleTap: 'Bob' });
          await see('[Bob]');
          await run({ doubleTap: 'milk' });
          await see('[milk]');
          await run({ drag: { text: 'Bob in', to: 'last week' } });
          await see('[Bob in Paris last week]');
        }
      });
      await t.test('the label of a hidden field leads to the box for tags that is drawn after it', async () => {
        await run({ open: `${base}/tag-box` });
        await run({ type: { text: 'blue,sky,', into: 'Tags' } });
        await see('blue sky');
      });
      await t.test('a list or calendar that stays open is closed by a tap beside it, when it covers what is meant', async () => {
        await run({ open: `${base}/stays-open` });
        await run({ tap: 'Drinks' });
        await run({ tap: 'Milk' });
        assert.match((await run({ tap: 'Loud' })).text, /\(after a tap beside it closed div#list "Milk"\)$/);
        await see('chosen loud'); // and nothing else around it was tapped, nor was the dialog closed
        await run({ tap: 'Drinks' });
        await run({ type: { text: '2/3/2027', into: 'Day' } }); // its name shows, and the field is under the list
        await run({ assertNotVisible: 'Milk' });
        await see('chosen loud');
        await see('"Day"'); // the words in the editor stayed
        // A tap beside a dialog would close it.
        await run({ open: `${base}/no-room` });
        assert.match((await run({ tap: 'Save' })).text, /\(covered by div "Hint"\)$/);
        await see('Hint');
      });
      await t.test('an open menu that takes all taps from the page is closed before the next step', async () => {
        const kinds = async () => (await driver.elements()).filter((e) => e.role === 'menuitem').map((e) => `${e.text} ${e.states}`);
        await run({ open: `${base}/keeps-taps` });
        await run({ select: { text: 'Kinds', option: 'Done' } });
        assert.deepEqual(await kinds(), ['Done checked', 'Late not checked']);
        await run({ select: { text: 'Kinds', option: 'Late' } }); // the menu is still open
        await see('Done Late');
        assert.match((await run({ tap: 'Today' })).text, /\(after a tap beside it closed div#menu "Done Late"\)$/);
        await see('Done Late today');
        await run({ tap: 'Kinds' });
        await run({ tap: 'Read more' }); // words, and no button
        await see('Done Late today more');
        await run({ tap: 'Kinds' });
        await run({ tap: 'Under it' });
        await see('Done Late today more hidden');
      });
      await t.test('a list that is still open over the next one is closed first', async () => {
        await run({ open: `${base}/list-over` });
        await run({ select: { text: 'Flows', option: 'sums' } });
        await run({ select: { text: 'Teams', option: 'nightly' } });
        await run({ select: { text: 'Zones', option: 'north' } });
        await run({ select: { text: 'Flows', option: 'backup' } });
        await see('sums nightly north backup');
      });
      await t.test('what lies under a bar that stays in its place is scrolled free', async () => {
        await run({ open: `${base}/bar-below` });
        await run({ tap: 'Day' });
        await see('Seen day');
        await run({ open: `${base}/bar-below` });
        await run({ type: { into: 'Place', text: 'Oslo' } });
        await see('Oslo');
        await see('Seen');
      });
      await t.test('a hidden list that stands in for a drawn one takes no taps', async () => {
        await run({ open: `${base}/hidden-twin` });
        assert.deepEqual((await driver.elements()).filter((e) => e.text.includes('Starts with')), []);
        await run({ select: { text: 'Contains', option: 'Starts with' } });
        await see('By start');
      });
      await t.test('words in a dialog name no field on the page behind it', async () => {
        await run({ open: `${base}/drawer` });
        const start = Date.now();
        await run({ type: { into: 'Name', text: 'Green' } });
        await see('Tag Green');
        assert.ok(Date.now() - start < 2500, 'waited for the field behind the dialog');
      });
      await t.test('a tab that only a class marks as the open one is selected', async () => {
        await run({ open: `${base}/class-tabs` });
        const selected = async () => (await driver.elements()).filter((e) => e.states?.includes('selected') && /^(button|a)$/.test(e.role)).map((e) => e.text);
        assert.deepEqual(await selected(), ['Content', 'Overview']);
        await run({ tap: 'Details' });
        await run({ assertVisible: { text: 'Details', state: 'selected', timeout: 1500 } });
        await run({ assertVisible: { text: 'Content', state: 'not selected', timeout: 1500 } });
        assert.deepEqual(await selected(), ['Details', 'Overview']);
      });
      await t.test('a finger draws on a board without a long rest', async () => {
        await run({ open: `${base}/draw-board` });
        await run({ drag: { x: 60, y: 60, to: { x: 200, y: 160 } } });
        await see('Drew 140 by 100');
      });
      await t.test('a tall cell has only the words that show', async () => {
        await run({ open: `${base}/tall-cell` });
        await assert.rejects(run({ tap: { text: 'Lunch', timeout: 300 } }), /"Lunch" not on screen/);
        await see('Seen');
        await run({ scrollTo: 'Lunch' });
        await run({ tap: 'Lunch' });
        await see('Opened');
      });
      await t.test('a button that shows only a sign or a key goes by its title too', async () => {
        await run({ open: `${base}/tool-keys` });
        await run({ tap: 'Rectangle' });
        await see('Rectangle');
        await run({ tap: 'Close the panel' });
        await see('Closed');
        await run({ tap: { text: 'x', exact: true } });
        await run({ tap: { text: 'Undo', exact: true } });
      });
      await t.test('a second choice waits until the sheet of the first is away', async () => {
        await run({ open: `${base}/sliding-sheet` });
        await run({ select: { text: 'Flags', option: 'Hot' } });
        await run({ select: { text: 'Flags', option: 'New' } });
        await see('Seen Hot New');
      });
      await t.test('a page after a zoomed one scrolls as fast as any', async () => {
        await run({ open: `${base}/stuck` });
        await run({ zoom: 'in' });
        await run({ open: `${base}/far` });
        await run({ scrollTo: { text: 'The far end', timeout: 10_000 } }); // about 2 s, and 40 s with a finger for each swipe
      });
      await t.test('a swipe that moves nothing says so', async () => {
        // A page that was enlarged before takes another way.
        const fresh = await createDriver('browser', { device });
        try {
          const swipe = async (path) => {
            await runStep(fresh, normalizeStep({ open: `${base}${path}` }));
            return runStep(fresh, normalizeStep({ swipe: 'up' }));
          };
          assert.deepEqual(await swipe('/stuck'), { text: 'nothing moved' });
          assert.deepEqual(await swipe('/long'), {});
        } finally {
          await fresh.stop();
        }
        await run({ open: `${base}/stuck` });
        assert.deepEqual(await run({ swipe: 'up' }), { text: 'nothing moved' });
      });
    } finally {
      await driver.stop();
    }
  });
}
