# Test every change in GitHub Actions

Put a flow into your repository and run it for each pull request:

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

The job fails if the flow fails, and its page holds the report. [All inputs](../reference/github-action.md) of the action.

A pull request also shows the reason under *Files changed*, at the line of the step that failed, if the flow file is part of the change. The page of the job lists the same notes, and a warning for each flow that passed only on a later try. GitHub shows up to 10 of each for one step of a job; the report has all.

For a web app in your repository, `start: npm run dev` under `with` [starts its server](start-your-server.md) for the run.

## Share the flows between jobs

A folder of flows takes as long as all of them together, on phones above all, which run one after the other. Several jobs can share them:

```yaml
jobs:
  android:
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        part: [1, 2, 3]
    steps:
      - uses: actions/checkout@v7
      - uses: delfrinandopranata/open-simulator@v1
        with:
          target: android
          flow: flows
          app: build/app.apk
          shard: ${{ matrix.part }}/3
          artifact: open-simulator-${{ matrix.part }}
```

Each job takes every third flow and uploads a report of its own, so each needs its own `artifact` name. `fail-fast: false` lets the others finish when one fails. A folder that grows needs no change here. In other CI servers, and on your own machines, `run flows --shard 1/3` does the same.

If one job takes much longer than the others, add `times: flow-times.json`, and the jobs [share the flows by how long they take](run-several-flows.md#let-all-machines-finish-at-the-same-time).

To get one report instead of three, add a job that waits for them:

```yaml
  report:
    needs: android
    if: always()
    runs-on: ubuntu-latest
    steps:
      - uses: actions/download-artifact@v8
        with: { pattern: open-simulator-*, path: parts }
      - run: npx -y github:delfrinandopranata/open-simulator#v1 merge parts
      - uses: actions/upload-artifact@v7
        if: always()
        with: { name: report, path: open-simulator-out }
```

`merge` puts all flows on one page and into one `junit.xml`. It fails if a flow failed, and also if a part is missing, for example because its machine stopped, so that a run that is not whole never looks green. `junit.xml` then holds a failed test for that part, for CI servers that read only this file.

## Give a failed flow another try

With `retries: 2` under `with`, a flow that fails runs again, up to twice. The report still says that it is not reliable. [More about it](run-several-flows.md#run-a-failed-flow-again).

## In GitLab, Jenkins and others

Every run also writes `junit.xml` into the report folder, the form in which most CI servers read test results. Each flow is one test, and a failed one names its step and holds the picture of the screen at the end. In GitLab:

```yaml
simulator:
  image:
    name: ghcr.io/delfrinandopranata/open-simulator:1
    entrypoint: ['']
  script:
    - node /app/bin/open-simulator.js run flows
  artifacts:
    when: always
    paths: [open-simulator-out]
    reports:
      junit: open-simulator-out/junit.xml
```

In Jenkins, use `junit 'open-simulator-out/junit.xml'`.
