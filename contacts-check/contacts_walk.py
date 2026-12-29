"""Temporary: the Contacts page, profiles and the back button on a simulated Android phone, with made-up chats."""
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


adb("reverse", "tcp:4173", "tcp:4173")
shell("pm", "grant", APP, "android.permission.POST_NOTIFICATIONS")
shell("am", "start", "-W", "-n", f"{APP}/.MainActivity")
check("starts", wait_for("mira", 120))
time.sleep(5)
settle()
shot("01-list")

press("contacts")
sees("the Contacts page opens", "Contacts")
shot("02-contacts")
press("mira")
sees("a tap opens the profile", "Profile of Mira")
shot("03-profile")
press("tel", 5)
say(f"a tap on the phone number: in front {front()}")
shot("04-phone-number")
check("the phone number opens the phone's own app", not here(), front())
for _ in range(3):
    if not here():
        back()
if not here():
    shell("am", "start", "-n", f"{APP}/.MainActivity")
    time.sleep(3)
came_back("the profile is still there afterwards")
press("mail", 5)
say(f"a tap on the email: in front {front()}")
shot("05-email")
for _ in range(3):
    if not here():
        back()
if not here():
    shell("am", "start", "-n", f"{APP}/.MainActivity")
    time.sleep(3)
came_back("the profile is still there after that")
back()
sees("back closes the profile", "Profile of Mira", not_there=True)
check("and stays in the app", here(), front())
sees("still the Contacts page", "Contacts")

press("searchcontacts", 3)
check("the keyboard is up", keyboard())
write("mi")
sees("the search field is in full view", "in full view")
shot("06-search")
back()
check("back puts the keyboard away", not keyboard() and here(), front())
press("addcontact")
press("theiremail", 3)
sees("the email field is in full view", 'cursor in "Their email address"')
sees("all of it", "in full view")
shot("07-add")
back()
press("addcontact")
back()
sees("back leads to the messages", "Contacts", not_there=True)
check("in the app", here(), front())

press("pencil", 3)
sees("the own profile opens", "editing the own profile")
check("without the keyboard", not keyboard())
say(f"   within reach: {within()}")
shot("08-own-profile")
for field, label, text in (("ownabout", "About you", "Hello"), ("ownphone", "Phone number", "555 12"), ("ownemail", "Email address", "me@demo.example")):
    reach(field)
    press(field, 3)
    check("the keyboard is up", keyboard())
    sees(f'"{label}" has the cursor', f'cursor in "{label}"')
    sees(f'"{label}" is in full view', "in full view")
    check('"Save" is in view too', "save" in page()["places"], within())
    shot(f"09-{field}")
    write(text)
press("save", 2)
sees("is saved", "editing the own profile", not_there=True)
shot("10-saved")
press("pencil", 3)
sees("what was saved is there again", "|Hello|555 12|me@demo.example")
back()
sees("back closes it", "editing the own profile", not_there=True)
check("and stays in the app", here(), front())
press("settings", 2)
sees("the settings open", "settings")
back()
sees("back closes the settings", "settings", not_there=True)
check("and stays in the app", here(), front())

press("contacts")
press("mira")
press("write", 3)
sees("Message opens the chat", "chat")
check("with a message box", "composer" in page()["places"], str(sorted(page()["places"])))
shot("11-chat")
back()
sees("back leads to the contacts", "Contacts")
back()
back()
check("and at last out of the app", not here(), front())
