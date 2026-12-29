# Use a private repository

GitHub charges for its own machines in a private repository, but [not for yours](https://docs.github.com/en/billing/concepts/product-billing/github-actions). Connect a computer once, and your agents can use it from anywhere, without a charge:

1. Open **Settings > Actions > Runners > New self-hosted runner** in the private repository, and follow GitHub's steps on the computer. A Mac with Xcode runs iPhones; a Mac or a Linux machine with the Android SDK and `ANDROID_HOME` runs Android. It also needs Node.js 20 or newer, `jq`, `gh`, and [Homebrew](https://brew.sh) for iPhones.
2. Run `npx -y github:delfrinandopranata/open-simulator#v1 init --upgrade` in the repository, then commit and push the workflow to the default branch.
3. Add `--runner self-hosted`:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 cloud https://example.com --target ios --runner self-hosted
```

Over MCP, pass `runner: self-hosted` to `simulator_cloud_run`. The computer has to be on, with its runner started. Everybody who can push to the repository can run code on it, so do this only where you trust them all. open-simulator refuses it for a public repository, where GitHub's machines are free anyway.

On that computer itself, `run` needs no repository and no runner at all.

## Use your own phones

Agents in the cloud can also test on the real Android phones that are connected to that computer, instead of an emulator. Whoever owns the computer decides that, not the one who starts the run. Add these lines to the file `.env` in the folder of the runner, and start the runner again:

```
OPEN_SIMULATOR_SERIAL=any
OPEN_SIMULATOR_ALLOW_PHYSICAL=1
```

Every Android run that names no `device` then takes a phone that is free, and waits up to 30 minutes for one. Instead of `any`, the first line can name one phone by its serial number, name or model, as `open-simulator list-devices` shows them. Without the second line, only emulators that are already running are used.

```bash
npx -y github:delfrinandopranata/open-simulator#v1 cloud flow.yaml --target android --app build/app.apk --runner self-hosted
```

A runner does one job at a time. For several phones at once, add a second runner on the same computer. Flows can change what is on a phone, so use phones that hold nothing of yours.
