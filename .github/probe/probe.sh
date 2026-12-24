#!/bin/bash
# Temporary: measures what a quieter simulator is worth.
T0=$(date +%s); say() { echo "[$(( $(date +%s) - T0 ))s] $*"; }
(sleep 700; say TIMEOUT; ps -Aceo pid,etime,command | grep -E 'axe|simctl|brew|find' | head -20; kill -9 $$) & WATCHDOG=$!
timed() { local s=$(date +%s); "${@:2}" > /tmp/out 2>&1; local c=$?; say "$1: $(( $(date +%s) - s ))s (exit $c) $(tail -c 160 /tmp/out | tr '\n' ' ')"; }
if [[ $MODE == *host* ]]; then
  sudo launchctl bootout system/com.apple.diagnosticd; sudo launchctl disable system/com.apple.diagnosticd; sudo mdutil -a -i off >/dev/null
fi
brew install cameroncooke/axe/axe > /tmp/brew 2>&1 & BREW=$!
UDID=$(xcrun simctl list devices available -j | jq -r --arg v "$OSV" --arg n "$DEVICE" '[.devices|to_entries[]|select(.key|contains("iOS-"+$v))|.value[]|select(.name==$n)][0].udid')
ROOT=$(xcrun simctl list runtimes -j | jq -r --arg v "$OSV" '[.runtimes[]|select(.identifier|contains("iOS-"+$v))][-1].runtimeRoot')
D="$HOME/Library/Developer/CoreSimulator/Devices/$UDID/data"
say "device $UDID root $ROOT"
(while sleep 30; do say "load $(sysctl -n vm.loadavg)"; ps -Aceo pcpu,comm -r | sed -n 2,8p | awk '{printf "    %s %s", $1, $2} END {print ""}'; done) & SAMPLER=$!
ls "$ROOT/System/Library/LaunchDaemons" "$ROOT/System/Library/LaunchAgents" | grep plist | sed 's/.plist$//' > /tmp/all
if [[ $MODE == most ]]; then grep -iE 'siri|assistant|intelligence|knowledge|suggest|triald|biome|nano|screentime|usagetracking|icloud|bookmark|maild|exchangesync|homed|homeevents|newsd|weatherd|tipsd|musicd|adprivacy|promotedcontent|spotlight|searchd|searchtool|corespeech|voicebank|speechmodel|photoanalysis|mediaanalysis|findmy|gamed|gamesaved|ams|statuskit|chronod|family|parsec|translationd|feedback|rapport|sharingd|linkd|apsd$|fitness|fitcore|financed|finhealth|activityawards|activitysharing|tvremoted|shazamd|modelcatalog|generative|relatived|routined|peopled|dmd$|proactive|geoanalytics|carkit|carplay|seymour|watch|backup' /tmp/all | grep -vE 'dmd$|financed|searchd|searchtool|spotlight' > /tmp/off
else printf 'com.apple.%s\n' chronod apsd intelligenceplatformd fitnessintelligenced fitcore fitcore.session mediaanalysisd photoanalysisd siriactionsd siriinferenced siriknowledged assistantd assistant_service corespeechd suggestd translationd nanotimekitcompaniond ScreenTimeAgent SafariBookmarksSyncAgent icloudmailagent email.maild homed newsd voicebankingd amsengagementd ap.adprivacyd ap.promotedcontentd triald linkd biomed biomesyncd weatherd findmy.findmylocated sharingd activityawardsd activitysharingd homeeventsd voiced modelcatalogd ModelCatalogAgent generativeexperiencesd knowledgeconstructiond intelligencecontextd intelligenceflowd intelligencetasksd tipsd gamed relatived peopled routined parsecd parsec-fbf StatusKitAgent feedbackd shazamd assistant_cdmd nanobackupd nanoprefsyncd nanoregistryd geoanalyticsd softwareupdateservicesd musicd > /tmp/off; fi
say "off: $(wc -l < /tmp/off)"
S="/private/var/tmp/com.apple.CoreSimulator.SimDevice.$UDID"; ls -la "$S" 2>&1; mkdir -p "$S"
{ echo '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>'; while read -r l; do echo "<key>$l</key><true/>"; done < /tmp/off; echo '</dict></plist>'; } > "$S/disabled.plist"
(sleep 200; say "missed:"; xcrun simctl spawn "$UDID" log show --last 20s --style compact 2>/dev/null | grep 'failed lookup' | grep -oE 'name = [^,]+, .*requestor = [A-Za-z]+' | sed 's/flags = [^,]*, //' | sort | uniq -c | sort -rn | head -25) &
s=$(date +%s)
xcrun simctl bootstatus "$UDID" -b 2>&1 | grep --line-buffered -E 'Waiting' | uniq | while IFS= read -r l; do say "  $l"; done
say "BOOT $(( $(date +%s) - s ))s"
wait $BREW; command -v axe > /dev/null || { tail -5 /tmp/brew; brew install cameroncooke/axe/axe > /tmp/brew 2>&1; }; say "brew done"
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
