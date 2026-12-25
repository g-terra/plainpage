#!/bin/bash
# Runs on GitHub's virtual tablet: install the app, use it, and leave pictures and a log in shots/.
set -ex
P=io.github.gterra.plainpage.debug; mkdir -p shots
adb shell wm size 1860x2480; adb shell wm density 300; adb shell settings put system accelerometer_rotation 0
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell dumpsys package $P > shots/package.txt; grep -q versionName shots/package.txt
if grep android.permission.INTERNET shots/package.txt; then echo 'The app must not ask for internet access'; exit 1; fi
adb shell settings put secure immersive_mode_confirmations confirmed   # Android's own one-time tip
adb logcat -c
adb shell am start -W -n $P/io.github.gterra.plainpage.MainActivity
sleep 8
connect() { for i in $(seq 20); do PID=$(adb shell pidof $P | tr -d '\r') && [ -n "$PID" ] && adb forward tcp:9222 localabstract:webview_devtools_remote_$PID && curl -sf localhost:9222/json >/dev/null && return; sleep 2; done; return 1; }
connect || { adb logcat -d | tail -200 > shots/log.txt; adb exec-out screencap -p > shots/failed.png; exit 1; }
node android/smoke.mjs main || { adb logcat -d | grep -iE 'plainpage|chromium|AndroidRuntime' | tail -200 > shots/log.txt; adb exec-out screencap -p > shots/failed.png; exit 1; }
# A PDF handed over by another app
adb push app/sample.pdf "/sdcard/Download/From another app.pdf"
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d "file:///sdcard/Download/From%20another%20app.pdf" >/dev/null; sleep 3
ID=$(adb shell content query --uri content://media/external/file --projection _id:_display_name | grep 'From another app' | sed -E 's/.*_id=([0-9]+).*/\1/' | head -1)
node android/smoke.mjs empty
adb shell am start -W -a android.intent.action.VIEW -t application/pdf -d content://media/external/file/$ID --grant-read-uri-permission -n $P/io.github.gterra.plainpage.MainActivity
sleep 6; adb exec-out screencap -p > shots/6-from-another-app.png
node android/smoke.mjs incoming
node android/smoke.mjs empty
adb shell am force-stop $P; adb shell am start -W -n $P/io.github.gterra.plainpage.MainActivity; sleep 5; connect
node android/smoke.mjs files || { adb logcat -d | grep -iE 'plainpage|chromium|AndroidRuntime' | tail -200 > shots/log.txt; adb exec-out screencap -p > shots/failed.png; exit 1; }
adb logcat -d | grep -iE 'plainpage|chromium|AndroidRuntime' | tail -200 > shots/log.txt
! grep -E 'FATAL EXCEPTION' shots/log.txt
