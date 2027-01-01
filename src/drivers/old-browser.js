/** All of this runs in the page, for `assertOldBrowser`. */

/**
 * Takes away what an older browser does not have before the first script of a page runs. `missing` names objects such as `Highlight`, and functions
 * such as `Array.toSorted`, which stands on the prototype unless it is static.
 */
export function makeOld({ missing, noLookbehind, noSets }) {
  /** What the simulator itself asks elements and lists. Its own questions come from no address. */
  const OURS = new Set(['checkVisibility', 'at', 'findLast', 'findLastIndex', 'replaceAll']);
  const drop = (owner, key) => {
    const was = owner && Object.getOwnPropertyDescriptor(owner, key);
    if (!was?.configurable) return;
    delete owner[key];
    if (!OURS.has(key)) return;
    Object.defineProperty(owner, key, {
      configurable: true,
      enumerable: false,
      get() {
        return /\b(?:https?|file|blob):/.test(new Error().stack) ? undefined : was.value;
      },
      // A page that brings its own puts it here.
      set(value) {
        Object.defineProperty(this, key, { value, configurable: true, writable: true, enumerable: this !== owner });
      },
    });
  };
  // This list of what goes can hold what it is written with.
  const { hasOwn } = Object;
  const later = [];
  for (const { name } of missing) {
    const path = name.split('.');
    const key = path.pop();
    if (!path.length || (path[0] === 'Window' && path.length === 1)) {
      later.push(() => drop(hasOwn(window, key) ? window : Window.prototype, key));
      continue;
    }
    if (path[0] === 'Intl' && path.length === 1) {
      later.push(() => drop(Intl, key));
      continue;
    }
    const owner = path[0] === 'TypedArray' ? Object.getPrototypeOf(Uint8Array) : path.reduce((from, part) => from?.[part], window);
    if (!owner) continue;
    drop(owner, key);
    drop(owner.prototype, key);
  }
  // An object goes last, since its functions are taken from it.
  for (const work of later) work();
  if (!noLookbehind && !noSets) return;
  const Real = RegExp;
  const check = (source, flags) => {
    const text = source instanceof Real ? source.source : String(source);
    if (noLookbehind && /\(\?<[=!]/.test(text)) throw new SyntaxError('Invalid regular expression: invalid group specifier name');
    if (noSets && String(flags ?? '').includes('v')) throw new SyntaxError("Invalid flags supplied to RegExp constructor 'v'");
  };
  const Old = new Proxy(Real, {
    apply(target, self, args) { check(...args); return Reflect.apply(target, self, args); },
    construct(target, args, by) { check(...args); return Reflect.construct(target, args, by === Old ? target : by); },
  });
  Object.defineProperty(window, 'RegExp', { value: Old, configurable: true, writable: true, enumerable: false });
  Object.defineProperty(Real.prototype, 'constructor', { value: Old, configurable: true, writable: true, enumerable: false });
}
