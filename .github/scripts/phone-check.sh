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
adb logcat -G 16M || true
adb shell monkey -p $P -c android.intent.category.LAUNCHER 1
sleep 25
shot() { adb exec-out screencap -p > "out/$1.png"; }
# The radar redraws every second, so uiautomator never sees an idle screen. Taps use fixed
# positions instead, measured on a 411x841 CSS viewport (pixel_6 at 2.625x, header ends at y=280 px).
DIED=0
alive() {  # if airside is gone, print why once and start it again
  if adb shell pidof $P >/dev/null; then return; fi
  echo "--- airside not running after: $1"
  if [ $DIED = 0 ]; then
    adb logcat -d | grep -E "ActivityManager: (Killing|Process|Force|Start proc)|AndroidRuntime|FATAL|DEBUG  |died|$P|Capacitor/Console" | grep -v "Handling local" | tail -60
    DIED=1
  fi
  adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 20
}
tap() { adb shell input tap "$1" "$2"; sleep "${3:-5}"; alive "tap $1 $2"; }
nav() { tap "$1" 2245 "${2:-6}"; }  # bottom nav: Radar 108, Status 324, Airports 540, Fares 756, Seat 972

shot 01-radar
tap 240 487 3            # What's overhead?
shot 02-overhead-ask
tap 539 1029 8           # Use my location
shot 03-overhead
sleep 15; shot 03b-overhead-later
echo "--- after location: pid $(adb shell pidof $P)"
adb logcat -d > out/logcat-location.txt
grep -iE "$P|cr_|chromium|geoloc|ActivityManager: (Process|Killing|Force)|DEBUG|libc|WebView|Capacitor" out/logcat-location.txt | grep -viE "Failed to load resource|ActivityTaskManager: Displayed" | tail -60
if ! adb shell pidof $P >/dev/null; then adb shell monkey -p $P -c android.intent.category.LAUNCHER 1; sleep 20; fi
tap 995 372 3            # close
nav 540 10; shot 04-airports
tap 576 1180 3; shot 05-airports-arrivals   # live board: the METAR line pushes the tabs down
nav 324 8
tap 442 648 8            # 6E 2134 chip
shot 06-status
tap 539 1780 4           # Follow 6E 2134
shot 07-status-following
adb shell input swipe 540 1900 540 700 1500; sleep 3
shot 08-wheres-my-plane
tap 869 207 3            # bell
tap 541 640 8            # Send a test alert (from the background runner)
shot 09-alerts
adb shell dumpsys notification --noredact | grep -A40 "pkg=$P" | grep -E "pkg=|android.title=|android.text=" | head -20 > out/notifications.txt
echo "--- airside notifications"; cat out/notifications.txt
tap 979 375 2            # close alerts
nav 756 12; shot 10-fares
tap 283 1052 4; shot 11-fares-watch
nav 972; shot 12-seat
nav 108 8; shot 13-radar-again
# Background checker: leave the app, list its scheduled job and run it once.
adb shell input keyevent KEYCODE_HOME; sleep 8
adb shell dumpsys jobscheduler $P | grep -E "JOB #|Service:|Requires" | head -10 > out/jobs.txt
echo "--- airside jobs"; cat out/jobs.txt
for id in $(grep -oE "JOB #u0a[0-9]+/[0-9]+" out/jobs.txt | sed -E 's#.*/##' | sort -u) 0; do
  adb shell cmd jobscheduler run -f $P "$id" || true
done
sleep 20
adb shell pidof $P > out/still-running.txt || echo "not running" > out/still-running.txt
adb logcat -d | grep -iE "chromium|Capacitor|console|AndroidRuntime|FATAL|airside runner|BackgroundRunner|WM-" > out/logcat.txt || true
echo "--- process"; cat out/still-running.txt
echo "--- runner and errors"
adb logcat -d | grep -E "Background Runner|BackgroundRunner|Capacitor/Console|Capacitor/Plugin|Capacitor:|WM-" | grep -v "Failed to load resource" | tail -80
grep -iE "airside runner|uncaught|FATAL|AndroidRuntime: [A-Z]" out/logcat.txt | grep -v "Failed to load resource" | head -40
# Print small copies of the screenshots into the log, so they can be read without downloading artifacts.
for f in out/*.png; do
  python3 -c "import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert('RGB');im.thumbnail((540,1200));im.save(sys.argv[1]+'.jpg',quality=70)" "$f"
  echo "SHOT-BEGIN $(basename "$f")"; base64 -w0 "$f.jpg"; echo; echo "SHOT-END"
done
exit 0
