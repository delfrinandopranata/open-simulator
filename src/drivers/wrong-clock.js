/** Runs in the page before its scripts, for `assertWrongClock`: the clock of the device is off by this many milliseconds. What counts from the start of the page stays right, as on a device. */
export function shiftClock(by) {
  const Real = Date;
  const realNow = Real.now;
  const now = () => realNow.call(Real) + by;
  Object.defineProperty(Real, 'now', { configurable: true, writable: true, value: now });
  const Shifted = new Proxy(Real, {
    construct: (target, args, as) => Reflect.construct(target, args.length ? args : [now()], as === Shifted ? target : as),
    apply: () => new Real(now()).toString(),
  });
  Object.defineProperty(Real.prototype, 'constructor', { configurable: true, writable: true, value: Shifted });
  Object.defineProperty(globalThis, 'Date', { configurable: true, writable: true, value: Shifted });
  const start = performance.timeOrigin + by;
  Object.defineProperty(performance, 'timeOrigin', { configurable: true, get: () => start });
  for (const name of ['format', 'formatToParts']) {
    const own = Intl.DateTimeFormat.prototype;
    const was = Object.getOwnPropertyDescriptor(own, name);
    if (was?.get) Object.defineProperty(own, name, { ...was, get() { const write = was.get.call(this); return (at) => write(at ?? now()); } });
    else if (was) Object.defineProperty(own, name, { ...was, value(at) { return was.value.call(this, at ?? now()); } });
  }
}
