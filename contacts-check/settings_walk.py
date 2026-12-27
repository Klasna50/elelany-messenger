"""Temporary: do drags that begin on the lists of colors move the settings? In the app on a simulated Android phone."""
import io, json, re, subprocess, sys, time
from PIL import Image

ADB, name = sys.argv[1], sys.argv[2]
APP = "com.elelany.messenger"
top = 0.0


def adb(*words):
    return subprocess.run([ADB, *words], capture_output=True).stdout


def shell(*words):
    return adb("shell", *words).decode(errors="replace").strip()


def say(text):
    print("STEP", time.strftime("%H:%M:%S"), text, flush=True)


def check(what, holds, more=""):
    say(f"{'ok  ' if holds else 'FAIL'} {what} {'' if holds else more}")


def front():
    found = re.search(r"(?:topResumedActivity|mResumedActivity|ResumedActivity)[^\n]*?\s(\S+/\S+)", shell("dumpsys", "activity", "activities"))
    return found.group(1) if found else "?"


def shot(what, wide=300):
    for _ in range(8):  # a busy phone sometimes gives none
        taken = adb("exec-out", "screencap", "-p")
        if taken.startswith(b"\x89PNG"):
            break
        time.sleep(2)
    else:
        return say(f"no picture {what}")
    picture = Image.open(io.BytesIO(taken)).convert("RGB")
    picture.resize((wide, wide * picture.height // picture.width), Image.LANCZOS).save(f"/tmp/shots/{name}-{what}.jpg", quality=60)
    say(f"picture {what}, in front {front()}: {page()['view']}")


def page():
    try:
        return json.load(open("/tmp/where-4173.json"))
    except (OSError, ValueError):
        return {"time": 0, "places": {}, "ratio": 1, "tapped": [], "taps": 0, "view": ""}


def fresh():
    for n in range(60):
        if time.time() * 1000 - page()["time"] < 1200:
            return True
        if n % 20 == 10:
            adb("reverse", "tcp:4173", "tcp:4173")
        time.sleep(0.25)
    return False


def wait_for(what, seconds=90):
    for _ in range(seconds * 2):
        if what in page()["places"] and time.time() * 1000 - page()["time"] < 3000:
            return True
        time.sleep(0.5)
    return False


def settle():
    """Finds out how far below the screen's top the page begins."""
    global top
    last = None
    for _ in range(12):
        ratio, taps = page()["ratio"], page()["taps"]
        shell("input", "tap", str(round(250 * ratio)), str(round(110 * ratio)))
        time.sleep(2)
        if page()["taps"] == taps:
            continue
        top = (110 - page()["tapped"][1]) * ratio
        if top == last:
            return
        last = top


def press(what, rest=1.5):
    for _ in range(20):  # something above it may still be moving
        fresh()
        before = page()
        time.sleep(0.6)
        now = page()
        if now["time"] != before["time"] and now["places"].get(what) == before["places"].get(what):
            break
    if what not in now["places"]:
        return check(f"{what} is on the page", False, str(sorted(now["places"])))
    x, y = now["places"][what]
    shell("input", "tap", str(round(x * now["ratio"])), str(round(top + y * now["ratio"])))
    time.sleep(rest)


def sees(what, words, seconds=12, not_there=False):
    began = time.time()
    while (words in page()["view"]) == not_there and time.time() - began < seconds:
        time.sleep(0.3)
    check(what, (words in page()["view"]) != not_there, page()["view"])


def reach(what):
    """Moves what is in "Edit profile" until a finger can get at it, as a person does."""
    for pulls in range(6):
        time.sleep(0.7)
        fresh()
        now = page()
        if what in now["places"]:
            return pulls and say(f"   {what} had to be pulled up {pulls} times")
        if "ownwindow" not in now["places"]:
            return
        (x, y), ratio = now["places"]["ownwindow"], now["ratio"]
        shell("input", "swipe", *(str(round(n)) for n in (x * ratio, top + (y + 50) * ratio, x * ratio, top + (y - 70) * ratio, 500)))
    check(f"{what} can be reached", False)


def within():
    """What of "Edit profile" can be pressed right now."""
    return " ".join(name for name in ("ownname", "ownabout", "ownphone", "ownemail", "save") if name in page()["places"])


def back():
    shell("input", "keyevent", "4")
    time.sleep(1.5)


def came_back(what):
    """A phone short of memory ends an app that lies behind another one. It then begins anew, with the messages."""
    fresh()
    time.sleep(1)
    if "Profile of Mira" not in page()["view"]:
        say("   the phone had ended the app in the meantime")
        press("contacts")
        press("mira")
    sees(what, "Profile of Mira")


def write(text):
    shell("input", "text", text.replace(" ", "%s"))
    time.sleep(1.5)


def keyboard():
    return "mInputShown=true" in shell("dumpsys", "input_method")


def here():
    return APP in front()


def drag(what, x, y, far, milliseconds=500):
    """What a drag does to the settings: the diary says where they and their lists stand afterwards."""
    ratio = page()["ratio"]
    shell("input", "swipe", *(str(round(n)) for n in (x * ratio, top + y * ratio, x * ratio, top + (y - far) * ratio, milliseconds)))
    time.sleep(2)
    stands = [line for line in open("/tmp/diary.log") if " | settings " in line][-1]
    say(f"{what}: {stands.split(' | ')[-1].split(' cursor')[0].strip()}")


adb("reverse", "tcp:4173", "tcp:4173")
shell("pm", "grant", APP, "android.permission.POST_NOTIFICATIONS")
shell("am", "start", "-W", "-n", f"{APP}/.MainActivity")
check("starts", wait_for("mira", 120))
time.sleep(5)
settle()
say(shell("dumpsys", "webviewupdate").split("Current WebView package")[-1].splitlines()[0])
for size in ("", "440", "480"):
    # The usual ratio of this phone is 2.625. A whole one, 3, to compare with, and 2.75, which many phones have.
    shell("wm", "density", size or "reset")
    time.sleep(6)
    fresh()
    settle()
    press("settings", 3)
    x, y = page()["places"]["settingsbox"]
    say(f"ratio {page()['ratio']}")
    for n in range(5):
        drag(f"on the list {n + 1}", x, y + 130, 200)
    shot(f"settings-{size or 'usual'}")
    for n in range(2):
        drag(f"beside it {n + 1}", 34, y + 130, 200)
    press("close")
