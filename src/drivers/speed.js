/**
 * Runs in the page: when its largest part showed, and what jumped while it loaded, as browsers measure it for Core Web
 * Vitals. `isAtRest` says that nothing more came for a while, and not before `atLeast` milliseconds after the page began.
 */
export async function loading(atLeast) {
  const REST = 1_000; // a gap this long ends a series of jumps, and here the wait for more
  const SERIES = 5_000;
  const entriesOf = (type) =>
    new Promise((resolve) => {
      if (!PerformanceObserver.supportedEntryTypes.includes(type)) return resolve(undefined);
      const found = [];
      new PerformanceObserver((list, observer) => {
        found.push(...list.getEntries());
        observer.disconnect();
        resolve(found);
      }).observe({ type, buffered: true });
      setTimeout(() => resolve(found), 100); // without entries nothing calls back
    });
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const describe = (node) => {
    const el = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    if (!el) return { tag: 'something that is gone', text: '' };
    const mark = el.id ? `#${el.id}` : el.classList?.[0] ? `.${el.classList[0]}` : '';
    return { tag: `${el.localName}${mark}`, text: words(el.alt || el.ariaLabel || el.innerText) };
  };

  const [largest, paints, shifts] = await Promise.all(['largest-contentful-paint', 'paint', 'layout-shift'].map(entriesOf));
  const [visit] = performance.getEntriesByType('navigation');
  const main = largest?.at(-1) ?? paints?.find((entry) => entry.name === 'first-contentful-paint');

  // As Core Web Vitals count: of all series of jumps, the worst. What follows a tap is meant.
  const series = [];
  for (const entry of shifts?.filter((shift) => !shift.hadRecentInput) ?? []) {
    const last = series.at(-1);
    if (last && entry.startTime - last.end < REST && entry.startTime - last.start < SERIES) {
      last.score += entry.value;
      last.end = entry.startTime;
      last.entries.push(entry);
    } else series.push({ start: entry.startTime, end: entry.startTime, score: entry.value, entries: [entry] });
  }
  const worst = series.sort((a, b) => b.score - a.score)[0];
  const jumps = worst?.entries.flatMap((entry) =>
    (entry.sources ?? []).map(({ node, previousRect, currentRect }) => ({
      ...describe(node),
      right: Math.round(currentRect.left - previousRect.left),
      down: Math.round(currentRect.top - previousRect.top),
      after: entry.startTime,
    })),
  );
  const files = performance.getEntriesByType('resource').map((entry) => entry.responseEnd);
  const lastChange = Math.max(atLeast, ...files, visit?.loadEventEnd ?? 0, main?.startTime ?? 0, worst?.end ?? 0);
  return {
    main: main && {
      ...(main.element ? describe(main.element) : { tag: largest?.length ? 'something that is gone' : 'the first part', text: '' }),
      after: main.startTime,
      ...(main.url && main.loadTime && { loaded: main.loadTime }),
    },
    answered: visit?.responseStart,
    score: shifts ? (worst?.score ?? 0) : undefined,
    jumps: jumps ?? [],
    isAtRest: document.readyState === 'complete' && lastChange + REST < performance.now(),
  };
}
