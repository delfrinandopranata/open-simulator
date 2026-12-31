#!/usr/bin/env bash
# Build the sample app with the Android SDK alone, which GitHub's Linux machines have. Usage: build.sh <out.apk>
# Next to it go version 2 of the app (<out>-2.apk) and a version 3 that another key signed (<out>-other.apk)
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
for key in key other; do
  keytool -genkeypair -keystore "$work/$key" -storepass android -alias key -dname CN=sample -keyalg RSA -validity 30 2>/dev/null
done
# A picture with more dots than any phone shows, and the same file twice
mkdir -p "$work/assets/old"
node "$(dirname "$0")/heavy-picture.mjs" "$work/assets/wall.png"
head -c 20000 /dev/urandom > "$work/assets/stock.bin"
cp "$work/assets/stock.bin" "$work/assets/old/stock.bin"
make() { # make <version> <key> <out.apk>
  rm -f "$work/app.apk"
  "$tools/aapt2" link -I "$platform" --manifest "$app/AndroidManifest.xml" --min-sdk-version 26 --target-sdk-version 34 --version-code "$1" --version-name "$1.0" -o "$work/app.apk"
  (cd "$work" && zip -q app.apk classes.dex && zip -qr -n .png app.apk assets)
  "$tools/zipalign" -f 4 "$work/app.apk" "$work/aligned.apk"
  "$tools/apksigner" sign --ks "$work/$2" --ks-pass pass:android --out "$3" "$work/aligned.apk"
}
make 1 key "$out"
make 2 key "${out%.apk}-2.apk"
make 3 other "${out%.apk}-other.apk"
