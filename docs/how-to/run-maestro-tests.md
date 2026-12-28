# Run your Maestro tests

Files written for [Maestro](https://maestro.dev) run as they are, on this machine or on GitHub's free ones:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 validate .maestro/login.yaml
npx -y github:delfrinandopranata/open-simulator#v1 cloud .maestro/login.yaml --target ios --app MyApp.zip
```

An `appId` means Android unless you pass `--target ios`, and a `url` means a browser. `runFlow` with `file`, `when` and `env`, `repeat` with `times`, `retry`, `scrollUntilVisible`, `extendedWaitUntil`, `index`, `childOf`, `containsChild`, `containsDescendants`, `travel`, `setClipboard`, `above`, `below`, `leftOf`, `rightOf`, patterns for ids and points in percent all work. For a password, leave `${PASSWORD}` in `inputText` without a value under `env`, and it types the [secret](keep-passwords-out-of-reports.md) `password`.

`permissions` in `launchApp` work too, except to refuse `health`, `homekit`, `speech` and `usertracking`, and on an iPhone the camera and notifications. JavaScript, the steps with AI and a few others do not work here. `validate` names the first such command before anything starts. `containsChild` also finds what lies deeper inside. A `swipe` with `start` and `end` goes from there in that direction, with a length of its own.
