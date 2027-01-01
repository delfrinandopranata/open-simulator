# Command line

This is what `open-simulator --help` prints. `open-simulator run --help` shows one command with its options and examples. Where it is not installed, put `npx -y github:delfrinandopranata/open-simulator#v1` in place of `open-simulator`.

```
open-simulator: free iOS, Android and browser simulators for coding agents

Examples:
  open-simulator setup chromium
  open-simulator demo
  open-simulator run https://example.com --device "Pixel 7"
  open-simulator cloud flow.yaml --target ios

Commands:
  open-simulator demo                    Try it out: run the example that comes with it on a simulated phone
  open-simulator run <flow>...           Run one or more flows on this machine
  open-simulator merge <folder>...       Make one report from the parts that run --shard left on several machines
  open-simulator comment [folder]        Write the result of a run on the pull request that this GitHub job is for
  open-simulator proof <before> <after>  Show that a repair works: a flow that failed before passes now
  open-simulator explore <flow>...       Go through a web app or a phone app by itself, and say what is broken
  open-simulator check <flow>...         Run every check of a page or an app at once, and list what fails
  open-simulator suggest <flow>...       Try what a page can do, and write a test with the steps that fit it
  open-simulator cloud <flow>...         Run one or more flows on free GitHub machines in your public repository
  open-simulator list-devices            List the phones, tablets and browsers to choose from
  open-simulator use <device>            Save the device for later runs
  open-simulator result [id]             Get the result of a cloud run that you did not wait for
  open-simulator validate <flow>...      Check one or more flows without starting anything
  open-simulator steps [name]...         List the steps of a flow, say how one is written, or find those about a word
  open-simulator convert <file>          Print a recording of Chrome or a Maestro file as a flow that you can edit
  open-simulator init                    Add the cloud workflow to this repository
  open-simulator mcp                     Start the MCP server for an agent
  open-simulator setup [engine]          Install chromium, webkit or firefox, or the browser that a <flow> needs
  open-simulator doctor                  Show what this machine can run

<flow> is a YAML or JSON file, the steps themselves, or - to read them from standard input.
An address or an .html file works too: it opens the page and says what is on it.
run, cloud, explore, check, suggest, validate and setup also take a folder of such files.

Options:
  --target ios|android|browser  Default: the flow's target, then browser
  --device <name>               "iPhone 17", "Pixel 9", "Desktop Chrome", or in short iphone-17.
                                Also watch, tv, foldable, car, desktop and headset with the android target.
                                run, explore, check, suggest: "iPhone 17, Pixel 9" runs the flow on each, one after the other
  --use <device>                Save the device for later runs, the same as the command use
  --engine <name>               chromium, webkit or firefox (browser only)
  --api <level>                 Android API level, default 35, 36 for a watch or a TV, 36.1 for a car, 34 for a desktop or a headset (run only).
                                With --serial all or any, only connected devices with it
  --serial <id>                 run, explore: use this connected Android device instead of a new emulator, by its serial number, name or model.
                                "PHONE1, PHONE2" runs the flow on each, at the same time, and all on every one that is connected. any takes one that no other run uses
  --allow-physical              run, explore: let --serial name a real phone. Flows can change what is on it
  --film                        run: also save film.png, an animated picture with the screen after each step.
                                In the cloud, put film: true into the flow
  --repeat <times>              run, cloud: run each flow this often, each time on a new simulator, and say whether it passes every time. In the cloud, all at once
  --retries <count>             run: run a flow that failed again, up to this often, each time on a new simulator. The report still says that it is not reliable
  --pages <count>               check: check this many pages of the site, following its links, such as 20
  --known <file>                check, explore: fail only for problems that are not in this list, a problems.txt from an earlier report
  --before <folder>             comment: also say which flows failed in this earlier report already, such as one of the main branch. A folder without a result changes nothing
  --parallel <count>            run: run this many browser flows at the same time, such as 4. With --serial any, that many connected Android devices share the flows
  --shard <part/parts>          run: run only this part of the flows, such as 1/3, to share them between machines
  --times <file>                run: with --shard, share the flows so that all machines need about the same time, by the times.json of an earlier report.
                                With --parallel, start the longest first
  --tag <tags>                  run, cloud, validate: only the flows with one of these tags, such as smoke or "smoke, checkout". "not slow" leaves out those with a tag.
                                A flow names its own at the top: tags: [smoke]
  --failed                      run, cloud: run only the flows that did not pass last time, as their reports in the report folder say
  --update-pictures             run, cloud: save the pictures of compare steps that are missing, and replace those that the screen differs from. Look at them before you commit them.
                                result: save those of a cloud run that is over
  --max-failures <count>        run: start no more flows once this many failed, such as 1 to stop at the first
  --start <command>             run, explore, check, suggest: start your server with this command, such as "npm run dev", wait until it answers, and stop it at the end
  --base-url <address>          run, explore, check: test this site instead of the one that the flows open first, such as https://preview.example.com instead of http://localhost:3000
  --app <path>                  .apk, .app or zipped .app to install first
  -o, --out <dir>               Report folder, default open-simulator-out
  --repo <owner/name>           cloud, result: default is this repository
  --ref <branch>                cloud: default is the default branch
  --runner <label>              cloud: a free GitHub machine, such as macos-latest for an Apple silicon Mac.
                                cloud: in a private repository, self-hosted means your own computer, free of charge
  --push                        cloud: start by pushing a commit to your branch, if you may not start workflows
  --no-wait                     cloud: only start the run and print its id
                                result: look once, do not wait
  --allow-paid                  cloud: allow a private repository or another machine, which GitHub charges for
  --upgrade                     init: replace a workflow that an earlier version made and you did not change
  --json                        demo, run, explore, check, suggest, merge, comment, proof, cloud, result, validate, doctor, list-devices, use: print one JSON result
  -h, --help                    Show help, also for one command
  --version                     Print the version
  --watch                       run: run again each time a file in this folder changes, until Ctrl-C

Exit codes: 0 passed, 1 the flow failed, 2 the request is wrong, 3 this machine cannot run it,
4 GitHub or its report failed, 5 the cloud run has not finished, 130 cancelled.

Documentation: https://simulator.delfrinando.workers.dev/docs/first-flow
Problems and ideas: https://github.com/delfrinandopranata/open-simulator/issues
```

## Exit codes

`0` passed, `1` the flow failed, `2` the request is wrong, `3` this machine cannot run it, `4` GitHub or its report failed, `5` the cloud run has not finished, `130` cancelled. Add `--json` to `run`, `cloud`, `result`, `validate` or `doctor` for one JSON answer on standard output.

## Report folder

| File | What it is |
|---|---|
| `index.html` | The report for people, with pictures |
| `report.json`, `report.md` | The same for programs and for a page on GitHub. With several flows, each has its own in a folder of its name. After a failure, `failedAt` in `report.json` names the `file` and the `line` of the step, and `from` the `run` step that took the file |
| `junit.xml` | The result for a CI server such as GitLab or Jenkins, with one test for each flow. [How to use it](../how-to/test-in-github-actions.md#in-gitlab-jenkins-and-others) |
| `times.json` | With several flows: how many seconds each took, for [`--times`](../how-to/run-several-flows.md#let-all-machines-finish-at-the-same-time) |
| `cloud.json` | After `cloud` with several flows: the ids of the runs, for `result` |
| `try-1` and so on | With `--retries`: the reports of the tries that failed, before the last one |
| `problem-1.yaml` and so on | After `explore`: flows that repeat a problem it found, one for each |
| `suggested.yaml` | After `suggest`: a flow with the steps that fit the page |
| `problems.txt` | After `explore` and `check`: every problem in a line of its own, to save for `known` |
| `.gitignore` | In a new `open-simulator-out`: keeps reports out of git, and out of the styles of a project with Tailwind, which reads every page that git does not ignore. Delete it to commit the reports. A folder that you name with `--out` gets none |
| `*.png` | The pictures of `screenshot` steps, and `final.png` with the screen at the end. With `--film`, also `film.png`, an animated picture with the screen after each step |

## Environment variables

| Variable | What it does |
|---|---|
| `OPEN_SIMULATOR_SECRET_...` | A value that a flow types without showing it. [How to use it](../how-to/keep-passwords-out-of-reports.md) |
| `OPEN_SIMULATOR_BROWSER_PATH` | The Chrome or Chromium to use, in place of an installed one |
| `OPEN_SIMULATOR_IDLE_MINUTES` | How long the MCP server keeps a simulator that nobody uses. Default: 30 |
| `GITHUB_TOKEN` | Signs in to GitHub for cloud runs where the `gh` CLI is not |
