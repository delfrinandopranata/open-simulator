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

## Check that people see only what is theirs

A button that is hidden still leaves the address. Name a text that only one person may see, and let the step ask your server for it as the others:

```yaml
steps:
  - person: Ben
  - run: shared/login-ben.yaml
  - person: Ada
  - run: shared/login-ada.yaml
  - open: http://localhost:3000/orders/1042
  - assertPrivate: Order for Ada Lee
```

```
❌ assertPrivate: "Order for Ada Lee" is not private:
the server gives it to Ben, who asks for GET http://localhost:3000/api/orders/1042
http://localhost:3000/orders/1042 shows it to Ben
Check on the server whose it is each time somebody asks
```

It also asks as somebody who is not signed in. Take a text that your server sends as it is, such as a name.

## Check that people change only what is theirs

The server also has to refuse those who send the request without the button. Put the steps that only Ada may do into `assertForbids`:

```yaml
steps:
  - person: Ben
  - run: shared/login-ben.yaml
  - person: Ada
  - run: shared/login-ada.yaml
  - open: http://localhost:3000/orders
  - assertForbids: [{ tap: Delete order 1042 }, { tap: "Yes" }]
```

```
❌ assertForbids: the server lets others do this:
DELETE http://localhost:3000/api/orders/1042 from Ben: "Order 1042" is gone
Hiding a button is not enough. Check on the server who asks, and whose it is, each time before it changes something
```

Your server gets the request of Ada last, so the flow goes on as if only she had done it. If Ben may do it too, it is really done, so use a test system.

## Check that a chat comes back after a break

Phones lose their network, and servers start again with each new version. `assertReconnects` opens the page in a second tab, cuts its WebSocket for 3 seconds, and lets somebody write meanwhile:

```yaml
steps:
  - person: Ada
  - run: shared/login-ada.yaml
  - open: http://localhost:3000/chat
  - assertReconnects:
      address: /live
      meanwhile:
        - request: { url: http://localhost:3000/api/messages, method: POST, body: { text: See you at six } }
      once: See you at six
```

```
❌ assertReconnects: the page does not cope when its live connection to ws://localhost:3000/live is cut:
"See you at six" came while the connection was away, and the page does not show it. Ask the server for what is new after each new connection
```

Without `meanwhile`, it checks that the page connects again, with a pause between its tries, and says again what it wants to hear about.

It works in browsers, with up to 5 people. [Limits](../reference/limits.md) says what differs from people at two computers.
