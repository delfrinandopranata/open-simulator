# Your first flow

In this lesson you make a small page, let a simulated phone use it, watch a test fail, and repair the page. It takes about ten minutes. You need [Node.js](https://nodejs.org) 20.3 or later and git.

## 1. Make a page

Make an empty folder, and in it a file `shop.html`:

```html
<!doctype html>
<html lang="en">
<meta name="viewport" content="width=device-width">
<title>Tea shop</title>
<h1>Tea shop</h1>
<label>Your name <input id="name"></label>
<button onclick="thanks.textContent = 'Thank you, ' + name">Order tea</button>
<p id="thanks"></p>
```

It has a mistake in it, which you will find with a test.

## 2. Look at it on a phone

Open a terminal in that folder. The first command installs a browser, and you need it only once:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 setup chromium
npx -y github:delfrinandopranata/open-simulator#v1 run shop.html --device "Pixel 7"
```

The last line says `Passed`, and above it you see what is on the screen, with the field `Your name` and the button `Order tea`. These words are how a flow finds things.

## 3. Write down what a customer does

Make a second file, `order.yaml`:

```yaml
target: browser
device: Pixel 7
steps:
  - open: shop.html
  - type: { text: Ada, into: Your name }
  - tap: Order tea
  - assertVisible: Thank you, Ada
  - screenshot: thanks
```

Each line is one step. `assertVisible` is the test: it waits until the words show, and fails if they do not come.

## 4. Watch it fail

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run order.yaml
```

After 15 seconds the step `assertVisible` fails. The message lists what is on the screen instead: `Thank you,` without a name.

Open `open-simulator-out/index.html`. It shows each step, the one that failed, and a picture of the screen at the end.

## 5. Repair the page

The button uses `name`, which in a browser is the name of the window, and that is empty. In `shop.html`, take the text of the field instead:

```html
<button onclick="thanks.textContent = 'Thank you, ' + document.getElementById('name').value">Order tea</button>
```

Run the same command again. Now every step passes, and the report has the picture `thanks`.

You have written a flow, found a mistake with it, and proved that it is gone.

## Where to go from here

- [Connect your agent](../how-to/connect-your-agent.md), so that it does all this by itself.
- [Run iOS and Android in the cloud](../how-to/run-in-the-cloud.md), with the same kind of flow.
- [All steps](../reference/steps.md) that a flow can have.
