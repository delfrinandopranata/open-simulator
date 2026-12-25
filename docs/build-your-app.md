# Build your Expo or Flutter app for a cloud run

A cloud run tests an app that the workflow builds first. Put the step for your framework into `.github/workflows/open-simulator.yml`, in place of the comment `# Build your app here`, and push it to your default branch. Then name the app when you start a run:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 cloud flow.yaml --target android --app MyApp.apk
npx -y github:delfrinandopranata/open-simulator#v1 cloud flow.yaml --target ios --app MyApp.app
```

The flow starts the app by its id: `- launch: com.example.myapp`.

Both steps build the release version, except for Flutter on iOS, where the simulator only runs debug builds. They build for the processor of GitHub's free machines only, which saves time. Do not publish these builds to a store. In our tests with new apps, the step took 3 to 5 minutes for Android and 7 to 12 for iOS. The workflow stops after 40 minutes, so raise `timeout-minutes` if your app is much larger.

## Expo

Set `ios.bundleIdentifier` and `android.package` in `app.json` first, because the build cannot ask for them.

```yaml
      - env:
          TARGET: ${{ fromJSON(needs.plan.outputs.request).target }}
        run: |
          if [ "$TARGET" = browser ]; then exit 0; fi
          npm ci
          npx expo prebuild --platform "$TARGET"
          if [ "$TARGET" = ios ]; then
            xcodebuild -workspace ios/*.xcworkspace -scheme "$(basename ios/*.xcworkspace .xcworkspace)" \
              -configuration Release -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
              -derivedDataPath ios/build -quiet CODE_SIGNING_ALLOWED=NO ARCHS=x86_64 ONLY_ACTIVE_ARCH=NO
            mv ios/build/Build/Products/Release-iphonesimulator/*.app MyApp.app
          else
            (cd android && ./gradlew assembleRelease -q -PreactNativeArchitectures=x86_64)
            mv android/app/build/outputs/apk/release/app-release.apk MyApp.apk
          fi
```

## Flutter

```yaml
      - env:
          TARGET: ${{ fromJSON(needs.plan.outputs.request).target }}
        run: |
          if [ "$TARGET" = browser ]; then exit 0; fi
          git clone -q --depth 1 -b stable https://github.com/flutter/flutter.git "$RUNNER_TEMP/flutter"
          export PATH="$RUNNER_TEMP/flutter/bin:$PATH"
          if [ "$TARGET" = ios ]; then
            flutter build ios --simulator
            mv build/ios/iphonesimulator/Runner.app MyApp.app
          else
            flutter build apk --release --target-platform android-x64
            mv build/app/outputs/flutter-apk/app-release.apk MyApp.apk
          fi
```
