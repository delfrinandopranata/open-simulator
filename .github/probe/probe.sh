#!/bin/bash
# Temporary: measures what a quieter simulator is worth.
T0=$(date +%s); say() { echo "[$(( $(date +%s) - T0 ))s] $*"; }
(sleep 660; say TIMEOUT; ps -Aceo pid,etime,command | grep -E 'axe|simctl|brew|find' | head -20; kill -9 $$) & WATCHDOG=$!
timed() { local s=$(date +%s); "${@:2}" > /tmp/out 2>&1; local c=$?; say "$1: $(( $(date +%s) - s ))s (exit $c) $(tail -c 160 /tmp/out | tr '\n' ' ')"; }
if [[ $MODE == *host* ]]; then
  sudo launchctl bootout system/com.apple.diagnosticd; sudo launchctl disable system/com.apple.diagnosticd; sudo mdutil -a -i off >/dev/null
fi
brew install cameroncooke/axe/axe > /tmp/brew 2>&1 & BREW=$!
UDID=$(xcrun simctl list devices available -j | jq -r --arg v "$OSV" --arg n "$DEVICE" '[.devices|to_entries[]|select(.key|contains("iOS-"+$v))|.value[]|select(.name==$n)][0].udid')
ROOT=$(xcrun simctl list runtimes -j | jq -r --arg v "$OSV" '[.runtimes[]|select(.identifier|contains("iOS-"+$v))][-1].runtimeRoot')
D="$HOME/Library/Developer/CoreSimulator/Devices/$UDID/data"
say "device $UDID root $ROOT"
(while sleep 20; do say "load $(sysctl -n vm.loadavg)"; ps -Aceo pcpu,comm -r | sed -n 2,11p | awk '{printf "    %s %s", $1, $2} END {print ""}'; [ -n "$QUIET_PS" ] || ps -Axo nice= | sort -n | uniq -c | tr '\n' ' '; echo; done) & SAMPLER=$!
KEEP='launchd_sim|SpringBoard|backboardd|lsd|containermanagerd|containermanagerd_system|runningboardd|logd|notifyd|cfprefsd|distnoted|migrationpluginwrapper|migrat|installd|installcoordinationd|FrontBoard|configd_sim|securityd|trustd|tccd|cfprefsd|SimRenderServer|SimMetalHost|MTLCompilerService|CoreSimulatorBridge|Preferences|MobileSafari|UIKitApplication|iokitsimd|mobileassetd|fontservicesd|iconservicesagent|PosterBoard|pkd|kbd|accountsd|geod|locationd|usernotificationsd|useractivityd|splashboardd|AccessibilityUIServer|xpcproxy_sim|com.apple.WebKit.*|datamigrator'
(while sleep 1; do
  ps -Axo pid=,nice=,comm= | awk -v keep="^($KEEP)\$" '$2 == 0 && /RuntimeRoot/ { n = $0; sub(/.*\//, "", n); if (n !~ keep) print $1 }' | xargs renice -n 19 -p > /dev/null 2>&1
  if [[ $MODE == *up* ]]; then ps -Axo pid=,nice=,comm= | awk -v keep="^($KEEP|axe|simctl)\$" '$2 == 0 && /RuntimeRoot|CoreSimulator|axe$/ { n = $0; sub(/.*\//, "", n); if (n ~ keep) print $1 }' | xargs sudo renice -n -10 -p > /dev/null 2>&1; fi
done) & NICER=$!
s=$(date +%s)
xcrun simctl bootstatus "$UDID" -b 2>&1 | grep --line-buffered -E 'Waiting' | uniq | while IFS= read -r l; do say "  $l"; done
say "BOOT $(( $(date +%s) - s ))s"
wait $BREW; say "brew done"
xcrun simctl spawn "$UDID" launchctl print-disabled system | grep -c disabled
say "running: $(xcrun simctl spawn "$UDID" launchctl list | awk '$1!="-"{print $3}' | sort | tr '\n' ' ')"
s=$(date +%s)
for i in $(seq 60); do
  a=$(date +%s); axe describe-ui --udid "$UDID" > /tmp/ui 2>/tmp/err; c=$?
  n=$(jq '[..|objects|select(.AXLabel? and .AXLabel!="")]|length' /tmp/ui 2>/dev/null)
  say "describe-ui $(( $(date +%s) - a ))s exit $c labels ${n:-none} $(head -c 90 /tmp/err)"
  [ "${n:-0}" -gt 1 ] && break; sleep 2
done
say "HOME $(( $(date +%s) - s ))s"
timed launch xcrun simctl launch "$UDID" com.apple.Preferences
for i in $(seq 15); do
  a=$(date +%s); axe describe-ui --udid "$UDID" > /tmp/ui 2>/tmp/err
  g=$(jq -c '[..|objects|select(.AXLabel?=="General")|.frame]|first' /tmp/ui)
  say "look $(( $(date +%s) - a ))s general=$g"; [ -n "$g" ] && [ "$g" != null ] && break
done
timed tap axe tap -x "$(echo "$g" | jq '.x+.width/2|round')" -y "$(echo "$g" | jq '.y+.height/2|round')" --udid "$UDID"
for i in $(seq 15); do timed look axe describe-ui --udid "$UDID"; grep -q '"About"' /tmp/out && break; done
timed shot xcrun simctl io "$UDID" screenshot /tmp/a.png
timed swipe axe swipe --start-x 1 --start-y 400 --end-x 320 --end-y 400 --udid "$UDID"
timed look axe describe-ui --udid "$UDID"
timed safari xcrun simctl openurl "$UDID" https://example.com
for i in $(seq 6); do timed look axe describe-ui --udid "$UDID"; grep -q 'Example Domain' /tmp/out && break; done
say "DONE"; kill $SAMPLER $WATCHDOG $NICER
