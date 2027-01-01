/**
 * Runs in the page, for `assertBrowserTranslates`. Does to the page what Chrome does when it translates one: it takes each text node out and puts
 * `<font>` elements with the new words in its place, also for texts that come later. The words stay the same here, so that steps find them.
 * `isLater` is for a page that is still to load. Resolves to how many texts it swapped, or to `no` for a page that does not want to be translated.
 */
export function translatePage({ isLater, delay }) {
  const KEY = Symbol.for('open-simulator.translating');
  const LEFT_OUT = 'script, style, noscript, textarea, svg, code, font, [translate=no], .notranslate, [contenteditable=""], [contenteditable=true]';
  const start = () => {
    if (window[KEY]) return window[KEY].count;
    if (document.querySelector('meta[name=google][content~=notranslate]') || document.documentElement.matches('[translate=no], .notranslate')) return 'no';
    const state = { count: 0 };
    Object.defineProperty(window, KEY, { value: state, enumerable: false });
    const swap = () => {
      const texts = [];
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) if (/\p{L}|\d/u.test(walk.currentNode.data) && !walk.currentNode.parentElement.closest(LEFT_OUT)) texts.push(walk.currentNode);
      for (const text of texts) {
        const [outer, inner] = [document.createElement('font'), document.createElement('font')];
        outer.style.verticalAlign = 'inherit';
        inner.style.verticalAlign = 'inherit';
        inner.textContent = text.data;
        outer.append(inner);
        text.replaceWith(outer);
      }
      state.count += texts.length;
    };
    swap();
    let timer;
    new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(swap, delay);
    }).observe(document.body, { childList: true, subtree: true });
    return state.count;
  };
  if (!isLater) return start();
  addEventListener('load', () => setTimeout(start, delay));
  return undefined;
}
