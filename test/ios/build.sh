#!/bin/sh
# Builds the demo app for the simulator of this Mac, without an Xcode project: build.sh <where/Demo.app>
# Next to it goes version 2 of the app, Demo-2.app.
set -eu
here=$(dirname "$0")
mkdir -p "$1"
xcrun -sdk iphonesimulator swiftc -parse-as-library -target "$(uname -m)-apple-ios17.0-simulator" -o "$1/Demo" "$here/App.swift"
cp "$here/Info.plist" "$1/"
# The same file twice, for assertLight
head -c 20000 /dev/urandom > "$1/stock.bin"
cp "$1/stock.bin" "$1/stock-old.bin"
codesign --force --sign - "$1"
next="${1%.app}-2.app"
rm -rf "$next"
cp -R "$1" "$next"
plutil -replace CFBundleShortVersionString -string 1.1 "$next/Info.plist"
codesign --force --sign - "$next"
