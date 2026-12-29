const { chromium, devices } = require('playwright');

(async () => {
  const browser = await chromium.launch({
    headless: false
  });
  const context = await browser.newContext({
    ...devices['Pixel 7'],
  });
  const page = await context.newPage();
  await page.goto('URL');
  await page.getByRole('textbox', { name: 'Email' }).click();
  await page.getByRole('textbox', { name: 'Email' }).fill('ada@example.com');
  await page.getByRole('textbox', { name: 'Email' }).press('Tab');
  await page.getByLabel('Country').selectOption('id');
  await page.getByRole('textbox', { name: 'Date' }).fill('2026-12-31');
  await page.getByRole('textbox', { name: 'Search the shop' }).click();
  await page.getByRole('textbox', { name: 'Search the shop' }).fill('Ada\'s');
  await page.getByRole('textbox', { name: 'Search the shop' }).press('Enter');
  await page.getByRole('checkbox', { name: 'Agree to terms' }).check();
  await page.getByRole('listitem').filter({ hasText: 'Tea Remove' }).getByRole('button').click();
  await page.getByRole('button', { name: 'Big photo' }).dblclick();
  page.once('dialog', dialog => {
    console.log(`Dialog message: ${dialog.message()}`);
    dialog.dismiss().catch(() => {});
  });
  await page.getByRole('button', { name: 'Ask' }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Export' }).click();
  const download = await downloadPromise;
  await page.locator('iframe').contentFrame().getByRole('button', { name: 'Pay' }).click();
  await page.getByRole('button', { name: 'Order now' }).click();
  const page1Promise = page.waitForEvent('popup');
  await page.getByRole('link', { name: 'Help' }).click();
  const page1 = await page1Promise;
  await page1.getByRole('button', { name: 'Call us' }).click();
  await page1.close();
  await page.close();

  // ---------------------
  await context.close();
  await browser.close();
})();