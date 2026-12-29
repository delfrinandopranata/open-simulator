# Prepare data before a flow

A flow that tests a cart with two teas needs that cart first. Let it ask your server for that, and it starts the same every time:

```yaml
target: browser
steps:
  - request: { url: http://localhost:3000/api/test/reset, method: POST }
  - request:
      url: http://localhost:3000/api/orders
      body: { customer: ada@example.com, items: [{ tea: green, count: 2 }] }
      read: id
      as: order
  - open: http://localhost:3000/orders/${order}
  - assertVisible: Order ${order}
```

A `body` goes out with POST, as JSON if it has fields. `read` picks a value from a JSON answer, such as `items.0.id`, and `as` gives it a name for later steps. Without `read`, `as` remembers the whole answer.

The step runs on the computer that runs the flow, so `localhost` is that computer, also when the flow tests an Android or iOS app.

## Sign in to your server

```yaml
steps:
  - request: { url: https://staging.example.com/api/orders/42, method: DELETE, secret: api_token, status: 204 }
```

`secret` sends the environment variable `OPEN_SIMULATOR_SECRET_API_TOKEN` as `Authorization: Bearer ...`. Its value never shows in a report. For another header, use `headers: { X-Tenant: demo }`; the values of headers that look like keys are hidden too.

## Check what the app did

A flow can also ask the server afterwards whether an order really arrived:

```yaml
steps:
  - tap: Pay
  - assertVisible: Thank you
  - request: { url: 'http://localhost:3000/api/orders?customer=ada@example.com', contains: [{ state: paid }] }
```

`contains` takes a text of the answer, or fields with their values. The step asks once, so let the flow wait for the app first, here with `assertVisible`.

## Keep it away from real data

A step that resets data does what it says. Give your server such addresses only where it runs for tests, and point flows at that server.
