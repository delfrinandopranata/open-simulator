# Get a Playwright test from a flow

If your team tests with [Playwright](https://playwright.dev), let an agent write and try a flow, and keep an ordinary Playwright test. It needs nothing of open-simulator to run:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run login.yaml --playwright tests/login.spec.ts
npx playwright test tests/login.spec.ts
```

The flow runs first, and the test is written only when it passed. So the test finds each button and field the way that Playwright itself recommends for what the flow really touched:

```ts
await page.getByRole('textbox', { name: 'Email' }).fill('ada@example.com');
await page.getByRole('button', { name: 'Sign in' }).click();
await expect(page.getByText('Welcome')).toBeVisible();
```

For several flows, name a folder: `run flows --playwright tests` writes a file for each. A file that open-simulator did not write is never replaced. One that it wrote is, so rename it before you change it by hand.

## What needs a look

- A step that Playwright has nothing like, such as `assertContrast` or `mail`, becomes a line with `TODO`. The end of the run names these steps.
- A step that did not run, such as an `optional` tap on a banner that did not show, becomes a remark.
- Steps from another file, with [`run`](run-several-flows.md), are written out in place. Those whose `when` did not hold become remarks.
- A [secret](keep-passwords-out-of-reports.md) stays out of the file. The test reads the same variable, such as `OPEN_SIMULATOR_SECRET_PASSWORD`.
- A text that the flow remembered, such as `${order}`, becomes a `TODO` too.

It works for flows of one person in a browser. For iOS and Android apps there is no Playwright.
