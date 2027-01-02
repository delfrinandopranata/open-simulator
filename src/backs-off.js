/** How often a page may ask a server that is down for the same in five minutes. Waits that double from 1 to 30 seconds come to 14, and a look every 10 seconds to 30. */
const PATIENT = 40;

/** What the page asks for, without the time or a random number that makes each address new. */
const sameAs = ({ method, url, body }) => `${method} ${url} ${body ?? ''}`.replace(/\d{10,}|\b0\.\d{6,}/g, '…');

/** What was asked for too often, the most often first: `{ name, count }`. Each of `runs` is a list of `{ method, url, body }`, and the worst one counts. */
export function impatient(runs) {
  const worst = new Map();
  for (const asked of runs) {
    const counts = new Map();
    for (const one of asked) counts.set(sameAs(one), { name: `${one.method} ${one.url.split(/[?#]/)[0]}`, count: (counts.get(sameAs(one))?.count ?? 0) + 1 });
    for (const { name, count } of counts.values()) if (count > PATIENT) worst.set(name, Math.max(count, worst.get(name) ?? 0));
  }
  return [...worst].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}
