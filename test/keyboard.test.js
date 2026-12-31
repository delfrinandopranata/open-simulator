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
  } finally {
    await driver.stop();
  }
});
