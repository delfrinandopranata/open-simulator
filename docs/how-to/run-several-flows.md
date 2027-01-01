# Run several flows, and reuse steps

## Run a folder of flows

Run several flows with one command:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flows
```

`flows` is a folder of `.yaml`, `.yml` or `.json` files; you can also list the files. All of them are checked before the first one starts. Each gets a new simulator and its own folder in `open-simulator-out`, where `index.html` shows them all, those that did not pass first. The summary of a GitHub job has the same order. A flow that fails, or whose simulator does not start, does not stop the next. Add `--parallel 4` to run four at the same time, as [below](#save-time). `validate` takes several flows too, and `flow: flows` works in the [GitHub action](../reference/github-action.md).

## Choose flows by tag

Give flows tags, for example to run only the most important ones after each change, and all of them at night:

```yaml
target: browser
tags: [smoke, checkout]
steps:
  - open: http://localhost:3000
```

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flows --tag smoke
npx -y github:delfrinandopranata/open-simulator#v1 run flows --tag "smoke, checkout"
npx -y github:delfrinandopranata/open-simulator#v1 run flows --tag "not slow"
```

The second runs the flows with at least one of the two tags, and the third those without `slow`. Both can stand together: `--tag "smoke, not slow"`. Capital letters make no difference. If no flow is left, the command fails and names the tags that there are, so that a typing mistake never looks like a passed run. `--shard`, `--failed` and the others then choose among these flows. `validate flows --tag smoke` only lists them. The tags of [Maestro tests](run-maestro-tests.md) work too.

## Share steps between flows

Steps that several flows share, such as signing in, can stand in a file of their own:

```yaml
target: browser
steps:
  - run: shared/login.yaml
  - tap: My orders
```

`run` puts the steps of that file in its place, and counts from the folder where you start the command. Keep such files outside `flows`, or they run on their own as well.

## Give shared steps their values

With `with`, the same file signs in different people. In `shared/login.yaml`, write a name where a value belongs:

```yaml
target: browser
steps:
  - type: { text: '${email}', into: Email }
  - type: { secret: login_password, into: Password }
  - tap: Sign in
```

```yaml
target: browser
steps:
  - open: http://localhost:3000/login
  - run: { file: shared/login.yaml, with: { email: ada@example.com } }
```

A part of a name works too, such as `secret: '${who}_password'` for people with a password each.

## Run steps for each of several values

A list in `with` runs the steps once for each entry, such as every mistake that a form should notice:

```yaml
target: browser
steps:
  - open: http://localhost:3000/join
  - run:
      with:
        - { email: ada, message: This is no email address }
        - { email: ada@example, message: The end of the address is missing }
        - { email: ada@@example.com, message: One @ is enough }
      steps:
        - type: { text: '${email}', into: Email }
        - tap: Join
        - assertVisible: ${message}
```

The first entry that fails ends the flow, and the report shows its values. A flow has room for 500 steps, all entries together. A name that `with` does not give stays for `remember`.

## Make a test of each line of a table

With `each` at the top of a flow, every entry is a test of its own, with a new simulator and a report. One that fails does not hide the next:

```yaml
name: Join
target: browser
each: tests/people.csv
steps:
  - open: http://localhost:3000/join
  - type: { text: '${email}', into: Email }
  - tap: Join
  - assertVisible: ${message}
```

```text
email,message
ada@example.com,Welcome
ada,This is no email address
ada@example,The end of the address is missing
```

```text
❌ 2 of 3 runs passed. Not passed: join-ada-example. Report: open-simulator-out/index.html
```

- The first line of the file names the columns. Excel's files with semicolons work too. A `.yaml` or `.json` file holds a list instead, and the list can also stand in the flow: `each: [{ email: ada, message: This is no email address }]`.
- The first column names the tests in the reports, so take one that says what the test is about and that differs in each line. Then the names stay when you add a line, and `--failed`, `--times` and the [comparison with the main branch](test-in-github-actions.md#see-what-the-pull-request-broke) still know the tests. Without it, a test is called by the number of its line. Typed text is hidden in reports, but a name is not. A column called `password`, `secret`, `token`, `code` or `pin` never becomes a name.
- A value can also choose the device or the address, such as `device: ${device}`.
- `--parallel`, `--retries`, `--failed`, `--shard` and the [cloud](run-in-the-cloud.md) treat each entry as a flow. Up to 200 are possible.

To run the steps for all entries in one go, in the same simulator, use the list in `with` [above](#run-steps-for-each-of-several-values).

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

It runs on one after the other, each with its own report, and `open-simulator-out/index.html` shows the final screens together. A flow can also name them itself, with `device: [iPhone 17, Pixel 9]`, and the [action](../reference/github-action.md) takes the same text as `device`. `setup` with the same device names installs every browser they need. The `cloud` command gives [each device a machine of its own](run-in-the-cloud.md#run-several-flows-at-the-same-time).

## Run on all your connected phones

Connect Android phones to the computer, by cable or over the network, and run a flow on all of them at the same time:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 list-devices --target android
npx -y github:delfrinandopranata/open-simulator#v1 run flows --serial all --allow-physical
```

`list-devices` shows what is connected. Each phone runs every flow, one after the other, and has a report of its own, named after its serial number. `--serial "PHONE1, PHONE2"` takes only these. Instead of the serial number, a phone can be called by its name or model, such as `--serial "Galaxy S24"`: the name is the one under Settings > About phone, and you can change it there. Where several have it, one of them that is free is used. `--api 34` with `all` or `any` takes only phones with that Android version. Without `--allow-physical`, only emulators are used, because flows can change what is on a phone. A phone that is offline or has not allowed the connection is left out, with the reason, when you say `all`. With `--shard`, the parts share the flows, and each phone runs all flows of its part.

To be done sooner, let the phones share the flows. Each flow then runs once, on whichever phone is free, and its report names that phone:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flows --serial any --parallel 3 --allow-physical
```

A phone belongs to one run at a time, also when several people or agents use the same computer: a run waits up to 30 minutes for one that is in use. To reach the phones from the cloud, see [Use your own phones](use-a-private-repository.md#use-your-own-phones).

## Find out whether a flow passes every time

A test that fails now and then makes people stop believing it, and a repair that passed once may have been lucky. Run the flow more than once:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flow.yaml --repeat 10
```

Each run gets a new simulator and a report of its own. The end says how many passed, and what went wrong how often:

```text
❌ flow is not reliable: it passed 7 of 10 runs
   2 times, step 4, tap: "Pay" is covered by div#banner (flow-run-03, flow-run-08)
   1 time, step 5, assertVisible: "Thank you" not found after 5000 ms (flow-run-06)
```

The command fails if one of the runs fails. A flow that fails once in ten runs still passes ten of them a third of the time, so take 30 to be more sure. It works with several flows and devices too. On free machines of GitHub, all runs go [at the same time](run-in-the-cloud.md#see-whether-a-flow-passes-every-time).

## Run a failed flow again

On a shared machine, a flow can fail because the network or the computer was slow for a moment. Let it have another try:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flows --retries 2
```

A flow that fails then runs again from its first step, up to twice, each time on a new simulator. If it passes, the command passes too, but the end and the report still name the flow, with the reason why it failed before:

```text
✅ 5 of 5 flows passed. Report: open-simulator-out/index.html
🔁 checkout is not reliable: it passed only on try 2
   try 1, step 4, tap: "Pay" is covered by div#banner
```

The report of each failed try is kept in `try-1`, `try-2` and so on, in the folder of the flow. Look at them: the reason can be a mistake in your app that only some people meet. A flow is not run again when that cannot help, such as when a browser is not installed. What the failed try changed on your server stays there, such as an order that it placed, so a flow should work from there too. Up to 5 are possible. To find out how often a flow fails, use [`--repeat`](#find-out-whether-a-flow-passes-every-time) instead; the two do not go together.

## Save time

Browser flows mostly wait for pages, so a computer can run several at once:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flows --parallel 4
npx -y github:delfrinandopranata/open-simulator#v1 run flow.yaml --repeat 30 --parallel 4
```

When something basic is broken, such as the sign-in, every flow fails, and each phone takes its minutes. Stop once a few have failed:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flows --max-failures 3
```

Those that are running still end, and `junit.xml` lists the others as skipped. A flow that passes on a later try of `--retries` does not count. With `--repeat 50 --max-failures 1`, a flow runs until it fails for the first time. With `--shard`, each machine counts its own.

Several machines can share a folder of flows, also on phones. Each runs its own part, here the first of three:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flows --shard 1/3
```

In GitHub Actions, [a few lines](test-in-github-actions.md#share-the-flows-between-jobs) start all parts at once. Bring the report folders of all parts together in one folder, here `parts`, to make one report of them:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 merge parts
```

If one machine takes much longer than the others, [share the flows by how long they take](#let-all-machines-finish-at-the-same-time).

After a repair, run only the flows that did not pass last time:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flows --failed
```

It goes by the reports in `open-simulator-out`, so name the same flows, devices and `--out` as before. Flows that never ran count as not passed. Run all of them once more at the end, because a repair can break another flow.

While you work on a page or on a flow, let it run again after each change:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flow.yaml --watch
```

It watches the folder you start it in, with the folders inside it, and those of the flows. Folders of tools such as `node_modules`, folders whose names begin with a dot, databases and logs do not count, and neither does a file that changes during three runs in a row. A change during a run starts the next one when it ends. Ctrl-C stops it. It does not start or build your app: keep the server of your project running beside it, or let [`--start`](start-your-server.md) start it for each run.

With `--parallel`, what a flow says appears when it has ended, so that the lines do not mix. The flows share your server: two that change the same cart or account at the same time can disturb each other, so give each an account of its own. If flows fail only with `--parallel`, the computer may be too busy; take a lower number. Phones run one after the other, because one keeps a computer busy.

## Let all machines finish at the same time

`--shard` gives each machine the same number of flows, and one with the long ones keeps everybody waiting. A run of several flows, and `merge`, write `times.json` into the report folder, with the seconds that each flow took. Copy it into your project and commit it:

```bash
cp open-simulator-out/times.json flow-times.json
npx -y github:delfrinandopranata/open-simulator#v1 run flows --shard 1/3 --times flow-times.json
```

```text
Part 1/3: 2 of 9 flows, about 95s: checkout, search
```

Each machine then takes the flows that fill its time, and all of them need the same file. A new flow needs no entry: it counts as much as the middle of the others. Copy the file again when flows have become much longer or shorter. With `--parallel`, the longest flows start first, so that none of them is left for the end. `times: flow-times.json` in [`open-simulator.yaml`](save-settings.md) saves typing it.
