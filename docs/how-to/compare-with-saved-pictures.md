# Notice when the look changes

A change to a style can break a page that nobody looked at. Save a picture of each important screen, and let every run compare with it.

## Compare a screen

Put `compare` where the screen is ready:

```yaml
target: browser
device: Pixel 9
steps:
  - open: http://localhost:3000
  - waitFor: Our teas
  - compare: shots/{device}/home.png
```

`{device}` gives each device a picture of its own.

## Save the pictures

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flows --update-pictures
```

This saves each picture that is missing, and names them at the end:

```text
📷 Saved 1 picture: shots/Pixel-9/home.png. Look at it before you commit it
```

Look at them, and commit them with the flows. From then on, `run` without the option fails when a screen looks different.

## Save them on a GitHub machine

An iPhone needs a Mac, and a Mac draws letters differently from GitHub's Linux machines. So let the machine that runs the flow later take its pictures, and bring them here:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 cloud flow.yaml --target ios --update-pictures
```

The [cloud run](run-in-the-cloud.md) compares with the pictures that are on GitHub, and this saves those that were missing or differ into your folder. Look at them, commit and push them. After a cloud run without the option, `result <id> --update-pictures` takes the picture that a `compare` step failed with.

## See what changed

The report shows the screen as it is now, the saved picture, and what changed, in red with a frame around it. The error says how much of the screen differs and where.

- If it is a mistake, repair the page and run the flow again.
- If you wanted the change, run it with `--update-pictures`. It replaces only the pictures that differ, so that the pull request shows the old and the new look of each.

## Compare a part, or the whole page

A picture of the screen fails for a change anywhere on it. `of` compares one part, and `whole` all of a page, also what lies below the screen:

```yaml
steps:
  - open: http://localhost:3000/tea
  - compare: { file: shots/price-table.png, of: { id: prices } }
  - compare: { file: shots/tea-page.png, whole: true }
```

`of` finds the part as `tap` does, by a text, an `id` or `has`. It works in apps too, and `whole` in browsers only. Both go together with `except`.

## Leave out what always changes

A date, an ad or the picture of a person differs each time. Name such parts with `except`:

```yaml
steps:
  - open: http://localhost:3000
  - compare:
      file: shots/home.png
      except:
        - Last updated
        - { id: ad }
        - { matches: '\d+ minutes ago' }
```

Everything on screen that fits is left out, and the pictures show a colored box there. What a saved picture covers stays left out. So when you take a part away from `except`, delete the picture and save it again.

## Get the same picture each time

- Take the pictures on the kind of computer where the flows run later. If that is GitHub, [save them there](#save-them-on-a-github-machine).
- Let your server give the same data each time, with [`request` or `mock`](prepare-data.md).
- `clock: 2026-12-31T09:00` before `open` holds the date still, and `prefers: reduced motion` stops many animations.
- `allow: 0.5` lets half a percent of the screen differ. Prefer `except`, because a missing icon is also less than that.
