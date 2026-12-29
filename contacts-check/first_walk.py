"""Temporary: photos that the app opens for the very first time, with what the phone itself says about it. first_walk.py <adb> <name>
Each phone begins with another way of reading: WAYS is set by first<way>_walk.py. "app" is the app's own way; old=yes gives the app as it is on main."""
import os
from datetime import datetime, timedelta
exec(open(os.path.join(os.path.dirname(__file__), "photo_walk.py")).read().split('\nsay("=== which way')[0])
WAYS = globals().get("WAYS", ["app"])
BEFORE = globals().get("BEFORE", "")  # "wait": nine minutes after the phone's start, "fresh": then the app is put on it anew, "open": the phone's list was open before


TELLS = r"MediaProvider|PickerSync|PickerDb|PickerData|PhotoPicker|photopicker|ContentUriUtils|FileNotFound|SecurityException|Permission Denial|phenotype.COMMITTED|Force stopping|BackgroundInstallControl|am_kill|am_proc_died|am_proc_start|ConfigStore|DeviceConfig"


def said(what, since, all_of_it):
    """What the phone's own log says of its list of photos, and all that the app and its web view say, from the tap on the photo on."""
    own = [n.split()[1] for n in shell("ps", "-A").splitlines() if re.search(r"elelany|webview|sandboxed", n)]
    lines = [n for n in shell("logcat", "-b", "all", "-d", "-v", "time").splitlines() if n[6:14] >= since]
    lines = [n for n in lines if not re.search(r"EGL_emul|HostConnection|Gralloc|WindowManager|PhenotypeConfig|ModuleInit|COMMITTED|wm_|input_|OpenGLR|Choreographer|CompatibilityChange|twemoji|Scanned internal|CoreBack|InsetsC|ImeTracker", n)
             and (re.search(TELLS, n) or any(f"({i:>5})" in n for i in own))][:400]
    shell("logcat", "-b", "all", "-c")
    seen = 0
    for n in lines if all_of_it else [n for n in lines if "LOOK" in n or "Capacitor" in n]:
        same = "Open with lower FS" in n or "frozen process" in n
        seen += same
        if same and seen > 12: continue
        say(f"   {what} | {n[6:330]}")
    say(f"   up {shell('cat', '/proc/uptime').split()[0]} s, own processes {own}")


COLOURS = [((250, 170, 90), (90, 200, 190)), ((90, 120, 220), (250, 220, 90)), ((200, 80, 120), (120, 220, 160)), ((70, 160, 90), (250, 190, 220)), ((120, 90, 200), (190, 240, 240)), ((40, 40, 90), (250, 120, 60))]
count = 0


def new(size=(3000, 4000)):
    global count
    make(f"photo{count}", *size, COLOURS[count % len(COLOURS)], 0, 80)
    count += 1


def pick_old():
    """Android 10 has no list of photos of its own, and its list of files shows none: over the Gallery, which draws its pictures itself, so nothing of it can be read."""
    global tapped
    time.sleep(3)
    seen = words_on_screen()
    say(f"   {front()}: {[n[0] or n[2] for n in seen if n[0] or n[2]][:14]}")
    found = [n for n in seen if n[0] == "Gallery"]
    if not found: return
    a = [int(n) for n in found[0][3:]]
    shell("input", "tap", str((a[0] + a[2]) // 2), str((a[1] + a[3]) // 2 - 60))
    wide, high = [int(n) for n in re.findall(r"\d+", shell("wm", "size"))[-2:]]
    time.sleep(6)
    for turn, (x, y) in enumerate(((0.5, 0.5), (0.2, 0.2), (0.5, 0.5), (0.5, 0.3)), 1):  # the album in the middle, then its first photo
        if front().startswith(APP): break
        shot(f"gallery-{turn}")
        tapped = shell("date", "+%H:%M:%S")
        shell("input", "tap", str(round(wide * x)), str(round(high * y)))
        time.sleep(4)


def choose(what, way):
    ask(f"way {way}")
    shell("logcat", "-c")
    fresh()
    for name in ("bgphoto", "changephoto"):  # a photo that is there already is only chosen again
        bring(name)
        press(name, 2)
        if APP not in front(): break
    global tapped
    tapped = shell("date", "+%H:%M:%S")
    say(f"   up {shell('cat', '/proc/uptime').split()[0]} s at the choice")
    pick_old() if "documentsui" in front() else pick()
    time.sleep(13 if "timeline" in way else 10 if "tries" in way else 6)
    fresh()
    if way == "app" and not calm().get("note"): bring("slider")
    say(f"   {what}, way {way}: note '{calm().get('note')}', taken {'slider' in page()['places']}")
    said(what, tapped, "very first" in what)


if BEFORE in ("wait", "fresh"):
    while float(shell("cat", "/proc/uptime").split()[0]) < 540: time.sleep(5)
if BEFORE == "fresh":  # the app as new, on a phone that has settled
    say(f"   {adb('uninstall', APP).decode()} {adb('install', 'app.apk').decode()}")
    ready()
    start()
    wait_for("mira", 120)
if BEFORE == "open":  # the phone's list has been open once before, outside the app
    new()
    shell("am", "start", "-a", "android.intent.action.GET_CONTENT", "-t", "'image/*'", "-c", "android.intent.category.OPENABLE")
    for _ in range(4):
        time.sleep(4)
        say(f"   up {shell('cat', '/proc/uptime').split()[0]} s, {front()}: {[n[0] or n[2] for n in words_on_screen()][:6]}")
    shot("opened-before")
    shell("input", "keyevent", "BACK")
    time.sleep(60)
    start()
    wait_for("mira", 120)
for turn, way in enumerate(WAYS):
    if turn:
        start()
        wait_for("mira", 120)
        time.sleep(3)
    to_appearance()
    new()
    choose("for the very first time" if not turn else "first after a new start", way)
    choose("once more", way)
shot("end")
