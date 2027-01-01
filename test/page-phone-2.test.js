// The other half of page-phone.test.js.
process.env.OPEN_SIMULATOR_TEST_PAGES_ON = 'Pixel 9';
process.env.OPEN_SIMULATOR_TEST_PAGES_PART = '2/2';
await import('./page.test.js');
