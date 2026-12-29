#!/usr/bin/env bash
# Build src/drivers/android-reader.dex, always with the same tools, so that everyone gets the same bytes.
# Usage: build.sh <out.dex>, or build.sh --check to compare the one in the repository with its source.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
kept=$here/../../../src/drivers/android-reader.dex
sdk=${ANDROID_HOME:?set ANDROID_HOME to the Android SDK}
tools=$sdk/build-tools/36.0.0
platform=$sdk/platforms/android-36/android.jar
if [ ! -x "$tools/d8" ] || [ ! -f "$platform" ]; then
  yes | "$sdk/cmdline-tools/latest/bin/sdkmanager" 'build-tools;36.0.0' 'platforms;android-36' >/dev/null
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

javac -nowarn --release 11 -g:none -cp "$platform" -d "$work" "$here"/*.java
"$tools/d8" --release --min-api 26 --lib "$platform" --output "$work" "$work"/*.class
if [ "$1" = --check ]; then
  if ! cmp "$work/classes.dex" "$kept"; then
    echo "src/drivers/android-reader.dex does not come from the Java files in test/android/reader. Run test/android/reader/build.sh src/drivers/android-reader.dex." >&2
    echo "Without the Android SDK, take the right file from here: put the lines below into right.txt and run base64 -d right.txt > src/drivers/android-reader.dex" >&2
    base64 "$work/classes.dex" >&2
    exit 1
  fi
else
  cp "$work/classes.dex" "$1"
fi
