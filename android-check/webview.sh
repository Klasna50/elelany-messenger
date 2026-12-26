#!/bin/bash
# Temporary: gives an older simulated phone the web view of a newer one. Real phones get new ones from Google Play all the time.
# On the newer phone it lies in two parts, both packed.
set -e
adb="$ANDROID_HOME/platform-tools/adb"
mkdir -p /tmp/webview
if [ "$1" = take ]; then
  bash android-check/phone.sh 36
  sleep 20
  for name in TrichromeLibrary WebViewGoogle; do
    for try in 1 2 3 4 5; do
      "$adb" wait-for-device pull "/product/app/$name/$name.apk.gz" /tmp/webview/ > /tmp/webview/told 2>&1 && gunzip -f "/tmp/webview/$name.apk.gz" && break
      tail -c 300 /tmp/webview/told; echo; sleep 10
    done
  done
  ls -la /tmp/webview
  "$adb" emu kill
  sleep 10
else
  for name in TrichromeLibrary WebViewGoogle; do
    "$adb" install -r "/tmp/webview/$name.apk"
  done
  "$adb" shell dumpsys webviewupdate | head -12
fi
