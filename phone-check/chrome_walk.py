"""Temporary: "Edit profile" and the settings of the website in a simulated Android phone's Chrome, with made-up chats.
The page itself tells where things are (watch.js, by way of /tmp/where-<port>.json)."""
import io, json, subprocess, sys, time
from PIL import Image

ADB = sys.argv[1]
top = 0.0
here = "4173"


def adb(*words):
    return subprocess.run([ADB, *words], capture_output=True).stdout


def shell(*words):
    return adb("shell", *words).decode(errors="replace").strip()


def say(text):
    print("STEP", time.strftime("%H:%M:%S"), here, text, flush=True)


def page():
    try:
        return json.load(open(f"/tmp/where-{here}.json"))
    except (OSError, ValueError):
        return {"time": 0, "places": {}, "height": 0, "page": 0, "ratio": 1, "tapped": [], "view": ""}


def keyboard():
    return "mInputShown=true" in shell("dumpsys", "input_method")


def shot(name, wide=300):
    picture = Image.open(io.BytesIO(adb("exec-out", "screencap", "-p"))).convert("RGB")
    picture.resize((wide, wide * picture.height // picture.width), Image.LANCZOS).save(f"/tmp/shots/{here}-{name}.jpg", quality=60)
    now = page()
    say(f"picture {name}, seen {now['height']:.0f} of {now['page']}, keyboard {keyboard()}: {now['view']}")


def tap(x, y):
    shell("input", "tap", str(round(x)), str(round(y)))


def place(name):
    now = page()
    spot = now["places"].get(name)
    return spot if spot and 0 < spot[1] < now["height"] - 8 else None


def press(name, rest=2.5):
    for _ in range(12):
        before = page()
        time.sleep(0.6)
        now = page()
        if now["time"] != before["time"] and place(name) and now["places"].get(name) == before["places"].get(name):
            break
    spot = place(name)
    if not spot:
        return say(f"no {name} in view, only {sorted(now['places'])}")
    tap(spot[0] * now["ratio"], top + spot[1] * now["ratio"])
    time.sleep(rest)


def within():
    return " ".join(name for name in ("ownname", "ownabout", "ownphone", "ownemail", "save") if place(name))


def write(text):
    shell("input", "text", text.replace(" ", "%s"))
    time.sleep(1)


def close_keyboard():
    if keyboard():
        shell("input", "keyevent", "4")
        time.sleep(2)


def walk(site):
    global top, here
    here = site
    shell("am", "start", "-a", "android.intent.action.VIEW", "-d", f"http://localhost:{site}/", "com.android.chrome")
    for _ in range(90):
        if "mira" in page()["places"]:
            break
        time.sleep(1)
    else:
        shot("00-nothing")
        return say("the page has not come up")
    time.sleep(8)
    ratio = page()["ratio"]
    tap(250 * ratio, 150 * ratio)
    time.sleep(1)
    if page()["tapped"]:
        top = (150 - page()["tapped"][1]) * ratio
    say(f"the page begins at {top / ratio}, ratio {ratio}")
    shot("01-list")
    if place("dismiss"):
        press("dismiss")
    press("pencil", 3)
    say(f"AT ONCE keyboard {keyboard()}, within reach: {within()}")
    shot("02-opened")
    close_keyboard()
    shot("03-whole-window")
    for field, label, text in (("ownabout", "About you", "Hello"), ("ownphone", "Phone number", "55512"), ("ownemail", "Email address", "me@demo.example")):
        if not place(field):
            say(f"{field} IS BEHIND THE KEYBOARD")
            close_keyboard()
        press(field, 3)
        say(f"{label}: keyboard {keyboard()}, within reach: {within()}, {page()['view']}")
        shot(f"04-{field}")
        write(text)
        shot(f"05-{field}-written")
    if not place("save"):
        say("SAVE IS BEHIND THE KEYBOARD")
        close_keyboard()
        shot("06-keyboard-closed")
    press("save")
    shot("07-saved")
    press("pencil", 3)
    close_keyboard()
    shot("08-opened-again")
    press("ownname", 3)
    say(f"Name: keyboard {keyboard()}, within reach: {within()}")
    shot("09-name")
    for _ in range(14):
        shell("input", "keyevent", "67")
    if not place("save"):
        say("SAVE IS BEHIND THE KEYBOARD")
        close_keyboard()
    press("save", 2)
    shot("10-without-a-name")
    close_keyboard()
    shot("11-without-a-name-keyboard-closed")
    press("closeown")
    shot("12-closed")
    press("settings", 3)
    shot("13-settings")
    for pulls in range(12):
        box = page()["places"].get("settingsbox")
        if place("newpassword") or not box:
            say(f"new password after {pulls} pulls")
            break
        shell("input", "swipe", *(str(round(n)) for n in (box[0] * ratio, top + (box[1] + 130) * ratio, box[0] * ratio, top + (box[1] - 130) * ratio, 500)))
        time.sleep(1.5)
    press("newpassword", 3)
    say(f"New password: {page()['view']}")
    shot("14-new-password")
    close_keyboard()
    press("close")
    shot("15-settings-closed")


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
walk("4173")
walk("4174")
