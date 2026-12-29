/**
 * Runs in the page: how long it took to show something new after each tap and key, as browsers measure it for Core Web
 * Vitals. Browsers keep only those that took 104 ms or more. Undefined in browsers that do not measure it, and `used` is
 * the number of taps and keys so far.
 */
export async function reactions() {
  const kinds = PerformanceObserver.supportedEntryTypes;
  if (!kinds.includes('event') || !performance.eventCounts) return undefined;
  const entriesOf = (type) =>
    new Promise((resolve) => {
      if (!kinds.includes(type)) return resolve([]);
      const found = [];
      new PerformanceObserver((list) => found.push(...list.getEntries())).observe({ type, buffered: true });
      setTimeout(() => resolve(found), 200); // without entries nothing calls back
    });
  // What the last tap started has to be on the screen before the browser tells its time.
  await new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
    setTimeout(resolve, 1_000);
  });
  const [events, frames] = await Promise.all([entriesOf('event'), entriesOf('long-animation-frame')]);
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();

  // One tap is several events: the finger goes down, comes up, and clicks. The slowest counts.
  const byUse = new Map();
  for (const entry of events) if (entry.interactionId) byUse.set(entry.interactionId, [...(byUse.get(entry.interactionId) ?? []), entry]);
  const slow = [...byUse.values()].map((entries) => {
    const start = Math.min(...entries.map((entry) => entry.startTime));
    const took = Math.max(...entries.map((entry) => entry.duration));
    const el = entries.find((entry) => entry.target)?.target;
    const mark = el?.id ? `#${el.id}` : el?.classList?.[0] ? `.${el.classList[0]}` : '';
    const scripts = frames
      .filter((frame) => frame.startTime < start + took && frame.startTime + frame.duration > start)
      .flatMap((frame) => frame.scripts ?? [])
      .filter((script) => script.startTime < start + took && script.startTime + script.duration > start);
    const script = scripts.sort((a, b) => b.duration - a.duration)[0];
    return {
      isKey: entries.some((entry) => entry.name.startsWith('key')),
      tag: el ? `${el.localName}${mark}` : 'something that is gone',
      text: el ? words(el.ariaLabel || (el.matches('input, textarea, select, [contenteditable]') ? el.placeholder || el.name : el.innerText)) : '',
      took,
      ...(script && { script: { name: script.sourceFunctionName, from: script.sourceURL, took: script.duration } }),
    };
  });
  const used = ['pointerup', 'keydown'].reduce((sum, name) => sum + (performance.eventCounts.get(name) ?? 0), 0);
  return { used, slow: slow.sort((a, b) => b.took - a.took) };
}
