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
(while sleep 20; do say "load $(sysctl -n vm.loadavg)"; ps -Aceo pcpu,comm -r | sed -n 2,11p | awk '{printf "    %s %s", $1, $2} END {print ""}'; done) & SAMPLER=$!
if [[ $MODE == *learn* ]]; then
  ls "$ROOT/System/Library/LaunchDaemons" "$ROOT/System/Library/LaunchAgents" | sed 's/.plist$//' | tr '\n' ' '; echo
  timed boot xcrun simctl boot "$UDID"
  timed disable xcrun simctl spawn "$UDID" launchctl disable system/com.apple.siriknowledged
  timed disable2 xcrun simctl spawn "$UDID" launchctl disable user/501/com.apple.siriknowledged
  timed printdisabled xcrun simctl spawn "$UDID" launchctl print-disabled system; cat /tmp/out | head -40
  sudo find "$D/.." /private/var/db /private/tmp /private/var/folders -name 'disabled*.plist' -mmin -3 2>/dev/null | sort -u | while read -r f; do say "FILE $f"; plutil -p "$f"; done
  timed shutdown xcrun simctl shutdown "$UDID"; timed erase xcrun simctl erase "$UDID"
fi
if [[ $MODE == *quiet* ]]; then
  # Everything with one of these words in its name.
  ls "$ROOT/System/Library/LaunchDaemons" "$ROOT/System/Library/LaunchAgents" | grep plist | sed 's/.plist$//' | grep -iE 'siri|assistant|intelligence|knowledge|suggest|triald|biome|nano|paired|watch|screentime|usagetracking|icloud|itunescloud|bookmark|mail|homed|homekit|news|weather|stocks|tips|podcast|diagnostic|analytics|adprivacy|spotlight|searchd|corespeech|voice|photoanalysis|mediaanalysis|findmy|wallet|passd|gamed|ams|statuskit|chronod|family|duet|proactive|parsec|translation|summar|accessoryupdater|softwareupdate|feedback|rapport|sharing|tipsd|linkd' > /tmp/off
  say "off: $(tr '\n' ' ' < /tmp/off)"
  mkdir -p "$D/var/db/com.apple.xpc.launchd" "$D/private/var/db/com.apple.xpc.launchd"
  { echo '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>'; while read -r l; do echo "<key>$l</key><true/>"; done < /tmp/off; echo '</dict></plist>'; } > /tmp/disabled.plist
  for f in disabled.plist disabled.501.plist; do cp /tmp/disabled.plist "$D/var/db/com.apple.xpc.launchd/$f"; done
  ls -la "$D" "$D/var/db/com.apple.xpc.launchd"
fi
s=$(date +%s)
xcrun simctl bootstatus "$UDID" -b 2>&1 | grep --line-buffered -E 'Elapsed=|Reason' | while IFS= read -r l; do say "  $l"; done
say "BOOT $(( $(date +%s) - s ))s"
wait $BREW; say "brew done"
xcrun simctl spawn "$UDID" launchctl print-disabled system | head -20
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
for i in $(seq 8); do timed look axe describe-ui --udid "$UDID"; grep -q 'Example Domain' /tmp/out && break; done
say "DONE"; kill $SAMPLER $WATCHDOG
