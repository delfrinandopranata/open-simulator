/** What the Enter key does in each field, for the step `assertEnter`. `hits` is what the page did with it, and `sent` what went to the server. */
export function judgeEnter(tries) {
  const nothing = [];
  const wrong = new Map();
  const twice = [];
  let works = 0;
  for (const { name, hits, sent } of tries) {
    const click = hits.find(({ kind }) => kind === 'click');
    const isHeld = hits.some(({ kind, isMeant }) => kind === 'submit' || isMeant);
    if (click && !click.isMeant) wrong.set(click.name, [...(wrong.get(click.name) ?? []), name]);
    else if (isHeld && sent.length) twice.push(name);
    else if (isHeld || sent.length) works++;
    // A field that keeps the key for itself, as one that makes tags does, is no finding.
    else if (!hits.length) nothing.push(name);
  }
  return { nothing, wrong: [...wrong].map(([button, fields]) => ({ button, fields })), twice, works };
}
