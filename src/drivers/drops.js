/** Runs in the page, for `assertDrops`: tells of each place that a file is dragged over whether the page takes it there. */
export function watchDrags() {
  const state = { last: undefined };
  const listener = (event) => {
    const at = event.composedPath()[0];
    const one = { isField: Boolean(at?.matches?.('input[type=file]')), isFrame: Boolean(at?.matches?.('iframe, embed, object')) };
    // What the page says to it is known only once all of it have heard of it.
    setTimeout(() => { state.last = { ...one, isHandled: event.defaultPrevented, isTaken: event.defaultPrevented && event.dataTransfer?.dropEffect !== 'none' }; });
  };
  addEventListener('dragover', listener, true);
  return Object.assign(state, {
    forget: () => { state.last = undefined; },
    hasPicker: () => {
      const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
      return within(document).some((el) => el.matches('input[type=file]'));
    },
    end: () => removeEventListener('dragover', listener, true),
  });
}
