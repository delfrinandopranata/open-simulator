# Save the settings of a project

A project always runs its flows in the same way. Write that down once, in a file `open-simulator.yaml` at the top of the project:

```yaml
flows: flows
start: npm run dev
parallel: 4
```

From then on this is enough, for you, your colleagues and your coding agent:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run
```

It starts the server, runs all flows of the folder, and stops the server. The first line says what it took from the file:

```text
Settings from open-simulator.yaml: flows, start, parallel
```

## What the file can hold

| Setting | What it does |
|---|---|
| `flows` | A folder of flows, a file, or a list of them. They run when the command names none |
| `start` | [Starts your server](start-your-server.md) |
| `base-url` | [Tests another site](test-a-preview.md) than the one in the flows |
| `parallel` | How many browser flows [run at the same time](run-several-flows.md#save-time) |
| `retries` | How often [a flow that failed runs again](run-several-flows.md#run-a-failed-flow-again) |
| `max-failures` | How many failures [are enough](run-several-flows.md#save-time) |
| `times` | The file that says [how long each flow takes](run-several-flows.md#let-all-machines-finish-at-the-same-time) |
| `tag` | [Only the flows with these tags](run-several-flows.md#choose-flows-by-tag), such as `not slow` |
| `out` | The report folder |
| `film` | `true` saves an animated picture of each run |

They are the options of `run`, with the same names. The device belongs into the [flow](choose-a-device.md), because it can differ from one to the next.

## What to know

- The command line wins: `run --parallel 1` runs one flow after the other this time.
- The file counts for `run` with no flow or with flow files, and for `validate`, which takes `flows` and `tag`. It does not count for an address such as `run https://example.com`, nor for `explore` and `check`.
- `run flows/cart.yaml` runs this one flow with the other settings, whatever its tags.
- The server starts only if a flow opens an address on this computer.
- If your server runs already, it is used and left running. On a CI server, where the variable `CI` is set, that stops the command instead, because nothing else should answer there.
- With `--base-url` in the command, `start` does not count, because the server of this folder is not at the other address.
- The [GitHub action](../reference/github-action.md) reads the file at the top of your repository too. It needs `flow` all the same.
- `start` is a command that runs on your computer. In a project of somebody else, look at the file first, as you would at the scripts of `package.json`.
