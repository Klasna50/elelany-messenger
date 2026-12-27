"""Temporary: calls on a simulated Android phone, with made-up people. watch.js says what the page shows."""
import io, json, re, subprocess, sys, time
from PIL import Image
ADB, part = sys.argv[1], sys.argv[2]
APP = "com.elelany.messenger"
top = 0.0
def adb(*w): return subprocess.run([ADB, *w], capture_output=True).stdout
def shell(*w): return adb("shell", *w).decode(errors="replace").strip()
def say(t): print("STEP", time.strftime("%H:%M:%S"), t, flush=True)
def check(what, holds, more=""): say(f"{'ok  ' if holds else 'FAIL'} {what} {more}"); return holds
def page():
    try: return json.load(open("/tmp/where-4173.json"))
    except (OSError, ValueError): return {"time": 0, "places": {}, "line": "", "screen": "", "ratio": 1, "tapped": None, "sound": 0, "frames": 0, "videos": []}
def fresh(s=4): return time.time() * 1000 - page()["time"] < s * 1000
def until(what, test, s=30, fail=True):
    end = time.time() + s
    while time.time() < end:
        if test(): return check(what, True) if fail else True
        time.sleep(0.4)
    return check(what, False, brief()) if fail else False
def brief():
    p = page(); return f"[{p['screen']}] {p['line']!r} {p.get('connection')} sound {p['sound']} frames {p['frames']} videos {p['videos']} {p.get('visible')} {time.time() - p['time'] / 1000:.0f}s ago, buttons {[b for b in p['places'] if b][:14]}"
def shot(name):
    try: i = Image.open(io.BytesIO(adb("exec-out", "screencap", "-p"))).convert("RGB")
    except Exception as e: return say(f"no picture {name} {e}")
    i.resize((300, 300 * i.height // i.width)).save(f"/tmp/shots/{name}.jpg", quality=60)
def press(name, rest=1.0):
    if not until(name, lambda: fresh(2) and name in page()["places"], 8, False):
        shell("input", "tap", "540", "1000"); time.sleep(1.2)   # brings the buttons back
    if not until(name, lambda: fresh(2) and name in page()["places"], 8, False): return check(f"press {name}", False, brief())
    x, y = page()["places"][name]; r = page()["ratio"]
    shell("input", "tap", str(round(x * r)), str(round(top + y * r))); time.sleep(rest); return True
def answer():
    for _ in range(4):
        shell("uiautomator", "dump", "/sdcard/w.xml")
        m = re.search(r'resource-id="[^"]*permission_allow(?:_foreground_only)?_button"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', shell("cat", "/sdcard/w.xml"))
        if not m: return
        a = list(map(int, m.groups())); shell("input", "tap", str((a[0] + a[2]) // 2), str((a[1] + a[3]) // 2)); time.sleep(2)
def sound():
    d = shell("dumpsys", "audio")
    mode = re.findall(r"(?:mode \(external\)|[Aa]ctual mode|- mode).*?(MODE_\w+)", d)[:1]
    dev = re.findall(r"(?:mActiveCommunicationDevice|Active communication device|Applied commmunication route|mSpeakerphoneOn|Computed Preferred communication device)[^\n]*", d)[:4]
    return f"{mode} {dev}"
def mic():
    d = shell("dumpsys", "audio"); return re.findall(r"[^\n]*(?:silenced|not silenced)[^\n]*elelany[^\n]*|[^\n]*elelany[^\n]*silenced[^\n]*", d)[-1:]
def service(): return " ".join(re.findall(r"isForeground=\w+|types=\w+", shell("dumpsys", "activity", "services", f"{APP}/.CallService"))[:2])
def front(): shell("am", "start", "-n", f"{APP}/.MainActivity"); time.sleep(3)
def goes_on(what, seconds, key="sound"):
    # In the background the page tells about itself once a minute only.
    p = page(); time.sleep(seconds); q = page(); a, b = p[key], q[key]; rate = (b - a) / max(0.1, (q["time"] - p["time"]) / 1000)
    check(f"{what}: {key} goes on", b > a and rate > (20 if key == "sound" else 1), f"{a} -> {b}, {rate:.0f} a second, told {time.time() - q['time'] / 1000:.0f} s ago, {q.get('connection')}, mic {mic()}, service {service()}")

sdk = int(shell("getprop", "ro.build.version.sdk"))
say(f"Android {sdk}, web view {re.findall(r'versionName=(\S+)', shell('dumpsys', 'package', 'com.google.android.webview'))[:1]}")
def ear():
    """Simulated phones have a speaker only. This tells Android that there is an ear as well."""
    adb("root"); time.sleep(5); adb("wait-for-device")
    for name in shell("find /vendor/etc /system/etc /odm/etc -name '*audio_policy_configuration*.xml' 2>/dev/null").split():
        x = shell("cat", name)
        port = re.search(r'<devicePort tagName="([^"]+)" type="AUDIO_DEVICE_OUT_SPEAKER"[^>]*?(?:/>|>.*?</devicePort>)', x, re.S)
        if not port: continue
        me = port.group(1); route = re.search(rf'<route type="mix" sink="{me}"[^>]*?/>', x, re.S)
        x = x.replace(port.group(0), port.group(0) + port.group(0).replace(f'"{me}"', '"Earpiece"').replace("OUT_SPEAKER", "OUT_EARPIECE"))
        if route: x = x.replace(route.group(0), route.group(0) + route.group(0).replace(f'sink="{me}"', 'sink="Earpiece"'))
        x = x.replace(f"<item>{me}</item>", f"<item>{me}</item><item>Earpiece</item>")
        open("/tmp/policy.xml", "w").write(x); adb("push", "/tmp/policy.xml", "/data/local/tmp/policy.xml")
        shell(f"chmod 644 /data/local/tmp/policy.xml; chcon u:object_r:vendor_configs_file:s0 /data/local/tmp/policy.xml; mount --bind /data/local/tmp/policy.xml {name}"); say(f"an ear in {name}")
    shell("killall audioserver"); time.sleep(8)
    say("devices " + " ".join(sorted(set(re.findall(r"AUDIO_DEVICE_OUT_\w+", shell("dumpsys", "media.audio_policy"))))[:12]))
if part == "voice" or sdk == 30: ear()
adb("reverse", "tcp:4173", "tcp:4173")
shell("settings", "put", "system", "screen_off_timeout", "1800000")
for p in ("RECORD_AUDIO", "CAMERA", "POST_NOTIFICATIONS"): shell("pm", "grant", APP, f"android.permission.{p}")
adb("logcat", "-c"); front()
until("the page is there", lambda: fresh() and any(b.startswith("Mira") for b in page()["places"]), 120); time.sleep(3)
for _ in range(6):
    r = page()["ratio"]; shell("input", "tap", str(round(200 * r)), str(round(110 * r))); time.sleep(1.5)
    if page()["tapped"]: top = (110 - page()["tapped"][1]) * r; break
if "Close profile editor" in page()["places"]: press("Close profile editor")
if not any(b.startswith("Voice") for b in page()["places"]): press(next((b for b in page()["places"] if b.startswith("Mira")), "Mira"), 2)
talks = lambda: re.search(r"\d:\d\d$", page()["line"])

if part == "voice":
    press("Voice call", 2); answer(); shot("v1-calling"); say(sound())
    until("the call stands", talks, 40); time.sleep(5); shot("v2-talking"); say("voice: " + sound()); say(brief())
    say(f"service {service()}, mic {mic()}")
    say("wake locks " + " ".join(re.findall(r"PROXIMITY\w+", shell("dumpsys", "power"))[:2]))
    if press("Speaker", 3): say("after Speaker: " + sound()); shot("v3-speaker"); press("Speaker", 3); say("after Speaker again: " + sound())
    shell("input", "keyevent", "3"); time.sleep(3); shot("v4-home")
    goes_on("home for 65 s", 65)
    shell("cmd", "statusbar", "expand-notifications"); time.sleep(3); shot("v5-notification"); shell("cmd", "statusbar", "collapse")
    shell("input", "keyevent", "KEYCODE_SLEEP"); time.sleep(2); goes_on("locked for 65 s", 65); shell("input", "keyevent", "KEYCODE_WAKEUP"); shell("wm", "dismiss-keyguard"); time.sleep(2)
    front(); shot("v6-back"); say(brief())
    shell("input", "keyevent", "4"); time.sleep(2); check("Android's back makes the call small", page()["screen"] == "small", brief()); shot("v7-small"); goes_on("small", 3)
    press("Back to the call"); press("Camera on", 5); check("camera in a voice call", page()["frames"] > 0, brief()); shot("v8-camera"); say("with camera: " + sound()); say(service())
    press("End call", 3); check("the service is gone", "isForeground=true" not in service(), service()); say("after: " + sound()); shot("v9-ended")
    # Hanging up from the notification, with the app in the background
    press("Voice call", 2); until("a second call", talks, 40); shell("input", "keyevent", "3"); time.sleep(2)
    if sdk == 36:
        shell("cmd", "statusbar", "expand-notifications"); time.sleep(3); shot("v10-hang-up"); shell("input", "tap", "540", "925"); time.sleep(3)
    else: adb("root"); time.sleep(4); adb("reverse", "tcp:4173", "tcp:4173"); say(shell("am", "start-service", "-n", f"{APP}/.CallService", "-a", "hang-up")); time.sleep(4)
    check("hung up from the notification", "isForeground=true" not in service(), service())
    shell("cmd", "statusbar", "collapse")
    # A call that ends in the same moment it began
    front(); 
    for n in range(3): press("Voice call", 0.1); press("End call", 0.3)
    time.sleep(4); check("quick calls leave nothing behind", "isForeground=true" not in service(), service())
else:
    press("Video call", 2); answer(); shot("c1-calling"); until("the call stands", talks, 40); time.sleep(3); shot("c2-talking"); say("video: " + sound()); say(brief())
    press("Switch camera", 4); shot("c3-flipped"); say(brief()); a = page()["frames"]; time.sleep(2); check("she still sees me", page()["frames"] > a)
    press("Swap the pictures", 1); shot("c4-swapped"); press("Swap the pictures", 1)
    time.sleep(6); shot("c5-buttons-gone")
    shell("input", "keyevent", "3"); time.sleep(4); shot("c6-home"); say(brief())
    check("a small window above the home screen", page()["screen"] == "miniature", re.findall(r"mWindowingMode=\w+|mode=pinned", shell("dumpsys", "activity", "activities"))[:2])
    goes_on("small window", 25); goes_on("small window", 4, "frames"); shot("c7-home-later")
    front(); time.sleep(2); shot("c8-back"); check("large again", page()["screen"] == "large", brief()); goes_on("back", 3, "frames")
    shell("am", "start", "-a", "android.settings.SETTINGS"); time.sleep(4); shot("c9-settings"); say(brief()); goes_on("behind the settings", 8)
    front(); press("Camera off", 2); say("camera off: " + sound()); shell("input", "keyevent", "3"); time.sleep(3); say(brief()); shot("c10-home-without-camera"); goes_on("home without camera", 15)
    front(); press("Camera on", 3); check("camera is back", len(page()["videos"]) == 2, brief()); press("End call", 3); shell("input", "keyevent", "3"); time.sleep(2); shot("c11-home-after"); check("no small window without a call", page()["screen"] != "miniature", brief())
say(f"the app is {shell('pidof', APP) or 'GONE'}")
