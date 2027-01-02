# Write a test from a page

`suggest` looks at a page, tries what a person can do there, and writes a flow with the steps that fit it:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 suggest http://localhost:3000/teas
```

```
❌ suggest: 1 of 5 does not work:
1. the column "Price": the column "Price" does not sort as it should:
   "104" stands right above "12". It is sorted as text. Compare the numbers themselves
these work:
- assertSearch: {"text":"Jasmine","into":"Search"}
- assertPages: {"text":"Next","exact":true}
- assertDialog: {"text":"Delivery","exact":true}
- assertTyping
As a test: suggested.yaml
```

It tries what it finds of these, each on the page as it is when it is opened anew. To what is further down it scrolls, and the flow has a `scrollTo` for it:

| On the page | Step |
|---|---|
| A field to search in, above a list | `assertSearch`, with a word from the list |
| Heads of a table that can be tapped, the first four | `assertSorts` |
| "Next", "Load more", or page numbers | `assertPages` |
| A button, a box to tick or an option whose name some entries of a list hold | `assertFilters` |
| A button whose name holds CSV or Excel, beside a table | `assertExports` |
| A total that is the sum of a column, or of the lines above it | `assertAddsUp` |
| A link to another page of the site | `assertBack` |
| A link to another part of an app | `assertArrives` |
| A link to another part of an app, which loads a script of its own for it | `assertNewVersion` |
| Two or more links to parts of the page, such as a table of contents | `assertJumps` |
| A text or a link in Arabic, Hebrew, Persian or Urdu, or such a page | `assertRightToLeft` |
| A bar that stays in its place while the page scrolls | `assertBars` |
| A switch, tabs, a progress bar or an icon that is a mask, in Chromium | `assertHighContrast` |
| Something whose height goes by `vh`, on a phone | `assertFullHeight` |
| `viewport-fit=cover` in the viewport line, on a phone | `assertNotch` |
| A script of a tracker or an ad, which many browsers stop | `assertAdBlocker` |
| A script that is a module, as today's build tools write them | `assertOldBrowser` |
| Fonts that the page brings along | `assertFonts` |
| A page that a server draws with Next.js, Nuxt, SvelteKit, Astro, Angular or React Router | `assertHydrates` |
| A large map, frame, drawing or scrolling box | `assertScrolls` |
| A code, an IBAN, or the number of an order or a parcel | `assertSelectable` |
| A link that calls, writes a mail or opens WhatsApp | `assertContacts` |
| A page that is longer than the window, on a desktop device | `assertScrollbars` |
| Something that the page keeps in `localStorage` or `sessionStorage` | `assertWorksWithoutStorage` |
| A button that changes something on the page, such as a + or a question of an FAQ | `assertBrowserTranslates` |
| Buttons that say that they open a dialog, the first three | `assertDialog` |
| Buttons that say with `aria-haspopup` that they open a menu or a list, the first three | `assertMenu` |
| A button in a carousel whose name says "next", in some languages | `assertSlides` |
| Tabs that say so with `role="tab"`, the first that is not open | `assertTabs` |
| A question of an FAQ, an accordion or a "Show more" that says whether it is open, the first three | `assertExpands` |
| A box in the head of a table or called "Select all", above other boxes | `assertSelectsAll` |
| Sliders with a name, the first two | `assertRange` |
| Switches that say so with `role="switch"`, the first two | `assertSwitch` |
| A + beside an amount, or a button such as "Increase quantity" | `assertStepper`, which does not go below 1 |
| A time such as 0:30 or "30 seconds" that gets smaller | `assertCountdown` |
| A question about cookies with a button to refuse, in some languages | `assertConsent` |
| A field that is marked as one with suggestions, the first two | `assertPicks`, with the first letters of a suggestion |
| A tooltip or a menu that comes up under the pointer, the first three, on a desktop | `assertHover` |
| Data that a script asks the server for | `assertAsksOnce`, `assertLoading`, `assertCopes`, `assertHandlesErrors` |
| A link to an entry, or a card that looks as if it leads somewhere | `assertNewTab` |
| Times such as "3 minutes ago" | `assertWrongClock` |
| A button with words and an `aria-label` | `assertVoiceControl` |
| Dates | `assertSameDay` |
| Text fields | `assertTyping` |
| A larger field with a `maxlength`, or a counter such as "0/200" | `assertLimits` |
| A field for a mail address or a password, on a page with a script of another site | `assertNoSnooping` |
| A field for a mail address, or one that `autocomplete` marks as a name | `assertNames` |
| A field for an amount with decimals, such as one with `inputmode="decimal"` | `assertDecimals` |
| A field for a message, which stands alone and not in a longer form | `assertComposes` |
| A field for a mail address, a password, a phone number, a code, a card or an IBAN | `assertPastes` |
| A button beside a password | `assertShowsPassword` |
| Two or more fields that a browser fills in, such as a mail address and a password | `assertAutofills` |
| A form with a button that sends it | `assertEnter` |
| A form with fields that have to be filled in | `assertExplains`, while the form is empty |
| A link or a button with the name of another language, such as "Deutsch" | `assertKeepsLanguage` |

[Steps](../reference/steps.md) says what each of them looks for.

## Keep the test

The flow is `suggested.yaml` in the report folder `open-simulator-out`. Copy it into your project, take out what does not matter to you, and run it after each change:

```bash
cp open-simulator-out/suggested.yaml tests/teas.yaml
npx -y github:delfrinandopranata/open-simulator#v1 run tests/teas.yaml
```

What does not work yet stands at the end, so that the rest runs before it.

## Sign in first

Pass a flow instead of an address. `suggest` looks at the page where the flow ends:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 suggest sign-in.yaml
```

It opens that page again by its address, so the app has to remember the sign-in in a cookie or in `localStorage`. The steps that sign in stand at the start of the new flow. If they type a password as plain text or from a secret, they are left out, and a remark at the top says so.

## What it holds back

What could change something on the server is held back once the page is open. A step that needed it is neither right nor wrong, and the result lists it apart. On a test server, let it through, or leave out single steps:

```yaml
steps:
  - open: http://localhost:3000/teas
  - suggest: { send: true, without: [assertExplains] }
```

## See also

- [Check a page in every respect](check-a-page.md) looks at the page without using it: speed, contrast, links and more.
- [Test a form](test-a-form.md) goes deeper into one form: what the server takes, and what is there after saving.
- [Find what is broken without writing a test](explore-a-web-app.md) goes through all pages of an app.
