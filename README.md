# open-simulator

[![Newest version](https://img.shields.io/github/v/release/delfrinandopranata/open-simulator?label=version)](https://github.com/delfrinandopranata/open-simulator/releases/latest)
[![Release](https://github.com/delfrinandopranata/open-simulator/actions/workflows/release.yml/badge.svg?branch=main)](https://github.com/delfrinandopranata/open-simulator/actions/workflows/release.yml)
[![iOS](https://github.com/delfrinandopranata/open-simulator/actions/workflows/ios.yml/badge.svg?branch=main)](https://github.com/delfrinandopranata/open-simulator/actions/workflows/ios.yml)
[![Maintenance](https://github.com/delfrinandopranata/open-simulator/actions/workflows/maintain.yml/badge.svg?branch=main)](https://github.com/delfrinandopranata/open-simulator/actions/workflows/maintain.yml)
[![CodeQL](https://github.com/delfrinandopranata/open-simulator/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/delfrinandopranata/open-simulator/actions/workflows/github-code-scanning/codeql)
[![Website](https://img.shields.io/website?url=https%3A%2F%2Fsimulator.delfrinando.workers.dev)](https://simulator.delfrinando.workers.dev)

[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![On GitHub Marketplace](https://img.shields.io/badge/GitHub_Marketplace-listed-blue)](https://github.com/marketplace/actions/open-simulator)
[![Container image](https://img.shields.io/badge/container-ghcr.io-blue)](https://github.com/delfrinandopranata/open-simulator/pkgs/container/open-simulator)
[![Node.js 20.3 or later](https://img.shields.io/badge/Node.js-20.3_or_later-blue)](https://nodejs.org)
[![Listed in the MCP Registry](https://img.shields.io/badge/MCP_Registry-listed-blue)](https://registry.modelcontextprotocol.io/?q=open-simulator)
[![Conventional Commits 1.0.0](https://img.shields.io/badge/Conventional_Commits-1.0.0-blue)](https://www.conventionalcommits.org/en/v1.0.0/)
[![Semantic Versioning 2.0.0](https://img.shields.io/badge/SemVer-2.0.0-blue)](https://semver.org)
[![Contributor Covenant 3.0](https://img.shields.io/badge/Contributor_Covenant-3.0-blue)](CODE_OF_CONDUCT.md)
[![Pull requests welcome](https://img.shields.io/badge/pull_requests-welcome-brightgreen)](CONTRIBUTING.md)
[![Sponsor](https://img.shields.io/badge/sponsor-GitHub-ea4aaa)](https://github.com/sponsors/delfrinandopranata)

Free iOS, Android and browser simulators for you and your coding agent. Your agent opens your app, taps, types, reads the screen and gets screenshots back.

<p>
  <img src="docs/images/demo.gif" alt="A flow of taps runs on an iPhone 17 Pro simulator, then on an Android emulator" width="100%">
</p>

These are screenshots of two real runs on GitHub's free machines. The waiting time is left out.

- **Works with** Claude Code, Codex, Gemini CLI, Cursor, VS Code, GitHub Copilot and any other MCP client, or from your own terminal.
- **Costs nothing.** Browsers run where your agent runs. iOS and Android run on the free machines that GitHub gives your public repository.
- **No account and no server of ours.** Everything stays between you and GitHub.

[Try it](#try-it) · [Connect your agent](#connect-your-agent) · [What you can test](#what-you-can-test) · [Documentation](docs/README.md) · [Contribute](#contribute)

## Try it

You need [Node.js](https://nodejs.org) 20.3 or later and git. This runs the example that comes with it on a phone-sized Chrome:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 setup chromium
npx -y github:delfrinandopranata/open-simulator#v1 demo
```

The last lines say `✅ Passed`, and `open-simulator-out/index.html` shows each step with the screenshot. Once it is installed, `demo` needs no internet and no files of yours.

Then take your own page, by its address or as an `.html` file:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run localhost:3000 --device "Pixel 7"
```

To tap, type and check something, give it steps:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run '[{"open":"localhost:3000"},{"tap":"Log in"},{"assertVisible":"Welcome"}]' --device "Pixel 7"
```

Skip the first command if Chrome is already installed. A Chromium that came with your agent's container is found too, and `OPEN_SIMULATOR_BROWSER_PATH` can point to one in another place.

Did it work for you? [Star it on GitHub](https://github.com/delfrinandopranata/open-simulator), so that others find it too.

New to this? [Your first flow](docs/tutorials/first-flow.md) is a lesson of about ten minutes, in which you find a mistake on a page and repair it.

## A short command: opensim

Install it once, and `opensim` works in every folder:

```bash
npm install -g github:delfrinandopranata/open-simulator#v1
opensim demo
opensim list-devices
opensim --use iphone-17-pro
opensim run localhost:3000
```

[Choose a device](docs/how-to/choose-a-device.md) says what `--use` changes, and how to get the real simulator instead of a browser.

With Docker, nothing else has to be installed:

```bash
docker run --rm -v "$PWD:/work" --user "$(id -u):$(id -g)" ghcr.io/delfrinandopranata/open-simulator run flow.yaml
```

[Run it with Docker](docs/how-to/run-with-docker.md) also shows the image as an MCP server. It runs browsers, not iOS or Android.

## Connect your agent

**Claude Code**

```bash
claude mcp add open-simulator -- npx -y github:delfrinandopranata/open-simulator#v1 mcp
```

**Cursor and other MCP clients**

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

[Codex, Gemini CLI, VS Code, Claude Desktop, GitHub Copilot and agents without MCP](docs/how-to/connect-your-agent.md) take one step as well.

Then ask your agent something like:

> Start a browser simulator as an iPhone 15, open http://localhost:3000, sign up with a test address, and show me every screen that looks wrong.

The server is also listed, with a check of its security, on [mcprush](https://mcprush.com/delfrinandopranata/open-simulator-mcp):

[![Open Simulator MCP server](https://mcprush.com/badge/open-simulator-mcp/card.svg)](https://mcprush.com/to/open-simulator-mcp?ref=badge)

## What you can test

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

A flow is a list of such steps. Your agent writes them for you, or you do.

| To check | Steps such as |
|---|---|
| What a person does | `tap`, `type`, `select`, `swipe`, `drag`, `zoom`, `upload` |
| What shows, and what was sent | `assertVisible`, `assertAddress`, `assertSent`, `assertNoErrors`, `compare` with a saved picture |
| Impatient people | `doubleTap` on "Pay", then `assertSent` with `count: 1`, to find orders that go out twice |
| What happens when the server fails | `assertHandlesErrors` lets each request for data fail once, to find pages that stay empty, load forever or say nothing. With `tap: Send` it finds forms that lose what people typed when sending fails, and `answer: none` does the same for a lost connection |
| Whether people see only what is theirs | `assertPrivate: Order 1042` asks your server for that text as another person of the flow and as somebody who is not signed in, to find orders that open for everybody who knows the address |
| Whether people change only what is theirs | `assertForbids: [{ tap: Delete }]` sends your server the same as another person of the flow, as somebody who is not signed in and as another site could, before the right person does it, to find what only a hidden button protects |
| Whether signing in leads on | `assertSignsIn` opens a page without a session, signs in with your steps, and tells if people land elsewhere, or if the sign-in page sends them to a foreign site that somebody put into its address |
| Whether signing out really does | `assertSignsOut` signs out with your steps, then finds private data that Back still shows, a session that the server still accepts, or a key that stays in the browser |
| Whether people stay signed in | `assertRenews` opens the page with a key that is over, and tells if the page gets no new one, asks for several at once, or loses what it was loading |
| Whether a second open tab keeps up | `assertOtherTab` does your steps in one tab, such as signing out or filling the cart, and tells what a second tab still shows when somebody comes back to it |
| Whether a list is up to date after a change | `assertFresh` does your steps, such as deleting an order and going back to the list, and tells what the page still shows although a reload would not |
| Whether an open tab survives a release | `assertNewVersion: [{ tap: Reports }]` does your steps while the old files of the app are gone, and tells if people then see an empty page or nothing at all |
| Whether it works on older phones | `assertOldBrowser` opens the page without what scripts and styles cannot use on an iPhone that stays at iOS 16, or in Chrome 109 on Windows 7, and names the function that is missing or the color that turns white on white |
| Whether a page works without storage | `assertWorksWithoutStorage: [{ tap: Add to cart }]` does your steps while `localStorage` is blocked and while it is full, and tells if the page stays white |
| Whether a page survives translation by the browser | `assertBrowserTranslates: [{ tap: Add to cart }]` does your steps while the page is translated as Chrome does it, and tells if the app breaks or shows an old number |
| Whether a page works with an ad blocker | `assertAdBlocker: [{ tap: Sign up }]` does your steps while trackers and ads are stopped, and tells if a button then does nothing because it waits for one |
| Whether the page rests when nobody looks | `assertRests` puts the page in the background for 10 minutes, which pass in seconds, and tells what it goes on asking your server for |
| Whether the page lets a broken server recover | `assertBacksOff` takes the server away for 5 minutes, which pass in seconds, and tells if the page floods it with requests |
| Whether it can do without its fonts | `assertFonts` opens the page while its fonts are on their way and again without them, and names the texts that do not show and the icons that turn into words or boxes |
| Whether an early tap or text gets lost | `assertHydrates` types while the scripts of a page are late, as on a slow connection, and tells what is lost, whether a password lands in the address, and where the page of the scripts differs from what the server sent |
| Whether people get past a map or a frame | `assertScrolls` pulls with a finger, or turns the wheel, over each large map, frame and box, and tells where the page stands still |
| Whether people can copy an order number or a code | `assertSelectable` copies the numbers, codes and texts of the page, and tells which cannot be selected, and which bring line numbers, unseen signs or an advertisement along |
| Whether phone numbers and mail addresses work | `assertContacts` finds links that call another number than they show, numbers that nobody can reach, and those left over from a template |
| Whether people see that something happens | `assertBusy` taps a button while the server takes 3 seconds, and tells if nothing on the page shows that it is at work |
| Whether Safari blocks a pop-up | `assertNotBlocked: Pay with PayPal` taps while the server answers late, and tells if the page opens its window, copies or shares only then, which browsers allow only right after a tap |
| Whether people can say no | `assertTakesNo: Near me` refuses the location, camera, microphone, passkey or notifications that a tap asks for, and tells if the page says nothing, hangs, or leaves its switch on |
| Whether the Enter key sends a form | `assertEnter` presses it in every field, and tells if nothing happens, if it presses another button such as "Show password", or sends twice |
| Whether people get to the end of a page | `assertReaches` goes there again and again, and tells if a list that loads more by itself pushes the footer away, or if a bar lies over it |
| Whether people can drag files onto a page | `assertDrops` drags one over the area, and tells if nothing shows it, if the browser opens a file that falls beside it, or if there is no other way |
| Whether a page bears thousands of entries | `assertCopes: many` lets its lists grow to 2000 entries, and tells if the page breaks or stands still |
| Whether people arrive on the next page | `assertArrives` taps a link of an app and tells if the new page starts in its middle, keeps the old title or is not heard by screen readers |
| Whether it fits on Windows | `assertScrollbars` opens the page with scrollbars that take room, and names what makes it slide sideways and the boxes with an empty bar |
| Whether a stray key does harm | `assertShortcuts` presses single letters and tells which ones do something, also while somebody types or copies |
| Whether the page asks too often | `assertAsksOnce` finds data that is asked for twice, and lists that send a request for each of their entries |
| Whether the page copes with other data | `assertCopes` opens it again with empty lists, very long names and a single entry, to find pages that break, run over their edge, do not say that there is nothing or count "1 items" |
| What people see while it loads | `assertLoading` holds the data back for 4 seconds, to find pages that say "No orders yet" although the answer is still on the way, or that show no sign that something is coming |
| Whether videos play for everybody | `assertPlays` starts each video and sound of the page for a moment, and tells if its file is gone, if nothing starts it, or if it has sound and no captions |
| Bad days | `reload` the page, `network: offline` or `slow`, `mock` an error of the server, with `times: 1` to see whether a second try works, `socket` with `closed` for a chat that loses its connection, `launch` with `fresh`, as on the first day, `call: ring`, `battery: 5%`, `background` with `ended`, as when the phone needs the memory |
| Mails that the app sends | [`mail`](docs/how-to/test-mails.md) takes them without a mail service, `openMail` shows one, and the flow taps "Confirm" or reads the code |
| Whether phones can scan a QR code | [`assertQr: https://example.com/tickets/`](docs/how-to/test-a-qr-code.md) reads the code on the screen, and tells if it holds something else, lies light on dark, has no free edge or is too fine |
| Whether mails arrive as they should | `assertMailReads` finds "Hello undefined", links without a site, pictures and styles that Gmail or Outlook leaves out, and mails that are wider than a phone |
| Whether sign-in links survive a mail scanner | `assertMailLink: Sign in` opens a link of the mail as the security programs of companies do, then taps it, and tells if it was used up by then |
| Your app on this computer | [`--start "npm run dev"`](docs/how-to/start-your-server.md) starts your server, waits until it answers, and stops it after the run |
| A preview or staging site | [`--base-url https://preview.example.com`](docs/how-to/test-a-preview.md) runs the same flows there |
| How it looks | [`compare`](docs/how-to/compare-with-saved-pictures.md) finds what a change did to the layout and marks it in the picture. `--update-pictures` saves the new look |
| A whole project | [`open-simulator.yaml`](docs/how-to/save-settings.md) holds the flows and options, so that `run` alone starts the server and runs all of them |
| The same start every time | [`request`](docs/how-to/prepare-data.md) asks your server to reset its data or to make an order, and later steps use its number |
| A two-step sign-in | [`codeFrom`](docs/how-to/pass-a-two-step-sign-in.md) types the code that an authenticator app would show, in a browser, on Android and on iOS |
| One sign-in for many flows | [`saveSession`](docs/how-to/sign-in-once.md) keeps it on your computer, outside the project and the report, and `useSession` starts the next flows signed in |
| A session that runs out | `forget: cookies` ends the sign-in while a form is open, to see whether the app asks for it again and keeps what was written |
| Several people at once | [`person`](docs/how-to/test-with-several-people.md) lets Ada write and Ben read in one flow, each signed in on their own, for chats, shared lists, invitations and roles |
| Other people's phones | `appearance: dark`, `prefers: reduced motion`, `vision: no green`, `cpu: slow`, `textSize: largest`, `language`, `rotate`, `fold`, `location` |
| Many cases at once | [`run` with a list of values](docs/how-to/run-several-flows.md#run-steps-for-each-of-several-values) goes through every mistake that a form should notice |
| What belongs to the device | `biometrics`, `push`, `assertNotified`, `sms`, `camera`, `addMedia` |
| One page, in every respect | [`check`](docs/how-to/check-a-page.md) runs more than 20 checks at once, from speed and contrast to links, keys and printing |
| Everything, without writing a test | [`explore`](docs/how-to/explore-a-web-app.md) goes through a web app or a phone app by itself, lists what is broken, saves a flow that repeats each problem, and can fail for new ones only |
| A first test for a page | [`suggest`](docs/how-to/write-a-test-from-a-page.md) tries its search, tables, lists, dialogs and forms, says what does not work, and writes the flow |
| That a repair works | [`proof`](docs/how-to/prove-a-repair.md) puts the run that failed and the run that passes side by side, for a pull request |
| Whether Back leads back | `assertBack` for a list that starts at its top again, a filter that is empty, or a dialog that closes the whole app |
| Whether links work | `assertLinks` for links that lead to a missing page, a site that is gone, `localhost`, or a part that the page does not have |
| What people see at a wrong address | `assertNotFound` opens a page and an entry that do not exist, and tells if people get an empty page, an endless wait, no word about it or no way on, and if search engines keep it |
| Whether Google finds a page | `assertFindable` for a forgotten `noindex`, a `robots.txt` that keeps Google away, a wrong main address or a title that is still "Vite App" |
| Whether people can install a web app | `assertInstallable` for a manifest, a name, a start page and icons that phones accept |
| Whether a web app works without a network | `assertWorksOffline` for a page, a picture or a script that its service worker did not save |
| How a shared link looks | `assertPreview` for the title, description and picture that WhatsApp, Slack and others show of a page |
| How a page prints | `assertPrints` for invoices, tickets and recipes that lose half of their text on paper, or have the cookie banner on every sheet |
| Whether it is safe | `assertNoSecrets` for keys of Stripe, OpenAI, Supabase and others that a page or a phone app gives to everybody by mistake |
| Whether it respects a "No" | `assertNoTracking` for Google Analytics, Meta Pixel, Hotjar and others that start before a visitor agreed to cookies, or although they refused |
| Who listens in on a form | `assertNoSnooping` types a made-up mail address and password and sends nothing, and tells which other site has them already, as session recorders and ad pixels do |
| Whether the question about cookies works | `assertConsent` refuses and opens the page anew, then tells who follows the visitor all the same, if it asks again, if the page stays locked, and if it is harder to refuse than to agree |
| Whether it is quick | `assertFast` for pages that show late or jump while they load, also after `network: slow`, and for Android apps that start too slowly |
| Whether it is light | `assertLight` for pages that load too much, pictures far larger than they show, and text that travels without compression, and for files that a phone app holds twice |
| Whether a table of contents works | `assertJumps` follows the links to parts of the page, and tells if a fixed bar hides the heading, if the address of a part does not lead there, or if the keyboard goes on somewhere else |
| Whether fixed bars are in the way | `assertBars` tells if a bar at the bottom hides the last button of the page for good, or if bars take more than half of a phone held sideways |
| Whether the phone's address bar hides something | `assertFullHeight` finds the send button of a chat that is as high as `100vh`, and so lies under the edge while the browser shows its bar |
| Whether the camera or the home bar of a phone hides something | `assertNotch` gives a page with `viewport-fit=cover` the room that an iPhone has, upright and sideways, and finds the buttons and texts that lie under them |
| Whether entries open in a new tab | `assertNewTab: Green tea` opens an entry with Ctrl, as people do to compare several, and tells if it is no real link or leads somewhere else there |
| Whether people can give their real name | `assertNames` types O'Brien, José Núñez, a single name and addresses such as anna+shop@example.com, and tells what the form refuses or changes |
| Whether an amount may have a comma | `assertDecimals: Price` types 10,05 as well as 10.05, and tells if the page makes 1005 or NaN of it, or shows another total |
| Whether a chat works in Japanese and Chinese | `assertComposes: Message` writes a word as on such a keyboard, and tells if the Enter that only takes the word sends the half-written message |
| Whether its pictures look right | `assertPictures` for pictures that do not load, that are squeezed, or that look blurry |
| Whether it reacts quickly | `assertReacts` for taps and keys after which nothing happens for too long, with the script that is to blame, also after `cpu: slow` |
| Whether an app or a page forgets | `assertKeeps` for what somebody typed or ticked, once the phone was turned, a window was made narrow or Android ended the app in the background |
| Whether it stays quick | `assertNoLeak` for web and Android apps that keep more in memory each time a dialog or a screen opens |
| Whether a program's mistakes show | `assertCleanText` for "Hello undefined", `NaN`, `{{name}}` and "CafÃ©" |
| Whether forms are easy to fill in | `assertFields` for fields that make an iPhone zoom in, bring up the wrong keyboard, keep password managers out or refuse a paste |
| Whether it works in a contrast theme of Windows | `assertHighContrast` shows the page as Windows does it for people who need strong contrast, and tells which icons, switches, fields and focus marks are gone there |
| Whether it works from right to left | `assertRightToLeft` lays the page out as for Arabic or Hebrew, and tells what stays at its old side, touches or sticks out there, with the CSS that does it |
| Whether it is translated | `assertTranslated` switches the language, and lists the buttons, hints and sentences that stayed in the first one |
| Whether the language stays as chosen | `assertKeepsLanguage` switches it, and tells if people lose their page, or if the old language is back after a reload or behind a link |
| Whether a translation will fit | `assertRoom` makes all texts longer and spaces them wider, and lists those that are then cut off or lie over others |
| Whether everybody can use it | `assertLabels` and `assertScreenReader` for people who hear a page, `assertVoiceControl` for those who steer with their voice, `assertContrast` for words that are too pale, `assertLinksShow` for links that only their color tells from the text, `assertFits` for pages that scroll sideways or cut words off, `assertTapSize` for buttons too small for a finger, `assertKeyboard` for people without a mouse, also where a fixed bar hides what has the focus |
| Whether dialogs work for everybody | `assertDialog` opens one and tells if the keyboard gets lost behind it, the page scrolls under it, a button is off the screen or Escape does nothing |
| Whether a carousel works for everybody | `assertSlides: Next slide` turns it with the keyboard and a finger, and tells if it never stops by itself, if the page gets stuck on it, or if Tab leads to slides that nobody sees |
| Whether menus work for everybody | `assertMenu: More` opens and closes it, and tells if the keyboard cannot use it, if it goes off the screen, if it stays open, or if the focus gets lost |
| Whether tabs work, and keep what was typed | `assertTabs: Reviews` goes to that tab and back, and tells if typed text is gone then, if the keyboard cannot do it, or if screen readers do not hear which tab is open |
| Whether "select all" selects all | `assertSelectsAll` ticks the box at the top of a list, takes one entry out and in again, and tells if one is left out, if hidden ones are ticked too, or if "3 selected" is wrong |
| Whether scrolling buys something | `assertLetsGo` puts a finger on each button and slides it away, as people do to scroll, and tells which ones act all the same |
| Whether a switch tells the truth | `assertSwitch` turns a switch or a "Like" button with a finger and the keyboard, and tells if screen readers do not hear it, if it is back after a while, or if it shows "on" although the server refused |
| Whether + and - count right | `assertStepper` taps the + beside an amount quickly, goes down to the end and types an amount, and tells if taps get lost, if it goes below zero, or if somebody who types 3 gets 13 |
| Whether a countdown is right | `assertCountdown` watches "Send again in 30 s" or "Offer ends in 2:15", and tells if it falls behind while the phone is locked, goes below zero, or never lets people go on |
| Whether everybody can open an FAQ or a "Show more" | `assertExpands: Delivery` opens and closes it, and tells if the keyboard cannot, if screen readers do not hear it, if the text is cut off, or if Tab leads to what is closed |
| Whether tooltips and menus work for everybody | `assertHover: Products` points at it, and tells if what comes up closes on the way to it, goes off the screen, stays on Escape or never comes for people without a mouse |
| Whether forms say what is wrong | `assertExplains` sends a form that is filled in wrongly and tells if nobody sees or hears why, or if it is empty again |
| Whether messages reach everybody | `assertAnnounces: Add to cart` taps the button, and tells if screen readers do not say what comes up then, or if it is gone before people can read it or tap "Undo" |
| Whether people can type in peace | `assertTyping` types into every field and tells if the focus is gone after a letter, the cursor jumps to the end or letters get lost |
| Whether the limit of a text is fair | `assertLimits` fills fields over their limit and tells if text is cut off without a word, if "12/200" is wrong, or if an emoji is cut in half |
| Whether people can paste | `assertPastes` pastes into every field and tells if one refuses it, as some do with passwords, if only the first digit of a code arrives, or if a card number or an IBAN is cut off because of its spaces |
| Whether the eye in a password field works | `assertShowsPassword` shows and hides the password with a finger and the keyboard, and tells if that sends the form or if screen readers do not hear it |
| Whether a form takes what the browser fills in | `assertAutofills` fills in the address, the contact or the sign-in as Chrome does, types the same by hand, and tells where only the first loses a value, leaves the button off or ends in an error |
| Whether suggestions can be chosen | `assertPicks: { text: Bog, into: City }` types that, and tells if the arrow keys and Enter do not choose a suggestion, if Enter sends the form instead, or if the choice is gone in the next field |
| Whether tables sort correctly | `assertSorts` taps the head of a column and tells if 10 comes before 9, dates are sorted as text or small letters come after all capitals |
| Whether lists are complete | `assertPages` goes through a list with "Next", "Load more" or by scrolling, and tells if entries come twice, if some never show or if the last page leads nowhere |
| Whether a CSV or Excel export is complete | `assertExports: Export CSV` compares the file with the table on the page, and tells which rows or values are missing, which cells a comma tore apart, and what Excel would show wrong or run as a formula |
| Whether everybody can sort a list by hand | `assertReorders: { text: Milk, to: Bread }` drags an entry to another place, and tells if the keyboard cannot do it, if a finger on the list no longer scrolls the page, or if the old order is back after a reload |
| Whether date pickers give the right day | `assertCalendar: Arrival` picks a day, also as somebody in Kiribati or Samoa would, and tells if the field or the form then holds the day before, or if the keyboard cannot pick one |
| Whether everybody can move a slider | `assertRange: Price` moves the knob of a price filter or a volume, and tells if a finger, a tap or the keyboard cannot, if screen readers still hear the old value, or if its two knobs block each other |
| Whether totals are right | `assertAddsUp: { text: Total, of: Price }` adds up what stands in a cart, a table or an invoice, and tells how much the total is off |
| Whether filters are right | `assertFilters: { steps: [{ tap: Green }], shows: Green }` tells if entries show that do not fit the filter, or if fitting ones are gone |
| Whether people can share what they see | `assertShareable: [{ tap: Green }]` chooses a filter, opens the address in a fresh tab as a friend would, and tells if the filter is gone there |
| Whether the search finds everything | `assertSearch` searches in small letters, with a space after the word and without accents, for something that is not there and for a bracket, and tells what goes wrong |
| Whether a wrong clock breaks it | `assertWrongClock` opens the page on a device that is 3 hours behind and one that is ahead, and tells if a new message came "in 3 hours" or if people are signed out |
| Whether a date is the same everywhere | `assertSameDay` opens the page in three time zones and names birthdays, due dates and others that show a day too early |
| Whether nobody gets dizzy | `assertCalm` for carousels, decorations and videos that move on although a person asked their device for less motion |
| Whether a comment can carry a script | `assertEscapes` types a harmless tag and quotes, and tells if the page takes them for HTML or shows `&amp;` to people |
| Whether a form saves everything | `assertSaves: Save` taps the button, opens the page again and names each field that is empty or old again, although the page said "Saved" |
| Whether people lose what they typed | `assertUnsaved` reloads a page with a filled-in form, or leaves it as in `assertUnsaved: [{ tap: Home }]`, and tells if it neither asks nor has the texts again |
| Whether a session may end while somebody types | `assertExpires: Save` ends the session before the tap, and tells if the page says nothing about it or loses what was filled in |
| Whether a lost answer orders twice | `assertRetries: Place order` lets the server take the order, loses its answer on the way back, and sends it again as people do. It tells if that is not possible, if the error stays, or if there are two orders now |
| Whether a live page comes back | `assertReconnects: /live` cuts the WebSocket of a chat or a dashboard for 3 seconds, and tells if the page stays without it, asks without a pause, or misses what came meanwhile |
| Whether new entries leave readers in peace | `assertStaysPut` lets something new come while somebody reads further up or types, and tells if the list jumps, or the text or the cursor is lost |
| Whether two people can edit one thing | `assertNoOverwrite: Save` lets somebody else save another field while the form is open, and tells if this save wipes that out without a word |
| Whether deleting is safe, and works | `assertDeletes: { text: Delete, near: Green tea }` tells if one tap deletes at once without a question or an undo, and if the thing is there again when the page is opened anew |
| Whether Undo brings everything back | `assertUndoes: { text: Archive, near: Green tea }` in place of the tap on the button taps Undo after it, and tells if the entry does not come back in its old place, or is gone again when the page is opened anew |
| Whether a checkout keeps the answers when somebody goes back | `assertWizard: Continue` goes to the next step and back, with the button of the page and with the browser, and tells which answers are gone |
| Whether Cancel really cancels | `assertCancels: { text: Cancel, steps: [{ tap: Edit }] }` in place of the tap on the button tells if the form keeps the change, and if it is saved all the same when the page is opened anew |
| Whether an upload field takes the wrong files | `assertUploads: { text: Choose photo, file: photo.png }` picks the photo, then a file of the wrong kind and an empty one, and tells if the page says nothing. With `remove: Remove` it picks the same photo again, which many pages ignore |
| Whether a photo gives away where somebody lives | `assertHidesPlace: { text: Choose photo }` uploads a photo that holds a place, as those of phones do, and tells if the picture that others get still holds it |
| Whether photos of phones lie on their side | `assertUpright: { text: Choose photo }` uploads a photo as a phone that is held upright stores it, and tells if the picture that comes back is turned |
| Whether a form tells who has an account | `assertHidesAccounts` sends a sign-in or a reset with the name of a test account and with made-up ones, and tells what gives it away: the words, the status, or 90 ms for one and 3 ms for the other |
| Whether the server checks forms too | `assertServerChecks: Place order` sends your server the filled form with one wrong value at a time, such as -1 pieces or no mail address, to find what only the page refuses |
| Whether two people get the last seat | `assertOnlyOnce: Book` sends what the tap sends 8 times at the same moment, and tells if your server does more than one of them |
| Whether an impatient person orders twice | `assertSendsOnce` taps a button twice before the server answers, and tells if the order goes out twice |
| Whether an old answer replaces a new one | `assertLatestWins` lets the answer to the first of two searches or filters arrive last, and tells if the page then shows it |
| Whether an account is safe | `assertSecure` for sign-in cookies that scripts can read, passwords in addresses and what travels without encryption, and for settings that leave a phone app open |

[All steps](docs/reference/steps.md), and which simulator has them. Files written for [Maestro](docs/how-to/run-maestro-tests.md) and [recordings of Chrome](docs/how-to/run-a-chrome-recording.md) run as they are. Your editor can [complete and check the steps](docs/reference/steps.md#let-your-editor-check-a-flow) while you type.

## Where each simulator runs

| Simulator | In the agent's own container | On a free GitHub machine |
|---|---|---|
| Chrome, Firefox, WebKit (Safari's engine) | ✅ | ✅ |
| Android emulator, also as a watch, a TV, a foldable, a car, a desktop or a headset | ✅ if it has `/dev/kvm` | ✅ |
| iOS simulator | ❌ Apple ships it for macOS only | ✅ |

GitHub gives [free standard machines, Macs included, to public repositories](https://docs.github.com/en/billing/concepts/product-billing/github-actions). open-simulator runs in **your own** public repository. In a private repository GitHub charges for its machines, so open-simulator stops there unless you [use your own computer](docs/how-to/use-a-private-repository.md), which is free, or allow the charge.

## Turn on iOS and Android in the cloud

In your public repository, add the workflow, then commit it and push it to your default branch:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 init
```

From then on, any flow runs on a free GitHub machine:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 cloud flow.yaml --target ios
```

In our tests a run took about 3 minutes on Android and 5 to 13 on iOS. [Every step of the way](docs/how-to/run-in-the-cloud.md), also for agents that may not start workflows or cannot wait that long.

## Test every change in GitHub Actions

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

The action is on [GitHub Marketplace](https://github.com/marketplace/actions/open-simulator). [How to use it](docs/how-to/test-in-github-actions.md) and [all its inputs](docs/reference/github-action.md).

## Documentation

| You want to | Read |
|---|---|
| Learn it from the start | [Your first flow](docs/tutorials/first-flow.md) |
| Get something done | [Test an Android app](docs/how-to/test-an-android-app.md) or an [iOS app](docs/how-to/test-an-iphone-app.md), [build an Expo or Flutter app](docs/build-your-app.md), [run several flows](docs/how-to/run-several-flows.md), [use a private repository](docs/how-to/use-a-private-repository.md), [keep passwords out of reports](docs/how-to/keep-passwords-out-of-reports.md), [fix a problem](docs/how-to/fix-a-problem.md) |
| Look something up | [Steps](docs/reference/steps.md), [command line](docs/reference/command-line.md), [tools for agents](docs/reference/agent-tools.md), [limits](docs/reference/limits.md) |
| Understand it | [How it works](docs/explanation/how-it-works.md) |

[All pages](docs/README.md), also on the [website](https://simulator.delfrinando.workers.dev), where you can search the steps.

## Contribute

Everybody is welcome, also with a first pull request.

- **Something does not work, or is missing?** [Open an issue](https://github.com/delfrinandopranata/open-simulator/issues/new/choose). The flow and what you saw are enough.
- **Want to know what may come next?** Look at the [roadmap](ROADMAP.md), and give a 👍 to what you need.
- **Want to change something?** These commands get you started, and [CONTRIBUTING.md](CONTRIBUTING.md) has the few rules:

```bash
npm ci
node bin/open-simulator.js setup chromium
npm test
```

The tests of your pull request also run Android and three browser engines, at no cost to you. We follow the [Contributor Covenant](CODE_OF_CONDUCT.md). Please report [security problems](SECURITY.md) in private.

The project tests, repairs and releases itself every day. [How that works](docs/maintenance.md).

## Support the project

open-simulator is free and stays free. If it saves you a paid device service, you can [sponsor its development](https://github.com/sponsors/delfrinandopranata).

## License

open-simulator is [MIT licensed](LICENSE). It controls iOS with [AXe](https://github.com/cameroncooke/AXe) (GPL-3.0), which is installed separately, and browsers with [Playwright](https://playwright.dev). What happens with your data is in the [policies](docs/policies.md): we collect nothing.
