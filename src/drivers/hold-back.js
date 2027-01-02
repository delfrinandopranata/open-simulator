/**
 * Wait until the page knows that its requests are held back. Chromium says that it does so a moment before its page does, and what a tap
 * right then asks for would go out unseen. Once the page has answered something, it knows.
 */
export const untilTold = (page) => page.evaluate(() => 0).catch(() => {}); // another page can be on its way

/** Give this handler every request of the page from here on. */
export async function holdBack(page, handler) {
  await page.route('**/*', handler);
  await untilTold(page);
}
