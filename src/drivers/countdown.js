/**
 * Runs in the page, for `assertCountdown`, so it brings all that it needs. Notes what each text with a number holds, and returns ways to
 * find the one that counts down and to look at it later, also once a library drew it anew. `label` is a text that stands beside it.
 */
export function startCountdown({ label }) {
  /** How long a text can be that holds a countdown, and how far above it its label can stand. */
  const LONG = 90;
  const AROUND = 300;
  const LEVELS = 5;
  const UNITS = [
    [86400, /^(d|days?|tage?n?|hari|d[ií]as?|jours?|j|dag(en)?|giorn[io]|天|日|일)$/i],
    [3600, /^(h|hrs?|hours?|std|stunden?|jam|horas?|heures?|uur|uren|or[ae]|小时|小時|時間|时|時|시간)$/i],
    [60, /^(m|mins?|minutes?|minuten?|menit|minutos?|minut[oi]|分|分钟|分鐘|분)$/i],
    [1, /^(s|secs?|seconds?|sek|sekunden?|detik|segs?|segundos?|secondes?|seconden|second[oi]|秒|초)$/i],
  ];
  const sizeOf = (unit) => UNITS.find(([, kind]) => kind.test(unit))?.[0];
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const isMinus = (text) => /^[-−]/.test(text);
  /** The seconds that a text says are left. `rank` is higher the more of a time it holds. */
  const timeOf = (text) => {
    if (!text || text.length > LONG) return undefined;
    if (/\b(NaN|undefined|null|Infinity)\b/.test(text)) return { isBroken: true, rank: 0 };
    const units = (pairs) => {
      const known = pairs.map(([number, unit]) => [number, sizeOf(unit)]).filter(([, size]) => size);
      const sizes = new Set(known.map(([, size]) => size));
      return known.length && sizes.size === known.length ? { value: known.reduce((sum, [number, size]) => sum + Math.abs(Number.parseInt(number.replace('−', '-'), 10)) * size, 0), isBelow: known.some(([number]) => isMinus(number)), rank: known.length * 2 + 1 } : undefined;
    };
    const behind = () => units([...text.matchAll(/((?<![\d\p{L}])[-−]?\d+) ?(\p{L}+)/gu)].map(([, number, unit]) => [number, unit]));
    const clock = /(?<![\d:])([-−]?\d{1,3})((?: ?: ?[-−]?\d{1,3}){1,4})/.exec(text);
    if (clock) {
      const parts = [clock[1], ...clock[2].split(':').slice(1)].map(words);
      if (parts.length > 2 && /^\d{3}$/.test(parts.at(-1))) parts.pop(); // thousandths
      const sizes = [1, 60, 3600, 86400];
      const value = parts.reverse().reduce((sum, part, i) => sum + Math.abs(Number.parseInt(part.replace('−', '-'), 10)) * (sizes[i] ?? 0), 0);
      const days = behind();
      return { value: value + (days?.value ?? 0), isBelow: parts.some(isMinus), rank: parts.length * 2 + 1 + (days?.rank ?? 0) };
    }
    // "Days 02 Hours 11" has the words in front.
    const isAhead = sizeOf(/^\p{L}+/u.exec(text)?.[0] ?? '') && /\d$/.test(text);
    const named = isAhead ? units([...text.matchAll(/(\p{L}+) ?:? ?([-−]?\d+)/gu)].map(([, unit, number]) => [number, unit])) : behind();
    if (named) return named;
    const [, only] = /^\D*?((?<!\p{L})[-−]?\d+)\D*$/u.exec(text) ?? [];
    return only && { value: Math.abs(Number.parseInt(only.replace('−', '-'), 10)), isBelow: isMinus(only), rank: 2 };
  };
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode()?.host;
  const isSeen = (el) => el.isConnected && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const nodesIn = (root, found = []) => {
    for (const node of root.childNodes) {
      if (node.nodeType === 3) {
        if (node.data.trim()) found.push(node);
      } else if (node.nodeType === 1 && !/^(script|style|template|noscript|textarea|select|option|code|pre)$/.test(node.localName)) {
        if (node.shadowRoot) nodesIn(node.shadowRoot, found);
        nodesIn(node, found);
      }
    }
    return found;
  };
  // The digits of one number can stand in elements of their own, and the days and the hours beside each other without a space.
  const textOf = (el) => words(nodesIn(el).map(({ data }) => data).join(' ')).replace(/ ?: ?/g, ':');
  const shownTime = (el) => (isSeen(el) ? timeOf(textOf(el)) : undefined);
  const wanted = label?.toLowerCase();
  const isBeside = (el) => {
    for (let at = el, n = 0; at && n <= LEVELS; at = above(at), n++) {
      const text = textOf(at);
      if (text.length > AROUND) return false;
      if (text.toLowerCase().includes(wanted)) return true;
    }
    return false;
  };
  const first = new Map();
  for (const node of nodesIn(document.body)) {
    if (!/\d/.test(node.data)) continue;
    for (let el = node.parentElement ?? node.getRootNode().host, n = 0; el && el !== document.body && n <= LEVELS; el = above(el), n++) {
      if (first.has(el)) continue;
      const time = shownTime(el);
      if (time?.value !== undefined) first.set(el, { ...time, depth: n });
      else if (textOf(el).length > LONG) break;
    }
  }
  let one;
  let way;
  const isHeard = () => {
    let isLive;
    for (let at = one; at; at = above(at)) {
      if (at.getAttribute('aria-hidden') === 'true') return false;
      const live = at.getAttribute('aria-live');
      if (isLive === undefined && live) isLive = live !== 'off';
      else if (isLive === undefined && at.getAttribute('role') === 'timer') isLive = false;
      else if (isLive === undefined && (/^(status|alert|log)$/.test(at.getAttribute('role')) || at.localName === 'output')) isLive = true;
    }
    return isLive === true;
  };
  const look = () => {
    let at = one;
    if (!at.isConnected) {
      at = way.find((el) => el.isConnected);
      // The closest element that holds a time again.
      const inside = at && nodesIn(at).map((node) => node.parentElement).filter((el) => el && shownTime(el)).sort((a, b) => shownTime(b).rank - shownTime(a).rank)[0];
      if (!shownTime(at ?? document.body) && inside) at = inside;
      if (at && shownTime(at)) one = at;
    }
    const time = at && shownTime(at);
    return time ? { ...time, text: textOf(at), isHeard: isHeard() } : { isGone: true };
  };
  return {
    /** The text that says less than before, and among its boxes the one that holds the most of the time. */
    find() {
      const changed = [...first].map(([el, before]) => ({ el, before, now: shownTime(el) })).filter(({ now, before }) => now?.value !== undefined && now.value !== before.value);
      const falls = changed.filter(({ before, now }) => before.value - now.value > 0 && before.value - now.value < 10).filter(({ el }) => !wanted || isBeside(el));
      const best = falls.sort((a, b) => b.now.rank - a.now.rank || a.before.depth - b.before.depth)[0];
      if (!best) return { rises: changed.some(({ before, now }) => now.value - before.value > 0 && now.value - before.value < 10) };
      one = best.el;
      way = [];
      for (let at = above(one); at && at !== document.documentElement; at = above(at)) way.push(at);
      return look();
    },
    look,
    /** What a page goes through while the phone is locked: it hears that it is out of sight, nothing of it runs, and it comes back. */
    sleep(time) {
      const tell = (state) => {
        for (const [name, value] of [['visibilityState', state], ['hidden', state === 'hidden']]) Object.defineProperty(document, name, { configurable: true, get: () => value });
        document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
      };
      tell('hidden');
      const start = performance.now();
      while (performance.now() - start < time);
      delete document.visibilityState;
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
      window.dispatchEvent(new Event('focus'));
    },
    /** How what comes after the end stands there: a button that is `on` or `off`, a `text`, or nothing. */
    next(name) {
      const sought = name.toLowerCase();
      const fits = nodesIn(document.body).map((node) => node.parentElement).concat([...document.querySelectorAll('[aria-label], input[type=button], input[type=submit]')])
        .filter((el) => el && isSeen(el) && [textOf(el), el.ariaLabel, el.value].some((text) => typeof text === 'string' && words(text).toLowerCase().startsWith(sought)));
      const states = fits.map((el) => {
        const button = el.closest('button, a, [role=button], [role=link], input');
        if (!button) return one && (el.contains(one) || one.contains(el)) && look().value > 0 ? 'none' : 'text';
        return button.matches(':disabled, [aria-disabled=true], .disabled, a:not([href]):not([role]):not([onclick])') || getComputedStyle(button).pointerEvents === 'none' ? 'off' : 'on';
      });
      return ['on', 'off', 'text'].find((state) => states.includes(state)) ?? 'none';
    },
  };
}
