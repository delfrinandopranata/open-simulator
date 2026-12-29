/** All checks of a page or a screen that need no settings, for the step and the command `check`. */

/** The order matters: how fast the page showed comes first, and what moves the focus last. The third word is what a page has to have for it. */
const CHECKS = [
  ['assertFast', 'Speed'],
  ['assertNoErrors', 'Errors'],
  ['assertLight', 'Size'],
  ['assertFits', 'Layout'],
  ['assertCleanText', 'Texts'],
  ['assertLabels', 'Names for screen readers'],
  ['assertScreenReader', 'Screen readers'],
  ['assertContrast', 'Contrast'],
  ['assertLinksShow', 'Looks of links'],
  ['assertTapSize', 'Size of buttons'],
  ['assertFields', 'Fields'],
  ['assertCalm', 'Motion'],
  ['assertLinks', 'Links'],
  ['assertReloads', 'Loading it again'],
  ['assertSecure', 'Accounts'],
  ['assertNoSecrets', 'Keys'],
  ['assertNoTracking', 'Tracking'],
  ['assertFindable', 'Search engines'],
  ['assertPreview', 'Preview when shared'],
  ['assertPrints', 'Paper'],
  ['assertInstallable', 'Installing', 'manifest'],
  ['assertWorksOffline', 'Without a network', 'worker'],
  ['assertHandlesErrors', 'When the server fails'],
  ['assertKeyboard', 'Keyboard'],
];
export const CHECK_NAMES = CHECKS.map(([action]) => action);
/** How many lines of each check the list shows. The check alone shows all. */
const MAX_LINES = 8;

const shorten = (action, message) => {
  const lines = message.split('\n');
  const more = lines.length - MAX_LINES;
  return (more > 1 ? [...lines.slice(0, MAX_LINES), `... and ${more} more lines. The step ${action} alone shows them`] : lines).map((line, i) => (i ? `   ${line}` : line)).join('\n');
};

/** Run them all with `run`, which does one step. Those that this device or page does not have are left out and named. */
export async function checkAll({ without = [], except }, { run, has, canRun, signal }) {
  const failed = [];
  const passed = [];
  const left = [];
  for (const [action, topic, needs] of CHECKS) {
    if (without.includes(action)) continue;
    signal?.throwIfAborted();
    if (!canRun(action) || (needs && !(await has(needs)))) {
      left.push(action);
      continue;
    }
    try {
      await run(action, except);
      passed.push(action);
    } catch (err) {
      if (signal?.aborted) throw err;
      // The engine or the device cannot do this one.
      if (err.name === 'UsageError') left.push(action);
      else failed.push(`${topic} (${action}): ${shorten(action, err.message)}`);
    }
  }
  const rest = [passed.length && `passed: ${passed.join(', ')}`, left.length && `not for this page or device: ${left.join(', ')}`].filter(Boolean);
  if (!failed.length) return { text: rest.join('\n') };
  const count = failed.length === 1 ? '1 check' : `${failed.length} checks`;
  throw new Error(`${count} of ${failed.length + passed.length} failed:\n${failed.map((line, i) => `${i + 1}. ${line}`).join('\n')}${rest.length ? `\n${rest.join('\n')}` : ''}`);
}
