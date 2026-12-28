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
