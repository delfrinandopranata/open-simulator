/**
 * Runs in the page before its scripts, for `assertRests`: keeps a list of all timers, so that the page can lie in the background for minutes
 * that pass in seconds. `__rests.hide()` puts it there, and `__rests.pass(ms)` lets time go by.
 */
export function keepTimers() {
  const real = { setTimeout, clearTimeout, setInterval, clearInterval, frame: requestAnimationFrame, now: Date.now, tick: performance.now.bind(performance) };
  const timers = new Map();
  let isHidden = false;
  let ahead = 0; // milliseconds that went by in the background
  let hiddenAt = 0;
  let next = 1e9; // far from the numbers that the browser itself gives
  const time = () => hiddenAt + ahead;
  const call = (one) => (typeof one.work === 'function' ? one.work.apply(globalThis, one.args) : (0, eval)(String(one.work)));
  const add = (repeats) => (work, delay, ...args) => {
    const every = Math.max(Number(delay) || 0, 0);
    const one = { work, args, every, repeats };
    if (isHidden) {
      // In the background a browser waits at least a second.
      one.due = time() + Math.max(every, 1000);
      timers.set(next, one);
      return next++;
    }
    const id = (repeats ? real.setInterval : real.setTimeout).call(globalThis, () => {
      if (repeats) one.due = real.tick() + every;
      else timers.delete(id);
      call(one);
    }, every);
    one.due = real.tick() + every;
    timers.set(id, one);
    return id;
  };
  const drop = (id) => {
    timers.delete(Number(id));
    real.clearTimeout.call(globalThis, id);
  };
  globalThis.setTimeout = add(false);
  globalThis.setInterval = add(true);
  globalThis.clearTimeout = drop;
  globalThis.clearInterval = drop;
  // A page that nobody sees draws nothing.
  globalThis.requestAnimationFrame = (work) => (isHidden ? 0 : real.frame.call(globalThis, work));
  Date.now = () => real.now.call(Date) + Math.round(ahead);
  const Real = Date;
  const Later = new Proxy(Real, { construct: (target, args, as) => Reflect.construct(target, args.length ? args : [Real.now()], as === Later ? target : as), apply: () => new Real(Real.now()).toString() });
  Object.defineProperty(globalThis, 'Date', { configurable: true, writable: true, value: Later });
  performance.now = () => real.tick() + ahead;
  const api = {
    hide() {
      for (const id of timers.keys()) real.clearTimeout.call(globalThis, id);
      hiddenAt = real.tick();
      isHidden = true;
      for (const [name, value] of [['visibilityState', 'hidden'], ['hidden', true]]) Object.defineProperty(document, name, { configurable: true, get: () => value });
      document.hasFocus = () => false;
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
      dispatchEvent(new Event('blur'));
    },
    pass(ms) {
      const end = time() + ms;
      for (let turns = 0; turns < 5000; turns++) {
        const due = [...timers].filter(([, one]) => one.due <= end).sort((a, b) => a[1].due - b[1].due)[0];
        if (!due) break;
        const [id, one] = due;
        ahead = Math.max(ahead, one.due - hiddenAt);
        if (one.repeats) one.due += Math.max(one.every, 1000);
        else timers.delete(id);
        try {
          call(one);
        } catch (err) {
          reportError(err);
        }
      }
      ahead = end - hiddenAt;
    },
  };
  Object.defineProperty(globalThis, '__rests', { value: api });
}
