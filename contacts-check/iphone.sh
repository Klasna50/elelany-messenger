#!/bin/bash
# Temporary: a simulated iPhone on GitHub's Mac. iphone.sh build | start | walk | print
# PHONE_NAME: its name, or SE. SYSTEM: such as iOS-18, the newest if empty. WALKS: the tests, one after the other, each with a fresh app.
set -e -o pipefail
case $1 in
  build)
    curl -sSfL -o /tmp/xcodegen.zip https://github.com/yonaskolb/XcodeGen/releases/latest/download/xcodegen.zip
    unzip -q /tmp/xcodegen.zip -d /tmp
    (cd contacts-check && /tmp/xcodegen/bin/xcodegen generate --quiet)
    xcodebuild build-for-testing -project contacts-check/ContactsWalk.xcodeproj -scheme ContactsWalk \
      -destination 'generic/platform=iOS Simulator' -derivedDataPath build-check | grep -E "error:|BUILD"
    ;;
  start)
    phone=$(xcrun simctl list devices available -j | node -e '
      const { devices } = JSON.parse(require("fs").readFileSync(0));
      const { SYSTEM = "", PHONE_NAME } = process.env;
      const phones = Object.entries(devices).flatMap(([system, list]) => list.map((d) => ({ ...d, system: system.split(".").pop() }))).filter((d) => /^iPhone/.test(d.name) && d.system.startsWith(SYSTEM));
      const wanted = phones.filter((d) => new RegExp(`^${PHONE_NAME}$`).test(d.name)).pop() || phones.pop();
      console.error("Using", wanted.name, wanted.system);
      console.log(wanted.udid)')
    if [ "$PHONE_NAME" = SE ]; then phone=$(xcrun simctl create SE "iPhone SE (3rd generation)" || echo "$phone"); fi
    echo "PHONE=$phone" >> "$GITHUB_ENV"
    xcrun simctl list devices | grep "$phone"
    defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
    xcrun simctl boot "$phone"
    xcrun simctl bootstatus "$phone" | tail -2
    for domain in com.apple.keyboard.preferences com.apple.Preferences; do
      xcrun simctl spawn "$phone" defaults write $domain DidShowContinuousPathIntroduction -bool true
      xcrun simctl spawn "$phone" defaults write $domain AutomaticMinimizationEnabled -bool false
    done
    mkdir -p /tmp/shots /tmp/files
    xcrun simctl addmedia "$phone" contacts-check/photo.jpg
    [ -d contacts-check/films ] || exit 0 # only the walk with the news needs them
    # Two films of the phone's own screen: one the way iPhones make them, one the way everybody else does.
    for film in "hevc film.mov" "h264 film.mp4"; do
      set -- $film
      xcrun simctl io "$phone" recordVideo --codec "$1" --force "/tmp/files/$2" > "/tmp/film-$1.log" 2>&1 &
      recorder=$!
      sleep 3
      for app in com.apple.Preferences com.apple.mobilesafari; do xcrun simctl launch "$phone" $app > /dev/null || true; sleep 2; done
      kill -INT $recorder
      wait $recorder || true
      xcrun simctl terminate "$phone" com.apple.Preferences || true
      xcrun simctl terminate "$phone" com.apple.mobilesafari || true
      tail -2 "/tmp/film-$1.log"
    done
    cp contacts-check/films/* /tmp/files/
    ls -la /tmp/files
    xcrun simctl addmedia "$phone" /tmp/files/film.mov
    ;;
  walk)
    nohup node contacts-check/serve.mjs > /tmp/serve.log 2>&1 &
    # A walk writes "dark" or "light" into /tmp/phone-look, and the phone turns.
    (while sleep 1; do if [ -f /tmp/phone-look ]; then xcrun simctl ui "$PHONE" appearance "$(cat /tmp/phone-look)"; rm -f /tmp/phone-look; echo "STEP $(date -u +%T) the phone is $(xcrun simctl ui "$PHONE" appearance)"; fi; done) > /tmp/look.log 2>&1 &
    # A walk writes a name into /tmp/film-start, and /tmp/film-stop when it has seen enough.
    (while sleep 0.2; do if [ -f /tmp/film-start ]; then
      film=$(cat /tmp/film-start); rm -f /tmp/film-start /tmp/film-stop
      # The recorder can give up by itself: then once more, and this loop must live on.
      for try in 1 2 3; do
        xcrun simctl io "$PHONE" recordVideo --codec h264 --force "/tmp/films-$film.mov" > /tmp/recorder.log 2>&1 & recorder=$!
        for n in {1..20}; do if grep -q "Recording started" /tmp/recorder.log || ! kill -0 $recorder 2> /dev/null; then break; fi; sleep 0.2; done
        if grep -q "Recording started" /tmp/recorder.log; then break; fi
        echo "FILM $film, try $try, did not start: $(tr '\n' ' ' < /tmp/recorder.log)" >> /tmp/look.log
        kill -9 $recorder 2> /dev/null || true
        sleep 1
      done
      echo "$film" > /tmp/film-runs
      while [ ! -f /tmp/film-stop ]; do sleep 0.2; done
      kill -INT $recorder 2> /dev/null || echo "FILM $film: the recorder was gone already" >> /tmp/look.log
      wait $recorder || true
      echo "FILM $film: $(tr '\n' ' ' < /tmp/recorder.log)" >> /tmp/look.log
      rm -f /tmp/film-runs
    fi; done) &
    for walk in $WALKS; do
      echo "WALK $walk"
      xcrun simctl uninstall "$PHONE" com.elelany.messenger || true
      xcrun simctl install "$PHONE" App.app
      for right in microphone camera; do xcrun simctl privacy "$PHONE" grant $right com.elelany.messenger; done
      rm -f /tmp/where-4173.json
      xcodebuild test-without-building -project contacts-check/ContactsWalk.xcodeproj -scheme ContactsWalk -only-testing:"ContactsWalk/$walk" \
        -destination "id=$PHONE" -derivedDataPath build-check -parallel-testing-enabled NO \
        -test-timeouts-enabled YES -maximum-test-execution-time-allowance 1200 2>&1 \
        | grep --line-buffered -E "STEP|error:|Test Case|TEST " | cut -c1-600 || true
    done
    ;;
  print)
    cat /tmp/look.log || true
    case "$WALKS" in
      *Keyboard*) grep -E "ERROR|SLIDE|seen|TAP|ASKED|focus|  view|  scroll" /tmp/diary.log | cut -c1-260 | tail -2500 || true ;;
      *) grep -E "ERROR|REJECTED|VIEW|ASKED|FILM| form |ROW|SLIDE|cancel|contextmenu" /tmp/diary.log | cut -c1-200 | tail -1200 || true ;;
    esac
    for f in /tmp/films-*.mov; do
      [ -f "$f" ] || continue
      small="/tmp/shots/$(basename "$f" .mov).mp4"
      avconvert --preset Preset960x540 --source "$f" --output "$small" > /dev/null 2>&1 || continue
      ls -l "$small"
      base64 -i "$small" | tr -d '\n' | fold -w 50000 | sed "s/^/PIECE $(basename "$small") /"
      echo
    done
    for f in /tmp/shots/*.jpg; do echo "SCREEN $(basename "$f" .jpg) $(base64 -i "$f" | tr -d '\n')"; done
    ;;
esac
