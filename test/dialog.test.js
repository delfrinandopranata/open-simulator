import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const page = (body) => `data:text/html,${encodeURIComponent(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Tea</title><style>body { margin: 8px; font: 16px monospace }</style>${body}`)}`;
const long = '<p style="height: 3000px">Our teas</p>';
/** A drawn dialog as libraries build it, which `broken` leaves something out of. */
const drawn = (broken, { style = '', more = '' } = {}) => {
  const does = (what) => !broken.includes(what);
  return `<button id="open" onclick="show()">Settings</button> <button>Buy</button>${long}
    <div id="layer" hidden style="position: fixed; inset: 0; background: #0008"><div id="box" ${does('role') ? 'role="dialog" aria-modal="true"' : ''} ${does('name') ? 'aria-labelledby="title"' : ''} tabindex="-1" style="position: absolute; left: 20px; top: 40px; width: 200px; background: #fff; ${style}">
      <h2 id="title">Your settings</h2><button>Save</button>${more}<button id="last">Cancel</button></div></div>
    <script>
      const show = () => { layer.hidden = false; ${does('focus') ? 'box.focus();' : ''} ${does('lock') ? "document.body.style.overflow = 'hidden';" : ''} };
      const hide = () => { layer.hidden = true; document.body.style.overflow = ''; ${does('return') ? 'open.focus();' : 'document.activeElement.blur();'} };
      const open = document.getElementById('open');
      addEventListener('keydown', (e) => {
        if (layer.hidden) return;
        ${does('escape') ? "if (e.key === 'Escape') hide();" : ''}
        ${does('trap') ? "if (e.key === 'Tab' && document.activeElement === last) { e.preventDefault(); box.querySelector('button').focus(); }" : ''}
      });
    </script>`;
};

let driver;
before(async () => { driver = await createDriver('browser', { device: 'Pixel 9' }); });
after(() => driver?.stop());
const check = async (body, step = 'Settings') => {
  await driver.open(page(body));
  try {
    return (await runStep(driver, normalizeStep({ assertDialog: step }))).text;
  } catch (err) {
    return err.message;
  }
};

test('a dialog that works passes and is closed again', async () => {
  assert.equal(await check(drawn([])), 'a dialog called "Your settings" opened and closed');
  assert.equal(await driver.page.locator('#layer').isVisible(), false);
  // The role stands on a box without a size, as in Headless UI.
  const flat = drawn([]).replace('<div id="layer"', '<div role="dialog" aria-modal="true" aria-label="Settings"><div id="layer"').replace('role="dialog" aria-modal="true" aria-labelledby="title"', '').replace('Cancel</button></div></div>', 'Cancel</button></div></div></div>');
  assert.equal(await check(flat), 'a dialog called "Settings" opened and closed');
  const native = '<button onclick="ask.showModal(); document.documentElement.style.overflow = \'hidden\'">Settings</button><a href="#x">Shop</a><dialog id="ask" aria-label="Settings"><form method="dialog"><input aria-label="Name"><button>Close</button></form></dialog>';
  assert.equal(await check(native + long), 'a dialog called "Settings" opened and closed');
});

test('each thing that is missing has a line of its own', async () => {
  const cases = {
    role: /screen readers do not know that it is a dialog/,
    name: /no name that a screen reader could say\. Point aria-labelledby at its heading "Your settings"/,
    focus: /the focus does not go into it/,
    trap: /Tab leaves it for "Settings" on the page behind it/,
    lock: /the page behind it scrolls/,
    escape: /Escape does not close it/,
    return: /once it is closed, the focus is lost and not back on "Settings"/,
  };
  for (const [what, line] of Object.entries(cases)) {
    // At the end of the page, Tab first goes to the browser itself. The buttons before the dialog come after that.
    const message = await check(drawn([what]));
    const [first, ...lines] = message.split('\n');
    assert.equal(first, 'the dialog that "Settings" opens does not work for everybody:');
    assert.equal(lines.length, 1, `${what}: ${message}`);
    assert.match(lines[0], line);
  }
});

test('a button that nobody can reach on a small screen is named, unless the dialog scrolls', async () => {
  const more = '<p style="height: 900px">Terms</p>';
  assert.match(await check(drawn([], { more })), /"Cancel" is below the edge of the screen, and nothing there scrolls/);
  assert.match(await check(drawn([], { more, style: 'max-height: 400px; overflow: auto' })), /opened and closed$/);
  assert.match(await check(drawn(['name', 'lock']), { text: 'Settings', except: ['no name', 'scrolls'] }), /^a dialog opened and closed$/);
});

test('without a dialog, the step says so', async () => {
  assert.match(await check('<button>Settings</button>', { text: 'Settings', timeout: '500ms' }), /^no dialog opened after a tap on "Settings"/);
});

test('without a timeout of its own, the step gives up as well', { timeout: 60_000 }, async () => {
  assert.match(await check('<button>Settings</button>'), /^no dialog opened after a tap on "Settings"/);
});
