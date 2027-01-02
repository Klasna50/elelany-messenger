#!/bin/bash
# Temporary: starts a simulated Android phone. $1 is the version of its system. With "files" after it only its files are wanted, not its screen.
set -e
export ANDROID_AVD_HOME=$PWD/.avd
mkdir -p "$ANDROID_AVD_HOME" /tmp/shots
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm.rules > /dev/null
sudo udevadm control --reload-rules && sudo udevadm trigger --name-match=kvm
tools="$ANDROID_HOME/cmdline-tools/latest/bin"
kind=${KIND:-google_apis} # KIND=default: without anything from Google, its web view is signed like that of other such systems
"$tools/sdkmanager" --list 2> /dev/null | grep -oE "system-images;android-[0-9.]+;$kind[a-z0-9_]*;x86_64" | sort -u > /tmp/images; tail -14 /tmp/images
image=$(grep -E "android-$1(\.0)?;$kind;" /tmp/images | head -1); image=${image:-$(grep -E "android-$1(\.0)?;$kind" /tmp/images | head -1)}; echo "takes $image"
(yes || true) | "$tools/sdkmanager" --install "$image" emulator platform-tools > /dev/null
echo no | "$tools/avdmanager" create avd --force --name phone --package "$image" --device pixel_7
# The newer systems leave no room for an app on the usual 2 GB.
sed -i '/disk.dataPartition.size/d' "$ANDROID_AVD_HOME/phone.avd/config.ini"; echo "disk.dataPartition.size=8G" >> "$ANDROID_AVD_HOME/phone.avd/config.ini"
case $1 in 36.* | 37*) sed -i 's/^hw.ramSize.*/hw.ramSize=6144/' "$ANDROID_AVD_HOME/phone.avd/config.ini"; grep -q hw.ramSize "$ANDROID_AVD_HOME/phone.avd/config.ini" || echo "hw.ramSize=6144" >> "$ANDROID_AVD_HOME/phone.avd/config.ini"; new=1 ;; esac
adb="$ANDROID_HOME/platform-tools/adb"
start() {
  nohup "$ANDROID_HOME/emulator/emulator" -avd phone -no-window -no-audio -no-boot-anim "$@" > emulator.log 2>&1 &
  phone=$!
  sleep 10
  timeout 300 "$adb" wait-for-device shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 2; done'
}
if [ "$2" = files ]; then
  nohup "$ANDROID_HOME/emulator/emulator" -avd phone -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect > emulator.log 2>&1 &
  timeout 200 "$adb" wait-for-device shell 'while ! ls /product/app > /dev/null 2>&1; do sleep 2; done'
  exit 0
fi
if [ -z "$new" ]; then start -gpu swiftshader_indirect; exit 0; fi
# Android 16.1 and later: with the usual way to draw, the part that draws the screen crashes again and again.
"$ANDROID_HOME/emulator/emulator" -version | head -1
for how in "-gpu swiftshader_indirect -feature -GLDirectMem" "-gpu swangle_indirect" "-gpu swangle_indirect -feature -GLDirectMem" "-gpu software" "-gpu guest"; do
  start $how || true
  sleep 45
  crashes=$("$adb" logcat -b crash -d | grep -c ">>> /system/bin/surfaceflinger" || true)
  webview=$("$adb" shell dumpsys package com.google.android.webview | grep -m1 -o "versionName=.*" || true)
  echo "started with $how: $crashes crashes, web view $webview"
  if [ "$crashes" = 0 ] && [ -n "$webview" ]; then exit 0; fi
  "$adb" emu kill || true
  sleep 10
  kill -9 $phone 2> /dev/null || true
  rm -f "$ANDROID_AVD_HOME"/phone.avd/*.lock
done
exit 1
