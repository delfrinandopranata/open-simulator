# Run what you recorded in Chrome

Chrome can write down what you do on a site. Such a recording runs as it is, on a computer, on simulated phones and in Firefox and Safari's engine, on this machine or on GitHub's free ones.

1. In Chrome, open the developer tools on your site, then **More tools** and [**Recorder**](https://developer.chrome.com/docs/devtools/recorder).
2. Start a recording, do what you want to test, and end it.
3. Export it as a **JSON** file, such as `buy.json`.
4. Run it:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 validate buy.json
npx -y github:delfrinandopranata/open-simulator#v1 run buy.json
npx -y github:delfrinandopranata/open-simulator#v1 run buy.json --device "iPhone 17, Pixel 9"
```

Without `--device`, a recording made at the size of a computer runs in `Desktop Chrome`.

## Keep passwords out of the file

Chrome writes the passwords that you type into the file. Put a name in their place, such as `"value": "${SHOP_PASSWORD}"`, and it types the [secret](keep-passwords-out-of-reports.md) `shop_password`.

## Check something

A recording says what you did, and not what should come of it. It checks only that each element is there, and that a click leads to the same address as before, unless the address has a number in it. To check more, add a `waitForElement` step in the Recorder, or run the file as the first part of a flow:

```yaml
- run: buy.json
- assertVisible: Thank you
- assertNoErrors
```

Or turn it into a flow of its own and edit that. `convert` takes [Maestro files](run-maestro-tests.md) and [recordings of Playwright](run-a-playwright-recording.md) too:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 convert buy.json > buy.yaml
```

## What is different

- Elements are found by their `id` or `data-testid`, or else by the name that people see. If Chrome found neither, `validate` names the step. Take it out if the click did nothing, or give the element an `aria-label` or a `data-testid`.
- A page on a phone often hides its menu behind a button that you did not click on a computer. For such pages, record once more with Chrome's [device mode](https://developer.chrome.com/docs/devtools/device-mode) on.
- How far you scrolled is left out, because it differs on each screen. Each step scrolls to its own element.
- `hover` works on a computer only.
- JavaScript in `waitForExpression`, counting elements, checking their properties, and steps of extensions do not work. `validate` names the first one before anything starts.
