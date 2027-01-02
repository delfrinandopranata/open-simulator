/** Both run in the page, for `assertNotBlocked`, so each brings all that it needs. */

/** Note when the page does what browsers allow only right after a tap. */
export function watchGestures() {
  const state = { calls: [], undo: [], tapped: undefined };
  const note = (what) => {
    if (state.tapped !== undefined) state.calls.push({ what, after: performance.now() - state.tapped });
  };
  const wrap = (owner, name, what) => {
    const real = owner?.[name];
    if (typeof real !== 'function') return;
    const own = Object.getOwnPropertyDescriptor(owner, name);
    const other = function (...given) {
      const kind = typeof what === 'function' ? what.call(this, ...given) : what;
      if (kind) note(kind);
      return Reflect.apply(real, this, given);
    };
    try {
      Object.defineProperty(owner, name, { value: other, configurable: true, writable: true, enumerable: own?.enumerable ?? true });
      state.undo.push(() => (own ? Object.defineProperty(owner, name, own) : delete owner[name]));
    } catch {
      // the page has locked it
    }
  };
  wrap(window, 'open', (address, target) => (/^_(self|top|parent)$/i.test(target ?? '') ? undefined : 'window'));
  wrap(globalThis.Clipboard?.prototype, 'write', 'copy');
  wrap(globalThis.Clipboard?.prototype, 'writeText', 'copy');
  wrap(Document.prototype, 'execCommand', (name) => (/^(copy|cut)$/i.test(name) ? 'copy' : undefined));
  wrap(globalThis.Navigator?.prototype, 'share', 'share');
  wrap(Element.prototype, 'requestFullscreen', 'fullscreen');
  wrap(globalThis.PaymentRequest?.prototype, 'show', 'payment');
  wrap(HTMLInputElement.prototype, 'showPicker', 'picker');
  wrap(HTMLElement.prototype, 'click', function () {
    if (this.matches('input[type="file"]')) return 'picker';
    return this.matches('a[href][target="_blank"]:not([download])') ? 'window' : undefined;
  });
  const tap = (event) => event.isTrusted && (state.tapped ??= performance.now());
  // A touch counts once it ends, and a mouse once it is down.
  for (const name of ['mousedown', 'pointerup']) {
    window.addEventListener(name, tap, true);
    state.undo.push(() => window.removeEventListener(name, tap, true));
  }
  return state;
}

export const gesturesNow = (state) => state.calls;
export const leaveGestures = (state) => state.undo.forEach((undo) => undo());
