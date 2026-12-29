# Pass a two-step sign-in

Many apps ask for a code from an authenticator app after the password. A flow can make that code itself, in a browser, on Android and on iOS:

```yaml
steps:
  - type: { text: ada@example.com, into: Email }
  - type: { secret: login_password, into: Password }
  - tap: Sign in
  - type: { codeFrom: two_step_key, into: Code }
  - tap: Continue
  - assertVisible: Welcome, Ada
```

## Get the key

1. Use an account made for tests. Turn on its two-step sign-in, and choose the authenticator app.
2. The site shows a QR code. Beside it is a link such as "Can't scan it?" or "Enter a key instead", which shows the key, such as `JBSW Y3DP EHPK 3PXP`.
3. Put the key into the environment variable `OPEN_SIMULATOR_SECRET_TWO_STEP_KEY`. The address from the QR code, which begins with `otpauth://totp/`, works too, and brings its own length and time.

Keep that key as safe as the password, and never write it into a flow. In the cloud it comes from a [repository secret](keep-passwords-out-of-reports.md).

## What the step does

- It types a code that is still good for at least 5 seconds, or 15 on iOS, and waits for the next one if need be.
- Many servers take each code only once. A second sign-in with the same key in one command therefore waits for the next code, up to 30 seconds. To save that time, [sign in once for many flows](sign-in-once.md).
- Reports show neither the key nor the code. Screenshots stay, because the code is soon worth nothing.

## Test setting it up

If your own app offers a two-step sign-in, let the flow read the key from the screen, as a new user would:

```yaml
steps:
  - tap: Turn on two-step sign-in
  - remember: { matches: 'Key: (.+)', as: key }
  - type: { codeFrom: '${key}', into: Code }
  - tap: Confirm
  - assertVisible: Two-step sign-in is on
```

## If the code is refused

The code depends on the time. If the app refuses it, compare the clock of the server with that of the computer that runs the flow. A `clock` step changes the time that pages see, but not the time of the code.
