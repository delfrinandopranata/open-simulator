# Test a form

People leave when a form loses their words, says nothing or orders twice. Each of these steps looks for one such fault, in a browser. Use a test server, because the forms are really sent.

## A form that sends something

```yaml
target: browser
steps:
  - open: http://localhost:3000/order
  - assertFields
  - assertTyping
  - assertExplains: Place order
  - type: { text: Ada Lee, into: Your name }
  - type: { text: ada@example.com, into: Email }
  - type: { text: 2, into: Pieces }
  - assertHandlesErrors: { tap: Place order }
  - assertServerChecks: Place order
  - assertVisible: Thank you
  - assertSendsOnce: Place order
```

| Step | What it finds |
|---|---|
| `assertFields` | The wrong keyboard on a phone, and fields that a password manager cannot fill in |
| `assertCalendar` | A date picker that gives people in other time zones the day before, or that only a mouse can use. It picks a day, so put it before the field is filled in |
| `assertRange` | A slider that no finger or no key moves, or that tells screen readers nothing. It leaves the knob somewhere else, so put it before the slider is set |
| `assertStepper` | A + that loses quick taps, and an amount that goes below zero or turns a typed 3 into 13 |
| `assertCountdown` | A wait such as "Send again in 30 s" that falls behind while the phone is locked, or after which the button stays off |
| `assertTyping` | Letters that get lost, or a cursor that jumps |
| `assertNames` | Names such as O'Brien, José or Suharto, and addresses such as anna+shop@example.com, that the form refuses or changes |
| `assertDecimals: Price` | An amount such as 10,05 that becomes 1005 or NaN, since the page knows only the dot |
| `assertLimits` | A long text that is cut off without a word, and a counter such as "0/200" that is wrong or that screen readers do not hear |
| `assertPastes` | A field that refuses a paste, and a code or card number that is cut off because of its spaces |
| `assertShowsPassword` | An eye in a password field that sends the form, or that the keyboard does not reach |
| `assertAutofills` | A form that loses what the browser fills in, or whose button stays off then |
| `assertPicks` | Suggestions, such as towns, that only a mouse can choose, or that are lost in the next field |
| `assertExplains` | An empty form that is refused without a word. Put it before the fields are filled in |
| `assertHandlesErrors` | Words that are gone when the server fails. The browser answers for the server, so nothing is sent |
| `assertHidesAccounts` | A sign-in or a reset that tells strangers who has an account |
| `assertServerChecks` | A server that takes what the page would refuse. The right form goes out last |
| `assertSendsOnce` | A second order when somebody taps twice |

The last two send the form, so fill it in again between them if it is empty after the first one.

If the server trusts its page, the flow ends like this:

```
❌ assertServerChecks: the server does not check what the page checks. POST http://localhost:3000/api/orders:
it takes "Your name": nothing, although the field is required
it takes "Email": a text that is no mail address ("nobody")
it takes "Pieces": less than the smallest value ("0")
Anybody can send this without the page, so check it on the server too
```

The step reads the rules from the page, such as `required` and `min`. Name wrong values yourself where the rules stand only in a script:

```yaml
steps:
  - assertServerChecks: { text: Place order, with: { Pieces: [-1, 1000], Voucher: used } }
```

## When the answer gets lost

A phone loses its connection right after somebody ordered. The server has the order, the page says "Try again", and then there are two. `assertRetries` plays that through:

```yaml
target: browser
steps:
  - open: http://localhost:3000/order
  - type: { text: Ada Lee, into: Your name }
  - type: { text: 2, into: Pieces }
  - assertRetries: Place order
```

```
❌ assertRetries: sending again after a lost answer goes wrong with "Place order", which sends POST http://localhost:3000/api/orders:
the server did it twice: id is 1041 in its first answer and 1042 in the second
Send an Idempotency-Key that stays the same when people try again, and let the server answer the second one with what it did for the first
```

If the answers hold no number, count a text on the page that lists the orders: `assertRetries: { text: Place order, once: Ada Lee, steps: [{ tap: Orders }] }`.

## A form that saves something

Change a field and save with `assertSaves`. It opens the page again and compares:

```yaml
target: browser
steps:
  - open: http://localhost:3000/profile
  - tap: City
  - clear
  - type: Cologne
  - assertSaves: Save
```

```
❌ assertSaves: not all that "Save" saves is there when the page is opened again:
"City" was "•••" and is "Bonn" now
```

Reports hide what a flow types. Write `type: { text: Cologne, reveal: true }` to see it there.

If the form opens in a dialog, say how to get back to it:

```yaml
steps:
  - assertSaves: { text: Save, steps: [{ tap: Edit }] }
```

## A form that several people use

Two people open the same customer. One saves a note, the other a new city. Many apps send the whole form each time, so the second save puts the old note back. `assertNoOverwrite` tries it with a second tab:

```yaml
target: browser
steps:
  - open: http://localhost:3000/customers/7
  - tap: City
  - clear
  - type: Cologne
  - assertNoOverwrite: Save
```

```
❌ assertNoOverwrite: "Save" wiped out what somebody else saved while this form was open:
"Notes" was "Likes tea 2" after the other person saved, and is "Likes tea" again
```

Send only the fields that changed, or the version that the person saw, and let the server answer 409 if there is a newer one.

## The last seat

Two people book the last seat at the same moment. A server that first looks whether one is left, and then writes, gives it to both. The same happens with a coupon that somebody uses in two tabs. `assertOnlyOnce` sends the booking 8 times at once:

```yaml
target: browser
steps:
  - open: http://localhost:3000/shows/7
  - assertOnlyOnce: Book the last seat
  - assertVisible: It is yours
```

```
❌ assertOnlyOnce: when 8 requests for POST http://localhost:3000/api/bookings came at the same moment, the server did 7 of them, although it refuses one that comes later (409).
```

Check and write in one go: with a unique index, or with an update that holds the condition, such as `where left > 0`.

## When somebody leaves too early

A wrong tap on the logo, and a long text is gone. `assertUnsaved` leaves the form before it is saved. Without steps it reloads the page:

```yaml
target: browser
steps:
  - open: http://localhost:3000/customers/7
  - type: { into: Notes, text: Likes green tea }
  - assertUnsaved
  - open: http://localhost:3000/customers/7
  - type: { into: Notes, text: Likes green tea }
  - assertUnsaved: [{ tap: Home }]
```

```
❌ assertUnsaved: these steps leave the form without a question, and what was not saved is lost:
"Notes" was filled in, and is not there any more when the person comes back
```

A page passes if it asks first, or if it keeps a draft.

Text also gets lost when somebody turns the phone, or puts the window beside another one: many pages draw another form for another width, and it starts empty. `assertKeeps` does that and turns back:

```yaml
  - type: { into: Name, text: Ada }
  - assertKeeps
```

```
❌ assertKeeps: the page loses what the person did once the phone was turned and turned back:
"Name" has lost its text
```

## When somebody changes their mind

A form that writes straight into the data of the page looks fine until somebody taps Cancel: the old name is gone all the same. `assertCancels` takes the place of the tap on that button. `steps` lead from the page to the form:

```yaml
target: browser
steps:
  - open: http://localhost:3000/customers/7
  - tap: Edit
  - type: { into: Name, text: Matcha }
  - assertCancels: { text: Cancel, steps: [{ tap: Edit }] }
```

```
❌ assertCancels: "Cancel" does not give up the change:
"Name" holds "Matcha" again when the form is opened again. Begin with the saved values each time, and change a copy of them
```

If the page asks first, name the button that gives up the change, as in `confirm: Discard`.

## When the session ends

Somebody writes for an hour, taps Save, and lands on the sign-in with all of it gone. `assertExpires` ends the session right before the tap. If the page leads to a sign-in, `steps` signs in again:

```yaml
target: browser
steps:
  - open: http://localhost:3000/customers/7
  - type: { into: Notes, text: Likes green tea }
  - assertExpires:
      text: Save
      steps:
        - type: { into: Password, secret: test_password }
        - tap: Sign in
```

```
❌ assertExpires: the page does not cope when the session ends before "Save":
"Notes" was filled in, and is empty after the new sign-in
```

Ask for the password in a dialog above the form, or keep the text in `sessionStorage` and put it back after the sign-in.

## A form that takes files

People drop a document on a field for photos, pick an empty file, or take a photo away and pick it again. `assertUploads` does all of that. Put it in place of `upload`:

```yaml
target: browser
steps:
  - open: http://localhost:3000/profile
  - assertUploads: { text: Choose photo, file: photo.png, max: 5MB, remove: Remove }
```

```
❌ assertUploads: the page does not cope with what people pick for "Choose photo":
an empty file: the page takes it as if it were right
after "Remove" the field still holds the file, so picking the same one again does nothing, and a form would still send it. Empty the field too: input.value = ''
```

If only the server looks at the file, name the button that sends the form, and fill in the rest of it:

```yaml
target: browser
steps:
  - open: http://localhost:3000/profile
  - assertUploads:
      text: Photo
      file: photo.png
      send: Save
      steps:
        - type: { into: Name, text: Ada }
```

## Photos that tell where somebody lives

Phones write into each photo where it was taken. If the server keeps the file as it came, everybody who saves a profile picture can read the address. `assertHidesPlace` uploads such a photo, with a place in Greenwich, and looks at the picture that the page shows afterwards:

```yaml
target: browser
steps:
  - open: http://localhost:3000/profile/edit
  - assertHidesPlace:
      text: Choose photo
      steps: [{ tap: Save }]
      page: /profile
```

```
❌ assertHidesPlace: the photo still tells where it was taken. Phones write the place into it, and everybody who gets this picture can read it, here 51.47543, 0.00809:
http://localhost:3000/media/people/photo.jpg
```

Make the picture anew when it comes in. In Node.js, `sharp(photo).rotate().jpeg()` turns it the right way up and leaves the rest out. A plain `ImageField` of Django keeps all of it.

## Photos that lie on their side

A phone that is held upright stores its photo lying, with a note on how to turn it. Your own photos from a computer do not show what happens when a server makes a smaller picture and loses that note. `assertUpright` uploads such a photo:

```yaml
target: browser
steps:
  - open: http://localhost:3000/profile/edit
  - assertUpright: { text: Choose photo, steps: [{ tap: Save }], page: /profile }
```

```
❌ assertUpright: the photo lies on its side after the upload:
http://localhost:3000/media/thumbs/photo.jpg
```

Turn the picture before anything else: `sharp(photo).rotate()` in Node.js, `ImageOps.exif_transpose(image)` with Pillow, `-auto-orient` with ImageMagick.

## When somebody says no

A button such as "Use my location" works for whoever allows it. Many people do not, and the browser does not ask them again. `assertTakesNo` taps the button and refuses:

```yaml
steps:
  - open: http://localhost:3000/shops
  - assertTakesNo: Use my location
```

```text
❌ assertTakesNo: when somebody taps "Use my location" and says no to the location:
the page goes on loading for more than 15 seconds
```

It knows the questions for the location, the camera, the microphone, the screen, passkeys and notifications.

## See also

- [Steps of a flow](../reference/steps.md) says what each step looks for, and [its limits](../reference/limits.md#browsers) what it cannot see.
- [Write a test from a page](write-a-test-from-a-page.md) finds the fields and buttons for you.
