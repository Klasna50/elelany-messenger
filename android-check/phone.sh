#!/bin/bash
# Temporary: starts a simulated Android phone. $1 is the version of its system.
set -e
export ANDROID_AVD_HOME=$PWD/.avd
mkdir -p "$ANDROID_AVD_HOME" /tmp/shots
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm.rules > /dev/null
sudo udevadm control --reload-rules && sudo udevadm trigger --name-match=kvm
tools="$ANDROID_HOME/cmdline-tools/latest/bin"
"$tools/sdkmanager" --list 2> /dev/null | grep -oE "system-images;android-[0-9.]+;google_apis[a-z0-9_]*;x86_64" | sort -u > /tmp/images; tail -14 /tmp/images
image=$(grep -E "android-$1(\.0)?;google_apis;" /tmp/images | head -1); image=${image:-$(grep -E "android-$1(\.0)?;google_apis" /tmp/images | head -1)}; echo "takes $image"
(yes || true) | "$tools/sdkmanager" --install "$image" emulator platform-tools > /dev/null
echo no | "$tools/avdmanager" create avd --name phone --package "$image" --device pixel_7
# The newer systems leave no room for an app on the usual 2 GB.
sed -i '/disk.dataPartition.size/d' "$ANDROID_AVD_HOME/phone.avd/config.ini"; echo "disk.dataPartition.size=8G" >> "$ANDROID_AVD_HOME/phone.avd/config.ini"
nohup "$ANDROID_HOME/emulator/emulator" -avd phone -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect > emulator.log 2>&1 &
sleep 10
timeout 400 "$ANDROID_HOME/platform-tools/adb" wait-for-device shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 2; done'
