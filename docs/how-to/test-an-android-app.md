# Test your own Android app

```yaml
target: android
steps:
  - install: { path: app/build/outputs/apk/debug/app-debug.apk, grant: false }
  - launch: com.example.myapp
  - tap: Take a photo
  - tap: While using the app
  - open: myapp://cart/7
  - waitFor: Your cart
  - rotate: landscape
  - assertVisible: Your cart
  - logs
```

If the app crashes, the step fails with the exception and the lines where it happened, even if the tap itself worked. `install` prints the name of a new app, for the `launch` step. By default it grants every permission, so no prompt gets in the way; `grant: false` shows them. To see what the app does when a person refuses, start it with the answer: `launch: { app: com.example.myapp, permissions: { camera: deny } }`. `open` with an `app` tests an `https` link before Android has verified your domain.
