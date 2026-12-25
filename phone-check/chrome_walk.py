"""Temporary: walks through the website in a simulated Android phone's Chrome, with made-up chats.
The page itself tells where things are (watch.js, by way of /tmp/where.json)."""
import io, json, subprocess, sys, time
from PIL import Image

ADB = sys.argv[1]
top = 0.0
here = "4173"


def adb(*words, **more):
    return subprocess.run([ADB, *words], capture_output=True, **more).stdout


def shell(*words):
    return adb("shell", *words).decode(errors="replace").strip()


def say(text):
    print("STEP", time.strftime("%H:%M:%S"), text, flush=True)


def page():
    try:
        return json.load(open(f"/tmp/where-{here}.json"))
    except (OSError, ValueError):
        return {"site": "", "time": 0, "places": {}, "height": 0, "page": 0, "ratio": 1, "tapped": []}


def shot(name, wide=300):
    picture = Image.open(io.BytesIO(adb("exec-out", "screencap", "-p"))).convert("RGB")
    picture.resize((wide, wide * picture.height // picture.width), Image.LANCZOS).save(f"/tmp/shots/{name}.jpg", quality=55)
    now = page()
    say(f"picture {name}, seen {now['height']:.0f} of {now['page']}, keyboard {'mInputShown=true' in shell('dumpsys', 'input_method')}")


def tap(x, y):
    shell("input", "tap", str(round(x)), str(round(y)))


def wait_for(name, site):
    for _ in range(90):
        now = page()
        if now["site"] == site and name in now["places"] and time.time() * 1000 - now["time"] < 5000:
            return True
        time.sleep(1)
    return False


def press(name, picture, at_once=False):
    now = page()
    if name not in now["places"]:
        say(f"no {name} for {picture}, only {sorted(now['places'])}")
        return False
    x, y = now["places"][name]
    tap(x * now["ratio"], top + y * now["ratio"])
    if at_once:
        shot(f"{picture}-at-once")
    time.sleep(2)
    shot(picture)
    return True


def write(text):
    shell("input", "text", text.replace(" ", "%s"))
    time.sleep(1)


def back(picture):
    shell("input", "keyevent", "4")
    time.sleep(2)
    shot(picture)


def walk(tag, site):
    global top, here
    here = site
    shell("am", "start", "-a", "android.intent.action.VIEW", "-d", f"http://localhost:{site}/", "com.android.chrome")
    if not wait_for("mira", site):
        shot(f"{tag}-00-nothing")
        say("the page has not come up")
        return
    time.sleep(8)
    shot(f"{tag}-01-list", 412)
    ratio = page()["ratio"]
    tap(250 * ratio, 150 * ratio)
    time.sleep(1)
    if page()["tapped"]:
        top = (150 - page()["tapped"][1]) * ratio
    say(f"the page begins at {top / ratio}, ratio {ratio}")
    # In the released version the banner stands in front of the message box.
    if tag == "live":
        press("dismiss", "live-01-banner-closed")
    press("mira", f"{tag}-02-chat")
    press("composer", f"{tag}-03-keyboard", True)
    write("Hello there")
    shot(f"{tag}-04-written")
    press("send", f"{tag}-05-sent", True)
    time.sleep(4)
    shot(f"{tag}-06-answered")
    write("This one is longer and needs more than one line in the chat")
    press("send", f"{tag}-07-long-one")
    time.sleep(4)
    press("smiley", f"{tag}-08-emojis", True)
    press("emoji", f"{tag}-09-emoji-written")
    press("smiley", f"{tag}-10-smiley-again", True)
    back(f"{tag}-11-back-closes-keyboard")
    shell("input", "swipe", "540", "900", "540", "1700", "200")
    time.sleep(2)
    shot(f"{tag}-12-scrolled")
    press("composer", f"{tag}-13-keyboard-while-reading")
    back(f"{tag}-14-keyboard-away")
    back(f"{tag}-15-back-to-list")
    press("settings", f"{tag}-16-settings")
    back(f"{tag}-17-back-in-settings")


adb("root")
time.sleep(4)
adb("wait-for-device")
shell("echo 'chrome --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line")
shell("am", "set-debug-app", "--persistent", "com.android.chrome")
shell("pm", "grant", "com.android.chrome", "android.permission.POST_NOTIFICATIONS")
shell("settings", "put", "secure", "show_ime_with_hard_keyboard", "1")
for port in ("4173", "4174"):
    adb("reverse", f"tcp:{port}", f"tcp:{port}")
say(shell("dumpsys", "package", "com.android.chrome").split("versionName=")[-1].split()[0])
film = subprocess.Popen([ADB, "shell", "screenrecord", "--time-limit", "120", "--size", "540x1200", "--bit-rate", "1500000", "/sdcard/film.mp4"])
walk("new", "4173")
film.wait()
adb("pull", "/sdcard/film.mp4", "/tmp/film-chrome.mp4")
walk("live", "4174")
