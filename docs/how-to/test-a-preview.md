# Test a preview or a staging site

Flows that you wrote for your own computer also run on a preview deployment, on staging or on the real site. Name the other address, and leave the flows as they are:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flows --base-url https://preview.example.com
```

Each flow has a site of its own: the one that its first `open` step names, such as `http://localhost:3000`. Every address there is taken from the other site instead. `open: http://localhost:3000/cart` opens `https://preview.example.com/cart`, and `request`, `mock`, `cookie`, `assertAddress` and the others follow. Addresses of other sites stay, such as one that takes payments. The command says what it replaced:

```text
Testing https://preview.example.com instead of http://localhost:3000
```

`explore` and `check` take `--base-url` too. The address may have a path, such as `https://ada.github.io/shop`, which then comes before the path of the flow.

## In GitHub Actions, after each deployment

Vercel, Netlify and other hosts tell GitHub when a deployment is ready, with its address. This workflow then tests it:

```yaml
name: Test the deployment
on: deployment_status
permissions:
  contents: read
jobs:
  web:
    if: github.event.deployment_status.state == 'success'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: delfrinandopranata/open-simulator@v1
        with:
          target: browser
          flow: flows
          base-url: ${{ github.event.deployment_status.environment_url }}
```

GitHub starts it only once the file is on your default branch.

## What to know

- A flow that opens no web address first, such as a file or an app, stops the command, so that nothing passes on the wrong site. Choose the others with [`--tag`](run-several-flows.md#choose-flows-by-tag).
- What a flow does there is real: it can place orders and delete data. On your real site, run only flows that change nothing, for example those with a tag of their own.
- For a site behind a password of the browser, give the `open` step `user` and `secret`. A login page of your host in front of the preview is a page like any other, and a flow would need to sign in there. Most hosts can turn it off for tests.
- A [saved picture](../reference/steps.md) that `compare` looks at is the same for all sites.

## Check the tabs that were open before the release

People leave an app open for days. When they then tap a link, the page asks for a script with the name that it had in their version, and the server only has the new one. Many apps show an empty page or nothing at all then. `assertNewVersion` plays that through with the steps that lead to another part of the app:

```yaml
steps:
  - open: http://localhost:3000
  - assertNewVersion:
      - tap: Reports
```

```
❌ assertNewVersion: a tab that was open during a release breaks: the server no longer has "/assets/Reports-DlW-VGSb.js", and the page is empty.
Load the page again once when a part of the app does not come, as with the event "vite:preloadError" or a catch behind import(), or keep the files of the last version online
```

In an app that Vite builds, this line is enough: `window.addEventListener('vite:preloadError', () => location.reload())`.
