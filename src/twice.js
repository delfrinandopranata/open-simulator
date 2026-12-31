/** What a second tap on the same button sends once more, for the step `assertSendsOnce`. */
import { trackerOf } from './tracking.js';

/** Whether this only reads, as a GraphQL query does, which goes to the server like something that is sent. */
function onlyReads(body) {
  try {
    const all = [JSON.parse(body)].flat();
    return all.length > 0 && all.every(({ query }) => typeof query === 'string' && /^\s*(query\b|\{|#|fragment\b)/.test(query) && !/\bmutation\b/.test(query));
  } catch {
    return false;
  }
}

/** Whether a request of the page can order, pay or write something. What PUT and DELETE do is the same when it is done twice. */
export const isSending = ({ method, address, type, body }) => /^(POST|PATCH)$/.test(method) && type !== 'ping' && !trackerOf(address) && !onlyReads(body);

/** What two requests for the same thing have in common. Times, numbers and ids that the page made up differ. */
export const sameness = ({ method, address, contentType = '', body }) => {
  const [, boundary] = /boundary="?([^";]+)/.exec(contentType) ?? [];
  const plain = (boundary ? body.replaceAll(boundary, '') : body).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '#').replace(/\d+/g, '#');
  return `${method} ${address} ${plain}`;
};
