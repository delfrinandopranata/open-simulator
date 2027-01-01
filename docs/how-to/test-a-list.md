# Test a list or a table

A list looks right on the first page, and still sorts 10 before 9 or shows an entry twice. Each of these steps looks for one such fault, in a browser.

```yaml
target: browser
steps:
  - open: http://localhost:3000/teas
  - assertSorts: Price
  - open: http://localhost:3000/teas
  - assertPages: Next
  - open: http://localhost:3000/teas
  - assertSearch: { text: Sencha, into: Search }
  - open: http://localhost:3000/teas
  - assertFilters: { steps: [{ tap: Green }], shows: Green }
  - open: http://localhost:3000/teas
  - assertShareable: [{ tap: Green }]
  - open: http://localhost:3000/teas
  - assertUndoes: { text: Delete, near: Gyokuro 3 }
  - open: http://localhost:3000/teas
  - assertDeletes: { text: Delete, near: Gyokuro 3 }
```

The page is opened anew before each step, so that no search or filter is left from the one before.

| Step | What it finds |
|---|---|
| `assertSorts` | Numbers and dates that are sorted as text. It taps the head of the column |
| `assertPages` | Entries that come twice or never, and a last page that leads nowhere |
| `assertSearch` | A search that misses entries because of a space, an accent or a capital letter |
| `assertFilters` | Entries that do not fit the filter, and fitting ones that are gone |
| `assertShareable` | A search or a filter that is gone when somebody opens the address |
| `assertReorders` | A list that only a mouse can sort, or whose new order is gone after a reload |
| `assertExports` | A CSV or Excel file that lacks rows of the table, tears cells apart or breaks letters in Excel |
| `assertAddsUp` | A total that is not the sum of a column, as in `assertAddsUp: { text: Total, of: Price }` |
| `assertUndoes` | An undo that leaves something behind, puts the entry in another place, or never reaches the server. Only for a page that offers one |
| `assertDeletes` | A button that deletes without a question or an undo, and things that come back |

To have the first four steps written for your page, run [`suggest`](write-a-test-from-a-page.md) on it.

`assertDeletes` really deletes, so use a test server and something that the test may lose.

## What a fault looks like

```
❌ assertSorts: the column "Price" does not sort as it should:
"$3" stands right above "$23". It is sorted as text. Compare the numbers themselves
```

```
❌ assertFilters: the filter is not right:
"Keemun 4 Black $22" shows, and does not hold "Green"
```

```
❌ assertDeletes: deleting with "Delete" near "Gyokuro 3" goes wrong:
"Gyokuro 3" is there again when the page is opened anew: nothing was sent to a server
```

A flow ends at its first fault. To see all of them in one run, [put each step into a flow of its own](run-several-flows.md).

## See also

- [Test a form](test-a-form.md) does the same for what people fill in and save.
- [Steps of a flow](../reference/steps.md) says what each step looks for, and [its limits](../reference/limits.md#browsers) what it cannot see.
- [Write a test from a page](write-a-test-from-a-page.md) finds the lists and buttons for you.
