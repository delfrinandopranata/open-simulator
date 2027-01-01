/** Whether something that was sent twice was also done twice, for the step `assertRetries`. */

const MOST_IDS = 500;
const IS_ID = /(^|[_-])(id|uuid|guid|number|no|nr|code|reference|ref)$|[a-z](Id|ID|Uuid|UUID|Number|No|Nr|Code|Reference|Ref)$/;
/** Numbers that are new with each answer, or that name something other than what was made. */
const OTHER_ID = /trace|request|correlation|session|csrf|token|user|account|status|error|country|zip|post|phone/i;

/** The numbers and ids in an answer, by where they stand in it. */
export function idsIn({ body, location }) {
  const ids = new Map();
  if (location) ids.set('the address of the new one', location);
  const walk = (value, path, key) => {
    if (ids.size >= MOST_IDS) return;
    if (value && typeof value === 'object') for (const [name, one] of Object.entries(value)) walk(one, path ? `${path}.${name}` : name, Array.isArray(value) ? key : name);
    else if ((typeof value === 'number' || (typeof value === 'string' && value)) && IS_ID.test(key) && !OTHER_ID.test(path)) ids.set(path, String(value));
  };
  try {
    walk(JSON.parse(body), '', '');
  } catch {
    // no JSON, so nothing in it can be told apart
  }
  return ids;
}

/** What the server made of two requests for the same thing: `twice` says by which number that shows, and `once` is true if both answers name the same. */
export function judgeTwice(first, second) {
  const [before, after] = [idsIn(first), idsIn(second)];
  for (const [path, id] of after) {
    if (before.has(path) && before.get(path) !== id) return { twice: `${path} is ${before.get(path)} in its first answer and ${id} in the second` };
  }
  // An answer can hold the whole cart, with one more entry each time.
  const more = [...after].find(([path]) => !before.has(path) && /\.\d+\.|^\d+\./.test(path));
  if (more && before.size) return { twice: `its second answer holds one more, with ${more[0]} ${more[1]}` };
  return { once: [...after.keys()].some((path) => before.has(path)) };
}

/** Whether an answer says no, as GraphQL also does with 200. */
export function isRefusal({ status, body }) {
  if (status >= 400) return true;
  try {
    const { errors, data } = JSON.parse(body) ?? {};
    return Array.isArray(errors) && errors.length > 0 && !Object.values(data ?? {}).some(Boolean);
  } catch {
    return false;
  }
}
