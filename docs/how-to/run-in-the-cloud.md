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

## Runs that take longer than your agent can wait

Many agents stop a command or a tool call after a minute or a few, and a cloud run can take 15. The run goes on without them, and its id collects the result, also from another session:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 cloud flow.yaml --target ios --no-wait
npx -y github:delfrinandopranata/open-simulator#v1 result 676b1f2a9c01d3e4-5
```

`result` waits for the run. With `--no-wait` it looks once, and exits with `5` if the run has not finished. Ctrl-C during `cloud` cancels the run.

Over MCP, `simulator_cloud_run` answers within 50 seconds and `simulator_cloud_result` gets the rest. If your client allows longer calls, pass `wait: 600` to get the result in one call. You can start several runs at once, such as one for each simulator.

A cloud run tests what is on GitHub, not your uncommitted changes or commits that you did not push. It warns you about both. The result says which branch and commit it tested.

Pictures that a flow [compares with](compare-with-saved-pictures.md#save-them-on-a-github-machine) can come from a cloud run too, with `--update-pictures`.
