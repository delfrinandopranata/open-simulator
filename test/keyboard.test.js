import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';

test('what the Tab key may leave out', async () => {
  const driver = await createDriver('browser', { device: 'Desktop Chrome' });
  const missed = async (body) => {
    await driver.open(`data:text/html,${encodeURIComponent(`<!doctype html><title>Tea</title>${body}<p><button>Last</button>`)}`);
    return (await driver.offKeyboard()).missed.length;
  };
  const row = (open, other) => `<div><button aria-expanded="false">Orders</button><button aria-label="Open" tabindex="-1" aria-expanded="${open}">v</button></div>${other ?? ''}`;
  try {
    // An arrow that does the same as the button beside it.
    assert.equal(await missed(row('false')), 0);
    assert.equal(await missed(row('true')), 1);
    assert.equal(await missed('<button tabindex="-1">Save</button>'), 1);
    // The handle of a drawn scrollbar, and not a list that only has such a class.
    const handle = (text) => `<div class="list-scrollbar-handle" style="cursor: pointer; width: 60px; height: 20px">${text}</div>`;
    assert.equal(await missed(handle('')), 0);
    assert.equal(await missed(handle('Green tea')), 1);
    // The arrow that scrolls a row of tabs, and not a button beside one.
    const tabs = (arrow) => `<div><div role="tablist"><button role="tab">Readme</button></div><div style="cursor: pointer; width: 40px; height: 40px">${arrow}</div></div>`;
    assert.equal(await missed(tabs('<svg width="20" height="20"></svg>')), 0);
    assert.equal(await missed(tabs('Close')), 1);
  } finally {
    await driver.stop();
  }
});

test('a button beside the screen of a phone, on a page that is too wide, is no reason to stop', async () => {
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  try {
    const button = (left) => `<button style="position: absolute; left: ${left}px; top: 40px; outline: none">Go</button>`;
    await driver.open(`data:text/html,${encodeURIComponent(`<!doctype html><meta name="viewport" content="width=device-width"><title>Tea</title><div style="width: 1200px">Tea</div>${button(20)}${button(700)}`)}`);
    const { unseen, missed } = await driver.offKeyboard();
    assert.equal(missed.length, 0);
    assert.ok(unseen.length >= 1);
  } finally {
    await driver.stop();
  }
});

test('a control that has the focus behind something that stays in its place', async () => {
  const driver = await createDriver('browser', { device: 'Desktop Chrome' });
  const rows = Array.from({ length: 30 }, (_, i) => `<p style="margin: 0; padding: 20px"><a href="/tea/${i}">Tea ${i}</a></p>`).join('');
  const bar = (place, more = '') => `<div id="bar" style="position: fixed; left: 0; right: 0; ${place}: 0; height: 90px; background: white; ${more}">Shop</div>`;
  const behind = async (body, head = '') => {
    await driver.open(`data:text/html,${encodeURIComponent(`<!doctype html><title>Tea</title>${head}<body style="margin: 0; padding: 90px 0">${body}`)}`);
    return (await driver.offKeyboard()).behind;
  };
  try {
    // Down the page, links end up behind a bar at the bottom, and on the way back behind one at the top.
    for (const place of ['bottom', 'top']) {
      const found = await behind(bar(place) + rows);
      assert.ok(found.length > 0, place);
      assert.match(found[0].text, /^Tea \d+$/);
      assert.equal(found[0].bar.tag, 'div#bar');
    }
    assert.deepEqual(await behind(bar('top') + rows, '<style>html { scroll-padding: 100px }</style>'), []);
    // A bar that lets everything through hides nothing, and neither does one that leaves a part of the link uncovered.
    assert.deepEqual(await behind(bar('bottom', 'background: none') + rows), []);
    assert.deepEqual(await behind(bar('bottom', 'right: auto; width: 20px') + rows), []);
    // The links of the bar itself.
    assert.deepEqual(await behind('<div style="position: sticky; top: 0; background: white"><a href="/">Shop</a></div><a href="/tea">Tea</a>'), []);
    // A page that scrolls gently gets the time to arrive.
    assert.ok((await behind(bar('bottom') + rows, '<style>html { scroll-behavior: smooth }</style>')).length > 0);
    assert.deepEqual(await behind(bar('top') + rows, '<style>html { scroll-padding: 100px; scroll-behavior: smooth }</style>'), []);
  } finally {
    await driver.stop();
  }
});
