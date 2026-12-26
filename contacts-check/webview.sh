#!/bin/bash
# Temporary: gives a simulated phone the web view of a newer one. Real phones get new ones from Google Play all the time.
# webview.sh take <version of the newer phone>, then start the other phone, then webview.sh give
set -e
adb="$ANDROID_HOME/platform-tools/adb"
mkdir -p /tmp/webview
if [ "$1" = take ]; then
  bash contacts-check/phone.sh "$2" files
  sleep 15
  # It lies there in two parts, both packed. The "stubs" are empty.
  "$adb" shell 'find /product/app /system/app /system_ext/app -name "*.apk*" -size +5000k 2>/dev/null' | tr -d '\r' | grep -iE "webview|trichrome" > /tmp/webview/names
  cat /tmp/webview/names
  while read -r name; do
    for try in 1 2 3 4 5; do
      "$adb" wait-for-device pull "$name" /tmp/webview/ < /dev/null > /tmp/webview/told 2>&1 && break
      tail -c 300 /tmp/webview/told; echo; sleep 10
    done
  done < /tmp/webview/names
  gunzip -f /tmp/webview/*.gz || true
  ls -la /tmp/webview
  "$adb" emu kill
  sleep 10
else
  # The library first, the web view needs it.
  for name in Library WebView; do
    for try in 1 2 3 4 5; do
      "$adb" install -r "$(find /tmp/webview -name "*$name*.apk" | head -1)" && break
      sleep 10
    done
  done
  "$adb" shell dumpsys webviewupdate | head -12
fi
