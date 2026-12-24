#!/bin/bash
# Temporary: measures where an iOS start spends its time.
T0=$(date +%s); say() { echo "[$(( $(date +%s) - T0 ))s] $*"; }
timed() { local s=$(date +%s); "${@:2}" > /tmp/out 2>&1; local c=$?; say "$1: $(( $(date +%s) - s ))s (exit $c) $(tail -c 200 /tmp/out | tr '\n' ' ')"; }
say "$(sysctl -n hw.ncpu) cpus, $(( $(sysctl -n hw.memsize) / 1073741824 )) GB, $(sw_vers -productVersion), $(uptime)"
timed axe brew install cameroncooke/axe/axe
say "list"; xcrun simctl list devices available | grep -E 'iOS|iPhone'; say "listed"
UDID=$(xcrun simctl list devices available -j | jq -r --arg v "$OSV" --arg n "$DEVICE" '[.devices|to_entries[]|select(.key|contains("iOS-"+$v))|.value[]|select(.name==$n)][0].udid')
if [ "$UDID" = null ]; then UDID=$(xcrun simctl create probe "$DEVICE" "$(xcrun simctl list runtimes -j | jq -r --arg v "$OSV" '[.runtimes[]|select(.identifier|contains("iOS-"+$v))][-1].identifier')"); fi
say "device $UDID"
(while sleep 20; do say "load $(sysctl -n vm.loadavg) $(memory_pressure -Q 2>/dev/null | tail -1)"; ps -Aceo pcpu,comm -r | sed -n 2,9p | awk '{printf "    %s %s", $1, $2} END {print ""}'; done) & SAMPLER=$!
if [ "$MODE" = tuned ]; then
  D="$HOME/Library/Developer/CoreSimulator/Devices/$UDID/data"
  mkdir -p "$D/Library/Preferences"
  for k in ReduceMotionEnabled EnhancedBackgroundContrastEnabled; do defaults write "$D/Library/Preferences/com.apple.Accessibility" $k -bool true; done
fi
s=$(date +%s)
xcrun simctl bootstatus "$UDID" -b 2>&1 | while IFS= read -r l; do say "  $l"; done
say "BOOT $(( $(date +%s) - s ))s"
if [ "$MODE" = tuned ]; then
  xcrun simctl spawn "$UDID" launchctl list | awk '{print $3}' | sort | tr '\n' ' '; echo
fi
s=$(date +%s)
for i in $(seq 60); do
  a=$(date +%s); axe describe-ui --udid "$UDID" > /tmp/ui 2>/tmp/err; c=$?
  n=$(jq '[..|objects|select(.AXLabel? and .AXLabel!="")]|length' /tmp/ui 2>/dev/null)
  say "describe-ui $(( $(date +%s) - a ))s exit $c labels ${n:-none} $(head -c 150 /tmp/err)"
  [ "${n:-0}" -gt 1 ] && break; sleep 2
done
say "HOME $(( $(date +%s) - s ))s"
timed launch xcrun simctl launch "$UDID" com.apple.Preferences
for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
  a=$(date +%s); axe describe-ui --udid "$UDID" > /tmp/ui 2>/tmp/err
  g=$(jq -c '[..|objects|select(.AXLabel?=="General")|.frame]|first' /tmp/ui)
  say "look $(( $(date +%s) - a ))s general=$g"; [ -n "$g" ] && [ "$g" != null ] && break
done
timed help axe --help
X=$(echo "$g" | jq '.x+.width/2|round'); Y=$(echo "$g" | jq '.y+.height/2|round')
timed tap axe tap -x "$X" -y "$Y" --udid "$UDID"
for i in $(seq 15); do timed look axe describe-ui --udid "$UDID"; grep -q '"About"' /tmp/out && break; done
timed shot xcrun simctl io "$UDID" screenshot /tmp/a.png
timed swipe axe swipe --start-x 1 --start-y 400 --end-x 320 --end-y 400 --udid "$UDID"
timed look axe describe-ui --udid "$UDID"
say "DONE"; kill $SAMPLER
