# open-simulator

[![Release](https://github.com/delfrinandopranata/open-simulator/actions/workflows/release.yml/badge.svg)](https://github.com/delfrinandopranata/open-simulator/actions/workflows/release.yml)

Free iOS, Android and browser simulators for you and your coding agent. Your agent opens your app, taps, types, reads the screen and gets screenshots back.

<p>
  <img src="docs/images/demo.gif" alt="A flow of taps runs on an iPhone 17 Pro simulator, then on an Android emulator" width="100%">
</p>

These are screenshots of two real runs on GitHub's free machines. The waiting time is left out.

The documentation is also on the [website](https://simulator.delfrinando.workers.dev), with a search for steps.

- **Works with** Claude Code, Codex, Gemini CLI, Cursor, VS Code, GitHub Copilot and any other MCP client, or from your own terminal.
- **Costs nothing.** Browsers run where your agent runs. iOS and Android run on the free machines that GitHub gives your public repository.
- **No account and no server of ours.** Everything stays between you and GitHub.

## Try it

You need [Node.js](https://nodejs.org) 20.3 or later and git. This opens a page in a phone-sized Chrome and takes a screenshot:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 setup chromium
npx -y github:delfrinandopranata/open-simulator#v1 run https://example.com --device "Pixel 7"
```

It takes the address of your own app too, such as `localhost:3000`, or an `.html` file. To tap, type and check something, give it steps:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run '[{"open":"https://example.com"},{"assertVisible":"This domain is for use"}]' --device "Pixel 7"
```

Open `open-simulator-out/index.html` to see the result. Skip the first command if Chrome is already installed. A Chromium that came with your agent's container is found too, and `OPEN_SIMULATOR_BROWSER_PATH` can point to one in another place.

### A short command: opensim

Install it once, and `opensim` works in every folder:

```bash
npm install -g github:delfrinandopranata/open-simulator#v1
opensim list-devices
opensim --use iphone-17-pro
opensim run https://example.com
```

`list-devices` shows every phone, tablet and browser with a short name, which `--device` and flows take too. `--use` saves one for your later runs: here a browser with the screen of an iPhone 17 Pro, and the real simulator when you add `--target ios`. The device in `--device` or in the flow comes before the saved one, `opensim use none` forgets it, and agents that use the MCP server choose their own. To update, run the first line again.

Did it work for you? [Star it on GitHub](https://github.com/delfrinandopranata/open-simulator), so that others find it too.

## Where each simulator runs

| Simulator | In the agent's own container | On a free GitHub machine |
|---|---|---|
| Chrome, Firefox, WebKit (Safari's engine) | ✅ | ✅ |
| Android emulator | ✅ if it has `/dev/kvm` | ✅ |
| iOS simulator | ❌ Apple ships it for macOS only | ✅ |

GitHub gives [free standard machines, Macs included, to public repositories](https://docs.github.com/en/billing/concepts/product-billing/github-actions). open-simulator runs in **your own** public repository. In a private repository GitHub charges for its machines, so open-simulator stops there unless you [use your own computer](#private-repositories), which is free, or allow the charge.

## Connect your agent

**Claude Code**

```bash
claude mcp add open-simulator -- npx -y github:delfrinandopranata/open-simulator#v1 mcp
```

**Codex**: add this to `~/.codex/config.toml`. Without the two time limits, Codex gives up after 10 seconds of starting and 60 seconds of running, which a slow simulator can exceed.

```toml
[mcp_servers.open-simulator]
command = "npx"
args = ["-y", "github:delfrinandopranata/open-simulator#v1", "mcp"]
startup_timeout_sec = 60
tool_timeout_sec = 1200
```

**Gemini CLI**

```bash
gemini mcp add -s user --timeout 1200000 open-simulator npx -- -y github:delfrinandopranata/open-simulator#v1 mcp
```

**VS Code**

```bash
code --add-mcp '{"name":"open-simulator","type":"stdio","command":"npx","args":["-y","github:delfrinandopranata/open-simulator#v1","mcp"]}'
```

**Cursor and other MCP clients**: add this to the client's MCP file, which is `.cursor/mcp.json` in Cursor.

```json
{
  "mcpServers": {
    "open-simulator": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "github:delfrinandopranata/open-simulator#v1", "mcp"]
    }
  }
}
```

**Claude Desktop**: download the `.mcpb` file of the [latest release](https://github.com/delfrinandopranata/open-simulator/releases/latest) and open it. It holds everything it needs except a browser.

**GitHub Copilot cloud agent**: in the repository, open **Settings > Copilot > MCP servers** and paste the JSON above with `"tools": ["*"]` added next to `"type"`.

**Agents without MCP** can run the same commands in their shell. Add this to your `AGENTS.md`:

```markdown
To check a change on a real screen, write the steps to a file and run
`npx -y github:delfrinandopranata/open-simulator#v1 run flow.yaml`. For iOS or Android use `cloud flow.yaml --target ios`.
Add `--json` for one JSON answer. Steps: https://github.com/delfrinandopranata/open-simulator#write-a-flow
```

Then ask your agent something like:

> Start a browser simulator as an iPhone 15, open http://localhost:3000, sign up with a test address, and show me every screen that looks wrong.

iPhone names use WebKit, so run `npx -y github:delfrinandopranata/open-simulator#v1 setup webkit` once first. Real iOS and Android need the steps [below](#turn-on-ios-and-android-in-the-cloud).

The agent gets these tools:

| Tool | What it does |
|---|---|
| `simulator_start` | Starts a simulator on this machine |
| `simulator_do` | Runs steps, then returns the elements on screen and a screenshot |
| `simulator_stop` | Stops it |
| `simulator_cloud_run` | Runs steps on a fresh GitHub machine and returns the same, or an id if the run takes longer than 50 seconds |
| `simulator_cloud_result` | Returns the result of a cloud run by its id |

A simulator that nobody uses for 30 minutes stops by itself. `OPEN_SIMULATOR_IDLE_MINUTES` in the environment of the MCP server changes that.

## Turn on iOS and Android in the cloud

1. In your public repository, run `npx -y github:delfrinandopranata/open-simulator#v1 init`.
2. If you are testing your own app, add its build step to `.github/workflows/open-simulator.yml` where the comment says. Here are the [steps for Expo and Flutter](docs/build-your-app.md).
3. Commit the file and push it to your default branch. Later, `init --upgrade` replaces it with a newer one if you did not change it.
4. Run a flow:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 cloud flow.yaml --target android
```

The command needs the `gh` CLI signed in, or a `GITHUB_TOKEN` that can start workflows. It waits for the run and saves the report to `open-simulator-out`. You can also start it by hand from the repository's Actions tab.

Some cloud agents may push code but not start workflows. Add `--push` there: it commits `.open-simulator/run.json` to the branch you are on and pushes it, which starts the run. Over MCP, pass `push: true`.

### Runs that take longer than your agent can wait

Many agents stop a command or a tool call after a minute or a few, and a cloud run can take 15. The run goes on without them, and its id collects the result, also from another session:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 cloud flow.yaml --target ios --no-wait
npx -y github:delfrinandopranata/open-simulator#v1 result 676b1f2a9c01d3e4-5
```

`result` waits for the run. With `--no-wait` it looks once, and exits with `5` if the run has not finished. Ctrl-C during `cloud` cancels the run.

Over MCP, `simulator_cloud_run` answers within 50 seconds and `simulator_cloud_result` gets the rest. If your client allows longer calls, pass `wait: 600` to get the result in one call. You can start several runs at once, such as one for each simulator.

A cloud run tests what is on GitHub, not your uncommitted changes or commits that you did not push. It warns you about both. The result says which branch and commit it tested.

## Write a flow

```yaml
target: android
steps:
  - launch: com.example.myapp
  - tap: Log in
  - tap: { id: email }
  - type: ada@example.com
  - key: enter
  - waitFor: { text: Welcome, timeout: 30000 }
  - screenshot: home
```

| Step | Example |
|---|---|
| `install` | `install: build/app.apk` (also `.app` or a zipped `.app`), `install: { path: build/app.apk, grant: false }` (the app has to ask for its permissions; `true` grants them. Default: `true` on Android, `false` on iOS) |
| `launch` | `launch: com.example.myapp`, `launch: { app: com.example.myapp, fresh: true }` (iOS and Android: forget its data and permissions first), `launch: { app: com.example.myapp, restart: false }` (after `home`, come back to the app as it was left; `true` ends it first. Default: `true` on iOS, `false` on Android) |
| `open` | `open: https://example.com` (browsers also take `localhost:3000`, `https://localhost:3000` with a certificate of your own, or a file: `open: dist/index.html`), `open: { url: 'https://example.com/cart', app: com.example.myapp }` (Android: open the link in this app), `open: { url: 'https://staging.example.com', user: ada, secret: staging_password }` (browsers: for a site that the browser itself asks a password for) |
| `tap` | `tap: Log in`, `tap: { id: login }`, `tap: { text: Remove, near: Milk }` (of several, the one on the same line as this text, or else the first below it), `tap: { text: Accept all, optional: true }` (goes on without it if it does not show within 3 seconds, or 10 on iOS, as with a question about cookies; `timeout` changes that), `tap: { matches: 'Order #\d+' }` (a regular expression for the whole text, in capital letters or not; works wherever `text` does), `tap: { text: Remove, nth: 2 }` (the second one from the top, and `-1` is the last), `tap: { text: Remove, inside: { id: cart } }` (only in that part of the screen; on a page, `inside: Milk` is the smallest row, card or section with this text in it, or in its name; `above`, `below`, `leftOf` and `rightOf` take the closest one on that side; they all work wherever `text` does, also together), `tap: { id: order, has: Milk }` (of several, the one with this text in it; `has: [Milk, $3.99]` needs both, and without an id or text of its own, `has: Milk` is the smallest row, card or box around it), `tap: { leftOf: Milk }` or `tap: { rightOf: Milk }` (the closest box, button or icon on that side of the words, on the same line, for those without a name; with `nth: 2` the next one), `tap: { idMatches: 'row-\d+' }` (a regular expression for the whole id; on a page, an id is also what `data-testid`, `data-test-id`, `data-test`, `data-cy` or `data-qa` says), `tap: { x: 100, y: 200 }` (positions as `tree` lists them, or parts of the screen: `{ x: 50%, y: 90% }`) |
| `doubleTap` | `doubleTap: Photo`, and everything that `tap` takes (to zoom in, or to like a photo; a double click on a desktop). In a browser, words from a longer text are tapped where they stand, so `doubleTap: Paris` selects that word |
| `longPress` | `longPress: Photo`, and everything that `tap` takes (holds for one second). As on a real phone, it does not tap as well when the finger leaves |
| `rightClick` | `rightClick: report.pdf`, and everything that `tap` takes (desktop browsers only: opens the menu that the page has for this. On a phone, `longPress` does) |
| `hover` | `hover: Products`, and everything that `tap` takes (desktop browsers only: points the mouse without clicking, to open a menu or see what a button says) |
| `type` | `type: { text: Ann, into: Name }` (taps that field and replaces what is in it; words right above a field or to its left count as its name too, and those to its left also when it has another name for screen readers, also when the field shows only as words until it is tapped, and the words above the buttons of a text editor), `type: hello` (types into the selected field, after what is there), `type: { text: hello, reveal: true }`, `type: { secret: login_password }`. In a browser, a field for numbers refuses words, and a note in the result says so when another field is still empty after the typing or has no room for all of the text. Write a date there as `2026-12-25`, a time as `14:30` (also in a field with a box for each part, whatever its order), a color as `#ff0000` and the value of a slider as `7`, also of one that the page draws itself. A field that knows only its own order can turn a date into another day once you leave it, and a note in the result then says so. One with words for its places takes the word: `type: { text: L, into: Size }`. In iPhone and Android apps, set a slider with `type: { text: 80%, into: Volume }`. On iOS, `tree` and `assertVisible` see it as `Volume: 80%`; one on a web page is tapped at both ends first, and shows its name only. Android does not tell where a slider stands, so check a text that the app shows for it. One with steps goes to the step close by there, and one with two knobs is refused. Dates and times go into wheels, and into the calendar or the clock that a button in a form opens: `type: { text: 2026-12-25, into: Birthday }`, `type: { text: '14:30', into: Alarm }`, `type: { text: '2026-12-25 14:30', into: Meeting }`, whatever the language of the phone (tried on iOS in English, German and Japanese, and on Android also in Korean and Arabic). On Android this works with the calendars and clocks of Android itself, of Material Components, of Compose and of Flutter; the OK button is pressed too, and with a date and a time the clock that opens next is set as well. On an Android phone that shows Arabic digits, only the clock of Compose works. The clock of Compose that has fields in place of a dial (`TimeInput`) is refused, because it loses typed digits, and so is a clock of Flutter without the button that changes to typing. On iOS, wheels are turned until they show it, and a single one to its row, counted from 1, with `type: { text: '5', into: Color }`: iOS does not tell the words on it |
| `drag` | `drag: { text: Milk, to: Done }`, `drag: { id: card, to: { x: 100, y: 200 } }` (holds the first element and drops it on the second; both have to be on screen). In a list that can be sorted, the first element takes the place of the second. On a web page's drawing board, where a finger cannot scroll, it holds only for a moment and then draws. With words from one longer text, such as `drag: { text: Paris, to: last week }`, a mouse selects all from the first to the last |
| `clear` | `clear` (empties the field you tapped) |
| `select` | `select: { text: Country, option: Indonesia }`, `select: { id: country, option: Indonesia }` (on iOS and Android: taps the list, looks for the option, also further up or down, and taps it. In browsers: a dropdown list, also one that the page draws itself and marks as a `combobox` or `listbox` or as a button that opens something, as component libraries do, also when it gets its options only once it opens, or that opens after a tap and is no button, link or text field; two taps, on the list and on the option, always work. Where several can be chosen, one step for each adds to those from before. A note says so when the page puts a dropdown list back at once. A list that opens as a question with buttons, as in Ionic, stays open until `tap: OK`, and the step says so) |
| `upload` | `upload: { text: Choose photo, file: photo.png }` (browsers only: taps the button and picks the file, or drops it on an area that opens no picker; also by the words above such an area, and in editors that open files with `showOpenFilePicker`; for several at once, `file: [a.png, b.png]`) |
| `download` | `download: Export`, `download: { text: Export, contains: Ada }` (browsers only: taps the button, waits for the file and says its name and size. Fails if the file is empty, or does not hold the text. The file itself is not kept) |
| `addMedia` | `addMedia: photo.png` (iOS and Android: puts a photo or video on the phone, where it stays. In the app, open the photo picker and tap it: on Android `tap: Photo taken on`, on iOS `tap: Photo,`, which finds the newest) |
| `camera` | `camera: ticket-qr.png` (browsers only: pages on `https` or `localhost` find a camera that shows this picture, without asking, to test QR scanners and photo pages. Repeat it to show another picture) |
| `microphone` | `microphone: hello.wav` (browsers only: pages on `https` or `localhost` find a microphone, without asking, to test voice notes, calls and voice assistants. It hears the sound once, each time a page starts to listen, and is silent after it. Where a page listens already, the step plays the sound at once, so repeat it for the next sentence. Takes `wav`, `mp3`, `ogg` and `flac`, as far as the browser plays them. In Firefox it stays silent on a machine without a sound card, such as GitHub's) |
| `key` | `key: enter`, `delete`, `tab` or `escape`; in a browser also `down`, `pageDown`, `f5`, a letter, or keys together such as `ctrl+k` |
| `swipe` | `swipe: up` (the direction the finger moves), `swipe: { direction: left, text: Milk }` (over this element, to delete a row or turn a card; also takes `id`, or `x` and `y`. In Firefox and Safari's engine, pages only scroll. On a desktop they scroll too, and the mouse pulls what does not scroll to the left or right) |
| `zoom` | `zoom: in`, `zoom: out` (two fingers in the middle of the screen, which make it twice or half as large), `zoom: { direction: in, text: Map }` (over this element; also takes `id`, or `x` and `y`. On a desktop, and on phones in Firefox and Safari's engine, one turn of the mouse wheel with Ctrl held, which maps and drawing boards take for the same) |
| `rotate` | `rotate: landscape`, `rotate: portrait` (phones and tablets, also in a browser) |
| `mock` | `mock: { address: /api/cart, status: 500 }`, `mock: { address: /api/cart, body: { items: [] } }`, `mock: { address: /api/cart, off: true }` (browsers only: from here on, every request to an address that holds this text gets this answer instead of the server's, to test error messages and empty lists; `method: POST` limits it to one kind; `off` asks the server again) |
| `cookie`, `localStorage` | `cookie: { name: session, secret: session_cookie, address: https://example.com }`, `localStorage: { name: theme, value: dark, address: https://example.com }` (browsers only: leaves this for a site, so that a flow can start signed in or past a cookie banner. It has to come before `open`; without `address`, the page that is open gets it, and sees it after `key: f5`. `secret` takes the value from an environment variable, as for passwords) |
| `allow` | `allow: notifications`, `allow: clipboard`, `allow: passkeys` (browsers only: what a person would allow when the page asks, from here on. `clipboard` is for "Paste" buttons, and Firefox does not have it. Safari's engine offers pages no notifications, like an iPhone. In Firefox, put the step before `open`, because a page with frames does not hear of it later. With `passkeys`, the browser makes a passkey when the page asks for one and signs in with it later, as after a fingerprint. Without this step, pages see the answer of someone who allowed nothing) |
| `network` | `network: offline`, `network: online` (browsers and Android: from here on) |
| `appearance` | `appearance: dark`, `appearance: light` (dark mode, for every app or page from here on) |
| `textSize` | `textSize: largest`, `textSize: large`, `textSize: normal` (iOS and Android: the text size a user sets for all apps, to find layouts that break) |
| `biometrics` | `biometrics: enrolled`, then after the tap that signs in `biometrics: match` or `biometrics: noMatch` (Face ID or Touch ID on iOS, a fingerprint on an Android emulator. Set it up before the app checks for it; on Android that takes about half a minute and sets the PIN 1234. After `noMatch`, iOS asks whether to try again: `tap: Try Face ID Again` or `tap: Cancel`) |
| `language` | `language: id-ID` (apps from the next `launch` on; Android needs version 13. In a browser before the first `open`) |
| `timezone` | `timezone: Asia/Jakarta` (the same way. On Android for the whole phone) |
| `clock` | `clock: 2026-12-31T23:59`, `clock: now`, `clock: { forward: 30m }` (browsers only: sets the time that pages see, to test a sale, a countdown or a date. It goes on from there, in the zone of the browser. `forward` lets time pass at once, as for a phone that slept, to test a session that expires; it needs a `clock` step before `open`. Servers and cookies keep the real time) |
| `push` | `push: Your order is on its way`, `push: { title: Order, body: On its way, data: { order: 7 }, app: com.example.myapp }` (iOS: sends a push notification, by default to the app launched last) |
| `sms` | `sms: Your code is 123456`, `sms: { text: Your code is 123456, from: '+15551234567' }` (Android emulators: a text message arrives, to test sign-in codes that an app reads by itself. A step after it can also type the code) |
| `scrollTo` | `scrollTo: Terms`, `scrollTo: { id: terms, direction: down }`, `scrollTo: { text: Indonesia, in: { id: countries } }` (swipes until it shows or the end. In a browser it then looks in every list and above as well, also in long lists that hold only the rows in sight; `in` scrolls one list instead of the middle of the screen, and also takes a text in that list, or `x` and `y`) |
| `location` | `location: { latitude: -6.2, longitude: 106.8 }` (where the phone or browser says it is. Pages may use it from then on; an app still needs its permission) |
| `back`, `home` | `back` (in a browser, it also closes a new tab that has no page before this one) |
| `wait` | `wait: 500` (milliseconds), `wait: 2s` |
| `waitFor`, `assertVisible`, `assertNotVisible` | `assertVisible: Welcome`, `assertVisible: { text: Newsletter, state: checked }` (`waitFor` and `assertVisible`: waits until the control is `checked`, `not checked`, `selected`, `not selected`, `disabled` or `enabled`. iOS says `selected` and `not selected` of tabs only. It does not say which radio button of a web page is chosen. In browsers also `partly checked`, `pressed`, `not pressed`, `expanded` or `collapsed`, and the current page in a menu is `selected` if it has `aria-current`, or if it is the only button or link of its row with a class such as `active`, `selected` or `current`, as many tabs are), `assertVisible: { id: result, count: 3 }` or `{ matches: 'Order #\d+', count: 3 }` (exactly so many show on the screen; what is further down does not count) |
| `assertAddress` | `assertAddress: /thanks` (browsers only: waits until the address of the page holds this text, to check where a sign-in or a payment leads) |
| `assertSent` | `assertSent: /api/cart`, `assertSent: { address: /api/cart, method: POST, contains: { quantity: 2 } }` (browsers only: waits until the page sent a request to an address that holds this text, to check an order, a form or analytics. `contains` is a text that was sent, or fields with their values; other fields may be there too. Requests since the start count, each for one `assertSent`. Together with `mock`, no server is needed) |
| `assertCopied` | `assertCopied: SAVE20` (waits until the copied text holds this, to check a "Copy" button) |
| `assertShared` | `assertShared: https://shop.example/tea` (browsers on a phone or a tablet only: waits until a "Share" button gave the phone this title, text, address or file name to share) |
| `assertNoErrors` | `assertNoErrors`, `assertNoErrors: { except: analytics.example }` (browsers only: fails if a script broke, the page logged an error or a request failed since the start or the last `assertNoErrors`; `except` passes over errors that hold a text, or one of a list; answers of `mock` do not count) |
| `assertLabels` | `assertLabels`, `assertLabels: { except: chat-widget }` (fails if a button, link or field has no name that a screen reader could say, such as a cart icon without a label, and lists each with its place. In a browser it checks the whole page, in an app what shows, without web pages inside it. On Android, empty text fields are not checked. `except` passes over lines that hold a text, or one of a list) |
| `compare` | `compare: shots/home.png`, `compare: { file: shots/home.png, allow: 0.5 }` (compares the screen with a picture you saved, and says where it differs, to notice when a change breaks the layout. Without that picture the step fails, and its screenshot in the report is the one to save. It waits up to 10 seconds, or a `timeout`, for the screen to come to rest. `allow` is the percentage of the screen that may differ; default 0.01. With several devices, write `compare: 'shots/{device}.png'`: each then has a picture of its own, such as `shots/Pixel-9.png`. On a phone the status bar shows 9:41 and a full battery from then on. Take the picture where the flow runs later: another device or computer draws letters a little differently) |
| `dialog` | `dialog: accept` (browsers only: how to answer `alert`, `confirm` and `prompt` from here on; default `dismiss`) |
| `remember` | `remember: { matches: 'Order #(\d+)', as: order }`, `remember: { id: total, as: total }` (reads a text from the screen. Every later step can use it, such as `assertVisible: Your order ${order}` or `type: ${order}`. Brackets in `matches` pick a part of the text) |
| `screenshot`, `tree` | `screenshot: home` |
| `logs` | `logs`, `logs: com.example.myapp` (iOS and Android: the last 100 lines that the app logged; on iOS, only of the app launched last) |

Taps wait up to 15 seconds for their target, or 2 minutes on iOS. A flow stops at the first step that fails, and always saves the final screen. Steps that take a `timeout` accept up to 600000 milliseconds, or seconds such as `30s`.

In a browser, a step also notes what a screenshot does not show: dialogs and how they were answered, errors in the page or its console, downloads, a page that asks for a file or loads itself again, and requests that failed, such as `POST https://example.com/api/save answered 500`. What follows `?` in an address is left out.

Of a title and a button with the same words, a tap takes the button. A tap in a browser waits for a disabled button, also one that a style or `inert` switches off, and fails if it stays disabled. One that only says so (`aria-disabled`) gets 2 seconds, and is tapped then anyway. A `tree` shows what is `checked`, `selected`, `expanded` or `disabled`.

A tap picks the whole label before part of one, then what nothing covers, then a field before the text that names it, then the smallest. If the screen shows the same label twice, add `exact: true`: the tap then needs one clear match with the same capital letters, and otherwise fails with the position of each match.

Check a flow without starting anything:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 validate flow.yaml
```

`validate`, `run`, `cloud` and `setup` also read a flow from standard input, with `-` in place of the file. `--help` after a command shows its options and examples.

## Run your Maestro tests

Files written for [Maestro](https://maestro.dev) run as they are, on this machine or on GitHub's free ones:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 validate .maestro/login.yaml
npx -y github:delfrinandopranata/open-simulator#v1 cloud .maestro/login.yaml --target ios --app MyApp.zip
```

An `appId` means Android unless you pass `--target ios`, and a `url` means a browser. `runFlow` with `file`, `when` and `env`, `repeat` with `times`, `retry`, `scrollUntilVisible`, `extendedWaitUntil`, `index`, `childOf`, `containsChild`, `containsDescendants`, `above`, `below`, `leftOf`, `rightOf`, patterns for ids and points in percent all work. For a password, leave `${PASSWORD}` in `inputText` without a value under `env`, and it types the [secret](#keep-passwords-out-of-reports) `password`.

JavaScript, the steps with AI and a few others do not work here. `validate` names the first such command before anything starts. `containsChild` also finds what lies deeper inside. A `swipe` with `start` and `end` goes from there in that direction, with a length of its own.

## Test your own Android app

```yaml
target: android
steps:
  - install: { path: app/build/outputs/apk/debug/app-debug.apk, grant: false }
  - launch: com.example.myapp
  - tap: Take a photo
  - tap: While using the app
  - open: myapp://cart/7
  - waitFor: Your cart
  - rotate: landscape
  - assertVisible: Your cart
  - logs
```

If the app crashes, the step fails with the exception and the lines where it happened, even if the tap itself worked. `install` prints the name of a new app, for the `launch` step. By default it grants every permission, so no prompt gets in the way; `grant: false` shows them. `open` with an `app` tests an `https` link before Android has verified your domain.

Run several flows with one command:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flows
```

`flows` is a folder of `.yaml`, `.yml` or `.json` files; you can also list the files. All of them are checked before the first one starts. Each gets a new simulator and its own folder in `open-simulator-out`, where `index.html` shows them all, and a flow that fails, or whose simulator does not start, does not stop the next. `validate` takes several flows too, and `flow: flows` works in the GitHub action below.

Steps that several flows share, such as signing in, can stand in a file of their own:

```yaml
target: browser
steps:
  - run: shared/login.yaml
  - tap: My orders
```

`run` puts the steps of that file in its place, and counts from the folder where you start the command. Keep such files outside `flows`, or they run on their own as well.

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

`retry` runs a group of steps again from its first one when one of them fails, here up to twice. The report shows every try, and a crash of the app still fails the flow:

```yaml
steps:
  - run:
      retry: 2
      steps:
        - tap: Refresh
        - assertVisible: Up to date
```

Run a flow on several devices, to find a layout that breaks on one of them:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flow.yaml --device "iPhone 17, Pixel 9, Desktop Chrome"
```

It runs on one after the other, each with its own report, and `open-simulator-out/index.html` shows the final screens together. A flow can also name them itself, with `device: [iPhone 17, Pixel 9]`, and the action below takes the same text as `device`. `setup` with the same device names installs every browser they need. The `cloud` command takes one device; start one run for each with `--no-wait`.

## Private repositories

GitHub charges for its own machines in a private repository, but [not for yours](https://docs.github.com/en/billing/concepts/product-billing/github-actions). Connect a computer once, and your agents can use it from anywhere, without a charge:

1. Open **Settings > Actions > Runners > New self-hosted runner** in the private repository, and follow GitHub's steps on the computer. A Mac with Xcode runs iPhones; a Mac or a Linux machine with the Android SDK and `ANDROID_HOME` runs Android. It also needs Node.js 20 or newer, `jq`, `gh`, and [Homebrew](https://brew.sh) for iPhones.
2. Run `npx -y github:delfrinandopranata/open-simulator#v1 init --upgrade` in the repository, then commit and push the workflow to the default branch.
3. Add `--runner self-hosted`:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 cloud https://example.com --target ios --runner self-hosted
```

Over MCP, pass `runner: self-hosted` to `simulator_cloud_run`. The computer has to be on, with its runner started. Everybody who can push to the repository can run code on it, so do this only where you trust them all. open-simulator refuses it for a public repository, where GitHub's machines are free anyway.

On that computer itself, `run` needs no repository and no runner at all.

## Test your own iOS app

Build it for the simulator, for example with `xcodebuild -sdk iphonesimulator` or the [steps for Expo and Flutter](docs/build-your-app.md), and pass the `.app` folder or a zip of it to `install`. A crash fails the step here too, with what the app said last, such as `Fatal error: no user`.

An iOS app asks for its permissions, as on a user's iPhone. `install: { path: build/MyApp.app, grant: true }` gives it contacts, photos, location, the microphone and the others that Apple's simulator can grant. Notifications are not among them: tap `Allow` when the app asks, before a `push` step. `fresh: true` takes them back.

iOS keeps what an app saved in the keychain, also after `fresh: true`.

## Keep passwords out of reports

- What a flow types shows as `•••` in reports, logs, job summaries and MCP results. Add `reveal: true` to a step to show it. Screenshots still show whatever your app displays.
- For a password, use `type: { secret: login_password }`. It types the environment variable `OPEN_SIMULATOR_SECRET_LOGIN_PASSWORD`, so the value is never in the flow. Only variables with that prefix can be typed. `open` takes a `secret` too, for a site behind a browser password, and so do `cookie` and `localStorage`, for the token of a session.
- After a secret is typed, screenshots and screen text are left out until the simulator stops, because the app might show it. If your app hides it, add `reveal: true` to that step to keep them.
- In the cloud, add the variable to the `run` job of `.github/workflows/open-simulator.yml` from a repository secret. The file has a comment that shows how.
- **Everything else in a public repository is public.** Anyone can read the steps in the run's log, the report with its screenshots, page errors, crashes and app logs, and the request that `--push` commits, which stays in the history of your branch. Literal text in a `type` step is part of the steps.

## Exit codes

`0` passed, `1` the flow failed, `2` the request is wrong, `3` this machine cannot run it, `4` GitHub or its report failed, `5` the cloud run has not finished, `130` cancelled. Add `--json` to `run`, `cloud`, `result`, `validate` or `doctor` for one JSON answer on standard output.

## Use it as a test in GitHub Actions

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

| Input | What it takes |
|---|---|
| `target` | `ios`, `android` or `browser`. iOS needs a Mac, such as `runs-on: macos-26-intel` |
| `flow` | A flow file, a folder of them, or the steps themselves |
| `device` | A device name, or several with commas between them |
| `engine` | `chromium`, `webkit` or `firefox` (browser only) |
| `app` | An `.apk`, `.app` or zipped `.app` to install first |
| `artifact` | The name of the uploaded report. Default: `open-simulator` |
| `retention-days` | How long GitHub keeps the report. Default: the setting of your repository |
| `all-services` | `true` starts an iPhone with all its services, which is slower. Default: `false` |
| `allow-paid` | `true` also runs on GitHub's machines in a private repository, which GitHub charges for. Your own computer needs no `true`. Default: `false` |

## Limits

- Cloud runs start fresh each time. In our tests a browser took under 2 minutes, Android about 3 and iOS 5 to 13. Every report says where the time went. There is no live remote screen: [GitHub's terms](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features) forbid using its machines as a remote desktop, or for work unrelated to the repository.
- On GitHub's machines the iPhone starts without services that apps rarely need, such as Siri, widgets, Spotlight and push notifications, because they keep its processors busy for minutes. The `push` step works without them. To test with them, add `all-services: 'true'` to the inputs of the action in your workflow.
- iOS apps must be built for the simulator. App Store files do not run there.
- iOS cloud runs use an Intel Mac, because GitHub's free Apple silicon Macs often have a very long queue. An app built only for Apple silicon needs `--runner macos-latest`.
- Android always starts a new emulator and removes it afterwards. To use an emulator that is already running, pass `--serial emulator-5554`. A real phone also needs `--allow-physical`, because flows can change what is on it; its animation settings are put back at the end.
- `--runner` takes GitHub's free standard machines, and `self-hosted` in a [private repository](#private-repositories). Anything else needs `--allow-paid`.
- Letters that an English keyboard lacks, such as `é`, `中文` or emoji, are pasted into the field on Android and iOS. After a word, iOS puts a space in front of pasted text. A real Android phone cannot do that, and an emulator you started yourself needs `-grpc 8554 -grpc-use-token`.
- On iOS, apps get text as the flow types it: the keyboard corrects no words, capital letters, quotes or dashes. For Safari and apps opened with `open`, this is a setting of the simulator that is put back at the end, and one that was running before keeps the iPhone's corrections until it starts again.
- On phones in Firefox and Safari's engine, `doubleTap` double-clicks with a mouse, which a page that listens to touches only does not notice.
- On iOS, web pages inside apps, the share sheet, the photo picker and the Face ID question come from other processes. They are read point by point, which takes some seconds on a free cloud Mac and can miss a short line of text that stands alone.
- Android's own `uiautomator dump` leaves out the labels of fields in Flutter apps. So open-simulator describes an Android screen with a small [reader of its own](test/android/reader), which finds them: `type: { text: Ann, into: Name }`. In other apps, a field that has something in it is found by its hint as well. The reader is one file in `/data/local/tmp`; nothing is installed, and on a real phone the file is removed at the end.
- `zoom` and `assertCopied` need an Android emulator that open-simulator started, or one started with `-grpc 8554 -grpc-use-token`. A real Android phone cannot do them.
- After `zoom: in`, a page in a browser is larger than the screen, and `tree` lists only what still shows. Use `swipe` to move over it, or `zoom: out` first.
- A web app made with Flutter paints itself into a picture. In a browser, open-simulator switches on the description that Flutter keeps for screen readers, so steps find what it names. A widget without a label for them stays out of sight, and a slider counts in percent. A wheel takes the word or number to turn to, by the one it stands at: `type: { text: March, into: May }`. What the app itself fills into a field shows only once the field is tapped, and some search boxes take one `type` only, because Flutter switches them off after it. In a Flutter app, `Semantics(identifier: 'pay')` gives a button the id `pay`.
- Lists, sliders, switches and dates that a component kit draws itself work like the browser's own. We tried kits such as MUI, Ant Design, Mantine, Chakra UI, Radix, HeroUI, Ark UI, Angular Material, Vuetify, PrimeVue, PrimeReact, Element Plus, Naive UI, Vuestic, Web Awesome, Fluent UI, Carbon, Blueprint, PatternFly, Headless UI, Base UI, Ionic, Ant Design Mobile, Vant, Quasar, Bootstrap, Materialize, jQuery UI, Flowbite, Reka UI, Bits UI, SAP's UI5, Syncfusion and Semi Design, and whole apps such as JupyterLab, Node-RED, Directus, MLflow, marimo, Wagtail, Label Studio, Strapi, Home Assistant, Dagster, Prefect, Airflow, pgAdmin, Django's admin (plain and with Unfold), React Admin, Keystone, Payload, Excalidraw, tldraw, changedetection.io, Swagger UI, TiddlyWiki and Actual Budget. Of what pages are often built with, we tried React Flow, Leaflet, ECharts (drawn as SVG), Monaco, FullCalendar, dnd-kit, SortableJS, Swiper, Embla, Vaul, cmdk, AG Grid, Tabulator, FilePond, Uppy, Dropzone, PhotoSwipe, driver.js, intl-tel-input, flatpickr, IMask, Choices, Tom Select, Cropper, React DayPicker, React Big Calendar and Video.js. A list for several choices, or a calendar, that stays open over the next target is closed by a tap on an empty place beside it, and the step says so. So is an open menu that takes all taps from the page, as in Radix, shadcn/ui and Headless UI. `select` does the same for the list of the choice before. Text editors such as TipTap, Quill, TinyMCE, CKEditor 5, Trix and EasyMDE take text by the words above their buttons. Stars of a rating are found as `4 of 5` or `4 stars` where the kit marks them, and a rating that is a slider takes `type: { into: Stars, text: '4' }`. Where a page loses or shuffles the first letters typed into an empty field, `type` clears it and types once more. Where a kit says nowhere which tab or panel is open, as in Naive UI, check for its content instead of its `state`.
- Apps made with Python tools work like other pages in a browser. We tried Streamlit, Gradio, Dash, NiceGUI, Shiny, Panel, marimo, JupyterLab, Reflex, Mesop and Chainlit. Some take a value only once its field is closed, as Dash does with the number beside a slider: put `key: tab` after the `type` step. Streamlit takes a new date, time or color only once its field is closed, so put `key: escape` after a date or a color, and `key: tab` after a time. Its tables are painted into a picture, and in a browser their cells are found all the same: `tap: { text: 'false', inside: Ben }` ticks a box in the row of Ben, and `doubleTap: Ann` opens a cell, so that `type: "Zoe\n"` changes it. The same goes for other pages with a Glide Data Grid. Any other `canvas` can only be tapped by `x` and `y`.
- `longPress` holds a finger down on Android, iOS and phones in Chromium. Other browsers hold the mouse button, which a page that listens to touches only does not notice. On a phone, no tap follows in any of them.
- WebKit on Linux shares Safari's engine, but it is not iOS Safari. Use `--target ios` for that.

## If something fails

| Message | What to do |
|---|---|
| `... not on screen after 15s. Visible: ...` | Compare with the visible texts. Fix the text, put a `scrollTo` step first if it is further down, or raise the step's `timeout` if the app is slow. On Android, the message says when the open keyboard takes up a part of the screen: a `back` step closes it |
| `... not found after 4 swipes, at the end` | Fix the text, or set `direction: down` to look above |
| `... matches 2 elements` | Add an `id`, or tap by `x` and `y` |
| `... is outside the screen` | Take `x` and `y` from `tree`. Saved phone screenshots can have 2 or 3 pixels per position |
| `... crashed:` and an exception | Fix the first line that names your own code. Add a `logs` step before the one that fails to see more |
| `no app here opens this link` | Check the link and the app's intent filter, or name the app with `open: { url, app }` |
| `... is disabled` | Do first what the app needs, such as filling in a field, or raise the step's `timeout`. In a browser the message says when another one of that name is further down, such as in a dialog that scrolls: put a `scrollTo` step first |
| `another run (process ...) is writing its report to ...` | Give each run that goes at the same time a folder of its own with `--out` |
| `... is covered by ...` | Close what covers it, or wait for it with `waitFor` first. A bar that stays at the edge of a web page needs nothing: the page is scrolled until the element is free. In an app, `scrollTo` brings it out |
| `... is private, so GitHub would charge for this run` | [Use your own computer](#private-repositories), which is free |
| `waiting for your own computer` | Turn it on and start its GitHub runner |
| `... is not a free standard GitHub machine` | Pick one of the listed machines |
| `chromium is not installed` | Run `npx -y github:delfrinandopranata/open-simulator#v1 setup chromium` |
| `this machine has no /dev/kvm` | Use the `cloud` command for Android, or `simulator_cloud_run` over MCP |
| `this GitHub sign-in may not start workflows` | Add `--push` on a branch of your own |
| `... has no open-simulator.yml, so a push would start nothing` | Run `open-simulator init` and commit the file on that branch |
| `the flow never ran, because the step "..." failed` | Fix that step in `.github/workflows/open-simulator.yml`. The message has what it said |
| `the cloud report cannot be trusted` | Start the run again. If it repeats, [open an issue](https://github.com/delfrinandopranata/open-simulator/issues) |

`npx -y github:delfrinandopranata/open-simulator#v1 doctor` shows what your machine can run.

## Support the project

open-simulator is free and stays free. If it saves you a paid device service, you can [sponsor its development](https://github.com/sponsors/delfrinandopranata).

## Develop

```bash
npm install
node bin/open-simulator.js setup chromium
npm test
```

CI also runs [the example flows](examples) on an Android emulator and three browser engines. The iOS simulator has a workflow of its own, because it is much slower. Its failures are visible but do not block a release.

Read [how to contribute](CONTRIBUTING.md) before you open a pull request, and the [code of conduct](CODE_OF_CONDUCT.md). The [roadmap](ROADMAP.md) shows what may come next. The [policies](docs/policies.md) say what happens with your data, and [security problems](SECURITY.md) are reported in private.

The project tests, repairs and releases itself every day at no cost. [How that works](docs/maintenance.md), and how to pause it.

iOS control uses [AXe](https://github.com/cameroncooke/AXe) (GPL-3.0), installed separately. Browsers use [Playwright](https://playwright.dev). open-simulator is [MIT licensed](LICENSE).
