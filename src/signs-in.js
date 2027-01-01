/** Where a sign-in leads to, for the step `assertSignsIn`. */

/** No such site can exist, so nothing of a sign-in ever reaches anybody. */
export const FOREIGN_HOST = 'open-simulator.invalid';

const tidy = (path) => path.replace(/(?<!\/)\/$/, '') || '/';
const parts = (address) => {
  const url = new URL(address);
  const [hashPath, hashQuery = ''] = url.hash.split(/\?(.*)/s);
  return { url, hashPath, queries: [url.searchParams, new URLSearchParams(hashQuery)] };
};

/** Whether `landed` is the page that somebody asked for. More in its address, such as a mark of the sign-in, does not matter. */
export function isAsked(asked, landed) {
  const [one, other] = [parts(asked), parts(landed)];
  return one.url.origin === other.url.origin && tidy(one.url.pathname) === tidy(other.url.pathname) && (!one.hashPath.replace(/^#\/?/, '') || one.hashPath === other.hashPath)
    && one.queries.every((query, i) => [...query].every(([name, value]) => other.queries[i].getAll(name).includes(value)));
}

/** The entries in the address of a sign-in page that hold the way back to `asked`, each as a function that puts another way in. */
export function waysBack(signIn, asked) {
  const { url, hashPath, queries } = parts(signIn);
  const wanted = new URL(asked);
  if (url.origin !== wanted.origin) return []; // its own site does not decide then
  const leadsThere = (value) => {
    // An app that lives below /admin can leave that part out.
    if (/^\/[^/\\]/.test(value) && tidy(wanted.pathname).endsWith(tidy(value.split(/[?#]/)[0]))) return true;
    if (!/^(https?:|\/|\.)/i.test(value)) return tidy(wanted.pathname) !== '/' && tidy(`/${value}`.split(/[?#]/)[0]) === tidy(wanted.pathname);
    try {
      const to = new URL(value, url);
      return to.origin === wanted.origin && (tidy(to.pathname) === tidy(wanted.pathname)) && (!wanted.hash || to.hash === wanted.hash || tidy(wanted.pathname) !== '/');
    } catch {
      return false;
    }
  };
  // In an app whose pages stand behind the #, the way back is such a part too.
  const isHashPath = (value) => wanted.hash.length > 2 && tidy(wanted.hash.slice(1).split('?')[0]) === tidy(value.replace(/^#/, '').split('?')[0]);
  return queries.flatMap((query, i) => [...query].filter(([, value]) => leadsThere(value) || isHashPath(value)).map(([name]) => ({
    name,
    with: (value) => {
      const changed = new URLSearchParams(query);
      changed.set(name, value);
      const next = new URL(url);
      if (i === 0) next.search = String(changed);
      else next.hash = `${hashPath}?${changed}`;
      return next.href;
    },
  })));
}

/** Ways to write a foreign address. The later ones get past checks for "http" and for a "/" or the own address at the start. */
export const foreignWays = (asked) => [`https://${FOREIGN_HOST}/`, `//${FOREIGN_HOST}/`, `/\\${FOREIGN_HOST}/`, `${new URL(asked).origin}@${FOREIGN_HOST}/`];
