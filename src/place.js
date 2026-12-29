/** How far somebody may land from where they were, in pixels. Pages move a little when a picture or a banner is gone. */
const NEAR = 100;

/** Whether the steps led somewhere else, so that there is something to come back from. */
export const hasMoved = (from, to) => from.address !== to.address || to.dialogs.some(({ key }) => !from.dialogs.some((e) => e.key === key));

/** What is not as it was, a line for each: `before` the steps, and after going back. */
export function placeDiffers(before, after) {
  // On another page, the rest is different as well and says nothing.
  if (before.address !== after.address) return [`it leads to ${after.address === 'about:blank' ? 'an empty tab, out of the site' : after.address}, and they were at ${before.address}`];
  const lines = after.dialogs.filter(({ key }) => !before.dialogs.some((e) => e.key === key)).map(({ name, text }) => `${name}${text ? ` "${text}"` : ''} is still open`);
  for (const { key, name, at } of before.scrolls) {
    const now = after.scrolls.find((e) => e.key === key)?.at ?? 0;
    if (Math.abs(now - at) > NEAR) lines.push(`${name} is scrolled to ${now}, and was at ${at}`);
  }
  for (const { key, name, mark } of before.fields) {
    const now = after.fields.find((e) => e.key === key);
    if (!now) lines.push(`the field "${name}" is gone`);
    else if (now.mark !== mark) lines.push(`the field "${name}" lost what was in it`);
  }
  return lines;
}
