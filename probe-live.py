import re,sys
kind=sys.argv[1]; p='test/android/live.mjs'; s=open(p).read()
if kind=='upright': s=re.sub(r"\{ zoom: \{ direction: 'in', x: 600.*'Zoom: out, right'\), \{ swipe","{ swipe",s)
if kind=='sideways': s=re.sub(r"  await passes\('zoom'.*\n","",s)
s=s.replace("  const report = await flow(name, steps);\n  assert.ok","""  const report = await flow(name, steps);
  if (!report.ok) {
    const sh = async (c) => (await driver.shell(c, { check: false })).stdout;
    console.log('DUMP', await sh('dumpsys window | grep -E "mCurrentFocus|mFocusedApp|mInTouchMode"'));
    console.log('DUMP', await sh('dumpsys input | grep -nE "^Input|FocusedApp|FocusedWindow|FocusRequests|TouchStates|Pending|InboundQueue|Outbound|WaitQueue|  [0-9]: name=|down" | head -60'));
    console.log('DUMP', await sh('dumpsys input_method | grep -E "mInputShown|mServedView|mCurFocusedWindow |mCurClient|mBoundToMethod" | head'));
    console.log('DUMP', await sh('logcat -d -t 1500 | grep -iE "InputDispatcher|InputReader|InputManager|InputMethodM|WindowManager|LatinIME|Keyboard" | tail -60'));
    const { writeFileSync, readFileSync } = await import('node:fs'); const { execFileSync } = await import('node:child_process');
    writeFileSync('s.png', await driver.screenshot()); execFileSync('convert', ['s.png', '-resize', '360x', '-quality', '50', 's.jpg']);
    readFileSync('s.jpg').toString('base64').match(/.{1,900}/g).forEach((l) => console.log(`IMG ${l}`));
  }
  assert.ok""",1)
open(p,'w').write(s)
