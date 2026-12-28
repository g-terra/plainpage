#!/bin/bash
# Runs on GitHub's virtual tablet: install the app, use it, and leave pictures and a log in shots/.
set -ex
P=io.github.gterra.plainpage.debug; mkdir -p shots
# Whatever happens, keep the full log and Android's own reasons for each time the app ended
trap 'adb logcat -d -b main,system,crash,events > shots/full-log.txt || true; adb shell dumpsys activity exit-info $P > shots/exits.txt || true' EXIT
adb shell wm size 1860x2480; adb shell wm density 300; adb shell settings put system accelerometer_rotation 0
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell dumpsys package $P > shots/package.txt; grep -q versionName shots/package.txt
# Internet is for the update check only, and nothing else may be asked for
[ "$(sed -n '/requested permissions:/,/install permissions:/p' shots/package.txt | grep -oE 'android\.permission\.[A-Z_]+' | sort -u)" = android.permission.INTERNET ]
adb shell settings put secure immersive_mode_confirmations confirmed   # Android's own one-time tip
adb shell settings put global heads_up_notifications_enabled 0   # messages that slide over the app would catch the taps
# On a fresh virtual tablet, Google Play services updates and restarts itself, and Android then closes every app using its
# fonts ("depends on provider ... FontsProvider in dying proc"). Off, so that any exit seen here is Plainpage's own.
adb shell pm disable-user --user 0 com.google.android.gms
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
# A folder for "Add a folder": one PDF that is already in the library, one new, and in a folder inside a new one, a book, a Word file, a Markdown file and a picture
adb shell mkdir -p /sdcard/Download/Articles/Inside; adb push app/sample.pdf /sdcard/Download/Articles/same.pdf
(cat app/sample.pdf; echo '%two') > /tmp/two.pdf; (cat app/sample.pdf; echo '%three') > /tmp/three.pdf
mkdir -p /tmp/samples; python3 android/samples.py /tmp/samples; for f in book.epub letter.docx notes.md picture.jpg; do adb push /tmp/samples/$f /sdcard/Download/Articles/Inside/$f; done
adb push /tmp/two.pdf /sdcard/Download/Articles/two.pdf; adb push /tmp/three.pdf /sdcard/Download/Articles/Inside/three.pdf
node android/smoke.mjs empty
adb shell am start -W -a android.intent.action.VIEW -t application/pdf -d content://media/external/file/$ID --grant-read-uri-permission -n $P/io.github.gterra.plainpage.MainActivity
sleep 6; adb exec-out screencap -p > shots/6-from-another-app.png
node android/smoke.mjs incoming
node android/smoke.mjs empty
# Close and reopen: the app must stay open every time
LOST=0
for n in 1 2 3 4 5 6; do
  adb shell am force-stop $P; adb shell am start -W -n $P/io.github.gterra.plainpage.MainActivity; sleep 5
  if [ -z "$(adb shell pidof $P | tr -d '\r')" ]; then echo "reopen $n: the app is gone"; LOST=$((LOST+1)); adb exec-out screencap -p > shots/gone-$n.png; else echo "reopen $n: ok"; fi
done
[ $LOST = 0 ]
connect
node android/smoke.mjs files || { adb logcat -d | grep -iE 'plainpage|chromium|AndroidRuntime' | tail -200 > shots/log.txt; adb exec-out screencap -p > shots/failed.png; exit 1; }
adb logcat -d | grep -iE 'plainpage|chromium|AndroidRuntime' | tail -200 > shots/log.txt
! grep -E 'FATAL EXCEPTION' shots/log.txt
