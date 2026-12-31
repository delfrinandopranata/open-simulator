# Find what is broken without writing a test

`explore` goes through a web app or a [phone app](#a-phone-app) by itself. In a web app it opens the pages that links lead to, taps the buttons, and lists what is broken:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 explore http://localhost:3000
```

```
❌ explore: found 3 problems:
1. the page scrolls sideways, because table#prices "Plan Price" is 640 wide
   at /pricing
2. a link leads to /help, and the server answered 404 Not Found
   at /pricing
3. error in the page: Cannot read properties of null (reading 'items')
   at / > tap "Menu" > tap "Offers"
Explored 12 pages with 31 taps in 48s: /, /pricing, /about, ...
```

Each problem says where it shows and what to tap to get there. The report in `open-simulator-out` has a picture of every page.

## Look at it as on a phone

Many problems show on a small screen only. Explore on several devices with one command:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 explore http://localhost:3000 --device "iPhone 17, Desktop Chrome"
```

## Sign in first

Pass a flow instead of an address. The exploring starts where the flow ends:

```yaml
steps:
  - open: http://localhost:3000/login
  - type: { text: ada@example.com, into: Email }
  - type: { secret: login_password, into: Password }
  - tap: Log in
  - assertVisible: Welcome
```

```bash
npx -y github:delfrinandopranata/open-simulator#v1 explore sign-in.yaml
```

It opens each page by its address, so the app has to remember the sign-in in a cookie or in `localStorage`. Buttons and links that sign out are left alone. After a typed password the report has no pictures and no words of the page, as after [every such step](keep-passwords-out-of-reports.md).

## Behind a form

It taps the buttons of a form twice: once with the fields as they are, and once after it filled in what is empty with made-up answers, such as `ada@example.com` for an e-mail address. So it also sees what a search finds, and a button that only works once every field has an answer. The way to a problem then says so:

```
1. error in the page: Cannot read properties of undefined (reading 'price')
   at /booking > fill in "Name", "Date" > tap "Continue"
```

The fields for a payment card stay empty, and so do files. A field that wants something of its own, such as a customer number, gets a wrong answer. To go further there, fill it in with steps of your own before `explore`.

## Apps in several languages

Where the app has a button for each language and remembers the choice in a cookie or in `localStorage`, it taps each one, lists what is broken on that page in that language, and goes on in the language that it started with. To explore another language in full, choose it with a step of your own before `explore`.

## What it sends to your server

Nothing that could change something there. Requests such as `POST` and `DELETE` are held back in the browser, and so are links whose address says `delete`, `unsubscribe` and the like. The result lists them. Questions in GraphQL go through, changes do not.

A server that changes something when a page is only opened, or over a WebSocket, does so here too. For an app with data that matters, use a copy for tests.

On a copy where everything may happen, let it send. It then also sends the forms with its made-up answers:

```yaml
steps:
  - open: http://localhost:3000
  - explore: { send: true }
```

## A phone app

Pass the `.apk` file, or for an iPhone the `.app` that Xcode built for the simulator. Android needs a machine that can run its emulator, and iOS needs a Mac. GitHub has [both for free](run-in-the-cloud.md):

```bash
npx -y github:delfrinandopranata/open-simulator#v1 explore build/app.apk
npx -y github:delfrinandopranata/open-simulator#v1 explore build/Demo.app
```

```
❌ explore: found 2 problems:
1. com.example.shop crashed: java.lang.IllegalStateException: the cart is empty
   at the first screen > tap "Offers" > tap "Open cart"
2. no name for screen readers: ImageButton "com.example.shop:id/heart" at 980,210
   at the first screen > tap "Teas" > tap "Green tea"
```

It starts the app, taps what can be tapped, scrolls, goes back, and starts the app again after a crash. To sign in first, pass a flow that ends with the app signed in. The exploring then starts the app anew and keeps its data.

An app's requests cannot be held back. So buttons that begin with words such as "Buy", "Send" or "Delete" are left alone, and the result lists them. `explore: { send: true }` taps them too. Use a test account in any case.

It also fills in the fields of a screen with [made-up answers](#behind-a-form). Without `send: true` it then taps only what looks something up or goes on, such as "Search", "Next" or "Continue", because an app would really send the rest.

## Go further, or pass over something

```yaml
steps:
  - open: http://localhost:3000
  - explore: { screens: 60, time: 8m, except: [analytics.example, /old-blog] }
```

`screens` is how many pages or screens it opens (default 20), and `time` when it stops (default `2m`, at most `10m`). The result says what it did not reach. `except` passes over problems that hold one of these texts, also in the place where they show.

## Fail only when something new breaks

An app that is some years old has problems that nobody repairs today. Save them once, and `explore` fails only for others:

```yaml
steps:
  - open: http://localhost:3000
  - explore: { known: tests/known-problems.txt }
```

The first run fails and puts the list into the report folder as `problems.txt`. Save it as `tests/known-problems.txt` and commit it. It has one problem in each line, and a line that starts with `#` is a remark. Numbers in it need not be the same, since a width or a port can change. The same goes for names that tools make up, such as the class `css-1x2y3z` of Emotion and MUI, those of CSS modules and styled-components, and the ids of React's `useId`. A new build gives them other names, and the problems stay known.

When a known problem is gone, the result says so. Take its line out then, so that it cannot come back unseen. A known problem that shows in one more place is not new. For a list of its own for each device, write `known: tests/{device}.txt`. Without a flow, add `--known tests/known-problems.txt` to the command.

## Repeat a problem, and prove its repair

For each problem that a flow can repeat, the report folder holds one, such as `problem-1.yaml`:

```yaml
# 1. error in the page: Cannot read properties of null
# at / > tap "Menu" > tap "Offers"
target: browser
steps:
  - open: http://localhost:3000/
  - tap:
      text: Menu
  - tap:
      text: Offers
  - assertNoErrors
```

It fails as long as the problem is there, and passes once it is repaired. Keep it with your other flows, so that the problem does not come back, or use it to [show that the repair works](prove-a-repair.md).

If the exploring came after steps of your own, such as signing in, they stand at the start too. What they typed is in no report, so then the flow says where to put them. A problem has no flow if the way to it leads over a button without a name, over one of several with the same name, into a field without a name, or over one that sends something.

## In the cloud, and for agents

`explore` is a step like the others, so it also works in [GitHub Actions](test-in-github-actions.md) and with [your agent](connect-your-agent.md). Ask it, for example:

> Explore http://localhost:3000 as an iPhone 17, and fix what it finds.

What it checks, and what it does not see, stands in the [list of steps](../reference/steps.md#all-steps) and in the [limits](../reference/limits.md#browsers).
