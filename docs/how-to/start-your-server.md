# Start your server for a run

A flow that opens `http://localhost:3000` needs your app to run there. One command can do both:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flows --start "npm run dev"
```

It starts the server, waits until it answers at the addresses that the flows open, runs the flows, and stops the server with everything it started. `explore` and `check` take `--start` too:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 check localhost:3000 --start "npm run build && npm start"
```

If something fails, the last lines that your server wrote stand at the end, because they often say why. If the server ends before it answers, or does not answer within 3 minutes, no flow runs and the command fails.

## In GitHub Actions

```yaml
jobs:
  web:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: npm ci
      - uses: delfrinandopranata/open-simulator@v1
        with:
          target: browser
          flow: flows
          start: npm run dev
```

The log of a public repository can be read by everyone, and so can what the server wrote last.

## What to know

- The addresses come from the `open` and `request` steps, as far as they are on this computer. A phone app that opens none needs a `request` to its server, such as `request: http://localhost:3000`.
- If a server answers there already, the command stops and says so, because it could be another app or an older version of yours. Stop that server, or leave out `--start` to test it.
- Any answer counts except an error of the server, such as 500.
- The development server of a project with Tailwind can update the styles of your app when a report is written, in the middle of another flow. A new `open-simulator-out` keeps it from that. If you use an older one, or another folder with `--out`, name it in `.gitignore`.
- [Settings of the project](save-settings.md) can hold the command, so that `run` alone starts the server.
- With `--watch`, the server starts again for each run.
- A command that starts something in the background and ends, such as `docker compose up -d`, works, but what it left running goes on afterwards.
- The command runs in the shell of your computer, so take it from nobody you do not trust. A flow file cannot name one.
