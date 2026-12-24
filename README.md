# open-simulator

[![CI](https://github.com/delfrinandopranata/open-simulator/actions/workflows/ci.yml/badge.svg)](https://github.com/delfrinandopranata/open-simulator/actions/workflows/ci.yml)

Free Android and browser simulators for you and your cloud coding agents. Your agent can open your app, tap, type, read the screen and get screenshots back.

**iOS is not part of version 1.** The code for it is here and has passed on a real simulator, but it does not pass every time yet, so do not rely on it.

## Where each simulator runs

| Simulator | In the agent's own container | On a free GitHub machine |
|---|---|---|
| Chrome, Firefox, WebKit (Safari's engine) | ✅ | ✅ |
| Android emulator | ✅ if it has `/dev/kvm` | ✅ |
| iOS simulator (experimental, not in version 1) | ❌ Apple ships it for macOS only | ⚠️ Fails on some runs |

GitHub gives [free standard machines, Macs included, to public repositories](https://docs.github.com/en/billing/concepts/product-billing/github-actions). open-simulator runs in **your own** public repository, with no account or server of ours in between. In a private repository GitHub charges, so open-simulator stops unless you allow it.

## Connect your agent

Needs Node.js 20 or later. For Claude Code:

```bash
claude mcp add open-simulator -- npx -y github:delfrinandopranata/open-simulator mcp
```

For other MCP clients:

```json
{
  "mcpServers": {
    "open-simulator": {
      "command": "npx",
      "args": ["-y", "github:delfrinandopranata/open-simulator", "mcp"]
    }
  }
}
```

| Tool | What it does |
|---|---|
| `simulator_start` | Starts a simulator on this machine |
| `simulator_do` | Runs steps, then returns the elements on screen and a screenshot |
| `simulator_stop` | Stops it |
| `simulator_cloud_run` | Runs steps on a fresh GitHub machine and returns the same |

## Turn on Android in the cloud

1. In your public repository, run `npx -y github:delfrinandopranata/open-simulator init`.
2. If you are testing your own app, add its build step to `.github/workflows/open-simulator.yml` where the comment says.
3. Commit the file and push it to your default branch.
4. Run a flow:

```bash
npx -y github:delfrinandopranata/open-simulator cloud flow.yaml --target android
```

The command needs the `gh` CLI signed in, or a `GITHUB_TOKEN` that can start workflows. It waits for the run and saves the report to `open-simulator-out`. You can also start it by hand from the repository's Actions tab.

Some cloud agents may push code but not start workflows. Add `--push` there: it commits `.open-simulator/run.json` to the branch you are on and pushes it, which starts the run. Over MCP, pass `push: true`.

## Write a flow

```yaml
target: android
steps:
  - launch: com.example.myapp
  - tap: Log in
  - tap: { id: email }
  - type: ada@example.com
  - key: enter
  - waitFor: { text: Welcome, timeout: 30000 }
  - screenshot: home
```

| Step | Example |
|---|---|
| `install` | `install: build/app.apk` (also `.app` or a zipped `.app`) |
| `launch` | `launch: com.example.myapp` |
| `open` | `open: https://example.com` (browsers also take a file: `open: dist/index.html`) |
| `tap` | `tap: Log in`, `tap: { id: login }`, `tap: { x: 100, y: 200 }` |
| `type`, `key` | `type: hello`, `key: enter` |
| `swipe` | `swipe: up` (the direction the finger moves) |
| `back`, `home` | `back` |
| `wait` | `wait: 500` (milliseconds) |
| `waitFor`, `assertVisible`, `assertNotVisible` | `assertVisible: Welcome` |
| `screenshot`, `tree` | `screenshot: home` |

Taps wait up to 15 seconds for their target. A flow stops at the first step that fails, and always saves the final screen.

## Use it as a test in GitHub Actions

```yaml
jobs:
  android:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: delfrinandopranata/open-simulator@main
        with:
          target: android
          flow: flow.yaml
          app: build/app.apk
```

## Limits

- Cloud runs start fresh each time. In our tests a browser took under 2 minutes and Android about 3. There is no live remote screen: [GitHub's terms](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features) forbid using its machines as a remote desktop, or for work unrelated to the repository.
- Reports from a public repository can be downloaded by anyone signed in to GitHub. Do not put real passwords in a flow.
- Experimental iOS: apps must be built for the simulator. App Store files do not run there.
- Experimental iOS: cloud runs use an Intel Mac, because GitHub's free Apple silicon Macs often have a very long queue. An app built only for Apple silicon needs `--runner macos-latest`.
- Android types plain ASCII text only.
- WebKit on Linux shares Safari's engine, but it is not iOS Safari.

## Develop

```bash
npm install
node bin/open-simulator.js setup chromium
npm test
```

CI also runs [the example flows](examples) on a real iOS simulator, an Android emulator, and three browser engines.

iOS control uses [AXe](https://github.com/cameroncooke/AXe) (GPL-3.0), installed separately. Browsers use [Playwright](https://playwright.dev). open-simulator is [MIT licensed](LICENSE).
