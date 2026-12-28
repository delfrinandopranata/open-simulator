# Keep passwords out of reports

- What a flow types shows as `•••` in reports, logs, job summaries and MCP results. Add `reveal: true` to a step to show it. Screenshots still show whatever your app displays.
- For a password, use `type: { secret: login_password }`. It types the environment variable `OPEN_SIMULATOR_SECRET_LOGIN_PASSWORD`, so the value is never in the flow. Only variables with that prefix can be typed. `open` takes a `secret` too, for a site behind a browser password, and so do `cookie` and `localStorage`, for the token of a session.
- After a secret is typed, screenshots and screen text are left out until the simulator stops, because the app might show it. If your app hides it, add `reveal: true` to that step to keep them.
- In the cloud, add the variable to the `run` job of `.github/workflows/open-simulator.yml` from a repository secret. The file has a comment that shows how.
- **Everything else in a public repository is public.** Anyone can read the steps in the run's log, the report with its screenshots, page errors, crashes and app logs, and the request that `--push` commits, which stays in the history of your branch. Literal text in a `type` step is part of the steps.
