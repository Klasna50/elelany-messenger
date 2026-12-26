#!/bin/bash
# Temporary: gives an older simulated phone the web view of a newer one. Real phones get new ones from Google Play all the time.
set -e
adb="$ANDROID_HOME/platform-tools/adb"
mkdir -p /tmp/webview
if [ "$1" = take ]; then
  bash android-check/phone.sh 36
  "$adb" shell 'find / -name "*.apk*" -size +1k 2>/dev/null' | tr -d '\r' | grep -iE "webview|trichrome" | grep -v "/proc/" > /tmp/webview/names || true
  cat /tmp/webview/names
  while read -r name; do "$adb" pull "$name" /tmp/webview/ < /dev/null; done < /tmp/webview/names
  "$adb" emu kill
  sleep 10
else
  ls -la /tmp/webview
  for name in Library WebView; do
    apk=$(find /tmp/webview -iname "*$name*.apk" -size +5M | head -1)
    echo "installs $apk"
    "$adb" install -r "$apk"
  done
  "$adb" shell dumpsys webviewupdate | head -12
fi
