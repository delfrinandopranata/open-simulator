// Everything in page.test.js once more, on a phone with touch.
process.env.OPEN_SIMULATOR_TEST_PAGES_ON = 'Pixel 9';
await import('./page.test.js');
