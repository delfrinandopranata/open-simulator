# Choose a device

Install the short command `opensim` once. It is the same program as `open-simulator`:

```bash
npm install -g github:delfrinandopranata/open-simulator#v1
```

To update it, run that line again. Without it, put `npx -y github:delfrinandopranata/open-simulator#v1` in place of `opensim` below.

## See the devices

```bash
opensim list-devices
```

Every phone, tablet and browser has a short name, such as `iphone-17-pro`. `list-devices --target ios` shows one target only. On a Mac, it lists the simulators that are installed there, and with Android's tools the phones that these know. Elsewhere it shows what GitHub's free machines have.

## Use one for a single run

```bash
opensim run https://example.com --device iphone-17-pro
```

A flow can name its device too: `device: iphone-17-pro` beside its steps.

## Save one for all later runs

```bash
opensim --use iphone-17-pro
opensim run https://example.com
```

This opens the page in a browser with the screen of an iPhone 17 Pro and Safari's engine, which `opensim setup` installs. For the real simulator, add `--target ios`: to a run for that run, or to `--use` for all of them. It needs a Mac, or [a free machine on GitHub](run-in-the-cloud.md).

| Question | Answer |
|---|---|
| What comes first | `--device`, then the device in the flow, then the saved one |
| On a target without such a device | The saved one is left out: Android has no iPhone |
| See the saved one | `opensim use` |
| Forget it | `opensim use none` |
| Agents with the MCP server | They choose their own device for each run |

The choice is kept in `~/.config/open-simulator/device.json`, or below `XDG_CONFIG_HOME`.
