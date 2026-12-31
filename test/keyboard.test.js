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
