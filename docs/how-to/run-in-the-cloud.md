# Run iOS and Android in the cloud

These steps set up free runs on GitHub's machines. [How it works](../explanation/how-it-works.md) says why they need a public repository of your own.

1. In your public repository, run `npx -y github:delfrinandopranata/open-simulator#v1 init`.
2. If you are testing your own app, add its build step to `.github/workflows/open-simulator.yml` where the comment says. Here are the [steps for Expo and Flutter](../build-your-app.md).
3. Commit the file and push it to your default branch. Later, `init --upgrade` replaces it with a newer one if you did not change it.
4. Run a flow:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 cloud flow.yaml --target android
```

The command needs the `gh` CLI signed in, or a `GITHUB_TOKEN` that can start workflows. It waits for the run and saves the report to `open-simulator-out`. You can also start it by hand from the repository's Actions tab.

Some cloud agents may push code but not start workflows. Add `--push` there: it commits `.open-simulator/run.json` to the branch you are on and pushes it, which starts the run. Over MCP, pass `push: true`.

## Run several flows at the same time

Pass a folder, several files, or several devices. Each flow gets a machine of its own, so ten flows take about as long as the slowest of them:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 cloud flows
npx -y github:delfrinandopranata/open-simulator#v1 cloud flow.yaml --device "iPhone 17, iPhone Air"
```

```text
❌ 9 of 10 flows passed. Not passed: checkout. Report: open-simulator-out/index.html
```

The report folder has one page for all of them, and a folder for each. `--tag smoke` runs only [the flows with that tag](run-several-flows.md#choose-flows-by-tag). All flows are checked before the first machine starts, and Ctrl-C stops all machines.

GitHub gives a free account 20 machines at a time, 5 of them Macs, and the other runs wait for one. The command starts up to 50. A flow that takes the [session of another one](sign-in-once.md) does not work here, because they run on different machines. `--push` starts one run only. For more flows, or for every pull request, use the [GitHub action](test-in-github-actions.md).

After a repair, `cloud flows --failed` runs only the flows that did not pass last time, by the reports in the same folder.

## See whether a flow passes every time

A flow on a phone can pass once by luck. Let ten machines run it at the same time, which takes about as long as one run:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 cloud flow.yaml --target android --repeat 10
```

```text
❌ flow is not reliable: it passed 9 of 10 runs
   1 time, step 4, tap: "Pay" not found after 5000 ms (flow-run-07)
```

All runs together may be up to 50, so five flows can run ten times each. A run that brings no report, such as when GitHub has a problem, is named, and does not count for or against the flow. [Find out whether a flow passes every time](run-several-flows.md#find-out-whether-a-flow-passes-every-time) says how many runs are enough.

## Runs that take longer than your agent can wait

Many agents stop a command or a tool call after a minute or a few, and a cloud run can take 15. The run goes on without them, and its id collects the result, also from another session:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 cloud flow.yaml --target ios --no-wait
npx -y github:delfrinandopranata/open-simulator#v1 result 676b1f2a9c01d3e4-5
```

After `cloud` with several flows, `result` needs no id: it gets all of them, by the `cloud.json` in the report folder.

`result` waits for the run. With `--no-wait` it looks once, and exits with `5` if the run has not finished. Ctrl-C during `cloud` cancels the run.

Over MCP, `simulator_cloud_run` answers within 50 seconds and `simulator_cloud_result` gets the rest. If your client allows longer calls, pass `wait: 600` to get the result in one call. You can start several runs at once, such as one for each simulator.

A cloud run tests what is on GitHub, not your uncommitted changes or commits that you did not push. It warns you about both. The result says which branch and commit it tested.

Pictures that a flow [compares with](compare-with-saved-pictures.md#save-them-on-a-github-machine) can come from a cloud run too, with `--update-pictures`.
