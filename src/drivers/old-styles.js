/**
 * Styles as an older browser reads them, for `assertOldBrowser`. Runs in Node for files and in the page for what scripts and the page itself bring,
 * so it may use nothing from outside. `news` holds what the browser does not know: words in `values`, `selectors`, `properties` and `rules`, each with
 * the source of a regular expression and a name. Gives the styles without it, and the names of what was left out.
 *
 * Browsers leave out a declaration that they cannot read, a whole rule if one of its selectors is unknown to them, and a whole block after an unknown `@`.
 */
export function oldStyles(css, news, isInRule = false) {
  const finds = (list) => list.map((one) => ({ ...one, find: new RegExp(one.find, 'i') }));
  const values = finds(news.values);
  const selectors = finds(news.selectors);
  const gone = new Set();
  const nameIn = (list, text) => list.find(({ find }) => find.test(text))?.name;
  const isNested = news.rules.nesting;

  /** Where the text goes on after a comment, a string or brackets that begin here. */
  const pass = (at, end) => {
    const sign = css[at];
    if (sign === '\\') return at + 2;
    if (sign === '/' && css[at + 1] === '*') {
      const close = css.indexOf('*/', at + 2);
      return close < 0 ? end : close + 2;
    }
    if (sign === '"' || sign === "'") {
      let i = at + 1;
      while (i < end && css[i] !== sign) i += css[i] === '\\' ? 2 : 1;
      return i + 1;
    }
    if (sign === '(' || sign === '[' || sign === '{') {
      const close = { '(': ')', '[': ']', '{': '}' }[sign];
      // An address without quotes can hold anything.
      if (sign === '(' && /url$/i.test(css.slice(Math.max(0, at - 3), at)) && !/^\s*["']/.test(css.slice(at + 1, at + 20))) {
        const stop = css.indexOf(')', at);
        return stop < 0 ? end : stop + 1;
      }
      let i = at + 1;
      while (i < end && css[i] !== close) i = pass(i, end);
      return i + 1;
    }
    return at + 1;
  };
  const plain = (text) => text.replace(/\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\//g, ' ').replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""');

  /** Whether an older browser would say yes to what stands after `@supports`, as true or false for the browser itself. */
  const answer = (condition) =>
    condition.replace(/(\bselector\s*)?\((?:[^()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))*\)/gi, (part, isSelector) => {
      const inner = part.slice(part.indexOf('(') + 1, -1);
      if (!isSelector && /^\s*(?:\(|not\b)/i.test(inner)) return `(${answer(inner)})`;
      const property = /^\s*([\w-]+)\s*:/.exec(inner)?.[1].toLowerCase();
      const isNew = isSelector ? nameIn(selectors, inner) || (isNested && /&/.test(inner)) : nameIn(values, inner) || Object.hasOwn(news.properties, property ?? '');
      return isNew ? '(open-simulator: none)' : part;
    });

  const declaration = (text) => {
    const [, key, value] = /^\s*(-{0,2}[a-z_][\w-]*)\s*:([^]*)$/i.exec(plain(text)) ?? [];
    if (!key) return text;
    if (Object.hasOwn(news.properties, key.toLowerCase())) {
      gone.add(news.properties[key.toLowerCase()]);
      return '';
    }
    const name = nameIn(values, value);
    if (!name) return text;
    gone.add(name);
    // A variable takes everything, and what uses it then goes without a value.
    return key.startsWith('--') ? `${key}: open-simulator-unknown` : '';
  };

  const read = (from, end, isInRule) => {
    let out = '';
    let start = from;
    let at = from;
    while (at < end) {
      const sign = css[at];
      if (sign === ';') {
        const text = css.slice(start, at);
        const name = plain(text).trim();
        out += name.startsWith('@') ? (/^@layer\b/i.test(name) && news.rules.layer ? '' : `${text};`) : `${declaration(text)};`;
        start = at += 1;
      } else if (sign === '{') {
        const close = pass(at, end);
        const head = css.slice(start, at);
        const said = plain(head).trim();
        const isVariable = /^--[\w-]+\s*:/.test(said);
        if (isVariable) {
          at = close;
          continue;
        }
        const body = (nested) => read(at + 1, Math.min(close - 1, end), nested);
        const [, rule] = /^@(?:-\w+-)?([\w-]+)/.exec(said) ?? [];
        if (rule) {
          const isUnknown = Object.hasOwn(news.rules, rule) ? news.rules[rule] : undefined;
          if (isInRule && isNested) gone.add(isNested);
          else if (isUnknown) gone.add(isUnknown);
          else if (rule === 'media' && news.rules.range && /[<>]/.test(said)) gone.add(news.rules.range);
          else if (rule === 'supports') out += `${head.replace(/^([^@]*@supports)([^]*)$/i, (all, word, condition) => word + answer(condition))}{${body(isInRule)}}`;
          else if (['media', 'layer', 'container', 'scope', 'starting-style', 'document'].includes(rule)) out += `${head}{${body(isInRule)}}`;
          else if (['keyframes', 'font-face', 'page'].includes(rule)) out += `${head}{${body(false)}}`;
          else out += css.slice(start, close);
        } else if (isInRule && isNested) gone.add(isNested);
        else {
          // What is unknown inside of :is() and :where() is only passed over there.
          const name = nameIn(selectors, said.replace(/:(?:is|where)\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/gi, ''));
          if (name) gone.add(name);
          else out += `${head}{${body(true)}}`;
        }
        start = at = close;
      } else if (sign === '}') at++;
      else at = pass(at, end);
    }
    const rest = css.slice(start, end);
    return out + (isInRule ? declaration(rest) : rest);
  };
  return { css: read(0, css.length, isInRule), gone: [...gone] };
}

/** Runs in the page before its first script: what the page and its scripts write into `<style>` and into sheets goes through `oldStyles` too. */
export function makeOldStyles(oldStyles, news) {
  const NAME = Symbol.for('open-simulator.styles');
  const gone = new Set();
  Object.defineProperty(window, NAME, { value: gone, enumerable: false });
  const change = (css) => {
    const old = oldStyles(String(css), news);
    for (const name of old.gone) gone.add(name);
    return old.css;
  };
  const done = new WeakMap();
  const look = (style) => {
    const css = style.textContent;
    if (!css || done.get(style) === css) return;
    const old = change(css);
    done.set(style, old);
    if (old !== css) style.textContent = old;
  };
  const styleOf = (node) => (node.nodeType === Node.TEXT_NODE || node.nodeType === Node.ELEMENT_NODE) && (node.localName === 'style' ? node : node.parentElement?.closest('style'));
  new MutationObserver((changes) => {
    const styles = new Set();
    for (const { target, addedNodes } of changes) {
      for (const node of [target, ...addedNodes]) {
        const style = styleOf(node);
        if (style) styles.add(style);
        else if (node !== target && node.querySelectorAll) for (const inner of node.querySelectorAll('style')) styles.add(inner);
      }
    }
    for (const style of styles) look(style);
  }).observe(document, { childList: true, characterData: true, subtree: true });

  const wrap = (owner, name, prepare) => {
    const real = owner?.prototype[name];
    if (!real) return;
    Object.defineProperty(owner.prototype, name, { configurable: true, writable: true, enumerable: true, value(...args) { return Reflect.apply(real, this, prepare(args)); } });
  };
  // A rule that an older browser does not take stops the script there.
  wrap(CSSStyleSheet, 'insertRule', ([rule, ...rest]) => {
    const css = change(rule);
    if (!css.trim()) throw new DOMException(`Failed to execute 'insertRule' on 'CSSStyleSheet': Failed to parse the rule '${rule}'.`, 'SyntaxError');
    return [css, ...rest];
  });
  wrap(window.CSSGroupingRule, 'insertRule', ([rule, ...rest]) => [change(rule).trim() || '@media not all {}', ...rest]);
  for (const name of ['replace', 'replaceSync']) wrap(CSSStyleSheet, name, ([css]) => [change(css)]);
  const { supports } = CSS;
  CSS.supports = (...args) => {
    const asked = args.length > 1 ? `(${args[0]}: ${args[1]})` : /^\s*(?:\(|not\b|selector\()/i.test(args[0]) ? args[0] : `(${args[0]})`;
    const old = oldStyles(`@supports ${asked} {a{top:0}}`, news).css;
    return supports.call(CSS, old.slice(9, old.lastIndexOf('{a')).trim());
  };
}

/** What the page lost of its styles, by name. */
export const lostStyles = () => [...(window[Symbol.for('open-simulator.styles')] ?? [])];
