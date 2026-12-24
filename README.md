# open-simulator

[![Release](https://github.com/delfrinandopranata/open-simulator/actions/workflows/release.yml/badge.svg)](https://github.com/delfrinandopranata/open-simulator/actions/workflows/release.yml)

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

Needs Node.js 20.3 or later. For Claude Code:

```bash
claude mcp add open-simulator -- npx -y github:delfrinandopranata/open-simulator#v1 mcp
```

For other MCP clients:

```json
{
  "mcpServers": {
    "open-simulator": {
      "command": "npx",
      "args": ["-y", "github:delfrinandopranata/open-simulator#v1", "mcp"]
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

1. In your public repository, run `npx -y github:delfrinandopranata/open-simulator#v1 init`.
2. If you are testing your own app, add its build step to `.github/workflows/open-simulator.yml` where the comment says.
3. Commit the file and push it to your default branch. Later, `init --upgrade` replaces it with a newer one if you did not change it.
4. Run a flow:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 cloud flow.yaml --target android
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
| `type` | `type: hello`, `type: { text: hello, reveal: true }`, `type: { secret: login_password }` |
| `key` | `key: enter` |
| `swipe` | `swipe: up` (the direction the finger moves) |
| `back`, `home` | `back` |
| `wait` | `wait: 500` (milliseconds) |
| `waitFor`, `assertVisible`, `assertNotVisible` | `assertVisible: Welcome` |
| `screenshot`, `tree` | `screenshot: home` |

Taps wait up to 15 seconds for their target, or 2 minutes on iOS. A flow stops at the first step that fails, and always saves the final screen. Steps that take a `timeout` accept up to 600000 milliseconds.

A tap picks the whole label before part of one, then what nothing covers, then the smallest. If the screen shows the same label twice, add `exact: true`: the tap then needs one clear match with the same capital letters, and otherwise fails with the position of each match.

Check a flow without starting anything:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 validate flow.yaml
```

## Keep passwords out of reports

- What a flow types shows as `•••` in reports, logs, job summaries and MCP results. Add `reveal: true` to a step to show it. Screenshots still show whatever your app displays.
- For a password, use `type: { secret: login_password }`. It types the environment variable `OPEN_SIMULATOR_SECRET_LOGIN_PASSWORD`, so the value is never in the flow. Only variables with that prefix can be typed.
- After a secret is typed, screenshots and screen text are left out until the simulator stops, because the app might show it. If your app hides it, add `reveal: true` to that step to keep them.
- In the cloud, add the variable to the `run` job of `.github/workflows/open-simulator.yml` from a repository secret. The file has a comment that shows how.
- **Everything else in a public repository is public.** Anyone can read the steps in the run's log, the report and its screenshots, and the request that `--push` commits, which stays in the history of your branch. Literal text in a `type` step is part of the steps.

## Exit codes

`0` passed, `1` the flow failed, `2` the request is wrong, `3` this machine cannot run it, `4` GitHub or its report failed, `130` cancelled. Add `--json` to `run`, `cloud`, `validate` or `doctor` for one JSON answer on standard output.

## Use it as a test in GitHub Actions

```yaml
jobs:
  android:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: delfrinandopranata/open-simulator@v1
        with:
          target: android
          flow: flow.yaml
          app: build/app.apk
```

## Limits

- Cloud runs start fresh each time. In our tests a browser took under 2 minutes and Android about 3. There is no live remote screen: [GitHub's terms](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features) forbid using its machines as a remote desktop, or for work unrelated to the repository.
- Experimental iOS: apps must be built for the simulator. App Store files do not run there.
- Experimental iOS: cloud runs use an Intel Mac, because GitHub's free Apple silicon Macs often have a very long queue. An app built only for Apple silicon needs `--runner macos-latest`.
- Android always starts a new emulator and removes it afterwards. To use an emulator that is already running, pass `--serial emulator-5554`. A real phone also needs `--allow-physical`, because flows can change what is on it; its animation settings are put back at the end.
- `--runner` takes GitHub's free standard machines only, unless you pass `--allow-paid`.
- Android types plain ASCII text only.
- WebKit on Linux shares Safari's engine, but it is not iOS Safari.

## If something fails

| Message | What to do |
|---|---|
| `... not on screen after 15s. Visible: ...` | Compare with the visible texts. Fix the text, or raise the step's `timeout` if the app is slow |
| `... matches 2 elements` | Add an `id`, or tap by `x` and `y` |
| `... is covered by ...` | Close what covers it, or wait for it with `waitFor` first |
| `... is not a free standard GitHub machine` | Pick one of the listed machines |
| `chromium is not installed` | Run `open-simulator setup chromium` |
| `this machine has no /dev/kvm` | Use `open-simulator cloud` for Android |
| `this GitHub sign-in may not start workflows` | Add `--push` on a branch of your own |
| `the cloud report cannot be trusted` | Start the run again. If it repeats, [open an issue](https://github.com/delfrinandopranata/open-simulator/issues) |

`open-simulator doctor` shows what your machine can run.

## Develop

```bash
npm install
node bin/open-simulator.js setup chromium
npm test
```

CI also runs [the example flows](examples) on an Android emulator and three browser engines. The experimental iOS simulator has a workflow of its own, so its failures are visible but do not block a release.

The project tests, repairs and releases itself every day at no cost. [How that works](docs/maintenance.md), and how to pause it.

iOS control uses [AXe](https://github.com/cameroncooke/AXe) (GPL-3.0), installed separately. Browsers use [Playwright](https://playwright.dev). open-simulator is [MIT licensed](LICENSE).
