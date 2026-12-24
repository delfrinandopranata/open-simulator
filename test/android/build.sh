#!/usr/bin/env bash
# Build the sample app with the Android SDK alone, which GitHub's Linux machines have. Usage: build.sh <out.apk>
set -euo pipefail
out=$(realpath -m "$1")
app=$(cd "$(dirname "$0")/app" && pwd)
sdk=${ANDROID_HOME:?set ANDROID_HOME to the Android SDK}
tools=$(printf '%s\n' "$sdk"/build-tools/*[0-9]/ | sort -V | tail -1)
platform=$(printf '%s\n' "$sdk"/platforms/android-*/android.jar | sort -V | tail -1)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

mkdir -p "$work/classes" "$(dirname "$out")"
javac --release 17 -cp "$platform" -d "$work/classes" "$app/Main.java"
"$tools/d8" --min-api 26 --lib "$platform" --output "$work" $(find "$work/classes" -name '*.class')
"$tools/aapt2" link -I "$platform" --manifest "$app/AndroidManifest.xml" --min-sdk-version 26 --target-sdk-version 34 -o "$work/app.apk"
(cd "$work" && zip -q app.apk classes.dex)
"$tools/zipalign" -f 4 "$work/app.apk" "$work/aligned.apk"
keytool -genkeypair -keystore "$work/key" -storepass android -alias key -dname CN=sample -keyalg RSA -validity 30 2>/dev/null
"$tools/apksigner" sign --ks "$work/key" --ks-pass pass:android --out "$out" "$work/aligned.apk"
