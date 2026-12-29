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

## Test on a watch, a TV, a foldable, a car, a desktop or a headset

```bash
opensim run flow.yaml --target android --device watch
opensim cloud flow.yaml --target android --device tv
```

`watch` is a large round one with Wear OS, and `tv` a Google TV with 1080 lines. `opensim list-devices --target android` has the others, such as `wearos-small-round` and `tv-4k`. On a TV, `launch` opens the screen that your app has for TVs, and `key` presses the remote control:

```yaml
target: android
device: tv
steps:
  - install: app-tv.apk
  - launch: com.example.tv
  - key: down
  - key: right
  - key: ok
  - assertVisible: Now playing
```

On a watch, `key: crown` presses the button at its side.

`--device foldable` is a Pixel 9 Pro Fold. The step [`fold`](../reference/steps.md) closes and opens it, to see whether your app keeps its place when the screen changes its size.

`car` is the wide screen of a car with Android Automotive, parked. `automotive-portrait` and `automotive-ultrawide` have other shapes. `desktop` is a computer with Android, where apps run in windows.

`headset` is one with Android XR, such as Samsung's Galaxy XR. Your app opens as a window that floats in a room, the way every Android app does there, and pictures show it like that. Taps, typing, swipes and `tree` count from the corner of the window. It draws without a graphics card and is slower than a phone, so steps wait up to 30 seconds there for what they look for.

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
