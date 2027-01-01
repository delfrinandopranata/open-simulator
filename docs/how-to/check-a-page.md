# Check a page in every respect

`check` runs more than 20 checks on one page and lists what fails by topic:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 check http://localhost:3000
```

```
❌ check: 3 checks of 22 failed:
1. Contrast (assertContrast): 1 text is too pale to read well:
   "Tea from small farms" at 77,88: #bbbbbb on #ffffff is 1.91:1, needs 4.5:1
   Make the words darker or the background lighter, or the other way round in a dark design
2. Links (assertLinks): a link leads nowhere:
   "Help" leads to http://localhost:3000/gone, which answers 404
3. When the server fails (assertHandlesErrors): the page does not cope with a request that fails:
   when GET http://localhost:3000/api/teas fails, the page leaves out "Our teas: Assam", and does not say why
passed: assertFast, assertNoErrors, assertLight, ...
```

The words in brackets are the step that found it. Each also works alone in a flow, and then shows everything it found. [Steps](../reference/steps.md) says what each one looks for.

## Check a whole site

`--pages` follows the links to other pages of the same site and checks them too. Pages that only the `sitemap.xml` names come after them:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 check http://localhost:3000 --pages 20
```

```
❌ check: 2 checks of 22 failed on 20 pages:
1. Contrast (assertContrast):
   "© 2026 Tea shop": #bbbbbb on #ffffff is 1.91:1, needs 4.5:1 (every page)
   "Sold out": #ffffff on #f6c23e is 1.65:1, needs 4.5:1 (3 pages, such as /teas/assam)
   Make the words darker or the background lighter, or the other way round in a dark design
2. Fields (assertFields):
   field "Email" <input> ...: password managers have to guess. Use autocomplete="username" (/login)
checked 20 pages: /, /teas, /login, ...
```

What is on the most pages comes first, because one change mends it everywhere. In a flow, write `check: { pages: 20 }`.

## Check a page behind a sign-in

Pass a flow instead of an address. The checks look at the page where the flow ends:

```yaml
steps:
  - open: http://localhost:3000/login
  - type: { text: ada@example.com, into: Email }
  - type: { secret: login_password, into: Password }
  - tap: Log in
  - assertVisible: Welcome
```

```bash
npx -y github:delfrinandopranata/open-simulator#v1 check sign-in.yaml
```

## Leave something out

Write the step into the flow to choose. A page for the people of one company needs no search engine, for example:

```yaml
steps:
  - open: http://localhost:3000
  - check:
      without: [assertFindable, assertPreview]
      except: [chat-widget]
```

A page that sends strangers to a page to sign in, or answers them with 401 or 403, needs neither. There, `check` leaves out `assertFindable` and `assertPreview` by itself, and says so in the line "not for this page or device". `without` leaves out whole checks. `except` passes over single lines that hold a text.

## Fail only when something new breaks

A site that is some years old fails many checks, and nobody mends all of that today. Save what is wrong once, and `check` fails only for what comes after it:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 check http://localhost:3000 --pages 20 --known known-problems.txt
```

The first run fails and puts the list into the report folder as `problems.txt`. Save it under the name that you gave, and commit it. It has one problem in each line, and a line that starts with `#` is a remark. Numbers in it need not be the same, since a width or a time can change.

Where a check shows only a part of a long list, its last line says how many more there are, and `check` fails when they become more. When a known problem is gone, the result says so. Take its line out then, so that it cannot come back unseen. In a flow, write `check: { known: known-problems.txt }`.

## Go on from here

- [Write a test from a page](write-a-test-from-a-page.md) tries its search, tables, dialogs and forms.
- [Find what is broken without writing a test](explore-a-web-app.md) goes through all pages, with fewer checks on each.
- [Test in GitHub Actions](test-in-github-actions.md) runs a flow with `check` for every pull request.
