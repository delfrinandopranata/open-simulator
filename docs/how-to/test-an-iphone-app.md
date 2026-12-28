# Test your own iOS app

Build it for the simulator, for example with `xcodebuild -sdk iphonesimulator` or the [steps for Expo and Flutter](../build-your-app.md), and pass the `.app` folder or a zip of it to `install`. A crash fails the step here too, with what the app said last, such as `Fatal error: no user`.

An iOS app asks for its permissions, as on a user's iPhone. `install: { path: build/MyApp.app, grant: true }` gives it contacts, photos, location, the microphone and the others that Apple's simulator can grant. Notifications are not among them: tap `Allow` when the app asks, before a `push` step. `fresh: true` takes them back. To see what the app does when a person refuses, start it with the answer: `launch: { app: com.example.myapp, permissions: { location: deny } }`.

iOS keeps what an app saved in the keychain, also after `fresh: true`.
