# Test with several people

A chat, a shared list or an invitation needs somebody on the other side. With `person`, one flow plays them all:

```yaml
target: browser
device: Desktop Chrome
steps:
  - person: Ada
  - open: http://localhost:3000
  - type: { text: Ada, into: Your name }
  - tap: Join
  - person: { name: Ben, device: Pixel 9 }
  - open: http://localhost:3000
  - type: { text: Ben, into: Your name }
  - tap: Join
  - type: "Hello Ada\n"
  - person: Ada
  - assertVisible: Hello Ada
```

Each name gets a browser of its own, so Ben is not signed in as Ada. A `person` step with a name that is there already goes back to that person, whose page went on in the meantime.

The report says who did each step, and shows the last screen of everybody.

## Hand something over

What one person reads with `remember`, another can use, such as the code of an invitation:

```yaml
steps:
  - person: Ada
  - open: http://localhost:3000/team
  - tap: Invite
  - remember: { matches: 'Code: (\w+)', as: code }
  - person: Ben
  - open: http://localhost:3000/join
  - type: { text: '${code}', into: Code }
  - tap: Join
  - assertVisible: Welcome to the team
```

## Check who may do what

Sign in one person as the owner and one as a guest, and check that the guest does not see the button:

```yaml
steps:
  - person: Owner
  - run: shared/login-owner.yaml
  - assertVisible: Delete project
  - person: Guest
  - run: shared/login-guest.yaml
  - assertVisible: Tea shop
  - assertNotVisible: Delete project
```

It works in browsers, with up to 5 people. [Limits](../reference/limits.md) says what differs from people at two computers.
