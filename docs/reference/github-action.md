# Inputs of the GitHub action

`delfrinandopranata/open-simulator@v1` takes these inputs under `with`. [How to use it](../how-to/test-in-github-actions.md).

| Input | What it takes |
|---|---|
| `target` | `ios`, `android` or `browser`. iOS needs a Mac, such as `runs-on: macos-26-intel` |
| `flow` | A flow file, a folder of them, or the steps themselves |
| `device` | A device name, or several with commas between them |
| `engine` | `chromium`, `webkit` or `firefox` (browser only) |
| `app` | An `.apk`, `.app` or zipped `.app` to install first |
| `shard` | Which part of a folder of flows to run, such as `1/3`, to [share them between jobs](../how-to/test-in-github-actions.md#share-the-flows-between-jobs) |
| `times` | The `times.json` of an earlier report, so that all jobs of `shard` [need about the same time](../how-to/run-several-flows.md#let-all-machines-finish-at-the-same-time) |
| `max-failures` | [Start no more flows](../how-to/run-several-flows.md#save-time) once this many failed, such as `3`. Default: all flows run |
| `start` | A command that [starts your server](../how-to/start-your-server.md), such as `npm run dev`. The flows begin when it answers, and it is stopped at the end |
| `base-url` | [Test this site](../how-to/test-a-preview.md) instead of the one that the flows open first, such as the address of a preview deployment |
| `tag` | Run [only the flows with one of these tags](../how-to/run-several-flows.md#choose-flows-by-tag), such as `smoke` or `not slow` |
| `retries` | How often to [run a flow that failed again](../how-to/run-several-flows.md#run-a-failed-flow-again), such as `2`. Default: not at all |
| `comment` | `true` [writes the result on the pull request](../how-to/test-in-github-actions.md#show-the-result-on-the-pull-request), in one comment that each run replaces, and [what failed on the main branch already](../how-to/test-in-github-actions.md#see-what-the-pull-request-broke). Default: `false` |
| `artifact` | The name of the uploaded report. Default: `open-simulator` |
| `retention-days` | How long GitHub keeps the report. Default: the setting of your repository |
| `all-services` | `true` starts an iPhone with all its services, which is slower. Default: `false` |
| `allow-paid` | `true` also runs on GitHub's machines in a private repository, which GitHub charges for. Your own computer needs no `true`. Default: `false` |
