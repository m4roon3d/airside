#!/usr/bin/env bash
# Runs inside the emulator job: install, open each tab, screenshot, collect logs.
set -x
mkdir -p out
adb install -r airside.apk
P=io.github.m4roon3d.airside
adb logcat -c
adb shell monkey -p $P -c android.intent.category.LAUNCHER 1
sleep 25
adb exec-out screencap -p > out/01-radar.png
# Bottom navigation: Radar, Status, Fares, Seat (pixel_6 is 1080x2400)
tap() { adb shell input tap "$1" "$2"; sleep "${3:-6}"; }
tap 405 2245; adb exec-out screencap -p > out/02-status.png
tap 675 2245 10; adb exec-out screencap -p > out/03-fares.png
tap 945 2245; adb exec-out screencap -p > out/04-seat.png
tap 135 2245 8; adb exec-out screencap -p > out/05-radar-again.png
adb shell input keyevent KEYCODE_BACK; sleep 2
adb shell pidof $P > out/still-running.txt || echo "not running" > out/still-running.txt
adb logcat -d | grep -iE "chromium|Capacitor|console|AndroidRuntime|FATAL" > out/logcat.txt || true
exit 0
