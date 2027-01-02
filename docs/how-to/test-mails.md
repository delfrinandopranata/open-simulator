# Test the mails of your app

Signing up, a forgotten password or an order often ends in a mail. With `mail`, a flow takes the mails that your app sends, and nothing leaves the computer:

```yaml
target: browser
steps:
  - mail: 1025
  - open: http://localhost:3000/join
  - type: { text: ada@example.com, into: Email }
  - tap: Join
  - openMail: { text: Confirm your address, to: ada@example.com }
  - tap: Confirm
  - assertVisible: Welcome, Ada
```

`openMail` waits for the mail and shows it in a tab beside your app. A link in it opens as it does for a person.

## Let your app send there

Your app has to send by SMTP to `localhost`, port 1025, without encryption. Any name and password will do. For example:

| Your app uses | Set |
|---|---|
| Nodemailer | `createTransport({ host: 'localhost', port: 1025, secure: false })` |
| Django | `EMAIL_HOST = 'localhost'`, `EMAIL_PORT = 1025`, `EMAIL_USE_TLS = False` |
| Laravel | `MAIL_MAILER=smtp`, `MAIL_HOST=127.0.0.1`, `MAIL_PORT=1025` |
| Rails | `config.action_mailer.smtp_settings = { address: 'localhost', port: 1025 }` |

Start the app before the flow as always. It connects only when it sends something.

## Read a code

```yaml
steps:
  - openMail: Your code
  - remember: { matches: 'Your code is (\d+)', as: code }
  - back
  - type: { text: '${code}', into: Code }
```

## See whether a mail arrives as it should

A mail program is no browser. Gmail leaves out large styles and cuts long mails off, Outlook shows no SVG, and a link such as `/order/7` leads nowhere once it stands in a mail. `assertMailReads` looks for all of that in the open mail, and for texts such as `Hello undefined`:

```yaml
steps:
  - openMail: Your order
  - assertMailReads
```

## See whether a link survives a mail scanner

Microsoft Defender and others open each link of a mail before people see it. A link that signs in once is then used up, and people read "This link has expired". `assertMailLink` opens the link as such a program does, and then taps it:

```yaml
steps:
  - openMail: Sign in to Tea Shop
  - assertMailLink: { text: Sign in, shows: 'Welcome, Ada' }
```

If it fails, let the page behind the link show a button, and use the link up only when somebody presses it. Or send a code to type.

## Check a mail without opening it

```yaml
steps:
  - assertMailed: { text: Your order is on its way, to: ada@example.com }
```

The report names the subject, who got the mail and the files in it. If none comes, the step says which others came, or why the app could not send.

[Limits](../reference/limits.md) says what it does not see.
