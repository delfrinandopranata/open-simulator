import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Pixel 9' }); });
after(() => driver?.stop());
const check = async (body, step = {}) => {
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Tea</title><h1>Green tea</h1>${body}<p>Write to us</p><a href="#x">Contact</a>`)}`);
  try {
    return (await runStep(driver, normalizeStep({ assertMenu: { text: 'More', timeout: 500, ...step } }))).text;
  } catch (err) {
    return err.message;
  }
};
const WRONG = 'the menu that "More" opens does not work for everybody:\n';
/** A menu with `role="menu"`. Each name in `wrong` takes one thing away that good ones have. */
const menu = (...wrong) => `<button id="b" aria-haspopup="menu" aria-expanded="false">More</button><div id="m" role="menu" hidden style="position:absolute;background:white;${wrong.includes('edge') ? 'left:330px;width:200px' : ''}">${['Edit', 'Share', 'Delete'].map((name) => `<div role="menuitem" tabindex="-1">${name}</div>`).join('')}</div>${wrong.includes('covered') ? '<div style="position:fixed;inset:0;z-index:2;pointer-events:auto">Sale today</div><style>#b{position:relative;z-index:3}</style>' : ''}<script>
  const wrong = new Set('${wrong.join(' ')}'.split(' ')), items = [...m.children];
  const open = (is, back) => { m.hidden = !is; if (!wrong.has('said')) b.ariaExpanded = is; if (is && !wrong.has('said')) items[0].focus(); if (!is && back && !wrong.has('lost')) b.focus(); };
  b.onclick = (e) => { if (!(wrong.has('enter') && !e.detail)) open(m.hidden); };
  m.onkeydown = ({ key }) => { const to = items[items.indexOf(document.activeElement) + { ArrowDown: 1, ArrowUp: -1 }[key]]; if (to && !wrong.has('arrows')) to.focus(); };
  document.addEventListener('keydown', ({ key }) => { if (key === 'Escape' && !wrong.has('escape')) open(false, true); });
  document.addEventListener('click', ({ target }) => { if (!wrong.has('outside') && target !== b && !m.contains(target)) open(false); });
</script>`;
/** A menu of plain links, which opens in its place or at the end of the page. */
const links = (place) => {
  const list = '<ul id="l" hidden style="position:absolute;top:120px;background:white"><li><a href="#a">Orders</a></li><li><a href="#b">Sign out</a></li></ul>';
  return `<button id="b" aria-expanded="false">More</button>${place === 'after' ? list : ''}<p><button>Buy</button></p>${place === 'after' ? '' : list}<script>
  const open = (is) => { l.hidden = !is; b.ariaExpanded = is; };
  b.onclick = () => open(l.hidden);
  onkeydown = ({ key }) => { if (key === 'Escape') { open(false); b.focus(); } };
  onclick = ({ target }) => { if (target !== b) open(false); };
</script>`;
};

test('menus that everybody can use pass', async () => {
  assert.equal(await check(menu()), 'a menu of 3 opened and closed');
  assert.equal(await check(links('after')), 'a menu of 2 opened and closed');
  // The browser closes these by itself.
  assert.equal(await check('<button popovertarget="p" aria-expanded="false">More</button><div popover id="p"><a href="#a">Orders</a></div><script>p.ontoggle = ({ newState }) => { document.querySelector("button").ariaExpanded = newState === "open"; };</script>'), 'a menu of 1 opened and closed');
  // A long one scrolls.
  const long = menu().replace('position:absolute;', 'position:fixed;max-height:60px;overflow:auto;');
  assert.equal(await check(long), 'a menu of 3 opened and closed');
});

test('what menus do wrong is found', async () => {
  const cases = {
    edge: '"Edit" and 2 more are over the edge of the screen, and nothing scrolls there',
    covered: '"Sale today" lies over "Edit" and 2 more. Give the menu a higher z-index, or put it at the end of the page',
    outside: 'a tap beside it does not close it',
    enter: 'neither Enter, the space bar nor the arrow key opens it',
    arrows: 'the arrow keys do not go through its entries, as screen readers promise for role="menu"',
    escape: 'Escape does not close it',
    lost: 'once Escape has closed it, the focus is lost and not back on "More"',
  };
  for (const [wrong, line] of Object.entries(cases)) assert.equal(await check(menu(wrong)), WRONG + line, wrong);
  // Where nothing takes the arrow keys, they scroll the page, and some menus close with that.
  assert.equal(await check(`${menu('arrows')}<p style="height:2000px">Far</p><script>addEventListener('scroll', () => open(false));</script>`), WRONG + cases.arrows);
  assert.equal(await check(menu('said', 'arrows')), `${WRONG}screen readers do not hear that it is open: aria-expanded stays false\nthe arrow keys do not go through its entries, as screen readers promise for role="menu"`);
  assert.equal(await check(menu('outside'), { except: 'beside it' }), 'a menu of 3 opened and closed');
  assert.equal(await check(links('end')), `${WRONG}Tab does not go into it, but to "Buy". Put the menu right after the button in the page, or move the focus into it`);
  assert.equal(await check(menu().replace('<button id="b"', '<span id="b"').replace('More</button>', 'More</span>')), `${WRONG}the Tab key does not reach "More", so nobody can open it without a mouse or a finger. Use a button`);
});

test('what opens no menu says so', async () => {
  assert.match(await check('<button>More</button>'), /^no menu opens after a tap on "More"/);
  assert.match(await check('<button onclick="d.showModal()">More</button><dialog id="d"><button>Close</button></dialog>'), /opens a dialog and no menu. Use assertDialog for it/);
  assert.match(await check('<a href="about:blank">More</a>'), /leads to another page|no menu opens/);
});
