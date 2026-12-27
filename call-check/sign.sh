#!/bin/bash
# Temporary: signs $1 with a key that is thrown away afterwards, so that the simulated phone takes it.
set -e
[ -f /tmp/once.p12 ] || keytool -genkeypair -storetype PKCS12 -keystore /tmp/once.p12 -storepass throwaway -alias once -keyalg RSA -keysize 2048 -validity 30 -dname "CN=Once" 2> /dev/null
"$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)/apksigner" sign --ks /tmp/once.p12 --ks-pass pass:throwaway --out "$2" "$1"
