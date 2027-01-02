# Test a QR code

A ticket, a payment or the setup of an authenticator app shows a QR code. A test that looks for the picture passes, although the code holds the address of your test server, or no phone can read it in the dark design. `assertQr` reads the code from the screen:

```yaml
target: browser
steps:
  - open: http://localhost:3000/orders/7
  - assertQr: https://example.com/tickets/
```

```
❌ assertQr: the QR code at 206,310 holds "http://localhost:3000/tickets/7", and not "https://example.com/tickets/".
```

It also works in Android and iPhone apps. A part of what the code holds is enough.

## Codes that are hard to scan

Your own phone may read a code that others do not. The step fails for what makes scanners fail:

```
❌ assertQr: the QR code at 206,310 holds "https://example.com/tickets/7", but it is hard to scan with a phone:
it is light on dark, which many scanners do not read. Put it dark on a light area, also in the dark design
nothing is free around it. Scanners find it by its light edge, which should be 4 small squares wide
```

Look at the dark design too:

```yaml
target: browser
steps:
  - appearance: dark
  - open: http://localhost:3000/orders/7
  - assertQr: https://example.com/tickets/
```

## Go where the code leads

`as` keeps what the code holds. So a flow can go on as the person who scans it:

```yaml
target: browser
steps:
  - open: http://localhost:3000/orders/7
  - assertQr: { text: /tickets/, as: ticket }
  - open: ${ticket}
  - assertVisible: Valid
```

To show a code to the camera of your page instead, use `camera: ticket.png`.
