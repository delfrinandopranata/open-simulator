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
ls "$ROOT/System/Library/LaunchDaemons" "$ROOT/System/Library/LaunchAgents" | grep plist | sed 's/.plist$//' | grep -iE 'siri|assistant|intelligence|knowledge|suggest|triald|biome|nano|screentime|usagetracking|icloud|bookmark|maild|exchangesync|homed|homeevents|newsd|weatherd|tipsd|musicd|diagnostic|adprivacy|promotedcontent|spotlight|searchd|searchtool|corespeech|voicebank|speechmodel|photoanalysis|mediaanalysis|findmy|gamed|gamesaved|ams|statuskit|chronod|family|parsec|translationd|feedback|rapport|sharingd|linkd|apsd$|fitness|fitcore|financed|finhealth|sleepd|activityawards|activitysharing|tvremoted|shazamd|modelcatalog|generative|relatived|routined|peopled|dmd$|proactive|geoanalytics|carkit|carplay|seymour|mobileassetd|watch|backup' > /tmp/off
say "off: $(tr '\n' ' ' < /tmp/off)"
touch /tmp/mark
timed boot xcrun simctl boot "$UDID"
if [[ $MODE == file ]]; then
  timed disable xcrun simctl spawn "$UDID" launchctl disable system/com.apple.siriknowledged
  sleep 2
  F=$(sudo grep -rlsa siriknowledged "$HOME/Library/Developer/CoreSimulator/Devices/$UDID" /private/var/db/com.apple.xpc.launchd /private/tmp /private/var/tmp /private/var/run 2>/dev/null | head -20); say "with name: $F"
  sudo find /private/var /private/tmp "$HOME/Library/Developer/CoreSimulator" "$HOME/Library/Logs" /Library/Developer -xdev -name '*.plist' -newer /tmp/mark -size -200k 2>/dev/null > /tmp/new
  sudo chmod a+r /tmp/new; while read -r f; do sudo plutil -p "$f" 2>/dev/null | grep -q siriknowledged && { say "FILE $f"; sudo ls -la "$f"; sudo plutil -p "$f"; echo "$f" >> /tmp/found; }; done < /tmp/new
  timed shutdown xcrun simctl shutdown "$UDID"
  while read -r f; do sudo python3 -I - "$f" /tmp/off <<'PY'
import plistlib, sys
p = sys.argv[1]; d = plistlib.load(open(p, 'rb')); off = open(sys.argv[2]).read().split()
def add(x):
    if isinstance(x, dict):
        if 'com.apple.siriknowledged' in x: x.update({o: x['com.apple.siriknowledged'] for o in off}); return
        for v in x.values(): add(v)
add(d); f = open(p, 'r+b'); f.truncate(); plistlib.dump(d, f)
PY
  say "changed $f"; done < /tmp/found
else
  a=$(date +%s); sed 's#^#system/#' /tmp/off | xargs -P 6 -n 1 xcrun simctl spawn "$UDID" launchctl disable > /tmp/dis 2>&1; say "disable all: $(( $(date +%s) - a ))s, $(wc -l < /tmp/off) services; $(sort /tmp/dis | grep -v switch | uniq -c | head -5)"
  timed shutdown xcrun simctl shutdown "$UDID"
fi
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
say "DONE"; kill $SAMPLER $WATCHDOG
