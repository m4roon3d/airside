#!/usr/bin/env bash
# Runs inside the emulator job: install, open each tab and the new features, screenshot, collect logs.
set -x
mkdir -p out
adb install -r airside.apk
P=io.github.m4roon3d.airside
# Notifications and location are granted up front so the run doesn't stop at system prompts.
adb shell pm grant $P android.permission.POST_NOTIFICATIONS || true
adb shell pm grant $P android.permission.ACCESS_FINE_LOCATION || true
adb shell pm grant $P android.permission.ACCESS_COARSE_LOCATION || true
adb emu geo fix 77.62 13.05 || true
adb logcat -c
adb shell monkey -p $P -c android.intent.category.LAUNCHER 1
sleep 25
shot() { adb exec-out screencap -p > "out/$1.png"; }
# Tap the first on-screen element whose text or description matches $1 (WebView content shows up in uiautomator dumps).
tapText() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
  local xy
  xy=$(python3 - "$1" <<'PY'
import re, sys, xml.etree.ElementTree as ET
pat = re.compile(sys.argv[1], re.I)
try: root = ET.parse('/tmp/ui.xml').getroot()
except Exception: print(''); sys.exit()
for n in root.iter('node'):
    t = (n.get('text') or '') + ' ' + (n.get('content-desc') or '')
    if pat.search(t):
        m = re.findall(r'\d+', n.get('bounds') or '')
        if len(m) == 4:
            x1, y1, x2, y2 = map(int, m)
            if y2 > y1 and 0 < (y1 + y2) // 2 < 2300:
                print((x1 + x2) // 2, (y1 + y2) // 2); break
PY
)
  if [ -n "$xy" ]; then adb shell input tap $xy; echo "tapped '$1' at $xy"; else echo "NOT FOUND: $1"; fi
  sleep "${2:-5}"
}
nav() { adb shell input tap "$1" 2245; sleep "${2:-6}"; }  # bottom nav: Radar 108, Status 324, Airports 540, Fares 756, Seat 972

shot 01-radar
tapText "What.s overhead" 3
tapText "Use my location" 10
shot 02-overhead
adb shell input keyevent KEYCODE_BACK; sleep 2
nav 540 8; shot 03-airports
tapText "^Arrivals" 3; shot 04-airports-arrivals
nav 324 8
tapText "^6E 2134$" 8
shot 05-status
adb shell input swipe 540 1700 540 900 400; sleep 2
tapText "Follow 6E 2134" 4
shot 06-status-following
adb shell input swipe 540 1700 540 700 400; sleep 3
shot 07-wheres-my-plane
tapText "^Alerts" 3
tapText "Send a test alert" 6
shot 08-alerts
adb shell dumpsys notification --noredact | grep -iE "pkg=$P|android.title=|android.text=" | head -20 > out/notifications.txt
cat out/notifications.txt
adb shell input keyevent KEYCODE_BACK; sleep 2
nav 756 10; shot 09-fares
tapText "Watch for price drops" 4; shot 10-fares-watch
nav 972; shot 11-seat
nav 108 8; shot 12-radar-again
# Background checker: list its scheduled job and run it once.
adb shell dumpsys jobscheduler | grep -iE "$P" | head -20 > out/jobs.txt; cat out/jobs.txt
for id in $(adb shell dumpsys jobscheduler | grep -oE "JOB #u0a[0-9]+/[0-9]+: [0-9a-f]+ $P" | sed -E 's#.*/([0-9]+):.*#\1#' | sort -u); do
  adb shell cmd jobscheduler run -f $P "$id" || true
done
sleep 15
adb shell input keyevent KEYCODE_HOME; sleep 2
adb shell pidof $P > out/still-running.txt || echo "not running" > out/still-running.txt
adb logcat -d | grep -iE "chromium|Capacitor|console|AndroidRuntime|FATAL|airside runner|BackgroundRunner|WM-" > out/logcat.txt || true
cat out/still-running.txt
grep -iE "airside runner|uncaught|error|FATAL" out/logcat.txt | grep -v "Failed to load resource" | head -40
# Print small copies of the screenshots into the log, so they can be read without downloading artifacts.
for f in out/*.png; do
  python3 -c "import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert('RGB');im.thumbnail((540,1200));im.save(sys.argv[1]+'.jpg',quality=70)" "$f"
  echo "SHOT-BEGIN $(basename "$f")"; base64 -w0 "$f.jpg"; echo; echo "SHOT-END"
done
exit 0
