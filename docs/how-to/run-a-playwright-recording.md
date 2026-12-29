# Run what Playwright recorded

[Playwright's recorder](https://playwright.dev/docs/codegen) opens your site and writes down what you do as a test. Such a file runs as it is, on a computer, on simulated phones and in Firefox and Safari's engine, on this machine or on GitHub's free ones.

1. Record with `npx playwright codegen https://your-site.example -o buy.spec.ts`, and close the browser when you are done. The JavaScript forms work, which are `playwright-test` (the default) and `javascript`.
2. Run it:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 validate buy.spec.ts
npx -y github:delfrinandopranata/open-simulator#v1 run buy.spec.ts
npx -y github:delfrinandopranata/open-simulator#v1 run buy.spec.ts --device "iPhone 17, Pixel 9"
```

Without `--device`, it runs on the device of the recording, as in `codegen --device "iPhone 13"`, or else in `Desktop Chrome`.

A test that you wrote by hand works too, if it does one step after the other with written-out values. The file is only read, and its JavaScript never runs.

## Keep passwords out of the file

Playwright writes the passwords that you type into the file. Put the name of an environment variable in their place, as in `.fill(process.env.SHOP_PASSWORD)`. It is then typed as a [secret](keep-passwords-out-of-reports.md).

## Edit it, and check more

`convert` prints the test as a flow, which can also hold checks that Playwright has no button for:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 convert buy.spec.ts > buy.yaml
```

A flow can also use the file as it is: `- run: buy.spec.ts`.

## What is different

- Elements are found by their words or their id, as [in every flow](../reference/steps.md#how-a-step-waits-and-what-it-picks), and not by their role. A button or a link without a name of its own is found by its role and the row around it.
- One of several by its number, such as `.nth(2)` or `.first()`, works only inside a row or a card, because a phone shows fewer of them at once.
- `check` and `uncheck` tap the box and then look whether it changed. If it was ticked before, the step fails.
- CSS other than an id, a click at a place inside an element, going back and forth between open tabs, `toMatchAriaSnapshot`, `evaluate`, loops and `baseURL` do not work. `validate` names the line before anything starts.
- One file holds one test. Put others into files of their own.
