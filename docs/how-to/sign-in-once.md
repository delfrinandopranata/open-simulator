# Sign in once for many flows

Most flows of an app start with the same sign-in. Let one flow sign in and keep the session, and start the others signed in:

```yaml
# flows/01-sign-in.yaml
target: browser
steps:
  - open: http://localhost:3000/login
  - type: { text: ada@example.com, into: Email }
  - type: { secret: login_password, into: Password }
  - tap: Sign in
  - assertVisible: Welcome, Ada
  - saveSession: ada
```

```yaml
# flows/02-orders.yaml
target: browser
steps:
  - useSession: ada
  - open: http://localhost:3000/orders
  - assertVisible: Your orders
```

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run flows
```

The flow with `saveSession` runs before those with `useSession`, whatever their names are. With `--parallel`, they wait for it. If you choose only some flows with `--tag` or `--shard`, the one that signs in runs as well, once on each machine.

A session holds the cookies of all sites in the flow and what they put into `localStorage` and IndexedDB. Put the `assertVisible` before `saveSession`, so that the sign-in has ended by then.

## Keep one for each role

```yaml
steps:
  - person: Ada
  - useSession: admin
  - open: http://localhost:3000/team
  - person: Ben
  - useSession: member
  - open: http://localhost:3000/team
  - assertNotVisible: Remove member
```

## Check where the sign-in leads

Somebody taps a link to an order in a mail, signs in, and lands on the start page. `assertSignsIn` finds that. Put it on a page that only people who are signed in see:

```yaml
steps:
  - useSession: ada
  - open: http://localhost:3000/orders?status=open
  - assertSignsIn:
      - type: { text: ada@example.com, into: Email }
      - type: { secret: login_password, into: Password }
      - tap: Sign in
```

It also finds a sign-in page that sends people to any site that stands in its address, as in `/login?next=https://...`. To see whether the sign-out works, use `assertSignsOut`. To see whether a second open tab notices it, use `assertOtherTab`.

## Check that people stay signed in

The key of a session is often over after some minutes, and the page then gets a new one by itself. When a page loads three things at once, all three are refused together. A page that renews the session three times gets people signed out by many servers, and one that repeats only the first of them stays half empty. `assertRenews` opens the page with such a key:

```yaml
steps:
  - open: http://localhost:3000/orders
  - assertRenews
```

```text
❌ assertRenews: when the key of the session is over, people notice it:
"3 orders", "2 messages" are missing afterwards. Ask again for what was refused, once the new key is there
```

## Where a session is kept

A kept session opens the account without a password. open-simulator writes it into your home folder, in `~/.local/state/open-simulator/sessions`, readable only by you. It is not in your project, so it cannot be committed, and not in the report. What looks like a key in it shows as `•••` in reports, though a screenshot still shows whatever your app displays.

- Each project folder has sessions of its own.
- Saving under the same name replaces the older one. To remove all of them, delete that folder.
- On GitHub, a session lasts as long as the job. With [several jobs](test-in-github-actions.md#share-the-flows-between-jobs), each signs in for its own flows.
- Use an account made for tests, never one of a real person.

[Limits](../reference/limits.md) says what a session leaves out.
