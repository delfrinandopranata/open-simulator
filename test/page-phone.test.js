// The tests of page.test.js once more, on a phone. In a file of their own, they run at the same time as those on a desktop.
process.env.TEST_PAGE_DEVICE = 'Pixel 9';
await import('./page.test.js');
