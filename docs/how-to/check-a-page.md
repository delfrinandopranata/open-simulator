# Check a page in every respect

`check` runs more than 20 checks on one page and lists what fails by topic:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 check http://localhost:3000
```

```
❌ check: 3 checks of 21 failed:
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

Write the step into the flow to choose. A page that only signed-in people see needs no search engine, for example:

```yaml
steps:
  - open: http://localhost:3000
  - check:
      without: [assertFindable, assertPreview]
      except: [chat-widget]
```

`without` leaves out whole checks. `except` passes over single lines that hold a text.

## Go on from here

- [Find what is broken without writing a test](explore-a-web-app.md) goes through all pages, with fewer checks on each.
- [Test in GitHub Actions](test-in-github-actions.md) runs a flow with `check` for every pull request.
