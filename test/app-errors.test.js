import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dartErrors, errorsInIosLog, errorsInLogcat } from '../src/app-errors.js';

const APP = 'com.example.sample';
const apps = new Map([[APP, '3144']]);
/** Lines as `logcat -v threadtime -v epoch` writes them, a second apart, from "E flutter: words" or "9 E flutter: words" for another process. */
const log = (...lines) =>
  ['--------- beginning of main', ...lines.map((line, i) => {
    const [, pid = '3144', level, tag, message] = /^(?:(\d+) )?([A-Z]) (\S+?): (.*)$/s.exec(line);
    return `         ${100 + i}.500  ${pid}  3171 ${level} ${tag.padEnd(8)}: ${message}`;
  })].join('\n');
const errorsOf = (lines, more) => errorsInLogcat(log(...lines), { apps, ...more }).errors;

test('what a React Native app wrote with console.error is found, once and without its stack', () => {
  // As an Expo app wrote it, built for release, on Android 15.
  const lines = ['I ReactNativeJS: Running "main"', 'I ReactNativeJS: P1 plain log', 'W ReactNativeJS: P2 a warning', "E ReactNativeJS: 'P3 console error', [Error: inner]", 'E unknown:ReactNative: console.error: P3 console error Error: inner, stack:', 'E unknown:ReactNative: reactConsoleErrorHandler@1:200690', 'E ReactNativeJS:     at Cart (index.js:3)', 'W ReactNativeJS: Possible unhandled promise rejection (id: 0): Error: no stock'];
  assert.deepEqual(errorsOf(lines), ["'P3 console error', [Error: inner]", 'Possible unhandled promise rejection (id: 0): Error: no stock']);
});

test('the errors of a Flutter app are found in both of its builds', () => {
  // As an app wrote them, built for release, on Android 15.
  const release = [
    'I flutter: [IMPORTANT:flutter/shell/platform/android/android_context_gl_impeller.cc(105)] Using the Impeller rendering backend (OpenGLES).', 'I flutter: P1 plain print',
    'E flutter: [ERROR:flutter/runtime/dart_vm_initializer.cc(40)] Unhandled Exception: Bad state: P4 thrown in a timer', 'E flutter: #0      _Home.initState.<anonymous closure> (package:sample/main.dart:12)', 'E flutter: #1      Timer._createTimer (dart:async-patch/timer_patch.dart:18)', 'E flutter: ',
    'E flutter: [ERROR:flutter/runtime/dart_vm_initializer.cc(40)] Unhandled Exception: Exception: P5 lost future', 'E flutter: ',
    'I flutter: Bad state: P6 broken build', 'I flutter: #0      _Home.build.<anonymous closure> (package:sample/main.dart:16)', 'I flutter: #1      Builder.build (package:flutter/src/widgets/basic.dart:8263)',
  ];
  assert.deepEqual(errorsOf(release), ['Bad state: P4 thrown in a timer, in package:sample/main.dart:12', 'Exception: P5 lost future', 'Bad state: P6 broken build, in package:sample/main.dart:16']);
  const development = ['══╡ EXCEPTION CAUGHT BY WIDGETS LIBRARY ╞═══════════', 'The following StateError was thrown building Builder(dirty):', 'Bad state: P6 broken build', '', 'When the exception was thrown, this was the stack:', '#0      _Home.build.<anonymous closure> (package:sample/main.dart:16:3)', '#1      Builder.build (package:flutter/src/widgets/basic.dart:8263:3)', '════════════════════', 'Another exception was thrown: A RenderFlex overflowed by 507 pixels on the right.', 'fine'];
  assert.deepEqual(dartErrors(development), ['Bad state: P6 broken build, in package:sample/main.dart:16:3', 'A RenderFlex overflowed by 507 pixels on the right.']);
});

test('errors of a page inside an app, of Java, and an app that stopped answering are found', () => {
  const lines = [
    'I chromium: [INFO:CONSOLE(3)] "Uncaught TypeError: x is null", source: https://localhost/app.js?key=1 (3)', 'I chromium: [INFO:CONSOLE(4)] "hello", source: https://localhost/app.js (4)', 'E Capacitor/Console: File: http://localhost/ - Line 3 - Msg: Uncaught Error: no cart',
    'W System.err: java.lang.IllegalStateException: no stock', 'W System.err: \tat com.example.Main.show(Main.java:3)', 'W System.err: Caused by: java.io.IOException: gone', 'W System.err: connected',
    `99 E ActivityManager: ANR in ${APP} (${APP}/.Main)`, '99 E ActivityManager: ANR in com.other', 'W HWUI: Failed to initialize 101010-2 format, error = EGL_SUCCESS',
  ];
  assert.deepEqual(errorsOf(lines), ['Uncaught TypeError: x is null, in https://localhost/app.js:3', 'Uncaught Error: no cart', 'java.lang.IllegalStateException: no stock', `${APP} stopped answering (ANR)`]);
});

test('only what the apps of the flow wrote since the last look counts, also in a process that ended', () => {
  const lines = ['77 E ReactNativeJS: of another app', 'E ReactNativeJS: old', `99 I ActivityManager: Start proc 55:${APP}/u0a209 for top-activity {${APP}/.Main}`, '99 I ActivityManager: Start proc 77:com.other/u0a210 for service', '55 E ReactNativeJS: new'];
  const first = errorsInLogcat(log(...lines), { apps, after: 101.5 });
  assert.deepEqual(first, { errors: ['new'], last: 104.5 });
  assert.deepEqual(errorsInLogcat(log(...lines), { apps, after: first.last }), { errors: [], last: 104.5 });
});

test('the log of an iPhone tells the errors of React Native, Flutter and the app itself', () => {
  // As real apps wrote them on iOS 26.5, but for the last two lines.
  const lines = `Timestamp               Ty Process[PID:TID]
2026-12-29 16:50:24.759 I  sample[25943:12b01] [com.facebook.react.log:javascript] P2 a warning
2026-12-29 16:50:25.758 E  sample[25943:12b01] [com.facebook.react.log:javascript] 'P3 console error', [Error: inner]
2026-12-29 16:50:32.820 Df Runner[23713:11354] (Flutter) flutter: P2 debugPrint
2026-12-29 16:50:34.806 Df Runner[23713:11354] (Flutter) [ERROR:flutter/runtime/dart_vm_initializer.cc(40)] Unhandled Exception: Bad state: P4 thrown in a timer
#0      _Home.initState.<anonymous closure> (package:sample/main.dart:12:17)
#1      _Home.initState.at.<anonymous closure> (package:sample/main.dart:9:99)
2026-12-29 16:50:35.813 Df Runner[23713:11354] (Flutter) [ERROR:flutter/runtime/dart_vm_initializer.cc(40)] Unhandled Exception: Exception: P5 lost future
2026-12-29 16:50:36.000 E  My App[7:1f] (My App) [com.example.shop:cart] no tea left
2026-12-29 16:50:37.000 I  sample[25943:12b01] [com.facebook.react.log:javascript] Possible unhandled promise rejection (id: 0): Error: no stock
`;
  const all = errorsInIosLog(lines);
  assert.deepEqual(all, {
    errors: ["'P3 console error', [Error: inner]", 'no tea left', 'Possible unhandled promise rejection (id: 0): Error: no stock', 'Bad state: P4 thrown in a timer, in package:sample/main.dart:12:17', 'Exception: P5 lost future'],
    last: '2026-12-29 16:50:37.000',
  });
  assert.deepEqual(errorsInIosLog(lines, { after: '2026-12-29 16:50:34.806' }).errors, ['no tea left', 'Possible unhandled promise rejection (id: 0): Error: no stock', 'Exception: P5 lost future']);
  assert.deepEqual(errorsInIosLog(lines, { after: all.last }), { errors: [], last: all.last });
});
