# Run several flows, and reuse steps

## Run a folder of flows

Run several flows with one command:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flows
```

`flows` is a folder of `.yaml`, `.yml` or `.json` files; you can also list the files. All of them are checked before the first one starts. Each gets a new simulator and its own folder in `open-simulator-out`, where `index.html` shows them all, and a flow that fails, or whose simulator does not start, does not stop the next. `validate` takes several flows too, and `flow: flows` works in the [GitHub action](../reference/github-action.md).

## Share steps between flows

Steps that several flows share, such as signing in, can stand in a file of their own:

```yaml
target: browser
steps:
  - run: shared/login.yaml
  - tap: My orders
```

`run` puts the steps of that file in its place, and counts from the folder where you start the command. Keep such files outside `flows`, or they run on their own as well.

## Run steps only if something is on screen

With `when`, steps run only if something is on screen, or only on one simulator:

```yaml
steps:
  - run: { file: shared/login.yaml, when: Sign in }
  - run:
      when: { target: android }
      steps:
        - tap: While using the app
        - back
```

`when` takes a text, or `visible`, `notVisible` and `target`, which all have to hold. It waits up to 3 seconds for them, or 10 on iOS. The report lists the steps it skipped, and why.

## Try steps again

`retry` runs a group of steps again from its first one when one of them fails, here up to twice. The report shows every try, and a crash of the app still fails the flow:

```yaml
steps:
  - run:
      retry: 2
      steps:
        - tap: Refresh
        - assertVisible: Up to date
```

## Run on several devices

Run a flow on several devices, to find a layout that breaks on one of them:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flow.yaml --device "iPhone 17, Pixel 9, Desktop Chrome"
```

It runs on one after the other, each with its own report, and `open-simulator-out/index.html` shows the final screens together. A flow can also name them itself, with `device: [iPhone 17, Pixel 9]`, and the [action](../reference/github-action.md) takes the same text as `device`. `setup` with the same device names installs every browser they need. The `cloud` command takes one device; start one run for each with `--no-wait`.
