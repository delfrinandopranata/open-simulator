/** Without numbers, which a clock or a counter changes by itself. */
const shapeOf = (text) => text.replace(/\d+/g, '0');

/** What is different after a touch, one entry for each: `{ kind, text, shape }`. */
export function signsOfTouch({ before, after, address, landed, sent, tabs, state }) {
  const count = (lines) => lines.reduce((all, line) => all.set(line, (all.get(line) ?? 0) + 1), new Map());
  const [old, now] = [count(before), count(after)];
  const more = (some, others) => [...some].filter(([line, times]) => times > (others.get(line) ?? 0)).map(([line]) => line);
  const sign = (kind, text) => ({ kind, text, shape: `${kind} ${shapeOf(text)}` });
  return [
    ...(landed !== address ? [sign('leads', landed)] : []),
    ...(tabs ? [sign('tab', '')] : []),
    ...[...new Set(sent)].map((line) => sign('sends', line)),
    ...(state ? [sign('state', `${state.what} ${state.from} ${state.to}`)] : []),
    // On another page, all texts are others.
    ...(landed === address ? [...more(now, old).map((line) => sign('shows', line)), ...more(old, now).map((line) => sign('gone', line))] : []),
  ];
}

/** The signs that came each time, and not without the touch. */
export const onlyByTouch = (signs, others, alone) => signs.filter(({ shape }) => others.some((one) => one.shape === shape) && !alone.some((one) => one.shape === shape));
