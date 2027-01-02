/** How often a page may ask for the same while nobody sees it, in a minute. A badge in the title or a reminder needs no more. */
const OFTEN = 1;

const ID = /^(\d+|[0-9a-f]{8}-[0-9a-f-]{20,}|[0-9a-f]{16,}|[A-Za-z][\w-]*\d[\w-]{5,})$/;
const nameOf = ({ method, url }) => {
  const { origin, pathname } = new URL(url);
  return `${method} ${origin}${pathname.split('/').map((part) => (ID.test(part) ? '…' : part)).join('/')}`;
};

/** What was asked for more often than once a minute, the most often first: `{ name, count }`. */
export function restless(asked, minutes) {
  const counts = new Map();
  for (const one of asked) counts.set(nameOf(one), (counts.get(nameOf(one)) ?? 0) + 1);
  return [...counts].filter(([, count]) => count > minutes * OFTEN + 1).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}
