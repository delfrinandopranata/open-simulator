# Fix a problem

## Check the flow first

This finds typing mistakes and unknown steps without starting anything:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 validate flow.yaml
```

`validate`, `run`, `cloud` and `setup` also read a flow from standard input, with `-` in place of the file. `--help` after a command shows its options and examples.

## What the message means

| Message | What to do |
|---|---|
| `... not on screen after 15s. Visible: ...` | Compare with the visible texts. What lies on top comes first, such as the words of an open dialog. Fix the text, put a `scrollTo` step first if it is further down, or raise the step's `timeout` if the app is slow. On Android, the message says when the open keyboard takes up a part of the screen: a `back` step closes it |
| `... not found after 4 swipes, at the end` | Fix the text, or set `direction: down` to look above |
| `... matches 2 elements` | Add an `id`, or tap by `x` and `y` |
| `... is outside the screen` | Take `x` and `y` from `tree`. Saved phone screenshots can have 2 or 3 pixels per position |
| `... crashed:` and an exception | Fix the first line that names your own code. Add a `logs` step before the one that fails to see more |
| `no app here opens this link` | Check the link and the app's intent filter, or name the app with `open: { url, app }` |
| `... is disabled` | Do first what the app needs, such as filling in a field, or raise the step's `timeout`. In a browser the message says when another one of that name is further down, such as in a dialog that scrolls: put a `scrollTo` step first |
| `another run (process ...) is writing its report to ...` | Give each run that goes at the same time a folder of its own with `--out` |
| `... is covered by ...` | Close what covers it, or wait for it with `waitFor` first. A bar that stays at the edge of a web page needs nothing: the page is scrolled until the element is free. In an app, `scrollTo` brings it out |
| `... is private, so GitHub would charge for this run` | [Use your own computer](use-a-private-repository.md), which is free |
| `waiting for your own computer` | Turn it on and start its GitHub runner |
| `... is not a free standard GitHub machine` | Pick one of the listed machines |
| `chromium is not installed` | Run `npx -y github:delfrinandopranata/open-simulator#v1 setup chromium` |
| `this machine has no /dev/kvm` | Use the `cloud` command for Android, or `simulator_cloud_run` over MCP |
| `this GitHub sign-in may not start workflows` | Add `--push` on a branch of your own |
| `... has no open-simulator.yml, so a push would start nothing` | Run `open-simulator init` and commit the file on that branch |
| `the flow never ran, because the step "..." failed` | Fix that step in `.github/workflows/open-simulator.yml`. The message has what it said |
| `the cloud report cannot be trusted` | Start the run again. If it repeats, [open an issue](https://github.com/delfrinandopranata/open-simulator/issues) |

`npx -y github:delfrinandopranata/open-simulator#v1 doctor` shows what your machine can run.
