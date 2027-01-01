/**
 * A handler for `route` that lets go of a request whose page or browser closes meanwhile. Nobody waits for that answer any more, and
 * the error of a handler that nobody catches ends the whole program.
 */
export const untilGone = (handler) => async (route) => {
  try {
    await handler(route);
  } catch (err) {
    if (!/has been closed|Target closed/i.test(err.message)) throw err;
  }
};
