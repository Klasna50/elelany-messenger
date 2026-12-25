#!/bin/bash
# Temporary: starts a simulated Android phone. $1 is the version of its system.
set -e
export ANDROID_AVD_HOME=$PWD/.avd
mkdir -p "$ANDROID_AVD_HOME" /tmp/shots
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm.rules > /dev/null
sudo udevadm control --reload-rules && sudo udevadm trigger --name-match=kvm
tools="$ANDROID_HOME/cmdline-tools/latest/bin"
image="system-images;android-$1;google_apis;x86_64"
(yes || true) | "$tools/sdkmanager" --install "$image" emulator platform-tools > /dev/null
echo no | "$tools/avdmanager" create avd --name phone --package "$image" --device pixel_7
nohup "$ANDROID_HOME/emulator/emulator" -avd phone -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect > emulator.log 2>&1 &
sleep 10
timeout 400 "$ANDROID_HOME/platform-tools/adb" wait-for-device shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 2; done'
