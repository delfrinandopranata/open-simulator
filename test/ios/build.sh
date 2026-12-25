#!/bin/sh
# Builds the demo app for the simulator of this Mac, without an Xcode project: build.sh <where/Demo.app>
set -eu
here=$(dirname "$0")
mkdir -p "$1"
xcrun -sdk iphonesimulator swiftc -parse-as-library -target "$(uname -m)-apple-ios17.0-simulator" -o "$1/Demo" "$here/App.swift"
cp "$here/Info.plist" "$1/"
codesign --force --sign - "$1"
