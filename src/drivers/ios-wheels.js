/**
 * The wheels that an iPhone app shows to choose a date, a time or one of a few words. iOS tells no words of them, but
 * the number of the row in the middle, counted from 0. Those of months, days, hours and minutes begin again and again.
 */
const MONTHS = 12;
const DAYS = 31;
const HALF_DAY = 12;
const DAY = 24;
const MINUTES = 60;
/** A slider without a name is lower. */
const LOWEST = 80;
/** The year 1 is row 0. Wheels that begin again stand near row 5000. */
const YEARS = [1000, 3999];

export const isWheel = (node) => node.type === 'Slider' && !node.AXLabel && !node.AXUniqueId && Number.isInteger(node.AXValue) && node.frame?.height >= LOWEST;
const holds = (f, { x, y }) => x >= f.x && x <= f.x + f.width && y >= f.y && y <= f.y + f.height;

/** The wheels that a node holds side by side, from left to right. */
export const wheelsIn = (node) => (node.children ?? []).filter(isWheel).sort((a, b) => a.frame.x - b.frame.x);

/** The wheels around a point. */
export function wheelsAt(tree, point) {
  for (const node of [tree ?? []].flat()) {
    const inner = wheelsAt(node.children, point);
    if (inner.length) return inner;
    if (node.frame && !node.covered && holds(node.frame, point)) {
      const wheels = wheelsIn(node);
      if (wheels.length) return wheels;
    }
  }
  return [];
}

/** To a row that comes again after `size` rows, the short way. */
const again = (size, row) => (now) => {
  const ahead = (((row - now) % size) + size) % size;
  return ahead > size / 2 ? ahead - size : ahead;
};
const once = (row) => (now) => row - now;

/**
 * Which wheels to turn for `text`, in order, as `{wheel, missing}`. `missing` tells for the row in the middle how many
 * rows are left to go. The number of the wheel is its place from the left.
 */
export function turnsFor(wheels, text) {
  const places = wheels.map((_, i) => i);
  const [, year, month, day] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text.trim()) ?? [];
  if (day) {
    const at = places.find((i) => wheels[i].AXValue >= YEARS[0] && wheels[i].AXValue <= YEARS[1]);
    if (wheels.length !== 3 || at === undefined) throw new Error('these wheels do not hold a year, a month and a day');
    if (new Date(`${text.trim()}T00:00Z`).toJSON()?.slice(0, 10) !== text.trim()) throw new Error(`there is no day ${text.trim()}`);
    // Where the year comes first, the month follows. Elsewhere the names of the months need more room than the days.
    const [first, second] = places.filter((i) => i !== at);
    const isMonthFirst = at === 0 || wheels[first].frame.width >= wheels[second].frame.width;
    const [months, days] = isMonthFirst ? [first, second] : [second, first];
    // The day comes last, because a short month would turn it back.
    return [
      { wheel: at, missing: once(year - 1) },
      { wheel: months, missing: again(MONTHS, month - 1) },
      { wheel: days, missing: again(DAYS, day - 1) },
    ];
  }
  // A calendar has these two alone, and its days beside them.
  const [, ofYear, ofMonth] = /^(\d{4})-(\d\d)$/.exec(text.trim()) ?? [];
  if (ofMonth) {
    const at = places.find((i) => wheels[i].AXValue >= YEARS[0] && wheels[i].AXValue <= YEARS[1]);
    if (wheels.length !== 2 || at === undefined) throw new Error('these wheels do not hold a year and a month');
    return [
      { wheel: at, missing: once(ofYear - 1) },
      { wheel: 1 - at, missing: again(MONTHS, ofMonth - 1) },
    ];
  }
  const [, hour, minute] = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(text.trim()) ?? [];
  if (minute) {
    const half = wheels.length === 3 ? places.find((i) => wheels[i].AXValue <= 1) : undefined;
    if (wheels.length !== 2 && half === undefined) throw new Error('these wheels do not hold an hour and a minute');
    // The rows of the hours begin with 1 o'clock.
    const [hours, minutes] = places.filter((i) => i !== half);
    return [
      { wheel: hours, missing: half === undefined ? again(DAY, hour - 1) : again(HALF_DAY, (Number(hour) + HALF_DAY - 1) % HALF_DAY) },
      { wheel: minutes, missing: again(MINUTES, Number(minute)) },
      // Last, because hours that pass 12 turn it.
      ...(half === undefined ? [] : [{ wheel: half, missing: once(hour < HALF_DAY ? 0 : 1) }]),
    ];
  }
  if (wheels.length === 1 && /^[1-9]\d*$/.test(text.trim())) return [{ wheel: 0, missing: once(text - 1) }];
  throw new Error('wheels take a date like 2026-12-25, a time like 14:30 or, where there is only one, the number of a row, from 1');
}
